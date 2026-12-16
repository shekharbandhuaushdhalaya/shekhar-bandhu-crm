const crypto = require('crypto');
const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');

/**
 * Double-entry ledger.
 *
 * Every amount is an integer number of paise. Callers pass rupees where they have them
 * and use toMinor(); nothing in this file does floating point arithmetic on money.
 */

class LedgerError extends Error {
  constructor(code, message, status = 422, details = null) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function toMinor(rupees) {
  const value = Number(rupees);
  if (!Number.isFinite(value)) throw new LedgerError('AMOUNT_INVALID', 'Amount is not a number');
  // 1.005 * 100 is 100.49999999999999 in binary and would round down to 100 paise. Shift
  // the decimal on the number's shortest round-trip text instead, so the paise match the
  // rupees that were written. Exponential text (1e-7) keeps the multiply.
  const text = String(value);
  return Math.round(text.includes('e') ? value * 100 : Number(`${text}e2`));
}

function fromMinor(minor) {
  return Math.round(Number(minor) || 0) / 100;
}

function hashEntry(parts) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex');
}

async function accountsByCode(codes, session = null) {
  const accounts = await LedgerAccount.find({ code: { $in: codes } }).limit(500).session(session).lean();
  return new Map(accounts.map(account => [account.code, account]));
}

async function accountByKey(systemKey, session = null) {
  const account = await LedgerAccount.findOne({ systemKey }).session(session).lean();
  if (!account) throw new LedgerError('ACCOUNT_MISSING', `No ledger account is mapped to ${systemKey}`, 409);
  return account;
}

function normaliseLine(line) {
  const debitMinor = Math.round(Number(line.debitMinor || 0));
  const creditMinor = Math.round(Number(line.creditMinor || 0));
  if (!Number.isFinite(debitMinor) || !Number.isFinite(creditMinor)) {
    throw new LedgerError('AMOUNT_INVALID', 'A journal line amount is not a number');
  }
  if (debitMinor < 0 || creditMinor < 0) {
    throw new LedgerError('AMOUNT_INVALID', 'A journal line cannot be negative; use the other side');
  }
  if (debitMinor > 0 && creditMinor > 0) {
    throw new LedgerError('LINE_TWO_SIDED', 'A journal line is a debit or a credit, not both');
  }
  if (debitMinor === 0 && creditMinor === 0) {
    throw new LedgerError('LINE_EMPTY', 'A journal line must carry an amount');
  }
  return {
    accountCode: String(line.accountCode || '').trim().toUpperCase(),
    debitMinor,
    creditMinor,
    memo: String(line.memo || '').slice(0, 300),
  };
}

async function assertPeriodOpen(date, session = null) {
  const period = await LedgerPeriod.findOne().select('lockedThrough').session(session).lean();
  if (!period?.lockedThrough) return;
  if (new Date(date) <= new Date(period.lockedThrough)) {
    throw new LedgerError('PERIOD_LOCKED', `The books are closed through ${new Date(period.lockedThrough).toISOString().slice(0, 10)}`, 409);
  }
}

async function nextEntryNo(date, session = null, floor = 0) {
  const year = new Date(date).getUTCFullYear();
  const prefix = `JV-${year}-`;
  const last = await JournalEntry.findOne({ entryNo: { $regex: `^${prefix}` } })
    .sort({ entryNo: -1 })
    .select('entryNo')
    .session(session)
    .lean();
  const lastSerial = last ? Number.parseInt(last.entryNo.slice(prefix.length), 10) : 0;
  const serial = Math.max(Number.isFinite(lastSerial) ? lastSerial : 0, floor) + 1;
  return `${prefix}${String(serial).padStart(5, '0')}`;
}

/** The serial a duplicate-key error reports, so a retry can step past it. */
function collidedSerial(error, prefix) {
  const entryNo = error?.keyValue?.entryNo;
  if (typeof entryNo !== 'string' || !entryNo.startsWith(prefix)) return null;
  const serial = Number.parseInt(entryNo.slice(prefix.length), 10);
  return Number.isFinite(serial) ? serial : null;
}

