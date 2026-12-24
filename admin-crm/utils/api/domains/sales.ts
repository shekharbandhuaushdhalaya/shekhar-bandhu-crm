import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type {
  Challan,
  CommissionReport,
  CreditNote,
  CustomerPricingInput,
  CustomerPricingRule,
  Dispatch,
  Invoice,
  Paginated,
  Quotation,
  QuotationConversionResult,
  SalesHierarchyNode,
  SalesReturn,
  SalesReturnCreateInput,
  SalesReturnPage,
  SalesReturnPostResult,
  SalesTarget,
  TradeDiscountMatrixUpdateResult,
} from '../types';



// --- Challans ---
export async function getChallans(this: ApiClient, search = "", modeFilter = "all", customerId?: string): Promise<Challan[]> {
  const params = new URLSearchParams({ search, mode: modeFilter, page: '1', limit: '200' });
  if (customerId) params.set('customerId', customerId);
  const res = await this.request(`${API_BASE}/challans?${params.toString()}`);
  const body = await res.json();
  return Array.isArray(body) ? body : (body.data || []);
}

export async function getChallansPage(this: ApiClient, 
    search = "",
    modeFilter = "all",
    page = 1,
    limit = 30,
    filters: { challanType?: string; status?: string; inventoryPostingStatus?: string } = {}
  ): Promise<{ data: Challan[]; pagination: { page: number; limit: number; total: number; pages: number } }> {
  const params = new URLSearchParams({ search, mode: modeFilter, page: String(page), limit: String(limit) });
  if (filters.challanType) params.set('challanType', filters.challanType);
  if (filters.status) params.set('status', filters.status);
  if (filters.inventoryPostingStatus) params.set('inventoryPostingStatus', filters.inventoryPostingStatus);
  const res = await this.request(`${API_BASE}/challans?${params.toString()}`);
  const body = await res.json();
  return {
    data: Array.isArray(body) ? body : (body.data || []),
    pagination: body.pagination || { page, limit, total: Array.isArray(body) ? body.length : (body.data || []).length, pages: 1 },
  };
}

/** One challan by id. The workspace deep-links to a challan it has not paged to yet. */
export async function getChallan(this: ApiClient, id: string): Promise<Challan> {
  const res = await this.request(`${API_BASE}/challans/${id}`);
  return res.json();
}

