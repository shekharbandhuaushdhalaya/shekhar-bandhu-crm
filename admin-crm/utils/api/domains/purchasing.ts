import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type {
  Invoice,
} from '../types';



// --- Purchase orders ---
export async function getPurchaseOrders(this: ApiClient, search: string = '', limit: number = 100): Promise<any[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (search.trim()) query.set('search', search.trim());
  return this.requestJson(`/purchase-orders${query.toString() ? `?${query.toString()}` : ''}`);
}

export async function getPurchaseOrder(this: ApiClient, id: string): Promise<any> {
  return this.requestJson(`/purchase-orders/${encodeURIComponent(id)}`);
}


// --- Procurement requisitions and supplier quotations ---
export async function getPurchaseRequisitions(this: ApiClient, params: { status?: string; department?: string; mine?: boolean; page?: number; limit?: number } = {}): Promise<any> {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.department) query.set('department', params.department);
  if (params.mine) query.set('mine', 'true');
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  const suffix = query.toString() ? '?' + query.toString() : '';
  const res = await this.request(`${API_BASE}/purchase-requisitions${suffix}`);
  return res.json();
}

export async function createPurchaseRequisition(this: ApiClient, data: { department: string; justification: string; requiredByDate?: string | null; items: Array<{ itemType: 'raw_material' | 'finished_product'; rawMaterialId?: string; productId?: string; name: string; qtyRequested: number; unit: string; estimatedUnitPrice?: number | null }> }): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-requisitions`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('purchase-requisition-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function submitPurchaseRequisition(this: ApiClient, id: string): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-requisitions/${id}/submit`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-requisition-submit-${id}`) } });
  return res.json();
}

export async function approvePurchaseRequisition(this: ApiClient, id: string): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-requisitions/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-requisition-approve-${id}`) } });
  return res.json();
}

export async function rejectPurchaseRequisition(this: ApiClient, id: string, reason: string): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-requisitions/${id}/reject`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-requisition-reject-${id}`) }, body: JSON.stringify({ reason }) });
  return res.json();
}

export async function getSupplierQuotations(this: ApiClient, requisitionId: string): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-requisitions/${requisitionId}/quotations`);
  return res.json();
}

export async function selectSupplierQuotation(this: ApiClient, requisitionId: string, quotationId: string, reviewNotes: string): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-requisitions/${requisitionId}/quotations/${quotationId}/select`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-quotation-select-${requisitionId}-${quotationId}`) }, body: JSON.stringify({ reviewNotes }) });
  return res.json();
}

export async function getRawMaterialQualitySpecifications(this: ApiClient, rawMaterialId?: string): Promise<any[]> {
  const suffix = rawMaterialId ? `?rawMaterialId=${encodeURIComponent(rawMaterialId)}` : '';
  const res = await this.request(`${API_BASE}/manufacturing/raw-material-quality-specifications${suffix}`);
  return res.json();
}

export async function createRawMaterialQualitySpecification(this: ApiClient, data: {
    rawMaterialId: string; pharmacopoeialStandard: string; monographReference?: string;
    specificationVersion: string; effectiveDate: string; tests: Array<{
      code: string; name: string; category?: string; specification: string;
      unit?: string; methodReference: string; mandatory?: boolean;
    }>; sourceNote?: string;
  }): Promise<any> {
  const res = await this.request(`${API_BASE}/manufacturing/raw-material-quality-specifications`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('raw-material-quality-spec-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function approveRawMaterialQualitySpecification(this: ApiClient, id: string): Promise<any> {
  const res = await this.request(`${API_BASE}/manufacturing/raw-material-quality-specifications/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`raw-material-quality-spec-approve-${id}`) } });
  return res.json();
}

export async function getQuarantineLots(this: ApiClient, status?: string): Promise<any[]>;
export async function getQuarantineLots(this: ApiClient, status: string | undefined, page: number, limit: number): Promise<{ items: any[]; total: number; page: number; limit: number; totalPages: number }>;
export async function getQuarantineLots(this: ApiClient, status?: string, page?: number, limit?: number): Promise<any[] | { items: any[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/manufacturing/quarantine${query}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray(payload, page, limit || 50) : payload;
}

export async function registerQuarantineLot(this: ApiClient, data: {
    herbName: string; botanicalName?: string; batchNo: string; supplierName: string;
    qty: number; unit: string; expiryDate: string; rawMaterialId: string; rawMaterialEntryId: string;
  }): Promise<any> {
  const res = await this.request(`${API_BASE}/manufacturing/quarantine`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('quarantine-register') }, body: JSON.stringify(data) });
  return res.json();
}

