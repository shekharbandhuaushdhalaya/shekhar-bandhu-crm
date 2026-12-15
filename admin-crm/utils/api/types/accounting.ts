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
