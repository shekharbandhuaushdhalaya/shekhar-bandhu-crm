import type { Payment } from './commercial';

/** One credit or debit note line in the GSTR-1 tables. */
export interface GstNoteLine {
  noteNo?: string;
  date?: string;
  partyName?: string;
  invoiceNo?: string;
  reason?: string;
  baseAmount: number;
  baseAmountMissing: boolean;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
}

export interface GstNoteTable {
  count: number;
  baseAmount: number;
  unquantifiedBaseAmountCount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  items: GstNoteLine[];
}

export interface GstB2bRow {
  invoiceNo: string;
  date: string;
  customerName?: string;
  gstin?: string;
  taxableValue: number;
  taxableValueMissing: boolean;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

/** `GET /gst/gstr1` — a preparation summary, not a filing-ready return. */
export interface Gstr1Summary {
  month: number;
  year: number;
  totalInvoices: number;
  unquantifiedInvoiceBaseAmountCount: number;
  totalTaxableValue: number;
  totalCGST: number;
  totalSGST: number;
  totalIGST: number;
  totalGST: number;
  grossTaxableValue: number;
  grossGST: number;
  table9B_CreditNotes: GstNoteTable;
  table9B_DebitNotes: GstNoteTable;
  b2b: GstB2bRow[];
  b2c: {
    count: number;
    totalTaxableValue: number;
    unquantifiedBaseAmountCount: number;
    totalGST: number;
  };
}

export interface Gstr3bOutward {
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  invoiceCount: number;
  creditNotesCount: number;
  creditNoteDeduction: number;
  debitNotesCount: number;
  debitNoteAddition: number;
  unquantifiedCreditDebitNoteBaseAmountCount: number;
  unquantifiedInvoiceBaseAmountCount: number;
}

export interface Gstr3bInward {
  taxableValue: number;
  itcCGST: number;
  itcSGST: number;
  itcIGST: number;
  totalITC: number;
  totalRecordedPurchaseTax: number;
  /** Recorded purchase tax is never treated as verified eligible input tax credit. */
  itcEligibilityVerified: boolean;
  invoiceCount: number;
  unquantifiedCreditDebitNoteBaseAmountCount: number;
  unquantifiedInvoiceBaseAmountCount: number;
}

/** `GET /gst/gstr3b` — `netGSTPayable` is indicative, never a payment instruction. */
export interface Gstr3bSummary {
  month: number;
  year: number;
  outwardSupplies: Gstr3bOutward;
  inwardSupplies: Gstr3bInward;
  netGSTPayable: number;
  indicativeTaxDifference: number;
  taxPayableVerified: boolean;
  limitations: string[];
}

export interface GstFilingDocument {
  name: string;
  url: string;
  uploadedAt?: string;
}

/** A recorded filing assertion; the GST portal is never queried. */
export interface GstFilingRecord {
  _id?: string;
  period: string;
  returnType: 'gstr1' | 'gstr3b';
  arn: string;
  filedDate?: string;
  filedBy: string;
  filedByUserId?: string;
  snapshot?: unknown;
  supportingDocuments: GstFilingDocument[];
}

export interface GstFilingStatus {
  /** Retained for compatibility; `evidenceRecorded` is the authoritative state. */
  filed: boolean;
  evidenceRecorded: boolean;
  portalVerified: boolean;
  filing?: GstFilingRecord;
}

export interface BankStatementReviewRow {
  bankStatementId: string;
  transactionDate: string;
  description: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number;
  status: 'unmatched' | 'matched' | 'flagged';
  reviewStatus: 'pending' | 'verified_posted' | 'exception';
  reviewDecision: string;
  reviewNotes: string;
  matchedPaymentId: string | null;
  reviewedAt: string | null;
  reviewedByName: string;
}

export interface BankMatchSuggestion {
  bankStatementId: string;
  bankDate: string;
  bankDescription: string;
  bankAmount: number;
  paymentId: string;
  paymentReference: string;
  paymentDate: string | null;
  partyName: string;
  matchBasis: string;
  status: string;
}

export interface UnreconciledBankLine {
  bankStatementId: string;
  bankDate: string;
  bankDescription: string;
  bankAmount: number;
  status: string;
  reason: string;
  candidateCount: number;
}

/**
 * `GET /bank-reconciliations` — suggestions only. A partial scan sets
 * `complete: false` and a warning, and must not be read as a full reconciliation.
 */
export interface BankReconciliationReview {
  reconciliationMode: string;
  reviewRequired: boolean;
  totalStatementEntries: number;
  pendingReviewCount: number;
  exceptionCount: number;
  verifiedPostedCount: number;
  reviewQueue: BankStatementReviewRow[];
  complete: boolean;
  warning: string | null;
  scanLimit: number;
  totalBankLinesAnalyzed: number;
  ledgerPaymentsAnalyzed: number;
  hasMoreBankLines: boolean;
  hasMorePendingReview: boolean;
  hasMoreExceptions: boolean;
  hasMoreLedgerPayments: boolean;
  matchedCount: number;
  unreconciledCount: number;
  matches: BankMatchSuggestion[];
  unreconciledBankLines: UnreconciledBankLine[];
}

export interface PaymentAllocationResult {
  message: string;
  payment: Payment;
}

/** One posted movement on a party ledger. `sourceType` says which document to open. */
export interface PartyLedgerEntry {
  id: string;
  date: string;
  documentType: string;
  documentNo: string;
  sourceType: 'invoice' | 'payment' | 'credit-note' | 'debit-note' | '';
  linkedInvoiceNo?: string;
  debit: number;
  credit: number;
  balance: number;
}

/** `GET /payments/ledger/:partyType/:partyId`. Cash movements are omitted unless the
 *  caller may access cash, so the balances depend on who is asking. */
export interface PartyLedger {
  party: { id: string; name: string };
  partyType: 'Customer' | 'Vendor';
  partyId: string;
  openingBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  entries: PartyLedgerEntry[];
}

/** One frozen invoice line inside a payment run. Snapshot at build time, not a live view. */
export interface PaymentRunLine {
  invoiceId: string;
  invoiceNo: string;
  vendorId?: string | null;
  vendorName: string;
  invoiceDate?: string | null;
  dueDate?: string | null;
  amount: number;
  overdueDays: number;
}

export type PaymentRunStatus = 'draft' | 'approved' | 'posted' | 'cancelled';

export interface PaymentRunTotals {
  /** Gross: what the invoices came to. */
  amount: number;
  invoices: number;
  vendors: number;
  /** Withheld when the run posted; the cash that left the bank is `amount - tds`. */
  tds?: number;
  /** Advice only: `amount - tds`. */
  net?: number;
}

/** What a run withholds per vendor: a plan before it posts, the payments after. */
export interface PaymentRunWithholdingRow {
  vendorId?: string | null;
  vendorName: string;
  gross: number;
  tds: number;
  net: number;
  section: string;
  rate: number;
  pan: string;
  reason: string;
}

export interface PaymentRunWithholding {
  enabled: boolean;
  total: number;
  rows: PaymentRunWithholdingRow[];
}

export interface PaymentRun {
  _id: string;
  runNo: string;
  asOfDate: string;
  dueOnOrBefore: string;
  mode: 'regular' | 'cash';
  status: PaymentRunStatus;
  lines: PaymentRunLine[];
  totals: PaymentRunTotals;
  notes?: string;
  createdByName?: string;
  createdByUserId?: string | null;
  approvedByName?: string;
  approvedByUserId?: string | null;
  approvedAt?: string | null;
  postedByName?: string;
  postedByUserId?: string | null;
  postedAt?: string | null;
  paymentIds?: string[];
  cancelledReason?: string;
  cancelledByName?: string;
  createdAt?: string;
  /** Present on the detail response and the post response. */
  tds?: PaymentRunWithholding;
  /** Present only on the build response: invoices left out because another run holds them. */
  skippedClaimed?: number;
}

/** The list endpoint projects a subset; `lines` and the audit names are not there. */
export type PaymentRunSummaryRow = Omit<PaymentRun, 'lines' | 'paymentIds'> & { lines?: PaymentRunLine[] };

export interface PaymentRunAdviceLine {
  invoiceNo: string;
  invoiceDate?: string | null;
  dueDate?: string | null;
  amount: number;
  overdueDays: number;
}

export interface PaymentRunAdviceVendor {
  vendorId?: string | null;
  vendorName: string;
  amount: number;
  tds?: number;
  net?: number;
  tdsSection?: string;
  lines: PaymentRunAdviceLine[];
}

export interface PaymentRunAdvice {
  runNo: string;
  status: PaymentRunStatus;
  asOfDate: string;
  dueOnOrBefore: string;
  mode: 'regular' | 'cash';
  totals: PaymentRunTotals;
  approvedByName: string;
  approvedAt?: string | null;
  vendors: PaymentRunAdviceVendor[];
}

export interface VendorTdsRow {
  vendorId: string;
  vendorName: string;
  pan: string;
  hasPan: boolean;
  section: string;
  sectionKey: string;
  label: string;
  deducteeType: 'company' | 'non_company';
  rate: number;
  paid: number;
  purchased: number;
  taxableAmount: number;
  deduction: number;
  /** Already deducted this year, from the payments that posted. */
  withheld: number;
  /** `deduction - withheld`: what the next payment still has to catch up on. */
  outstanding: number;
  applicable: boolean;
  reason: string;
}

export interface VendorTdsSummary {
  financialYear: string;
  from: string;
  to: string;
  asOf: string;
  enabled: boolean;
  buyerTurnover: number | null;
  /** False until posting withholds: every figure is what a run would deduct. */
  withheld: boolean;
  rows: VendorTdsRow[];
  totals: { vendors: number; taxableAmount: number; deduction: number };
}