export async function recordIncomingInspection(this: ApiClient, id: string, inspectionResults: Array<{
    testCode: string; testName: string; methodReference: string; specification: string;
    result: string; unit?: string; outcome: 'pass' | 'fail'; evidenceRef?: string;
  }>): Promise<any> {
  const res = await this.request(`${API_BASE}/manufacturing/quarantine/${id}/inspection`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quarantine-inspection-${id}`) }, body: JSON.stringify({ inspectionResults }) });
  return res.json();
}

export async function disposeQuarantineLot(this: ApiClient, id: string, data: {
    quarantineStatus: 'released' | 'rejected'; testReportNo: string; remarks: string;
  }): Promise<any> {
  const res = await this.request(`${API_BASE}/manufacturing/quarantine/${id}/release`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`quarantine-release-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function getGoodsReceivedNotes(this: ApiClient, params: { search?: string; status?: string; page?: number; limit?: number; poId?: string; vendorId?: string } = {}): Promise<{ items: any[]; page: number; limit: number; total: number; totalPages: number }> {
  const query = new URLSearchParams();
  if (params.search) query.set('search', params.search);
  if (params.status) query.set('status', params.status);
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  if (params.poId) query.set('poId', params.poId);
  if (params.vendorId) query.set('vendorId', params.vendorId);
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const res = await this.request(`${API_BASE}/purchase-orders/grn${suffix}`);
  return res.json();
}

export async function getGoodsReceivedNote(this: ApiClient, id: string): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}`);
  return res.json();
}

export async function verifyGoodsReceivedNote(this: ApiClient, id: string, data: { decision: 'verified' | 'rejected'; verificationNotes: string; rejectionReason?: string }): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}/verify`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`grn-verify-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function getSupplierReturnsForGrn(this: ApiClient, id: string): Promise<any[]> {
  const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}/supplier-returns`);
  return res.json();
}

export async function createSupplierReturnForGrn(this: ApiClient, id: string, data: { itemIndex: number; qty: number; reason: string; resolutionType: 'return_to_supplier' | 'replacement_requested' | 'debit_note_requested' }): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-orders/grn/${id}/supplier-returns`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`grn-supplier-return-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function reviewSupplierReturn(this: ApiClient, id: string, data: { decision: 'approved' | 'rejected'; reviewNotes: string; rejectionReason?: string }): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-orders/supplier-returns/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-return-approve-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function dispatchSupplierReturn(this: ApiClient, id: string, dispatchRef: string): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-orders/supplier-returns/${id}/dispatch`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-return-dispatch-${id}`) }, body: JSON.stringify({ dispatchRef }) });
  return res.json();
}

