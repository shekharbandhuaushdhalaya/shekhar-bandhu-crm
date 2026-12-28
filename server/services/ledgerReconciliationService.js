const JournalEntry = require('../models/JournalEntry');
const LedgerAccount = require('../models/LedgerAccount');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const GeneralExpense = require('../models/GeneralExpense');
const MrExpense = require('../models/MrExpense');

/**
 * The ledger and the documents are two records of the same trade, and they drift.
 * An invoice finalised while posting was failing, a credit note nobody posted, a
 * payment recorded twice: each leaves the books a little further from the paperwork.
 *
 * This service puts the two side by side per measure, so a delta is a number an
 * accountant can chase instead of a suspicion. It never fixes anything: a wrong
 * entry is corrected by a reversal, not by a report.
 */

// Keys whose balances make up each measure. Sales returns are a contra-revenue
// account, so netting them into revenue is what the P&L already does.
const SALES_KEYS = ['sales', 'sales_returns'];
const PURCHASE_KEYS = ['stock_finished_goods', 'stock_raw_material', 'stock_packing_material', 'cost_raw_material', 'purchase_returns'];
const OUTPUT_TAX_KEYS = ['output_cgst', 'output_sgst', 'output_igst'];
const INPUT_TAX_KEYS = ['input_cgst', 'input_sgst', 'input_igst'];

const money = require('../utils/money');

const toMinor = value => {
  const amount = Number(value || 0);
  // A non-finite amount used to leave this function as Infinity or NaN; it still does, so
  // nothing downstream changes shape, and the finite path is the shared converter.
  return Number.isFinite(amount) ? money.toMinor(amount) : amount;
};
const taxMinor = record => ['cgst', 'sgst', 'igst'].reduce((sum, kind) => sum + toMinor(record?.[kind]), 0);

function dateWindow(from, to) {
  const window = {};
  const start = from ? new Date(from) : null;
  const end = to ? new Date(to) : null;
  if (start && !Number.isNaN(start.getTime())) window.$gte = start;
  if (end && !Number.isNaN(end.getTime())) {
    const inclusive = new Date(end);
    inclusive.setUTCHours(23, 59, 59, 999);
    window.$lte = inclusive;
  }
  return window;
}

/** Debit and credit totals per ledger account, keyed by systemKey. */
async function ledgerTotals(keys, from, to) {
  const accounts = await LedgerAccount.find({ systemKey: { $in: keys } })
    .select('systemKey code type')
    .limit(50)
    .lean();
  const keyByCode = new Map(accounts.map(account => [account.code, account.systemKey]));
  if (!keyByCode.size) return { totals: new Map(), accounts: [] };

  const match = { status: 'posted', 'lines.accountCode': { $in: [...keyByCode.keys()] } };
  const window = dateWindow(from, to);
  if (Object.keys(window).length) match.date = window;

  const rows = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    { $match: { 'lines.accountCode': { $in: [...keyByCode.keys()] } } },
    { $group: {
      _id: '$lines.accountCode',
      debitMinor: { $sum: '$lines.debitMinor' },
      creditMinor: { $sum: '$lines.creditMinor' },
    } },
  ]);

  const totals = new Map();
  for (const row of rows) {
    const key = keyByCode.get(row._id);
    if (!key) continue;
    const current = totals.get(key) || { debitMinor: 0, creditMinor: 0 };
    current.debitMinor += row.debitMinor;
    current.creditMinor += row.creditMinor;
    totals.set(key, current);
  }
  return { totals, accounts };
}

/** A measure reads a signed amount from a set of keys: credit-normal for revenue and tax, debit-normal for the rest. */
function sumKeys(totals, keys, normal) {
  return keys.reduce((sum, key) => {
    const row = totals.get(key);
    if (!row) return sum;
    return sum + (normal === 'credit'
      ? row.creditMinor - row.debitMinor
      : row.debitMinor - row.creditMinor);
  }, 0);
}

function measure({ label, ledgerMinor, documentMinor, documents }) {
  return {
    label,
    ledgerMinor,
    documentMinor,
    deltaMinor: documentMinor - ledgerMinor,
    reconciled: documentMinor === ledgerMinor,
    documentCount: documents,
  };
}