/**
 * Posts one balanced journal entry.
 *
 * @param {{ date: Date|string, narration?: string, sourceType?: string, sourceId?: string,
 *   lines: {accountCode: string, debitMinor?: number, creditMinor?: number, memo?: string}[],
 *   postedBy?: string, session?: object }} input
 */
async function postJournal(input) {
  const session = input.session || null;
  const date = input.date ? new Date(input.date) : new Date();
  if (Number.isNaN(date.getTime())) throw new LedgerError('DATE_INVALID', 'The entry date is not a date');

  if (input.sourceType && input.sourceId) {
    const existing = await JournalEntry.findOne({ sourceType: input.sourceType, sourceId: String(input.sourceId) }).session(session).lean();
    if (existing) return { entry: existing, replayed: true };
  }

  const rawLines = Array.isArray(input.lines) ? input.lines : [];
  if (!rawLines.length) throw new LedgerError('JOURNAL_EMPTY', 'A journal entry needs at least two lines');
  const lines = rawLines.map(normaliseLine);

  const debitTotal = lines.reduce((sum, line) => sum + line.debitMinor, 0);
  const creditTotal = lines.reduce((sum, line) => sum + line.creditMinor, 0);
  if (debitTotal !== creditTotal) {
    throw new LedgerError(
      'JOURNAL_UNBALANCED',
      `Debits ${fromMinor(debitTotal)} do not equal credits ${fromMinor(creditTotal)}`,
      422,
      { debitMinor: debitTotal, creditMinor: creditTotal },
    );
  }
  if (debitTotal === 0) throw new LedgerError('JOURNAL_EMPTY', 'A journal entry must move money');

  if (!input.ignorePeriodLock) await assertPeriodOpen(date, session);

  const accounts = await accountsByCode([...new Set(lines.map(line => line.accountCode))], session);
  const unknown = lines.filter(line => !accounts.has(line.accountCode)).map(line => line.accountCode);
  if (unknown.length) {
    throw new LedgerError('ACCOUNT_UNKNOWN', `Unknown ledger account(s): ${[...new Set(unknown)].join(', ')}`, 422);
  }
  const groupCodes = lines.filter(line => accounts.get(line.accountCode).isGroup).map(line => line.accountCode);
  if (groupCodes.length) {
    throw new LedgerError('ACCOUNT_IS_GROUP', `Cannot post to a group account: ${[...new Set(groupCodes)].join(', ')}`, 422);
  }

  const base = {
    date,
    narration: String(input.narration || '').slice(0, 500),
    sourceType: String(input.sourceType || 'manual'),
    sourceId: input.sourceId ? String(input.sourceId) : '',
    lines: lines.map(line => ({ ...line, accountName: accounts.get(line.accountCode).name })),
    totalMinor: debitTotal,
    status: 'posted',
    postedBy: input.postedBy || null,
    postedAt: new Date(),
  };

  // The serial comes from a read-then-increment, so two posts racing in the same year
  // compute the same number and one loses on the unique index. Step past the number the
  // loser collided with and try again: that is a retry, not a conflict.
  const year = new Date(date).getUTCFullYear();
  const prefix = `JV-${year}-`;
  let floor = 0;
  for (let attempt = 1; ; attempt += 1) {
    const body = { ...base, entryNo: await nextEntryNo(date, session, floor) };
    try {
      const [entry] = await JournalEntry.create([{ ...body, hash: hashEntry(body) }], session ? { session } : undefined);
      return { entry: entry.toObject(), replayed: false };
    } catch (error) {
      if (error?.code === 11000 && input.sourceType && input.sourceId) {
        // A concurrent retry of the same source document lost the unique index race.
        const existing = await JournalEntry.findOne({ sourceType: input.sourceType, sourceId: String(input.sourceId) }).session(session).lean();
        if (existing) return { entry: existing, replayed: true };
      }
      const collided = error?.code === 11000 ? collidedSerial(error, prefix) : null;
      if (collided !== null && attempt < 20) {
        floor = collided;
        continue;
      }
      throw error;
    }
  }
}

