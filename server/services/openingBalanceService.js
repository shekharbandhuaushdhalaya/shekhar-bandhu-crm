const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const ledger = require('./ledgerService');
const { toMinor } = require('../utils/money');

/**
 * A firm that starts using the ledger mid-year already has a balance sheet: money in the
 * bank, stock on the shelf, customers who owe and vendors owed. Without a place to record
 * that, the first month's profit and loss looks right and the balance sheet looks empty.
 *
 * Opening balances are one journal dated at the start of the books, with the difference
 * parked on the opening balance equity account, so the entry balances by construction
 * instead of by a number someone typed to make it tie.
 */

class OpeningBalanceError extends Error {
  constructor(code, message, status = 422, details = null) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const OPENING_SOURCE_TYPE = 'opening';

/** Each replacement gets its own source id; a shared one would be treated as a replay. */
function openingSourceId(asOf, version = Date.now()) {
  return `opening-${new Date(asOf).toISOString().slice(0, 10)}-${version}`;
}

async function currentOpening() {
  return JournalEntry.findOne({ sourceType: OPENING_SOURCE_TYPE, status: 'posted' })
    .sort({ date: 1 })
    .lean();
}

/** The earliest posted journal that is not itself an opening entry: openings must precede it. */
async function firstActivityDate() {
  const entry = await JournalEntry.findOne({
    sourceType: { $ne: OPENING_SOURCE_TYPE },
    status: 'posted',
  }).sort({ date: 1 }).select('date').lean();
  return entry?.date || null;
}

/** Callers speak paise; the rupee aliases exist for scripted imports. */
function minorOrRupees(minor, rupees) {
  const fromMinor = Number(minor);
  if (Number.isFinite(fromMinor) && minor !== undefined && minor !== null) return Math.round(fromMinor);
  const fromRupees = Number(rupees || 0);
  return Number.isFinite(fromRupees) ? toMinor(fromRupees) : 0;
}

async function listOpeningLines() {
  const entry = await currentOpening();
  if (!entry) return { asOf: null, lines: [], totalDebitMinor: 0, totalCreditMinor: 0, entryId: null };
  return {
    asOf: entry.date,
    entryId: String(entry._id),
    lines: entry.lines.map(line => ({
      accountCode: line.accountCode,
      accountName: line.accountName,
      debitMinor: line.debitMinor,
      creditMinor: line.creditMinor,
      memo: line.memo || '',
    })),
    totalDebitMinor: entry.lines.reduce((sum, line) => sum + line.debitMinor, 0),
    totalCreditMinor: entry.lines.reduce((sum, line) => sum + line.creditMinor, 0),
  };
}

/**
 * Records the balance sheet as it stood when the books opened.
 *
 * `lines` carries only the accounts with a balance; the equity account absorbs the
 * difference, so an opening that does not tie is still a balanced journal and the
 * unexplained part is visible as opening balance equity rather than hidden.
 */
async function setOpeningBalances({ asOf, lines = [], postedBy = null, replace = false, session = null } = {}) {
  const date = asOf ? new Date(asOf) : null;
  if (!date || Number.isNaN(date.getTime())) {
    throw new OpeningBalanceError('OPENING_DATE_REQUIRED', 'An opening date is required');
  }

  const cleaned = lines
    .map(line => ({
      accountCode: String(line.accountCode || '').trim(),
      debitMinor: minorOrRupees(line.debitMinor, line.debit),
      creditMinor: minorOrRupees(line.creditMinor, line.credit),
      memo: String(line.memo || '').slice(0, 200),
    }))
    .filter(line => line.accountCode && (line.debitMinor > 0 || line.creditMinor > 0));

  if (!cleaned.length) {
    throw new OpeningBalanceError('OPENING_EMPTY', 'An opening balance needs at least one account');
  }
  const doubled = cleaned.filter(line => line.debitMinor > 0 && line.creditMinor > 0);
  if (doubled.length) {
    throw new OpeningBalanceError(
      'OPENING_LINE_ONE_SIDE',
      `An account carries a debit or a credit, not both: ${doubled.map(line => line.accountCode).join(', ')}`,
    );
  }

  const accounts = await LedgerAccount.find({ code: { $in: cleaned.map(line => line.accountCode) } })
    .select('code name isGroup')
    .limit(500)
    .session(session)
    .lean();
  const known = new Map(accounts.map(account => [account.code, account]));
  const unknown = cleaned.filter(line => !known.has(line.accountCode)).map(line => line.accountCode);
  if (unknown.length) {
    throw new OpeningBalanceError('ACCOUNT_UNKNOWN', `Unknown ledger account(s): ${[...new Set(unknown)].join(', ')}`);
  }
  const groups = cleaned.filter(line => known.get(line.accountCode).isGroup).map(line => line.accountCode);
  if (groups.length) {
    throw new OpeningBalanceError('ACCOUNT_GROUP', `A group account cannot hold a balance: ${groups.join(', ')}`);
  }

  const firstActivity = await firstActivityDate();
  if (firstActivity && date > firstActivity) {
    throw new OpeningBalanceError(
      'OPENING_AFTER_ACTIVITY',
      `Opening balances must be dated on or before the first posting (${firstActivity.toISOString().slice(0, 10)})`,
      409,
      { firstActivity: firstActivity.toISOString() },
    );
  }

  const existing = await currentOpening();
  if (existing && !replace) {
    throw new OpeningBalanceError(
      'OPENING_EXISTS',
      'Opening balances are already recorded. Replace them deliberately.',
      409,
      { asOf: existing.date },
    );
  }

  const equity = await LedgerAccount.findOne({ systemKey: 'opening_balance_equity' })
    .select('code')
    .session(session)
    .lean();
  if (!equity) {
    throw new OpeningBalanceError('CHART_INCOMPLETE', 'The chart of accounts is missing the opening balance equity account', 409);
  }

  const debitMinor = cleaned.reduce((sum, line) => sum + line.debitMinor, 0);
  const creditMinor = cleaned.reduce((sum, line) => sum + line.creditMinor, 0);
  const gap = debitMinor - creditMinor;
  const balanced = gap === 0
    ? cleaned
    : [...cleaned, {
      accountCode: equity.code,
      debitMinor: gap < 0 ? -gap : 0,
      creditMinor: gap > 0 ? gap : 0,
      memo: 'Opening difference',
    }];

  if (existing) {
    // Dated at the opening itself, so the replaced entry and its reversal cancel in the
    // same period instead of leaving a phantom pair in the current month.
    await ledger.reverseJournal(existing._id, {
      reason: 'Opening balances replaced',
      postedBy,
      session,
      date: existing.date,
    });
  }

  const { entry } = await ledger.postJournal({
    date,
    narration: `Opening balances as at ${date.toISOString().slice(0, 10)}`,
    sourceType: OPENING_SOURCE_TYPE,
    sourceId: openingSourceId(date),
    lines: balanced,
    postedBy,
    session,
  });

  return { entry, equityMinor: gap, balanced: gap === 0 };
}

module.exports = { OpeningBalanceError, listOpeningLines, setOpeningBalances, OPENING_SOURCE_TYPE };