export async function resolveSupplierReturn(this: ApiClient, id: string, data: { supplierReference: string; replacementBatchNo?: string; supplierDebitNoteDate?: string }): Promise<any> {
  const res = await this.request(`${API_BASE}/purchase-orders/supplier-returns/${id}/resolve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`supplier-return-resolve-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}


// No generic getInvoice as backend doesn't support it
export async function createSaleInvoice(this: ApiClient, data: Partial<Invoice>): Promise<Invoice> {
  const res = await this.request(`${API_BASE}/invoices/sales`, { method: 'POST', body: JSON.stringify(data) });
  return res.json();
}

export async function createPurchaseInvoice(this: ApiClient, data: Partial<Invoice>): Promise<Invoice> {
  const res = await this.request(`${API_BASE}/invoices/purchases`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('purchase-invoice-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateInvoice(this: ApiClient, id: string, data: Partial<Invoice>): Promise<Invoice> {
  const res = await this.request(`${API_BASE}/invoices/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`invoice-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateSaleInvoice(this: ApiClient, id: string, data: Partial<Invoice>): Promise<Invoice> { return this.updateInvoice(id, data); }

export async function updatePurchaseInvoice(this: ApiClient, id: string, data: Partial<Invoice>): Promise<Invoice> { return this.updateInvoice(id, data); }

export async function finalizeSaleInvoice(this: ApiClient, id: string): Promise<Invoice> {
  const res = await this.request(`${API_BASE}/invoices/sales/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`sale-invoice-finalize-${id}`) } });
  return res.json();
}

export async function finalizePurchaseInvoice(this: ApiClient, id: string): Promise<Invoice> {
  const res = await this.request(`${API_BASE}/invoices/purchases/${id}/finalize`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`purchase-invoice-finalize-${id}`) } });
  return res.json();
}

export async function deleteSaleInvoice(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/invoices/sales/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`sale-invoice-delete-${id}`) } });
  return res.ok;
}

export async function deletePurchaseInvoice(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/invoices/purchases/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`purchase-invoice-delete-${id}`) } });
  return res.ok;
}

declare module '../client' {
  interface ApiClient {
    getPurchaseOrders(search?: string, limit?: number): Promise<any[]>;
    getPurchaseOrder(id: string): Promise<any>;
    getPurchaseRequisitions(params?: { status?: string; department?: string; mine?: boolean; page?: number; limit?: number }): Promise<any>;
    createPurchaseRequisition(data: { department: string; justification: string; requiredByDate?: string | null; items: Array<{ itemType: 'raw_material' | 'finished_product'; rawMaterialId?: string; productId?: string; name: string; qtyRequested: number; unit: string; estimatedUnitPrice?: number | null }> }): Promise<any>;
    submitPurchaseRequisition(id: string): Promise<any>;
    approvePurchaseRequisition(id: string): Promise<any>;
    rejectPurchaseRequisition(id: string, reason: string): Promise<any>;
    getSupplierQuotations(requisitionId: string): Promise<any>;
    selectSupplierQuotation(requisitionId: string, quotationId: string, reviewNotes: string): Promise<any>;
    getRawMaterialQualitySpecifications(rawMaterialId?: string): Promise<any[]>;
    createRawMaterialQualitySpecification(data: { rawMaterialId: string; pharmacopoeialStandard: string; monographReference?: string; specificationVersion: string; effectiveDate: string; tests: Array<{ code: string; name: string; category?: string; specification: string; unit?: string; methodReference: string; mandatory?: boolean; }>; sourceNote?: string; }): Promise<any>;
    approveRawMaterialQualitySpecification(id: string): Promise<any>;
    getQuarantineLots(status?: string): Promise<any[]>;
    getQuarantineLots(status: string | undefined, page: number, limit: number): Promise<{ items: any[]; total: number; page: number; limit: number; totalPages: number }>;
    getQuarantineLots(status?: string, page?: number, limit?: number): Promise<any[] | { items: any[]; total: number; page: number; limit: number; totalPages: number }>;
    registerQuarantineLot(data: { herbName: string; botanicalName?: string; batchNo: string; supplierName: string; qty: number; unit: string; expiryDate: string; rawMaterialId: string; rawMaterialEntryId: string; }): Promise<any>;
    recordIncomingInspection(id: string, inspectionResults: Array<{ testCode: string; testName: string; methodReference: string; specification: string; result: string; unit?: string; outcome: 'pass' | 'fail'; evidenceRef?: string; }>): Promise<any>;
    disposeQuarantineLot(id: string, data: { quarantineStatus: 'released' | 'rejected'; testReportNo: string; remarks: string; }): Promise<any>;
    getGoodsReceivedNotes(params?: { search?: string; status?: string; page?: number; limit?: number; poId?: string; vendorId?: string }): Promise<{ items: any[]; page: number; limit: number; total: number; totalPages: number }>;
    getGoodsReceivedNote(id: string): Promise<any>;
    verifyGoodsReceivedNote(id: string, data: { decision: 'verified' | 'rejected'; verificationNotes: string; rejectionReason?: string }): Promise<any>;
    getSupplierReturnsForGrn(id: string): Promise<any[]>;
    createSupplierReturnForGrn(id: string, data: { itemIndex: number; qty: number; reason: string; resolutionType: 'return_to_supplier' | 'replacement_requested' | 'debit_note_requested' }): Promise<any>;
    reviewSupplierReturn(id: string, data: { decision: 'approved' | 'rejected'; reviewNotes: string; rejectionReason?: string }): Promise<any>;
    dispatchSupplierReturn(id: string, dispatchRef: string): Promise<any>;
    resolveSupplierReturn(id: string, data: { supplierReference: string; replacementBatchNo?: string; supplierDebitNoteDate?: string }): Promise<any>;
    createSaleInvoice(data: Partial<Invoice>): Promise<Invoice>;
    createPurchaseInvoice(data: Partial<Invoice>): Promise<Invoice>;
    updateInvoice(id: string, data: Partial<Invoice>): Promise<Invoice>;
    updateSaleInvoice(id: string, data: Partial<Invoice>): Promise<Invoice>;
    updatePurchaseInvoice(id: string, data: Partial<Invoice>): Promise<Invoice>;
    finalizeSaleInvoice(id: string): Promise<Invoice>;
    finalizePurchaseInvoice(id: string): Promise<Invoice>;
    deleteSaleInvoice(id: string): Promise<boolean>;
    deletePurchaseInvoice(id: string): Promise<boolean>;
  }
}

export const purchasingMethods = {
  getPurchaseOrders,
  getPurchaseOrder,
  getPurchaseRequisitions,
  createPurchaseRequisition,
  submitPurchaseRequisition,
  approvePurchaseRequisition,
  rejectPurchaseRequisition,
  getSupplierQuotations,
  selectSupplierQuotation,
  getRawMaterialQualitySpecifications,
  createRawMaterialQualitySpecification,
  approveRawMaterialQualitySpecification,
  getQuarantineLots,
  registerQuarantineLot,
  recordIncomingInspection,
  disposeQuarantineLot,
  getGoodsReceivedNotes,
  getGoodsReceivedNote,
  verifyGoodsReceivedNote,
  getSupplierReturnsForGrn,
  createSupplierReturnForGrn,
  reviewSupplierReturn,
  dispatchSupplierReturn,
  resolveSupplierReturn,
  createSaleInvoice,
  createPurchaseInvoice,
  updateInvoice,
  updateSaleInvoice,
  updatePurchaseInvoice,
  finalizeSaleInvoice,
  finalizePurchaseInvoice,
  deleteSaleInvoice,
  deletePurchaseInvoice,
};