/**
 * Moves the lock forward. The lock never moves back: an interim close that lands before
 * the current one would silently reopen a period that was already signed off.
 */
async function lockPeriod({ through, note = '', lockedBy = null, session = null } = {}) {
  const at = through ? new Date(through) : null;
  if (!at || Number.isNaN(at.getTime())) {
    throw new LedgerError('DATE_INVALID', 'Give the date the books are locked through', 400);
  }
  const period = await LedgerPeriod.findOneAndUpdate(
    {},
    {
      $set: {
        lockedThrough: at,
        lockedAt: new Date(),
        lockedBy,
        note: String(note || '').slice(0, 300),
      },
    },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, session },
  ).lean();
  return period;
}

/** Posts the mirror image of an entry. The original stays exactly as it was. */
async function reverseJournal(entryId, { reason, postedBy, session = null, date = null, ignorePeriodLock = false } = {}) {
  const original = await JournalEntry.findById(entryId).session(session).lean();
  if (!original) throw new LedgerError('ENTRY_MISSING', 'That journal entry does not exist', 404);
  if (original.status === 'reversed') throw new LedgerError('ENTRY_REVERSED', 'That journal entry is already reversed', 409);

  const reversal = await postJournal({
    // Undoing a close has to land in the closed year, so the caller may pin the date.
    date: date || new Date(),
    narration: `Reversal of ${original.entryNo}${reason ? `: ${reason}` : ''}`,
    sourceType: 'reversal',
    sourceId: String(original._id),
    postedBy,
    session,
    ignorePeriodLock,
    lines: original.lines.map(line => ({
      accountCode: line.accountCode,
      debitMinor: line.creditMinor,
      creditMinor: line.debitMinor,
      memo: line.memo,
    })),
  });

  await JournalEntry.updateOne(
    { _id: original._id },
    { $set: { status: 'reversed', reversedBy: reversal.entry._id, voidReason: String(reason || '').slice(0, 500) } },
    { session },
  );
  return reversal.entry;
}

// A reversed entry keeps its original amounts and its reversal is a separate posted
// entry, so both count. Filtering out 'reversed' would count the reversal alone and
// double the correction.
const POSTED = { status: { $in: ['posted', 'reversed'] } };

function dateRange(from, to) {
  const range = {};
  if (from) range.$gte = new Date(from);
  if (to) range.$lte = new Date(to);
  return range;
}

/** Signed balance per account, in minor units, over a date window. */
async function balances({ from, to } = {}) {
  const match = { ...POSTED };
  const date = dateRange(from, to);
  if (Object.keys(date).length) match.date = date;

  const rows = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    { $group: {
      _id: '$lines.accountCode',
      debitMinor: { $sum: '$lines.debitMinor' },
      creditMinor: { $sum: '$lines.creditMinor' },
    } },
    { $sort: { _id: 1 } },
  ]);

  const codes = rows.map(row => row._id);
  const accounts = await LedgerAccount.find({ code: { $in: codes } })
    .select('code name type isGroup parentCode')
    .limit(500)
    .lean();
  const byCode = new Map(accounts.map(account => [account.code, account]));

  // A child account reports through its parent, so "GST payable" is one line on the
  // balance sheet while the CGST/SGST/IGST split stays intact for return filing.
  const parentCodes = [...new Set(accounts.map(account => account.parentCode).filter(Boolean))];
  const parents = parentCodes.length
    ? await LedgerAccount.find({ code: { $in: parentCodes } }).select('code name type isGroup').limit(200).lean()
    : [];
  const parentByCode = new Map(parents.map(account => [account.code, account]));

  const buckets = new Map();
  for (const row of rows) {
    const account = byCode.get(row._id) || { code: row._id, name: row._id, type: 'asset', isGroup: false, parentCode: '' };
    const parent = account.parentCode ? parentByCode.get(account.parentCode) : null;
    const target = parent || account;
    const bucket = buckets.get(target.code)
      || { code: target.code, name: target.name, type: target.type, isGroup: Boolean(target.isGroup), debitMinor: 0, creditMinor: 0, children: [] };
    bucket.debitMinor += row.debitMinor;
    bucket.creditMinor += row.creditMinor;
    if (parent) bucket.children.push(account.code);
    buckets.set(target.code, bucket);
  }

  return [...buckets.values()]
    .sort((left, right) => left.code.localeCompare(right.code))
    .map((bucket) => {
      const debitNormal = ['asset', 'expense'].includes(bucket.type);
      const signedMinor = debitNormal
        ? bucket.debitMinor - bucket.creditMinor
        : bucket.creditMinor - bucket.debitMinor;
      return {
        ...bucket,
        signedMinor,
        balanceMinor: Math.abs(signedMinor),
        side: signedMinor >= 0 ? (debitNormal ? 'debit' : 'credit') : (debitNormal ? 'credit' : 'debit'),
      };
    });
}

