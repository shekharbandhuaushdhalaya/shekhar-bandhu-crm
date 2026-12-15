/**
 * The books are kept in integer paise end to end, so every field named *Minor is
 * paise, not rupees. The screens cross back with `fromMinor` before printing.
 */
export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export type LedgerAccount = {
  _id: string;
  code: string;
  name: string;
  type: LedgerAccountType;
  systemKey?: string;
  isGroup: boolean;
  isActive: boolean;
  description?: string;
};

export type LedgerBalanceRow = {
  code: string;
  name: string;
  type: LedgerAccountType;
  isGroup: boolean;
  debitMinor: number;
  creditMinor: number;
  signedMinor: number;
  balanceMinor: number;
  side: 'debit' | 'credit';
  children?: string[];
};

export type TrialBalance = {
  rows: LedgerBalanceRow[];
  totalDebitMinor: number;
  totalCreditMinor: number;
  balanced: boolean;
};

export type StatementLine = { code: string; name: string; amountMinor: number };

export type ProfitAndLoss = {
  income: StatementLine[];
  expense: StatementLine[];
  incomeMinor: number;
  expenseMinor: number;
  netProfitMinor: number;
};

export type BalanceSheet = {
  asOf: string;
  assets: StatementLine[];
  liabilities: StatementLine[];
  equity: StatementLine[];
  retainedEarningsMinor: number;
  assetsMinor: number;
  liabilitiesMinor: number;
  equityMinor: number;
  balanced: boolean;
};

export type JournalLine = {
  accountCode: string;
  accountName?: string;
  debitMinor: number;
  creditMinor: number;
  memo?: string;
};

export type JournalEntry = {
  _id: string;
  entryNo: string;
  date: string;
  narration: string;
  sourceType: string;
  sourceId: string;
  lines: JournalLine[];
  totalMinor: number;
  status: 'posted' | 'reversed';
  postedAt?: string;
  reversedBy?: string;
  voidReason?: string;
};

export type GstLedgerSide = { cgstMinor: number; sgstMinor: number; igstMinor: number; totalMinor: number };

export type GstLedgerSummary = {
  from: string | null;
  to: string | null;
  output: GstLedgerSide;
  input: GstLedgerSide;
  netPayableMinor: number;
};

export type LedgerClose = {
  label: string;
  through: string;
  closedAt: string;
  netProfitMinor: number;
  reopenedAt: string | null;
};

export type LedgerPeriod = {
  lockedThrough: string | null;
  lockedAt: string | null;
  note: string;
  closes: LedgerClose[];
};

export type JournalEntryQuery = {
  from?: string;
  to?: string;
  sourceType?: string;
  accountCode?: string;
  limit?: number;
};

export type JournalDraft = {
  date: string;
  narration: string;
  reference?: string;
  lines: { accountCode: string; debitMinor: number; creditMinor: number; memo?: string }[];
};

/** One measure, read twice: from the posted journals and from the documents behind them. */
export type ReconciliationMeasure = {
  label: string;
  ledgerMinor: number;
  documentMinor: number;
  deltaMinor: number;
  reconciled: boolean;
  documentCount: number;
  /** True where the document type has no posting rule yet, so a delta is expected, not a fault. */
  postingGap: boolean;
};

export type UnpostedDocument = {
  id: string;
  documentType: string;
  documentNo: string;
  date: string;
  partyName: string;
  amountMinor: number;
  expectedSourceType: string;
};

export type Reconciliation = {
  from: string | null;
  to: string | null;
  sales: ReconciliationMeasure;
  purchases: ReconciliationMeasure;
  outputTax: ReconciliationMeasure;
  inputTax: ReconciliationMeasure;
  expenses: ReconciliationMeasure;
  unposted: { total: number; documents: UnpostedDocument[]; truncated: boolean };
  generatedAt: string;
  notes: string[];
};

/** The balance sheet a firm brings with it when the books open. */
export type OpeningBalanceLine = {
  accountCode: string;
  accountName: string;
  debitMinor: number;
  creditMinor: number;
  memo?: string;
};

export type OpeningBalances = {
  asOf: string | null;
  entryId: string | null;
  lines: OpeningBalanceLine[];
  totalDebitMinor: number;
  totalCreditMinor: number;
};

export type OpeningBalanceDraftLine = {
  accountCode: string;
  debitMinor?: number;
  creditMinor?: number;
  memo?: string;
};

export type OpeningBalanceResult = {
  entry: JournalEntry;
  /** Debit less credit of the lines as entered; anything other than zero sits on opening equity. */
  equityMinor: number;
  balanced: boolean;
};
