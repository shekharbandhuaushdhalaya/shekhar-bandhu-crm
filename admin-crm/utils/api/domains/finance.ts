import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type {
  AgeingBucket,
  AgeingSort,
  ReceivableAgeingResponse,
  BankReconciliationReview,
  BankStatementReviewRow,
  GstFilingQueueRow,
  GstFilingStatus,
  Gstr1Summary,
  Gstr3bSummary,
  Payment,
  PaymentAllocationResult,
  PaymentOrderResponse,
  PaymentRun,
  PaymentRunAdvice,
  PaymentRunSummaryRow,
  PaymentVerifyResponse,
  VendorTdsSummary,
} from '../types';


// --- GST Returns ---
export async function getGstReturn(this: ApiClient, view: 'gstr1', month: number, year: number): Promise<Gstr1Summary>;
export async function getGstReturn(this: ApiClient, view: 'gstr3b', month: number, year: number): Promise<Gstr3bSummary>;
export async function getGstReturn(this: ApiClient, view: 'gstr1' | 'gstr3b', month: number, year: number): Promise<Gstr1Summary | Gstr3bSummary> {
  const res = await this.request(`${API_BASE}/gst/${view}?month=${month}&year=${year}`);
  return res.json();
}


// --- Payments ---
export async function getPayments(this: ApiClient, partyId?: string, mode?: string, partyType?: string, type?: string, search?: string): Promise<Payment[]>;
export async function getPayments(this: ApiClient, partyId: string | undefined, mode: string | undefined, partyType: string | undefined, type: string | undefined, search: string | undefined, page: number, limit: number): Promise<{ items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }>;
export async function getPayments(this: ApiClient, partyId?: string, mode?: string, partyType?: string, type?: string, search?: string, page?: number, limit?: number): Promise<Payment[] | { items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }> {
  const params = new URLSearchParams();
  if (partyId) params.set('partyId', partyId);
  if (mode) params.set('mode', mode);
  if (partyType) params.set('partyType', partyType);
  if (type) params.set('type', type);
  if (search) params.set('search', search);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/payments${query}`);
  const payload = await res.json();
  if (page === undefined || !Array.isArray(payload)) return payload;
  const summary = payload.reduce((totals: { receive: number; make: number }, payment: { type?: string; amount?: number | string }) => {
    if (payment.type === 'receive') totals.receive += Number(payment.amount || 0);
    if (payment.type === 'make') totals.make += Number(payment.amount || 0);
    return totals;
  }, { receive: 0, make: 0 });
  return { ...normalizePaginatedArray<Payment>(payload, page, limit || 50), summary };
}

/** Pages a party's payments until the statement is complete, or the cap is reached. */
export const PARTY_PAYMENT_PAGE_SIZE = 100;
export const PARTY_PAYMENT_MAX_PAGES = 10;

export async function getPartyPayments(
  this: ApiClient,
  partyId: string,
  partyType: 'Customer' | 'Vendor',
): Promise<{ items: Payment[]; total: number; truncated: boolean }> {
  const first = await this.getPayments(partyId, 'all', partyType, undefined, undefined, 1, PARTY_PAYMENT_PAGE_SIZE);
  const items = [...first.items];
  const lastPage = Math.min(first.totalPages, PARTY_PAYMENT_MAX_PAGES);
  for (let page = 2; page <= lastPage; page += 1) {
    const next = await this.getPayments(partyId, 'all', partyType, undefined, undefined, page, PARTY_PAYMENT_PAGE_SIZE);
    items.push(...next.items);
  }
  return { items, total: first.total, truncated: first.totalPages > PARTY_PAYMENT_MAX_PAGES };
}

// --- Payment runs ---
export async function getPaymentRuns(this: ApiClient, status?: string): Promise<PaymentRunSummaryRow[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await this.request(`${API_BASE}/payment-runs${query}`);
  const payload = await res.json();
  return payload?.runs || [];
}

export async function getPaymentRun(this: ApiClient, id: string): Promise<PaymentRun> {
  const res = await this.request(`${API_BASE}/payment-runs/${encodeURIComponent(id)}`);
  return res.json();
}

export async function buildPaymentRun(
  this: ApiClient,
  data: { dueOnOrBefore: string; asOfDate?: string; mode?: 'regular' | 'cash'; vendorIds?: string[]; notes?: string },
): Promise<{ run: PaymentRun; skippedClaimed: number }> {
  const res = await this.request(`${API_BASE}/payment-runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey('payment-run') },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function approvePaymentRun(this: ApiClient, id: string): Promise<PaymentRun> {
  const res = await this.request(`${API_BASE}/payment-runs/${encodeURIComponent(id)}/approve`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`payment-run-approve-${id}`) },
  });
  return res.json();
}