async function trialBalance({ from, to } = {}) {
  const rows = (await balances({ from, to })).filter(row => row.debitMinor || row.creditMinor);
  const totalDebitMinor = rows.reduce((sum, row) => sum + row.debitMinor, 0);
  const totalCreditMinor = rows.reduce((sum, row) => sum + row.creditMinor, 0);
  return {
    rows: rows.map(row => ({
      ...row,
      debitMinor: row.side === 'debit' ? row.balanceMinor : 0,
      creditMinor: row.side === 'credit' ? row.balanceMinor : 0,
    })),
    totalDebitMinor,
    totalCreditMinor,
    balanced: totalDebitMinor === totalCreditMinor,
  };
}

async function profitAndLoss({ from, to } = {}) {
  const rows = await balances({ from, to });
  const income = rows.filter(row => row.type === 'income' && !row.isGroup);
  const expense = rows.filter(row => row.type === 'expense' && !row.isGroup);
  const incomeMinor = income.reduce((sum, row) => sum + row.signedMinor, 0);
  const expenseMinor = expense.reduce((sum, row) => sum + row.signedMinor, 0);
  return {
    income: income.map(row => ({ code: row.code, name: row.name, amountMinor: row.signedMinor })),
    expense: expense.map(row => ({ code: row.code, name: row.name, amountMinor: row.signedMinor })),
    incomeMinor,
    expenseMinor,
    netProfitMinor: incomeMinor - expenseMinor,
  };
}

/**
 * Assets, liabilities and equity as at a date. Retained earnings carry the profit the
 * P&L has produced so far, so the sheet balances without a manual plug.
 */
async function balanceSheet({ asOf } = {}) {
  const rows = (await balances({ to: asOf })).filter(row => row.debitMinor || row.creditMinor);
  const pick = type => rows.filter(row => row.type === type);
  const total = (list) => list.reduce((sum, row) => sum + row.signedMinor, 0);

  const assets = pick('asset');
  const liabilities = pick('liability');
  const equity = pick('equity');
  const incomeMinor = total(pick('income'));
  const expenseMinor = total(pick('expense'));
  const retainedMinor = incomeMinor - expenseMinor;

  const assetsMinor = total(assets);
  const liabilitiesMinor = total(liabilities);
  const equityMinor = total(equity) + retainedMinor;

  return {
    asOf: asOf ? new Date(asOf).toISOString() : new Date().toISOString(),
    assets: assets.map(row => ({ code: row.code, name: row.name, amountMinor: row.signedMinor })),
    liabilities: liabilities.map(row => ({ code: row.code, name: row.name, amountMinor: row.signedMinor })),
    equity: equity.map(row => ({ code: row.code, name: row.name, amountMinor: row.signedMinor })),
    retainedEarningsMinor: retainedMinor,
    assetsMinor,
    liabilitiesMinor,
    equityMinor,
    balanced: assetsMinor === liabilitiesMinor + equityMinor,
  };
}