export async function createChallan(this: ApiClient, data: Partial<Challan>): Promise<Challan> {
  const res = await this.request(`${API_BASE}/challans`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('challan-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateChallan(this: ApiClient, id: string, data: Partial<Challan>): Promise<Challan> {
  const res = await this.request(`${API_BASE}/challans/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`challan-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function finalizeChallan(this: ApiClient, id: string): Promise<Challan> {
  const res = await this.request(`${API_BASE}/challans/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': `challan-finalize-${id}` } });
  return res.json();
}

export async function reverseChallan(this: ApiClient, id: string): Promise<Challan> {
  const res = await this.request(`${API_BASE}/challans/${id}/reverse`, { method: 'POST', headers: { 'Idempotency-Key': `challan-reverse-${id}` } });
  return res.json();
}

export async function convertChallanToInvoice(this: ApiClient, id: string, idempotencyKey?: string): Promise<{ message: string; invoice: Invoice; challan: Challan }> {
  const res = await this.request(`${API_BASE}/challans/${id}/convert`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey(`challan-convert-${id}`) },
  });
  return res.json();
}

export async function deleteChallan(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/challans/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`challan-delete-${id}`) } });
  return res.ok;
}


// --- Invoices ---
export async function getSaleInvoices(this: ApiClient, search = '', mode = 'all', page?: number, limit?: number): Promise<Invoice[] | Paginated<Invoice>> {
  let url = `${API_BASE}/invoices/sales?search=${encodeURIComponent(search)}`;
  if (mode && mode !== 'all') url += `&mode=${encodeURIComponent(mode)}`;
  if (page !== undefined) url += `&page=${page}`;
  if (limit !== undefined) url += `&limit=${limit}`;
  const res = await this.request(url);
  return res.json();
}

export async function getPurchaseInvoices(this: ApiClient, search = '', mode = 'all', page?: number, limit?: number): Promise<Invoice[] | Paginated<Invoice>> {
  let url = `${API_BASE}/invoices/purchases?search=${encodeURIComponent(search)}`;
  if (mode && mode !== 'all') url += `&mode=${encodeURIComponent(mode)}`;
  if (page !== undefined) url += `&page=${page}`;
  if (limit !== undefined) url += `&limit=${limit}`;
  const res = await this.request(url);
  return res.json();
}


// --- Quotations ---
export async function getQuotations(this: ApiClient, search = "", filter = "all", page?: number, limit?: number): Promise<Quotation[] | { items: Quotation[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams({ search, filter });
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/quotations?${params.toString()}`);
  const payload = await res.json();
  if (page === undefined || !Array.isArray(payload)) return payload;
  const rows = payload as Quotation[];
  const filtered = filter && filter !== 'all' ? rows.filter((item) => item.mode === filter) : rows;
  return normalizePaginatedArray<Quotation>(filtered, page, limit || 25);
}

export async function createQuotation(this: ApiClient, data: Partial<Quotation>): Promise<Quotation> {
  const res = await this.request(`${API_BASE}/quotations`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('quotation-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateQuotation(this: ApiClient, id: string, data?: Partial<Quotation>): Promise<Quotation> {
  if (!data) return this.request(`${API_BASE}/quotations/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quotation-finalize-${id}`) } }).then(r => r.json());
  const res = await this.request(`${API_BASE}/quotations/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`quotation-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteQuotation(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/quotations/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`quotation-delete-${id}`) } });
  return res.ok;
}

export async function convertQuotationToChallan(this: ApiClient, id: string): Promise<QuotationConversionResult> {
  const res = await this.request(`${API_BASE}/quotations/${id}/convert-to-challan`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`quotation-convert-${id}`) } });
  return res.json();
}


// --- Credit / Debit Notes ---
export async function getCreditNotes(this: ApiClient, search?: string, type?: string): Promise<CreditNote[]>;
export async function getCreditNotes(this: ApiClient, 
    search: string | undefined,
    type: string | undefined,
    pagination: { page: number; limit: number },
  ): Promise<{ items: CreditNote[]; total: number; page: number; limit: number; totalPages: number }>;