export async function postPaymentRun(this: ApiClient, id: string): Promise<PaymentRun> {
  const res = await this.request(`${API_BASE}/payment-runs/${encodeURIComponent(id)}/post`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`payment-run-post-${id}`) },
  });
  return res.json();
}

export async function cancelPaymentRun(this: ApiClient, id: string, reason?: string): Promise<PaymentRun> {
  const res = await this.request(`${API_BASE}/payment-runs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey(`payment-run-cancel-${id}`) },
    body: JSON.stringify({ reason: reason || '' }),
  });
  return res.json();
}

export async function getPaymentRunAdvice(this: ApiClient, id: string): Promise<PaymentRunAdvice> {
  const res = await this.request(`${API_BASE}/payment-runs/${encodeURIComponent(id)}/advice`);
  return res.json();
}

/** Vendor-wise TDS for a financial year, read from payments and purchases. */
export async function getVendorTds(this: ApiClient, params?: { financialYear?: string }): Promise<VendorTdsSummary> {
  const query = params?.financialYear ? `?financialYear=${encodeURIComponent(params.financialYear)}` : '';
  const res = await this.request(`${API_BASE}/finance/vendor-tds${query}`);
  return res.json();
}

export async function getBankReconciliationReview(this: ApiClient): Promise<BankReconciliationReview> {
  const res = await this.request(`${API_BASE}/bank-reconciliations`);
  return res.json();
}

export async function verifyBankStatementLine(this: ApiClient, statementId: string, paymentId: string, reviewNotes: string): Promise<BankStatementReviewRow> {
  const res = await this.request(`${API_BASE}/bank-reconciliations/${encodeURIComponent(statementId)}/match`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey('bank-statement-review') },
    body: JSON.stringify({ paymentId, reviewNotes }),
  });
  return res.json();
}

export async function markBankStatementException(this: ApiClient, statementId: string, reviewNotes: string): Promise<BankStatementReviewRow> {
  const res = await this.request(`${API_BASE}/bank-reconciliations/${encodeURIComponent(statementId)}/review`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey('bank-statement-exception') },
    body: JSON.stringify({ decision: 'not_posted', reviewNotes }),
  });
  return res.json();
}

export async function getPaymentSummary(this: ApiClient, startDate: string, endDate: string): Promise<{ received: number; made: number }> {
  const params = new URLSearchParams({ startDate, endDate });
  const res = await this.request(`${API_BASE}/payments/summary?${params.toString()}`);
  return res.json();
}

export async function createPayment(this: ApiClient, data: Partial<Payment>, idempotencyKey?: string): Promise<Payment> {
  const res = await this.request(`${API_BASE}/payments`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('payment') }, body: JSON.stringify(data) });
  return res.json();
}

export async function deletePayment(this: ApiClient, id: string, reason = ''): Promise<boolean> {
  const res = await this.request(`${API_BASE}/payments/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': `payment-reversal-${id}` }, body: JSON.stringify({ reason }) });
  return res.ok;
}

export async function createPaymentOrder(this: ApiClient, invoiceId: string): Promise<PaymentOrderResponse> {
  const res = await this.request(`${API_BASE}/payments/gateway/create-order`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`gateway-create-order-${invoiceId}`) }, body: JSON.stringify({ invoiceId })
  });
  return res.json();
}