/**
 * Finalised documents in the window that have no journal entry behind them.
 * A retried webhook is idempotent, so "no entry" means the post was never attempted
 * or it failed after the document was saved.
 */
async function unpostedDocuments({ from, to, limit = 100 } = {}) {
  const window = dateWindow(from, to);
  const dated = Object.keys(window).length ? { date: window } : {};

  const [invoices, notes] = await Promise.all([
    Invoice.find({ isFinalized: true, ...dated })
      .select('invoiceNo type date amount baseAmount partyName')
      .sort({ date: -1 })
      .limit(2000)
      .lean(),
    CreditNote.find({ status: 'finalized', ...dated })
      .select('noteNo type partyType date totalAmount baseAmount partyName')
      .sort({ date: -1 })
      .limit(2000)
      .lean(),
  ]);

  const sourceIds = [
    ...invoices.map(invoice => String(invoice._id)),
    ...notes.map(note => String(note._id)),
  ];
  const posted = sourceIds.length
    ? await JournalEntry.find({ sourceId: { $in: sourceIds }, status: { $ne: 'reversed' } })
      .select('sourceId')
      .limit(4000)
      .lean()
    : [];
  const postedIds = new Set(posted.map(entry => String(entry.sourceId)));

  const rows = [
    ...invoices.map(invoice => ({
      id: String(invoice._id),
      documentType: invoice.type === 'purchase' ? 'Purchase invoice' : 'Sale invoice',
      documentNo: invoice.invoiceNo || '',
      date: invoice.date,
      partyName: invoice.partyName || '',
      amountMinor: toMinor(invoice.amount),
      expectedSourceType: 'invoice',
    })),
    ...notes.map(note => ({
      id: String(note._id),
      documentType: note.type === 'debit_note' ? 'Debit note' : 'Credit note',
      documentNo: note.noteNo || '',
      date: note.date,
      partyName: note.partyName || '',
      amountMinor: toMinor(note.totalAmount),
      expectedSourceType: note.type === 'debit_note' ? 'debit_note' : 'credit_note',
    })),
  ]
    .filter(row => !postedIds.has(row.id))
    .sort((left, right) => new Date(right.date) - new Date(left.date));

  return {
    total: rows.length,
    documents: rows.length > limit ? rows.slice(0, limit) : rows,
    truncated: rows.length > limit,
  };
}