export async function getCreditNotes(this: ApiClient, 
    search?: string,
    type?: string,
    pagination?: { page: number; limit: number },
  ): Promise<CreditNote[] | { items: CreditNote[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (type && type !== 'all') params.set('type', type);
  if (pagination) {
    params.set('page', String(pagination.page));
    params.set('limit', String(pagination.limit));
  }
  const res = await this.request(`${API_BASE}/credit-notes?${params}`);
  return res.json();
}

export async function createCreditNote(this: ApiClient, data: Partial<CreditNote>): Promise<CreditNote> {
  const res = await this.request(`${API_BASE}/credit-notes`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('credit-note-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function finalizeCreditNote(this: ApiClient, id: string): Promise<CreditNote> {
  const res = await this.request(`${API_BASE}/credit-notes/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`credit-note-finalize-${id}`) } });
  return res.json();
}

export async function cancelCreditNote(this: ApiClient, id: string): Promise<CreditNote> {
  const res = await this.request(`${API_BASE}/credit-notes/${id}/cancel`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`credit-note-cancel-${id}`) } });
  return res.json();
}


// --- Sales Returns ---
export async function getSalesReturns(this: ApiClient, status = 'all', page = 1, limit = 25, search?: string): Promise<SalesReturnPage> {
  const params = new URLSearchParams();
  if (status !== 'all') params.set('status', status);
  if (search?.trim()) params.set('search', search.trim());
  params.set('page', String(page));
  params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/sales-returns?${params.toString()}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<SalesReturn>(payload, page, limit || 25) : payload;
}

export async function createSalesReturn(this: ApiClient, data: SalesReturnCreateInput, idempotencyKey?: string): Promise<SalesReturn> {
  const res = await this.request(`${API_BASE}/sales-returns`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('sales-return') }, body: JSON.stringify(data) });
  return res.json();
}

export async function postSalesReturn(this: ApiClient, id: string): Promise<SalesReturnPostResult> {
  const res = await this.request(`${API_BASE}/sales-returns/${id}/post`, { method: 'PATCH', headers: { 'Idempotency-Key': `sales-return-post-${id}` } });
  return res.json();
}

export async function dispositionSalesReturnItem(this: ApiClient, id: string, itemIndex: number, data: { disposition: 'approved' | 'rejected'; notes: string }): Promise<SalesReturn> {
  const res = await this.request(`${API_BASE}/sales-returns/${id}/items/${itemIndex}/disposition`, { method: 'PATCH', headers: { 'Idempotency-Key': `sales-return-qc-${id}-${itemIndex}-${data.disposition}` }, body: JSON.stringify(data) });
  return res.json();
}

export async function reverseSalesReturn(this: ApiClient, id: string, reason: string): Promise<SalesReturn> {
  const res = await this.request(`${API_BASE}/sales-returns/${id}/reverse`, { method: 'PATCH', headers: { 'Idempotency-Key': `sales-return-reverse-${id}` }, body: JSON.stringify({ reason }) });
  return res.json();
}

// --- Sales Targets & Commission ---
export async function getSalesTargets(this: ApiClient, month?: number, year?: number): Promise<SalesTarget[]> {
  let url = `${API_BASE}/sales-targets?`;
  if (month) url += `month=${month}&`;
  if (year) url += `year=${year}`;
  const res = await this.request(url);
  return res.json();
}

export async function setSalesTarget(this: ApiClient, data: Partial<SalesTarget>): Promise<SalesTarget> {
  const res = await this.request(`${API_BASE}/sales-targets`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('sales-target-set') }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteSalesTarget(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/sales-targets/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`sales-target-delete-${id}`) } });
  return res.ok;
}

export async function getCommissionReport(this: ApiClient, month?: number, year?: number, commissionRate = 5): Promise<CommissionReport> {
  let url = `${API_BASE}/sales-targets/commission?commissionRate=${commissionRate}`;
  if (month) url += `&month=${month}`;
  if (year) url += `&year=${year}`;
  const res = await this.request(url);
  return res.json();
}


// --- Dispatches ---
export async function getDispatches(this: ApiClient, status = 'all', search = '', page?: number, limit?: number, from?: string, to?: string, event: 'dispatch' | 'delivery' | 'recorded' = 'dispatch'): Promise<Dispatch[] | { items: Dispatch[]; total: number; page: number; limit: number; totalPages: number; dispatchedChallanIds: string[]; statusCounts: Record<string, number> }> {
  const params = new URLSearchParams({ status, search, event });
  if (from && to) { params.set('from', from); params.set('to', to); }
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/dispatches?${params.toString()}`);
  const payload = await res.json();
  if (page === undefined || !Array.isArray(payload)) return payload;
  const statusCounts: Record<string, number> = { dispatched: 0, in_transit: 0, delivered: 0, returned: 0 };
  const rows = payload as Dispatch[];
  rows.forEach((item) => { if (typeof item.status === 'string' && item.status in statusCounts) statusCounts[item.status] += 1; });
  // The server may send challanId either raw or populated with the challan document.
  const dispatchedChallanIds = Array.from(new Set(rows.map((item) => {
    const challan = item.challanId as string | { _id?: string } | undefined;
    return typeof challan === 'string' ? challan : challan?._id;
  }).filter(Boolean).map(String)));
  return { ...normalizePaginatedArray<Dispatch>(payload, page, limit || 25), dispatchedChallanIds, statusCounts };
}

export async function createDispatch(this: ApiClient, data: Partial<Dispatch>, idempotencyKey?: string): Promise<Dispatch> {
  const res = await this.request(`${API_BASE}/dispatches`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('dispatch') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateDispatch(this: ApiClient, id: string, data: Partial<Dispatch>): Promise<Dispatch> {
  const res = await this.request(`${API_BASE}/dispatches/${id}`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`dispatch-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteDispatch(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/dispatches/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`dispatch-delete-${id}`) } });
  return res.ok;
}

// --- Customer special pricing (per-customer overrides of the list price) ---
export async function getCustomerPricing(this: ApiClient, customerId: string): Promise<CustomerPricingRule[]> {
  const res = await this.request(`${API_BASE}/customer-pricing/${encodeURIComponent(customerId)}`);
  return res.json();
}

export async function saveCustomerPricing(this: ApiClient, customerId: string, data: CustomerPricingInput): Promise<CustomerPricingRule> {
  const res = await this.request(`${API_BASE}/customer-pricing/${encodeURIComponent(customerId)}`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`customer-pricing-${customerId}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteCustomerPricing(this: ApiClient, customerId: string, itemType: 'product' | 'rawMaterial' | 'rule', itemId: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/customer-pricing/${encodeURIComponent(customerId)}/${itemType}/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': createMutationKey(`customer-pricing-delete-${itemId}`) },
  });
  return res.ok;
}

export async function getTradeDiscountMatrix(this: ApiClient): Promise<Record<string, number>> {
  const res = await this.request(`${API_BASE}/customer-pricing/trade-matrix`);
  return res.json();
}

export async function updateTradeDiscountMatrix(this: ApiClient, matrix: Record<string, number>): Promise<TradeDiscountMatrixUpdateResult> {
  const res = await this.request(`${API_BASE}/customer-pricing/trade-matrix`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey('trade-discount-matrix-update') },
    body: JSON.stringify(matrix)
  });
  return res.json();
}


// ─── MR API Methods ───
export async function getSalesHierarchy(this: ApiClient): Promise<SalesHierarchyNode[]> {
  const res = await this.request(`${API_BASE}/mr-governance/hierarchy`);
  return res.json();
}

export async function updateSalesHierarchy(this: ApiClient, userId: string, data: { title: string; levelKey: string; levelOrder: number; parentUserId?: string | null; region?: string; zone?: string; territories?: string[] }): Promise<SalesHierarchyNode> {
  const res = await this.request(`${API_BASE}/mr-governance/hierarchy/${userId}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`sales-hierarchy-${userId}`) }, body: JSON.stringify(data) });
  return res.json();
}

// --- Recurring invoices (templates that raise a sales order on a schedule) ---
export type RecurringFrequency = 'weekly' | 'monthly' | 'quarterly';
export type RecurringStatus = 'active' | 'paused' | 'cancelled';

export type RecurringInvoiceItem = {
  productId?: string | null;
  name: string;
  packing: number;
  qty: number;
  rate: number;
  gstRate: number;
  amount: number;
};

export type RecurringInvoiceTemplate = {
  _id: string;
  templateName: string;
  customerId?: string | null;
  customerName: string;
  frequency: RecurringFrequency;
  nextRunDate: string;
  lastRunDate?: string | null;
  items: RecurringInvoiceItem[];
  totalAmount: number;
  status: RecurringStatus;
  generatedOrdersCount?: number;
  lastGeneratedOrderId?: string | null;
  createdBy?: string;
  createdAt?: string;
};

export type RecurringInvoiceInput = {
  templateName: string;
  customerId: string;
  customerName: string;
  frequency: RecurringFrequency;
  startDate: string;
  items: Array<{ productId?: string | null; name: string; packing?: number; qty: number; rate: number; gstRate?: number }>;
};

export type RecurringGenerationResult = {
  message: string;
  order: { _id: string; orderNo: string };
  approvalRequired?: boolean;
  recurringTemplate: RecurringInvoiceTemplate;
};

export async function getRecurringInvoices(
  this: ApiClient,
  filters: { status?: RecurringStatus; search?: string } = {},
): Promise<RecurringInvoiceTemplate[]> {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/recurring-invoices${query}`);
  const payload = await res.json();
  return Array.isArray(payload) ? (payload as RecurringInvoiceTemplate[]) : ((payload as { items?: RecurringInvoiceTemplate[] }).items ?? []);
}

export async function createRecurringInvoice(this: ApiClient, input: RecurringInvoiceInput, idempotencyKey?: string): Promise<RecurringInvoiceTemplate> {
  const res = await this.request(`${API_BASE}/recurring-invoices`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('recurring-invoice-create') },
    body: JSON.stringify(input),
  });
  return res.json();
}

/** Raises a sales order from the template and advances the next run date. Never an invoice. */
export async function generateRecurringNow(
  this: ApiClient,
  id: string,
  options: { warehouseId?: string | null; shippingAddress?: string } = {},
  idempotencyKey?: string,
): Promise<RecurringGenerationResult> {
  const res = await this.request(`${API_BASE}/recurring-invoices/${id}/generate-now`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('recurring-invoice-generate') },
    body: JSON.stringify(options),
  });
  return res.json();
}