export async function verifyPayment(this: ApiClient, data: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string; invoiceId: string }): Promise<PaymentVerifyResponse> {
  const res = await this.request(`${API_BASE}/payments/gateway/verify`, {
    method: 'POST', headers: { 'Idempotency-Key': `gateway-verify-${data.razorpay_payment_id}` }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function getReceivableAgeing(this: ApiClient, page?: number, limit?: number, from?: string, to?: string, bucket?: AgeingBucket, sort?: AgeingSort): Promise<ReceivableAgeingResponse> {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (bucket) params.set('bucket', bucket);
  if (sort) params.set('sort', sort);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/payments/ageing${query}`);
  return res.json();
}

export async function allocatePayment(this: ApiClient, paymentId: string, allocations: Array<{ invoiceId: string, amount: number }>, idempotencyKey?: string): Promise<PaymentAllocationResult> {
  const res = await this.request(`${API_BASE}/payments/allocate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey || createMutationKey(`payment-allocation-${paymentId}`) },
    body: JSON.stringify({ paymentId, allocations })
  });
  return res.json();
}

export async function getGstFilingStatus(this: ApiClient, period: string, returnType: 'gstr1' | 'gstr3b'): Promise<GstFilingStatus> {
  const res = await this.request(`${API_BASE}/gst/filing-status?period=${period}&returnType=${returnType}`);
  return res.json();
}

export async function getGstFilingQueue(this: ApiClient, months?: number): Promise<{ months: number; periods: string[]; rows: GstFilingQueueRow[] }> {
  const query = months ? `?months=${months}` : '';
  const res = await this.request(`${API_BASE}/gst/filing-queue${query}`);
  return res.json();
}

export async function recordGstFiling(this: ApiClient, payload: { period: string, returnType: 'gstr1' | 'gstr3b', arn: string, url?: string, name?: string }): Promise<GstFilingStatus> {
  const res = await this.request(`${API_BASE}/gst/filing-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': createMutationKey('gst-filing-record') },
    body: JSON.stringify(payload)
  });
  return res.json();
}

// --- General expenses (office running costs) ---
export type GeneralExpenseCategory =
  | 'rent' | 'utilities' | 'office_supplies' | 'logistics'
  | 'salaries' | 'maintenance' | 'marketing' | 'other';

export type GeneralExpensePaymentMode = 'cash' | 'bank_transfer' | 'upi' | 'cheque';

export type GeneralExpense = {
  _id: string;
  expenseNo: string;
  category: GeneralExpenseCategory;
  title: string;
  amount: number;
  date: string;
  vendorName: string;
  paymentMode: GeneralExpensePaymentMode;
  receiptUrl: string;
  notes: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
};

export type GeneralExpenseList = {
  expenses: GeneralExpense[];
  totalAmount: number;
  categorySummary: Partial<Record<GeneralExpenseCategory, number>>;
};

export type GeneralExpenseInput = {
  title: string;
  category: GeneralExpenseCategory;
  amount: number;
  date?: string;
  vendorName?: string;
  paymentMode: GeneralExpensePaymentMode;
  receiptUrl?: string;
  notes?: string;
};

export async function getGeneralExpenses(
  this: ApiClient,
  filters: { category?: GeneralExpenseCategory | 'all'; search?: string; dateFrom?: string; dateTo?: string } = {},
): Promise<GeneralExpenseList> {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.search) params.set('search', filters.search);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/general-expenses${query}`);
  return res.json();
}