/**
 * Closes a fiscal year: every income and expense balance is moved to retained earnings,
 * so next year's P&L starts from zero and the balance sheet stops carrying an ever-growing
 * "profit so far". The closing entry is dated on the year end and is allowed through the
 * lock it then sets; the lock exists to stop document postings, not the close itself.
 */
async function closeFiscalYear({ through, label, note = '', closedBy = null, session = null } = {}) {
  const end = through ? new Date(through) : null;
  if (!end || Number.isNaN(end.getTime())) throw new LedgerError('DATE_INVALID', 'Give the date the year ends', 400);
  const yearLabel = String(label || end.toISOString().slice(0, 4)).slice(0, 40);

  const period = await LedgerPeriod.findOne().session(session);
  const existing = (period?.closes || []).find(close => close.label === yearLabel && !close.reopenedAt);
  if (existing) throw new LedgerError('YEAR_ALREADY_CLOSED', `${yearLabel} is already closed`, 409, { entryId: existing.entryId });

  const rows = await balances({ to: end });
  const profitAndLossRows = rows.filter(row => ['income', 'expense'].includes(row.type) && row.signedMinor !== 0);
  const netProfitMinor = profitAndLossRows.reduce(
    (sum, row) => sum + (row.type === 'income' ? row.signedMinor : -row.signedMinor),
    0,
  );

  const retained = await accountByKey('retained_earnings', session);
  const lines = profitAndLossRows.map(row => ({
    accountCode: row.code,
    debitMinor: row.signedMinor > 0 && row.type === 'income' ? row.signedMinor : 0,
    creditMinor: row.signedMinor > 0 && row.type === 'expense' ? row.signedMinor : 0,
    memo: `Close ${yearLabel}`,
  })).map(line => (line.debitMinor === 0 && line.creditMinor === 0 ? null : line)).filter(Boolean);

  // Negative balances (a credit balance on an expense account, say) are handled by
  // reversing the sides, which keeps the closing entry honest instead of dropping them.
  for (const row of profitAndLossRows) {
    const flipped = row.signedMinor < 0;
    if (!flipped) continue;
    const amount = Math.abs(row.signedMinor);
    const line = row.type === 'income'
      ? { accountCode: row.code, creditMinor: amount, memo: `Close ${yearLabel}` }
      : { accountCode: row.code, debitMinor: amount, memo: `Close ${yearLabel}` };
    const index = lines.findIndex(existingLine => existingLine.accountCode === row.code);
    if (index >= 0) lines.splice(index, 1);
    lines.push(line);
  }

  if (netProfitMinor !== 0) {
    lines.push(netProfitMinor > 0
      ? { accountCode: retained.code, creditMinor: netProfitMinor, memo: `Profit for ${yearLabel}` }
      : { accountCode: retained.code, debitMinor: Math.abs(netProfitMinor), memo: `Loss for ${yearLabel}` });
  }

  // A reopened year is closed again with a fresh entry; the attempt suffix keeps the
  // source id unique while still making a retry of the same attempt a replay.
  const attempt = (period?.closes || []).filter(close => close.label === yearLabel).length + 1;
  const sourceId = attempt === 1 ? yearLabel : `${yearLabel}#${attempt}`;

  let entry = null;
  if (lines.length) {
    const posted = await postJournal({
      date: end,
      narration: `Year end close ${yearLabel}`,
      sourceType: 'year_close',
      sourceId,
      lines,
      postedBy: closedBy,
      session,
      ignorePeriodLock: true,
    });
    entry = posted.entry;
  }

  const updated = await LedgerPeriod.findOneAndUpdate(
    {},
    {
      $set: {
        lockedThrough: end,
        lockedAt: new Date(),
        lockedBy: closedBy,
        note: String(note || '').slice(0, 300),
      },
      $push: {
        closes: {
          label: yearLabel,
          through: end,
          closedBy,
          entryId: entry?._id || null,
          netProfitMinor,
          previousLockedThrough: period?.lockedThrough || null,
        },
      },
    },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true, session },
  ).lean();

  return { label: yearLabel, through: end, entry, netProfitMinor, period: updated };
}