async function reconciliation({ from, to } = {}) {
  const window = dateWindow(from, to);
  const dated = Object.keys(window).length ? { date: window } : {};

  const [salesTotals, purchaseTotals, outputTotals, inputTotals, documents] = await Promise.all([
    ledgerTotals(SALES_KEYS, from, to),
    ledgerTotals(PURCHASE_KEYS, from, to),
    ledgerTotals(OUTPUT_TAX_KEYS, from, to),
    ledgerTotals(INPUT_TAX_KEYS, from, to),
    Promise.all([
      Invoice.find({ isFinalized: true, type: 'sale', ...dated }).select('baseAmount amount cgst sgst igst').limit(5000).lean(),
      Invoice.find({ isFinalized: true, type: 'purchase', ...dated }).select('baseAmount amount cgst sgst igst').limit(5000).lean(),
      CreditNote.find({ status: 'finalized', ...dated }).select('type partyType baseAmount cgst sgst igst').limit(5000).lean(),
    ]),
  ]);

  const [saleInvoices, purchaseInvoices, notes] = documents;
  const customerNotes = notes.filter(note => note.partyType === 'Customer');
  const vendorNotes = notes.filter(note => note.partyType === 'Vendor');
  const sumBase = rows => rows.reduce((sum, row) => sum + toMinor(row.baseAmount), 0);
  const sumTax = rows => rows.reduce((sum, row) => sum + taxMinor(row), 0);
  const signedBase = rows => rows.reduce(
    (sum, row) => sum + (row.type === 'debit_note' ? toMinor(row.baseAmount) : -toMinor(row.baseAmount)),
    0,
  );
  const signedTax = rows => rows.reduce(
    (sum, row) => sum + (row.type === 'debit_note' ? taxMinor(row) : -taxMinor(row)),
    0,
  );

  const salesDocumentMinor = sumBase(saleInvoices) + signedBase(customerNotes);
  const purchaseDocumentMinor = sumBase(purchaseInvoices) + signedBase(vendorNotes);
  const outputDocumentMinor = sumTax(saleInvoices) + signedTax(customerNotes);
  const inputDocumentMinor = sumTax(purchaseInvoices) + signedTax(vendorNotes);

  const [unposted, expenses, expenseLedger] = await Promise.all([
    unpostedDocuments({ from, to, limit: 50 }),
    recordedExpenses({ from, to }),
    expenseLedgerMinor(from, to),
  ]);

  return {
    from: from || null,
    to: to || null,
    sales: measure({
      label: 'Net taxable sales',
      ledgerMinor: sumKeys(salesTotals.totals, SALES_KEYS, 'credit'),
      documentMinor: salesDocumentMinor,
      documents: saleInvoices.length + customerNotes.length,
    }),
    purchases: measure({
      label: 'Net taxable purchases',
      ledgerMinor: sumKeys(purchaseTotals.totals, PURCHASE_KEYS, 'debit'),
      documentMinor: purchaseDocumentMinor,
      documents: purchaseInvoices.length + vendorNotes.length,
    }),
    outputTax: measure({
      label: 'Output GST',
      ledgerMinor: sumKeys(outputTotals.totals, OUTPUT_TAX_KEYS, 'credit'),
      documentMinor: outputDocumentMinor,
      documents: saleInvoices.length + customerNotes.length,
    }),
    inputTax: measure({
      label: 'Input GST',
      ledgerMinor: sumKeys(inputTotals.totals, INPUT_TAX_KEYS, 'debit'),
      documentMinor: inputDocumentMinor,
      documents: purchaseInvoices.length + vendorNotes.length,
    }),
    expenses: measure({
      label: 'Operating expenses',
      ledgerMinor: expenseLedger,
      documentMinor: expenses.generalExpenseMinor + expenses.mrExpenseMinor,
      documents: expenses.generalExpenseCount + expenses.mrExpenseCount,
    }),
    unposted,
    generatedAt: new Date().toISOString(),
    notes: [
      'The ledger side counts posted journal entries only; a reversed entry stops counting.',
      'The document side counts finalised invoices and notes, whether or not they were posted.',
      'A delta on a measure is explained by the unposted list first; anything left is a posting error.',
      'Expenses count once: a general expense when it is recorded, a field claim when it is approved.',
    ],
  };
}

/** Debit-normal total of every expense account except the ones a purchase invoice posts to. */
async function expenseLedgerMinor(from, to) {
  const accounts = await LedgerAccount.find({ type: 'expense' })
    .select('code systemKey')
    .limit(500)
    .lean();
  const purchaseCodes = new Set(
    accounts.filter(account => PURCHASE_KEYS.includes(account.systemKey)).map(account => account.code),
  );
  const codes = accounts.map(account => account.code).filter(code => !purchaseCodes.has(code));
  if (!codes.length) return 0;

  const match = { status: 'posted', 'lines.accountCode': { $in: codes } };
  const window = dateWindow(from, to);
  if (Object.keys(window).length) match.date = window;

  const [row] = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    { $match: { 'lines.accountCode': { $in: codes } } },
    { $group: { _id: null, debitMinor: { $sum: '$lines.debitMinor' }, creditMinor: { $sum: '$lines.creditMinor' } } },
  ]);
  return row ? row.debitMinor - row.creditMinor : 0;
}

/** Expense records exist as documents but have no journal posting yet, so they are counted separately. */
async function recordedExpenses({ from, to } = {}) {
  const window = dateWindow(from, to);
  const dated = Object.keys(window).length ? { date: window } : {};
  const [general, mr] = await Promise.all([
    GeneralExpense.find(dated).select('amount').limit(5000).lean(),
    MrExpense.find({ ...dated, status: 'approved' }).select('amount').limit(5000).lean(),
  ]);
  return {
    generalExpenseCount: general.length,
    generalExpenseMinor: general.reduce((sum, row) => sum + toMinor(row.amount), 0),
    mrExpenseCount: mr.length,
    mrExpenseMinor: mr.reduce((sum, row) => sum + toMinor(row.amount), 0),
  };
}

module.exports = { reconciliation, unpostedDocuments, recordedExpenses, toMinor };