export async function setRecurringInvoiceStatus(this: ApiClient, id: string, status: RecurringStatus): Promise<RecurringInvoiceTemplate> {
  const res = await this.request(`${API_BASE}/recurring-invoices/${id}/status`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey('recurring-invoice-status') },
    body: JSON.stringify({ status }),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getChallans(search?: string, modeFilter?: string, customerId?: string): Promise<Challan[]>;
    getChallansPage(search?: string, modeFilter?: string, page?: number, limit?: number, filters?: { challanType?: string; status?: string; inventoryPostingStatus?: string }): Promise<{ data: Challan[]; pagination: { page: number; limit: number; total: number; pages: number } }>;
    getChallan(id: string): Promise<Challan>;
    createChallan(data: Partial<Challan>): Promise<Challan>;
    updateChallan(id: string, data: Partial<Challan>): Promise<Challan>;
    finalizeChallan(id: string): Promise<Challan>;
    reverseChallan(id: string): Promise<Challan>;
    convertChallanToInvoice(id: string, idempotencyKey?: string): Promise<{ message: string; invoice: Invoice; challan: Challan }>;
    deleteChallan(id: string): Promise<boolean>;
    getSaleInvoices(search?: string, mode?: string, page?: number, limit?: number): Promise<Invoice[] | Paginated<Invoice>>;
    getPurchaseInvoices(search?: string, mode?: string, page?: number, limit?: number): Promise<Invoice[] | Paginated<Invoice>>;
    getQuotations(search?: string, filter?: string, page?: number, limit?: number): Promise<Quotation[] | { items: Quotation[]; total: number; page: number; limit: number; totalPages: number }>;
    createQuotation(data: Partial<Quotation>): Promise<Quotation>;
    updateQuotation(id: string, data?: Partial<Quotation>): Promise<Quotation>;
    deleteQuotation(id: string): Promise<boolean>;
    convertQuotationToChallan(id: string): Promise<QuotationConversionResult>;
    getCreditNotes(search?: string, type?: string): Promise<CreditNote[]>;
    getCreditNotes(search: string | undefined, type: string | undefined, pagination: { page: number; limit: number }): Promise<{ items: CreditNote[]; total: number; page: number; limit: number; totalPages: number }>;
    getCreditNotes(search?: string, type?: string, pagination?: { page: number; limit: number }): Promise<CreditNote[] | { items: CreditNote[]; total: number; page: number; limit: number; totalPages: number }>;
    createCreditNote(data: Partial<CreditNote>): Promise<CreditNote>;
    finalizeCreditNote(id: string): Promise<CreditNote>;
    cancelCreditNote(id: string): Promise<CreditNote>;
    getSalesReturns(status?: string, page?: number, limit?: number, search?: string): Promise<SalesReturnPage>;
    createSalesReturn(data: SalesReturnCreateInput, idempotencyKey?: string): Promise<SalesReturn>;
    postSalesReturn(id: string): Promise<SalesReturnPostResult>;
    dispositionSalesReturnItem(id: string, itemIndex: number, data: { disposition: 'approved' | 'rejected'; notes: string }): Promise<SalesReturn>;
    reverseSalesReturn(id: string, reason: string): Promise<SalesReturn>;
    getSalesTargets(month?: number, year?: number): Promise<SalesTarget[]>;
    setSalesTarget(data: Partial<SalesTarget>): Promise<SalesTarget>;
    deleteSalesTarget(id: string): Promise<boolean>;
    getCommissionReport(month?: number, year?: number, commissionRate?: number): Promise<CommissionReport>;
    getDispatches(status?: string, search?: string, page?: number, limit?: number, from?: string, to?: string, event?: 'dispatch' | 'delivery' | 'recorded'): Promise<Dispatch[] | { items: Dispatch[]; total: number; page: number; limit: number; totalPages: number; dispatchedChallanIds: string[]; statusCounts: Record<string, number> }>;
    createDispatch(data: Partial<Dispatch>, idempotencyKey?: string): Promise<Dispatch>;
    updateDispatch(id: string, data: Partial<Dispatch>): Promise<Dispatch>;
    deleteDispatch(id: string): Promise<boolean>;
    getCustomerPricing(customerId: string): Promise<CustomerPricingRule[]>;
    saveCustomerPricing(customerId: string, data: CustomerPricingInput): Promise<CustomerPricingRule>;
    deleteCustomerPricing(customerId: string, itemType: 'product' | 'rawMaterial' | 'rule', itemId: string): Promise<boolean>;
    getTradeDiscountMatrix(): Promise<Record<string, number>>;
    updateTradeDiscountMatrix(matrix: Record<string, number>): Promise<TradeDiscountMatrixUpdateResult>;
    getRecurringInvoices(filters?: { status?: RecurringStatus; search?: string }): Promise<RecurringInvoiceTemplate[]>;
    createRecurringInvoice(input: RecurringInvoiceInput, idempotencyKey?: string): Promise<RecurringInvoiceTemplate>;
    generateRecurringNow(id: string, options?: { warehouseId?: string | null; shippingAddress?: string }, idempotencyKey?: string): Promise<RecurringGenerationResult>;
    setRecurringInvoiceStatus(id: string, status: RecurringStatus): Promise<RecurringInvoiceTemplate>;
    getSalesHierarchy(): Promise<SalesHierarchyNode[]>;
    updateSalesHierarchy(userId: string, data: { title: string; levelKey: string; levelOrder: number; parentUserId?: string | null; region?: string; zone?: string; territories?: string[] }): Promise<SalesHierarchyNode>;
  }
}

export const salesMethods = {
  getRecurringInvoices,
  createRecurringInvoice,
  generateRecurringNow,
  setRecurringInvoiceStatus,
  getChallans,
  getChallan,
  getChallansPage,
  createChallan,
  updateChallan,
  finalizeChallan,
  reverseChallan,
  convertChallanToInvoice,
  deleteChallan,
  getSaleInvoices,
  getPurchaseInvoices,
  getQuotations,
  createQuotation,
  updateQuotation,
  deleteQuotation,
  convertQuotationToChallan,
  getCreditNotes,
  createCreditNote,
  finalizeCreditNote,
  cancelCreditNote,
  getSalesReturns,
  createSalesReturn,
  postSalesReturn,
  dispositionSalesReturnItem,
  reverseSalesReturn,
  getSalesTargets,
  setSalesTarget,
  deleteSalesTarget,
  getCommissionReport,
  getDispatches,
  createDispatch,
  updateDispatch,
  deleteDispatch,
  getCustomerPricing,
  saveCustomerPricing,
  deleteCustomerPricing,
  getTradeDiscountMatrix,
  updateTradeDiscountMatrix,
  getSalesHierarchy,
  updateSalesHierarchy,
};