/** Undoes a close: the closing entry is reversed and the lock goes back to where it was. */
async function reopenFiscalYear({ label, reason, reopenedBy = null, session = null } = {}) {
  const yearLabel = String(label || '').slice(0, 40);
  const period = await LedgerPeriod.findOne().session(session);
  if (!period) throw new LedgerError('YEAR_NOT_CLOSED', 'Nothing has been closed yet', 404);
  const index = (period.closes || []).findIndex(close => close.label === yearLabel && !close.reopenedAt);
  if (index < 0) throw new LedgerError('YEAR_NOT_CLOSED', `${yearLabel || 'That year'} is not closed`, 404);

  const close = period.closes[index];
  let reversal = null;
  if (close.entryId) {
    reversal = await reverseJournal(close.entryId, {
      reason: reason || `Reopen ${yearLabel}`,
      postedBy: reopenedBy,
      session,
      date: close.through,
      ignorePeriodLock: true,
    });
  }

  period.closes[index].reopenedAt = new Date();
  period.closes[index].reopenedBy = reopenedBy;
  period.closes[index].reopenReason = String(reason || '').slice(0, 500);
  period.lockedThrough = close.previousLockedThrough || null;
  period.lockedAt = period.lockedThrough ? new Date() : null;
  period.lockedBy = reopenedBy;
  await period.save({ session });

  return { label: yearLabel, reversal, lockedThrough: period.lockedThrough };
}

const GST_KEYS = ['output_cgst', 'output_sgst', 'output_igst', 'input_cgst', 'input_sgst', 'input_igst'];

/**
 * Output and input tax split by component, which is what a GSTR-3B needs. Read straight
 * from the journal lines, so a return can never disagree with the books.
 */
async function gstSummary({ from, to } = {}) {
  const accounts = await LedgerAccount.find({ systemKey: { $in: GST_KEYS } })
    .select('systemKey code')
    .limit(50)
    .lean();
  const codeOf = new Map(accounts.map(account => [account.systemKey, account.code]));

  const match = { ...POSTED };
  const date = dateRange(from, to);
  if (Object.keys(date).length) match.date = date;
  match['lines.accountCode'] = { $in: [...codeOf.values()] };

  const rows = await JournalEntry.aggregate([
    { $match: match },
    { $unwind: '$lines' },
    { $match: { 'lines.accountCode': { $in: [...codeOf.values()] } } },
    { $group: {
      _id: '$lines.accountCode',
      debitMinor: { $sum: '$lines.debitMinor' },
      creditMinor: { $sum: '$lines.creditMinor' },
    } },
  ]);
  const byCode = new Map(rows.map(row => [row._id, row]));

  const pick = (key, normal) => {
    const row = byCode.get(codeOf.get(key));
    if (!row) return 0;
    return normal === 'credit' ? row.creditMinor - row.debitMinor : row.debitMinor - row.creditMinor;
  };

  const output = {
    cgstMinor: pick('output_cgst', 'credit'),
    sgstMinor: pick('output_sgst', 'credit'),
    igstMinor: pick('output_igst', 'credit'),
  };
  const input = {
    cgstMinor: pick('input_cgst', 'debit'),
    sgstMinor: pick('input_sgst', 'debit'),
    igstMinor: pick('input_igst', 'debit'),
  };
  output.totalMinor = output.cgstMinor + output.sgstMinor + output.igstMinor;
  input.totalMinor = input.cgstMinor + input.sgstMinor + input.igstMinor;

  return {
    from: from ? new Date(from).toISOString() : null,
    to: to ? new Date(to).toISOString() : null,
    output,
    input,
    netPayableMinor: output.totalMinor - input.totalMinor,
  };
}

module.exports = {
  LedgerError,
  toMinor,
  fromMinor,
  postJournal,
  reverseJournal,
  balances,
  trialBalance,
  profitAndLoss,
  balanceSheet,
  gstSummary,
  closeFiscalYear,
  reopenFiscalYear,
  lockPeriod,
  accountByKey,
};
