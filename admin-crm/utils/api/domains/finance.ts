import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type {
  AgeingBucket,
  BankReconciliationReview,
  BankStatementReviewRow,
  GstFilingQueueRow,
  GstFilingStatus,
  Gstr1Summary,
  Gstr3bSummary,
  Payment,
  PaymentAllocationResult,
  PaymentOrderResponse,
  PaymentVerifyResponse,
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
  const summary = payload.reduce((totals: { receive: number; make: number }, payment: any) => {
    if (payment.type === 'receive') totals.receive += Number(payment.amount || 0);
    if (payment.type === 'make') totals.make += Number(payment.amount || 0);
    return totals;
  }, { receive: 0, make: 0 });
  return { ...normalizePaginatedArray(payload, page, limit || 50), summary };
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

export async function getReceivableAgeing(this: ApiClient, page?: number, limit?: number, from?: string, to?: string, bucket?: AgeingBucket): Promise<{ summary: { notDue?: number; b0_30: number; b31_60: number; b61_90: number; b90_plus: number; totalOutstanding?: number }; customers: any[]; total?: number; page?: number; limit?: number; totalPages?: number; bucket?: AgeingBucket }> {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (bucket) params.set('bucket', bucket);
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

declare module '../client' {
  interface ApiClient {
    getGstReturn(view: 'gstr1', month: number, year: number): Promise<Gstr1Summary>;
    getGstReturn(view: 'gstr3b', month: number, year: number): Promise<Gstr3bSummary>;
    getPayments(partyId?: string, mode?: string, partyType?: string, type?: string, search?: string): Promise<Payment[]>;
    getPayments(partyId: string | undefined, mode: string | undefined, partyType: string | undefined, type: string | undefined, search: string | undefined, page: number, limit: number): Promise<{ items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }>;
    getPayments(partyId?: string, mode?: string, partyType?: string, type?: string, search?: string, page?: number, limit?: number): Promise<Payment[] | { items: Payment[]; total: number; page: number; limit: number; totalPages: number; summary: { receive: number; make: number } }>;
    getBankReconciliationReview(): Promise<BankReconciliationReview>;
    verifyBankStatementLine(statementId: string, paymentId: string, reviewNotes: string): Promise<BankStatementReviewRow>;
    markBankStatementException(statementId: string, reviewNotes: string): Promise<BankStatementReviewRow>;
    getPaymentSummary(startDate: string, endDate: string): Promise<{ received: number; made: number }>;
    createPayment(data: Partial<Payment>, idempotencyKey?: string): Promise<Payment>;
    deletePayment(id: string, reason?: string): Promise<boolean>;
    createPaymentOrder(invoiceId: string): Promise<PaymentOrderResponse>;
    verifyPayment(data: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string; invoiceId: string }): Promise<PaymentVerifyResponse>;
    getReceivableAgeing(page?: number, limit?: number, from?: string, to?: string, bucket?: AgeingBucket): Promise<{ summary: { notDue?: number; b0_30: number; b31_60: number; b61_90: number; b90_plus: number; totalOutstanding?: number }; customers: any[]; total?: number; page?: number; limit?: number; totalPages?: number; bucket?: AgeingBucket }>;
    allocatePayment(paymentId: string, allocations: Array<{ invoiceId: string, amount: number }>, idempotencyKey?: string): Promise<PaymentAllocationResult>;
    getGstFilingStatus(period: string, returnType: 'gstr1' | 'gstr3b'): Promise<GstFilingStatus>;
    getGstFilingQueue(months?: number): Promise<{ months: number; periods: string[]; rows: GstFilingQueueRow[] }>;
    recordGstFiling(payload: { period: string, returnType: 'gstr1' | 'gstr3b', arn: string, url?: string, name?: string }): Promise<GstFilingStatus>;
  }
}

export const financeMethods = {
  getGstReturn,
  getGstFilingQueue,
  getPayments,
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