/** Records the expense and posts it to the ledger in one transaction on the server. */
export async function createGeneralExpense(this: ApiClient, input: GeneralExpenseInput, idempotencyKey?: string): Promise<GeneralExpense> {
  const res = await this.request(`${API_BASE}/general-expenses`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('general-expense-create') },
    body: JSON.stringify(input),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getGstReturn(view: 'gstr1', month: number, year: number): Promise<Gstr1Summary>;
    getGstReturn(view: 'gstr3b', month: number, year: number): Promise<Gstr3bSummary>;
    getPayments(partyId?: string, mode?: string, partyType?: string, type?: string, search?: string): Promise<Payment[]>;
    getPayments(partyId: string | undefined, mode: string | undefined, partyType: string | undefined, type: string | undefined, search: string | undefined, page: number, limit: number): Promise<{ items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }>;
    getPayments(partyId?: string, mode?: string, partyType?: string, type?: string, search?: string, page?: number, limit?: number): Promise<Payment[] | { items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }>;
    getPartyPayments(partyId: string, partyType: 'Customer' | 'Vendor'): Promise<{ items: Payment[]; total: number; truncated: boolean }>;
    getPaymentRuns(status?: string): Promise<PaymentRunSummaryRow[]>;
    getPaymentRun(id: string): Promise<PaymentRun>;
    buildPaymentRun(data: { dueOnOrBefore: string; asOfDate?: string; mode?: 'regular' | 'cash'; vendorIds?: string[]; notes?: string }): Promise<{ run: PaymentRun; skippedClaimed: number }>;
    approvePaymentRun(id: string): Promise<PaymentRun>;
    postPaymentRun(id: string): Promise<PaymentRun>;
    cancelPaymentRun(id: string, reason?: string): Promise<PaymentRun>;
    getPaymentRunAdvice(id: string): Promise<PaymentRunAdvice>;
    getVendorTds(params?: { financialYear?: string }): Promise<VendorTdsSummary>;
    getBankReconciliationReview(): Promise<BankReconciliationReview>;
    verifyBankStatementLine(statementId: string, paymentId: string, reviewNotes: string): Promise<BankStatementReviewRow>;
    markBankStatementException(statementId: string, reviewNotes: string): Promise<BankStatementReviewRow>;
    getPaymentSummary(startDate: string, endDate: string): Promise<{ received: number; made: number }>;
    createPayment(data: Partial<Payment>, idempotencyKey?: string): Promise<Payment>;
    deletePayment(id: string, reason?: string): Promise<boolean>;
    createPaymentOrder(invoiceId: string): Promise<PaymentOrderResponse>;
    verifyPayment(data: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string; invoiceId: string }): Promise<PaymentVerifyResponse>;
    getReceivableAgeing(page?: number, limit?: number, from?: string, to?: string, bucket?: AgeingBucket, sort?: AgeingSort): Promise<ReceivableAgeingResponse>;
    allocatePayment(paymentId: string, allocations: Array<{ invoiceId: string, amount: number }>, idempotencyKey?: string): Promise<PaymentAllocationResult>;
    getGstFilingStatus(period: string, returnType: 'gstr1' | 'gstr3b'): Promise<GstFilingStatus>;
    getGstFilingQueue(months?: number): Promise<{ months: number; periods: string[]; rows: GstFilingQueueRow[] }>;
    recordGstFiling(payload: { period: string, returnType: 'gstr1' | 'gstr3b', arn: string, url?: string, name?: string }): Promise<GstFilingStatus>;
    getGeneralExpenses(filters?: { category?: GeneralExpenseCategory | 'all'; search?: string; dateFrom?: string; dateTo?: string }): Promise<GeneralExpenseList>;
    createGeneralExpense(input: GeneralExpenseInput, idempotencyKey?: string): Promise<GeneralExpense>;
  }
}

export const financeMethods = {
  getGeneralExpenses,
  createGeneralExpense,
  getGstReturn,
  getGstFilingQueue,
  getPayments,
  getPartyPayments,
  getPaymentRuns,
  getPaymentRun,
  buildPaymentRun,
  approvePaymentRun,
  postPaymentRun,
  cancelPaymentRun,
  getPaymentRunAdvice,
  getVendorTds,
  getBankReconciliationReview,
  verifyBankStatementLine,
  markBankStatementException,
  getPaymentSummary,
  createPayment,
  deletePayment,
  createPaymentOrder,
  verifyPayment,
  getReceivableAgeing,
  allocatePayment,
  getGstFilingStatus,
  recordGstFiling,
};
