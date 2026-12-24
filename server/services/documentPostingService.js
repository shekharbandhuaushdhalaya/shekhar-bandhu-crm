const LedgerAccount = require('../models/LedgerAccount');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const JournalEntry = require('../models/JournalEntry');
const ledger = require('./ledgerService');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');

/**
 * Turns business documents into journals.
 *
 * Documents store money as rupee numbers, sometimes rounded at the document level. The
 * ledger only accepts paise, so each document is converted once here and any residue is
 * parked on the rounding account rather than left to unbalance the entry.
 */

const { toMinor } = ledger;

class PostingError extends Error {
  constructor(code, message, status = 422, details = null) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function ensureChart(session = null) {
  await LedgerAccount.bulkWrite(
    ACCOUNTS.map(account => ({
      updateOne: {
        filter: { code: account.code },
        update: {
          $setOnInsert: {
            code: account.code,
            name: account.name,
            type: account.type,
            ...(account.systemKey ? { systemKey: account.systemKey } : {}),
            isGroup: Boolean(account.isGroup),
            parentCode: account.parentCode || '',
            isActive: true,
            description: '',
          },
        },
        upsert: true,
      },
    })),
    { session, ordered: false },
  );
}

/**
 * Resolves system keys to whatever codes this firm's chart actually uses, so renumbering
 * an account in the UI does not silently break posting.
 */
async function codesFor(keys, session = null) {
  const wanted = [...new Set(keys)];
  const load = async () => {
    const accounts = await LedgerAccount.find({ systemKey: { $in: wanted } })
      .select('systemKey code')
      .limit(200)
      .session(session)
      .lean();
    return new Map(accounts.map(account => [account.systemKey, account.code]));
  };

  let codes = await load();
  if (wanted.some(key => !codes.has(key))) {
    await ensureChart(session);
    codes = await load();
  }
  const missing = wanted.filter(key => !codes.has(key));
  if (missing.length) {
    throw new PostingError('CHART_INCOMPLETE', `The chart of accounts is missing: ${missing.join(', ')}`, 409);
  }
  return codes;
}

/** Adds the rounding line that makes the entry balance exactly. */
function balance(lines) {
  const debit = lines.reduce((sum, line) => sum + (line.debitMinor || 0), 0);
  const credit = lines.reduce((sum, line) => sum + (line.creditMinor || 0), 0);
  if (debit === credit) return { lines, roundingMinor: 0 };
  const gap = Math.abs(debit - credit);
  const rounding = debit > credit
    ? { creditMinor: gap, memo: 'Rounding difference' }
    : { debitMinor: gap, memo: 'Rounding difference' };
  return { lines: [...lines, rounding], roundingMinor: gap };
}

function amountOrZero(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? toMinor(number) : 0;
}

function postable(line) {
  return line && (line.debitMinor > 0 || line.creditMinor > 0);
}

async function post({ sourceType, sourceId, date, narration, lines, roundingCode, postedBy, session }) {
  const { lines: balanced, roundingMinor } = balance(lines.filter(postable));
  if (roundingMinor > 0) balanced[balanced.length - 1].accountCode = roundingCode;
  const result = await ledger.postJournal({
    date,
    narration,
    sourceType,
    sourceId: String(sourceId),
    lines: balanced,
    postedBy,
    session,
  });
  return { ...result, roundingMinor };
}

const GST_DIRECTION = {
  output: { cgst: 'output_cgst', sgst: 'output_sgst', igst: 'output_igst', side: 'credit' },
  input: { cgst: 'input_cgst', sgst: 'input_sgst', igst: 'input_igst', side: 'debit' },
};

function taxLines(document, direction, codes, memo, side = GST_DIRECTION[direction].side) {
  const map = GST_DIRECTION[direction];
  return ['cgst', 'sgst', 'igst'].map(kind => {
    const minor = amountOrZero(document[kind]);
    if (minor <= 0) return null;
    return {
      accountCode: codes.get(map[kind]),
      [side === 'credit' ? 'creditMinor' : 'debitMinor']: minor,
      memo: `${memo} ${kind.toUpperCase()}`,
    };
  }).filter(Boolean);
}

function invoiceTaxMinor(invoice) {
  return ['cgst', 'sgst', 'igst'].reduce((sum, kind) => sum + amountOrZero(invoice[kind]), 0);
}

/** Sale invoice: the customer owes the gross, the firm earns the net and owes the tax. */
async function postSaleInvoice({ invoice, session = null, postedBy = null }) {
  if (!invoice) throw new PostingError('DOCUMENT_REQUIRED', 'A sale invoice is required');
  const grossMinor = amountOrZero(invoice.amount);
  if (grossMinor <= 0) throw new PostingError('DOCUMENT_AMOUNT_INVALID', `Invoice ${invoice.invoiceNo || ''} has no amount to post`);

  const codes = await codesFor(
    ['debtors', 'sales', 'output_cgst', 'output_sgst', 'output_igst', 'tcs_payable', 'rounding'],
    session,
  );
  const tcsMinor = amountOrZero(invoice.tcsAmount);
  const taxableMinor = grossMinor - invoiceTaxMinor(invoice) - tcsMinor;

  const lines = [
    { accountCode: codes.get('debtors'), debitMinor: grossMinor, memo: invoice.invoiceNo || '' },
    { accountCode: codes.get('sales'), creditMinor: taxableMinor, memo: invoice.invoiceNo || '' },
    ...taxLines(invoice, 'output', codes, invoice.invoiceNo || ''),
    tcsMinor > 0 ? { accountCode: codes.get('tcs_payable'), creditMinor: tcsMinor, memo: 'TCS collected' } : null,
  ];

  return post({
    sourceType: 'invoice',
    sourceId: invoice._id,
    date: invoice.date || new Date(),
    narration: `Sale invoice ${invoice.invoiceNo || ''}`.trim(),
    lines,
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

/**
 * Purchase invoice: stock comes in, input tax is reclaimable, the vendor is owed the gross.
 * The taxable amount is split across stock accounts by item type; anything the split
 * cannot explain lands on rounding.
 */
/**
 * The accrual a purchase invoice is allowed to clear. Only a GRN that recorded `accruedMinor`
 * counts: a receipt that never accrued has no liability to extinguish, and the invoice debits
 * stock as it always did.
 */
async function accrueAgainstGrn(invoice, session) {
  if (!invoice?.grnId) return null;
  const grn = await GoodsReceivedNote.findById(invoice.grnId)
    .select('grnNo accruedMinor')
    .session(session)
    .lean();
  const accruedMinor = Number(grn?.accruedMinor || 0);
  if (!grn || !(accruedMinor > 0)) return null;
  return { grnId: grn._id, grnNo: grn.grnNo || '', accruedMinor };
}

async function postPurchaseInvoice({ invoice, session = null, postedBy = null }) {
  if (!invoice) throw new PostingError('DOCUMENT_REQUIRED', 'A purchase invoice is required');
  const grossMinor = amountOrZero(invoice.amount);
  if (grossMinor <= 0) throw new PostingError('DOCUMENT_AMOUNT_INVALID', `Invoice ${invoice.invoiceNo || ''} has no amount to post`);

  // A GRN that was accrued already put this value on the shelf. Debiting stock again here
  // would count the goods twice, so the accrued part clears the liability instead.
  const accrual = await accrueAgainstGrn(invoice, session);

  const codes = await codesFor(
    ['creditors', 'stock_finished_goods', 'stock_raw_material', 'stock_packing_material', 'cost_raw_material', 'input_cgst', 'input_sgst', 'input_igst', 'rounding', ...(accrual ? ['grn_accrual'] : [])],
    session,
  );
  const taxableMinor = grossMinor - invoiceTaxMinor(invoice);
  const clearedMinor = accrual ? Math.min(accrual.accruedMinor, taxableMinor) : 0;
  const stockMinor = taxableMinor - clearedMinor;

  const byBucket = new Map();
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  for (const item of items) {
    const key = bucketKeyForItem(item);
    const qty = Number(item.qty || item.boxes || 0);
    const rate = Number(item.rate || 0);
    const discount = Number(item.discountAmount || 0);
    const value = Math.round((qty * rate - discount) * 100);
    if (!(value > 0)) continue;
    byBucket.set(key, (byBucket.get(key) || 0) + value);
  }

  const bucketTotal = [...byBucket.values()].reduce((sum, value) => sum + value, 0);
  const stockLines = stockMinor > 0
    ? (bucketTotal > 0
      ? [...byBucket.entries()].map(([key, value]) => ({
        accountCode: codes.get(key),
        debitMinor: Math.round((value / bucketTotal) * stockMinor),
        memo: invoice.invoiceNo || '',
      }))
      : [{ accountCode: codes.get('stock_finished_goods'), debitMinor: stockMinor, memo: invoice.invoiceNo || '' }])
    : [];

  const lines = [
    ...stockLines,
    ...(clearedMinor > 0
      ? [{ accountCode: codes.get('grn_accrual'), debitMinor: clearedMinor, memo: `Clears GRN ${accrual.grnNo || ''}`.trim() }]
      : []),
    ...taxLines(invoice, 'input', codes, invoice.invoiceNo || ''),
    { accountCode: codes.get('creditors'), creditMinor: grossMinor, memo: invoice.invoiceNo || '' },
  ];

  const result = await post({
    sourceType: 'invoice',
    sourceId: invoice._id,
    date: invoice.date || new Date(),
    narration: `Purchase invoice ${invoice.invoiceNo || ''}`.trim(),
    lines,
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });

  // A partial invoice leaves the rest of the accrual standing for the invoice that follows.
  // A replay must not decrement it twice, so the update is tied to a fresh posting.
  if (accrual && clearedMinor > 0 && !result.replayed) {
    await GoodsReceivedNote.updateOne(
      { _id: accrual.grnId },
      { $inc: { accruedMinor: -clearedMinor } },
      { session },
    );
  }
  return result;
}

function bucketKeyForItem(item) {
  const type = String(item.itemType || '').toLowerCase();
  if (type === 'packaging') return 'stock_packing_material';
  if (type === 'raw_material' || type === 'excipient' || item.rawMaterialId) return 'stock_raw_material';
  if (type === 'consumable') return 'cost_raw_material';
  return 'stock_finished_goods';
}

/** Money in (receipt) or money out (vendor payment), against the party's control account. */
async function postPayment({ payment, session = null, postedBy = null }) {
  if (!payment) throw new PostingError('DOCUMENT_REQUIRED', 'A payment is required');
  const amountMinor = amountOrZero(payment.amount);
  if (amountMinor <= 0) throw new PostingError('DOCUMENT_AMOUNT_INVALID', 'A payment must carry an amount');

  const isCash = String(payment.mode || '').toLowerCase() === 'cash' || String(payment.paymentMethod || '').toLowerCase() === 'cash';
  const moneyKey = isCash ? 'cash' : 'bank';

  const tdsMinor = payment.type === 'make' ? amountOrZero(payment.tdsAmount) : 0;
  // The vendor's account is cleared for what they were owed; the bank only gives up the net,
  // and the withheld part sits in TDS payable until the challan is paid.
  const settledMinor = amountMinor + tdsMinor;
  const keys = payment.partyType === 'Clearing'
    ? [moneyKey, 'gateway_clearing', 'rounding']
    : [moneyKey, payment.type === 'receive' ? 'debtors' : 'creditors', 'tds_payable', 'rounding'];
  const codes = await codesFor(keys, session);

  let lines;
  let narration;
  if (payment.partyType === 'Clearing') {
    lines = [
      { accountCode: codes.get(moneyKey), debitMinor: amountMinor, memo: payment.referenceNo || '' },
      { accountCode: codes.get('gateway_clearing'), creditMinor: amountMinor, memo: 'Gateway settlement' },
    ];
    narration = `Gateway settlement ${payment.referenceNo || ''}`.trim();
  } else if (payment.type === 'receive') {
    lines = [
      { accountCode: codes.get(moneyKey), debitMinor: amountMinor, memo: payment.partyName || '' },
      { accountCode: codes.get('debtors'), creditMinor: amountMinor, memo: payment.partyName || '' },
    ];
    narration = `Receipt from ${payment.partyName || 'customer'}`;
  } else {
    lines = [
      { accountCode: codes.get('creditors'), debitMinor: settledMinor, memo: payment.partyName || '' },
      { accountCode: codes.get(moneyKey), creditMinor: amountMinor, memo: payment.partyName || '' },
      tdsMinor > 0
        ? { accountCode: codes.get('tds_payable'), creditMinor: tdsMinor, memo: `TDS ${payment.tdsSection || ''} ${payment.tdsPan || ''}`.trim() }
        : null,
    ];
    narration = `Payment to ${payment.partyName || 'vendor'}${tdsMinor > 0 ? ` (TDS ${payment.tdsSection || 'withheld'})` : ''}`;
  }

  return post({
    sourceType: 'payment',
    sourceId: payment._id,
    date: payment.date || new Date(),
    narration,
    lines,
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

/** Credit note against a sale: revenue and output tax both come back down. */
async function postSalesReturn({ salesReturn, totals, session = null, postedBy = null }) {
  if (!salesReturn) throw new PostingError('DOCUMENT_REQUIRED', 'A sales return is required');
  const grossMinor = amountOrZero(totals?.totalAmount ?? salesReturn.totalAmount);
  if (grossMinor <= 0) return null;

  const codes = await codesFor(['debtors', 'sales_returns', 'output_cgst', 'output_sgst', 'output_igst', 'rounding'], session);
  const taxableMinor = amountOrZero(totals?.baseAmount) || (grossMinor - invoiceTaxMinor(totals || {}));
  const lines = [
    { accountCode: codes.get('sales_returns'), debitMinor: taxableMinor, memo: salesReturn.returnNo || '' },
    ...taxLines(totals || {}, 'output', codes, salesReturn.returnNo || '', 'debit'),
    { accountCode: codes.get('debtors'), creditMinor: grossMinor, memo: salesReturn.returnNo || '' },
  ];

  return post({
    sourceType: 'sales_return',
    sourceId: salesReturn._id,
    date: salesReturn.postedAt || new Date(),
    narration: `Sales return ${salesReturn.returnNo || ''}`.trim(),
    lines,
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

// Every expense category the app offers has a home in the chart; anything new lands on
// miscellaneous rather than blocking the expense from reaching the books.
const EXPENSE_ACCOUNT_KEYS = {
  rent: 'rent',
  utilities: 'utilities',
  office_supplies: 'office_supplies',
  logistics: 'freight_outward',
  salaries: 'salary_expense',
  maintenance: 'maintenance_expense',
  marketing: 'marketing_expense',
  other: 'misc_expense',
};

/** A general expense is money out of the till or the bank, against the category it belongs to. */
async function postGeneralExpense({ expense, session = null, postedBy = null }) {
  if (!expense) throw new PostingError('DOCUMENT_REQUIRED', 'An expense is required');
  const amountMinor = amountOrZero(expense.amount);
  if (amountMinor <= 0) return null;

  const expenseKey = EXPENSE_ACCOUNT_KEYS[String(expense.category || 'other')] || 'misc_expense';
  const moneyKey = String(expense.paymentMode || '').toLowerCase() === 'cash' ? 'cash' : 'bank';
  const codes = await codesFor([expenseKey, moneyKey, 'rounding'], session);
  const memo = expense.expenseNo || '';

  const lines = [
    { accountCode: codes.get(expenseKey), debitMinor: amountMinor, memo: expense.title || memo },
    { accountCode: codes.get(moneyKey), creditMinor: amountMinor, memo: expense.vendorName || memo },
  ];

  return post({
    sourceType: 'expense',
    sourceId: expense._id,
    date: expense.date || new Date(),
    narration: `Expense ${memo}${expense.title ? ` - ${expense.title}` : ''}`.trim(),
    lines,
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

/**
 * A field claim is approved before it is paid, so it posts on approval against field
 * expenses. Reimbursement comes out of the bank, not the till.
 */
async function postMrExpense({ expense, session = null, postedBy = null }) {
  if (!expense) throw new PostingError('DOCUMENT_REQUIRED', 'An expense claim is required');
  const amountMinor = amountOrZero(expense.amount);
  if (amountMinor <= 0) return null;

  const codes = await codesFor(['field_expense', 'bank', 'rounding'], session);
  const memo = `${expense.category || 'field'} claim`;

  return post({
    sourceType: 'mr_expense',
    sourceId: expense._id,
    date: expense.date || new Date(),
    narration: `Field expense ${memo}`,
    lines: [
      { accountCode: codes.get('field_expense'), debitMinor: amountMinor, memo: expense.description || memo },
      { accountCode: codes.get('bank'), creditMinor: amountMinor, memo },
    ],
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

/**
 * An approved field incentive is earned in the month it was calculated for, so it posts
 * as commission expense against an amount owed, not against money that has left.
 */
async function postMrIncentiveAccrual({ payout, session = null, postedBy = null }) {
  if (!payout) throw new PostingError('DOCUMENT_REQUIRED', 'An incentive payout is required');
  const amountMinor = amountOrZero(payout.payoutAmount);
  if (amountMinor <= 0) return null;

  const codes = await codesFor(['commission', 'expense_payable', 'rounding'], session);
  const period = `${payout.periodYear}-${String(payout.periodMonth).padStart(2, '0')}`;

  return post({
    sourceType: 'mr_incentive_accrual',
    sourceId: payout._id,
    date: payout.accrualDate || new Date(payout.periodYear, payout.periodMonth - 1, 1),
    narration: `Field incentive ${period}`,
    lines: [
      { accountCode: codes.get('commission'), debitMinor: amountMinor, memo: `Field incentive ${period}` },
      { accountCode: codes.get('expense_payable'), creditMinor: amountMinor, memo: `Incentive payable ${period}` },
    ],
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

/** Paying an accrued incentive settles the payable from the bank; it is not a second expense. */
async function postMrIncentivePayment({ payout, date = null, session = null, postedBy = null }) {
  if (!payout) throw new PostingError('DOCUMENT_REQUIRED', 'An incentive payout is required');
  const amountMinor = amountOrZero(payout.payoutAmount);
  if (amountMinor <= 0) return null;

  const codes = await codesFor(['expense_payable', 'bank', 'rounding'], session);
  const period = `${payout.periodYear}-${String(payout.periodMonth).padStart(2, '0')}`;

  return post({
    sourceType: 'mr_incentive_payment',
    sourceId: payout._id,
    date: date || payout.paidAt || new Date(),
    narration: `Field incentive payment ${period}`,
    lines: [
      { accountCode: codes.get('expense_payable'), debitMinor: amountMinor, memo: `Incentive payable ${period}` },
      { accountCode: codes.get('bank'), creditMinor: amountMinor, memo: payout.paymentReference || `Incentive ${period}` },
    ],
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

/**
 * A credit or debit note is the correction half of an earlier document.
 *
 * Customer notes move the debtor and revenue, vendor notes move the creditor and the
 * purchase returns account. The tax follows the party: an output-tax note gives back
 * collected tax, an input-tax note gives back claimed credit.
 */
async function postNote({ note, session = null, postedBy = null }) {
  if (!note) throw new PostingError('DOCUMENT_REQUIRED', 'A credit or debit note is required');
  const grossMinor = amountOrZero(note.totalAmount);
  if (grossMinor <= 0) return null;

  const taxMinor = invoiceTaxMinor(note);
  const taxableMinor = amountOrZero(note.baseAmount) || (grossMinor - taxMinor);
  const isCustomer = note.partyType === 'Customer';
  const isDebit = note.type === 'debit_note';
  const memo = note.noteNo || '';

  const keys = isCustomer
    ? ['debtors', 'sales', 'sales_returns', 'output_cgst', 'output_sgst', 'output_igst', 'rounding']
    : ['creditors', 'purchase_returns', 'input_cgst', 'input_sgst', 'input_igst', 'rounding'];
  const codes = await codesFor(keys, session);

  let lines;
  if (isCustomer && !isDebit) {
    // We owe the customer: revenue and output tax come back down.
    lines = [
      { accountCode: codes.get('sales_returns'), debitMinor: taxableMinor, memo },
      ...taxLines(note, 'output', codes, memo, 'debit'),
      { accountCode: codes.get('debtors'), creditMinor: grossMinor, memo },
    ];
  } else if (isCustomer && isDebit) {
    // The customer owes more: revenue and output tax go up.
    lines = [
      { accountCode: codes.get('debtors'), debitMinor: grossMinor, memo },
      { accountCode: codes.get('sales'), creditMinor: taxableMinor, memo },
      ...taxLines(note, 'output', codes, memo, 'credit'),
    ];
  } else {
    // A vendor note reduces what we owe and gives back the input credit.
    lines = [
      { accountCode: codes.get('creditors'), debitMinor: grossMinor, memo },
      { accountCode: codes.get('purchase_returns'), creditMinor: taxableMinor, memo },
      ...taxLines(note, 'input', codes, memo, 'credit'),
    ];
  }

  return post({
    sourceType: isDebit ? 'debit_note' : 'credit_note',
    sourceId: note._id,
    date: note.date || new Date(),
    narration: `${isDebit ? 'Debit' : 'Credit'} note ${memo}`.trim(),
    lines,
    roundingCode: codes.get('rounding'),
    postedBy,
    session,
  });
}

/**
 * Reverses whatever a document posted. Documents finalized before the ledger existed have
 * no entry; that is not an error, there is simply nothing to undo.
 */
async function reverseDocument({ sourceType, sourceId, reason = '', postedBy = null, session = null }) {
  const entry = await JournalEntry.findOne({ sourceType, sourceId: String(sourceId) }).session(session).lean();
  if (!entry || entry.status === 'reversed') return null;
  return ledger.reverseJournal(entry._id, { reason, postedBy, session });
}

module.exports = {
  PostingError,
  ensureChart,
  codesFor,
  postSaleInvoice,
  postPurchaseInvoice,
  postPayment,
  postSalesReturn,
  postGeneralExpense,
  postMrExpense,
  postMrIncentiveAccrual,
  postMrIncentivePayment,
  postNote,
  reverseDocument,
};
