import type { ApiClient } from '../client';
import { API_BASE, createMutationKey, normalizePaginatedArray } from '../core';
import type {
  Warehouse,
  InventoryEntry,
  ConsolidatedInventory,
  StockLedger,
  StockMovement,
  StockMovementFeedItem,
  DeadStockItem,
  ExpiryAlert,
  StockTransfer,
  StockReceiptInput,
  StockAdjustmentInput,
  InventoryReconciliationReport,
} from '../types';


// --- Inventories (Consolidated) ---
export async function getInventories(this: ApiClient, search = ''): Promise<ConsolidatedInventory[]> {
  const res = await this.request(`${API_BASE}/inventories?search=${encodeURIComponent(search)}`);
  return res.json();
}

export async function getConsolidatedInventory(this: ApiClient, search?: string): Promise<ConsolidatedInventory[]>;
export async function getConsolidatedInventory(this: ApiClient, search: string, page: number, limit: number): Promise<{ items: ConsolidatedInventory[]; total: number; page: number; limit: number; totalPages: number }>;
export async function getConsolidatedInventory(this: ApiClient, search = '', page?: number, limit?: number): Promise<ConsolidatedInventory[] | { items: ConsolidatedInventory[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams({ search });
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/inventory-entries/consolidated?${params.toString()}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<ConsolidatedInventory>(payload, page, limit || 50) : payload;
}

export async function getInventoryReconciliation(this: ApiClient, filters: { warehouseId?: string; productId?: string; limit?: number } = {}): Promise<InventoryReconciliationReport> {
  const params = new URLSearchParams();
  if (filters.warehouseId) params.set('warehouseId', filters.warehouseId);
  if (filters.productId) params.set('productId', filters.productId);
  if (filters.limit) params.set('limit', String(filters.limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/inventory/reconciliation${query}`);
  return res.json();
}

export type ReconciliationRunSummary = {
  _id: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean;
  complete: boolean;
  truncated: boolean;
  triggeredBy: 'schedule' | 'manual';
  counts: { inventory: number; rawMaterials: number; orphanChallans: number | null };
  checked: { inventorySlots: number; rawMaterialLots: number; ledgerRows: number };
  error?: string;
};

export async function getReconciliationRuns(this: ApiClient, limit = 10): Promise<{ runs: ReconciliationRunSummary[]; count: number }> {
  const res = await this.request(`${API_BASE}/inventory/reconciliation/runs?limit=${limit}`);
  return res.json();
}

export async function runReconciliation(this: ApiClient): Promise<{ counts: ReconciliationRunSummary['counts']; decisionId: string | null }> {
  const res = await this.request(`${API_BASE}/inventory/reconciliation/run`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey('inventory-reconciliation-run') },
    body: JSON.stringify({}),
  });
  return res.json();
}

export async function addStock(this: ApiClient, data: StockReceiptInput, idempotencyKey?: string): Promise<InventoryEntry> {
  const res = await this.request(`${API_BASE}/inventory-entries`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('inventory-receipt') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateInventoryEntryMetadata(this: ApiClient, id: string, data: Pick<InventoryEntry, 'purchaseRate' | 'purchaseRateBasis'>): Promise<InventoryEntry> {
  const res = await this.request(`${API_BASE}/inventory-entries/${id}`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`inventory-cost-${id}`) },
    body: JSON.stringify(data)
  });
  return res.json();
}

export async function adjustStock(this: ApiClient, id: string, data: StockAdjustmentInput, idempotencyKey?: string): Promise<InventoryEntry> {
  const res = await this.request(`${API_BASE}/inventory-entries/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey(`inventory-adjust-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}


// --- Warehouses ---
export async function getWarehouses(this: ApiClient): Promise<Warehouse[]> {
  const res = await this.request(`${API_BASE}/warehouses`);
  return res.json();
}

export async function createWarehouse(this: ApiClient, data: Partial<Warehouse>): Promise<Warehouse> {
  const res = await this.request(`${API_BASE}/warehouses`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey('warehouse-create') }, body: JSON.stringify(data) });
  return res.json();
}

export async function updateWarehouse(this: ApiClient, id: string, data: Partial<Warehouse>): Promise<Warehouse> {
  const res = await this.request(`${API_BASE}/warehouses/${id}`, { method: 'PUT', headers: { 'Idempotency-Key': createMutationKey(`warehouse-update-${id}`) }, body: JSON.stringify(data) });
  return res.json();
}

export async function deleteWarehouse(this: ApiClient, id: string): Promise<boolean> {
  const res = await this.request(`${API_BASE}/warehouses/${id}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`warehouse-delete-${id}`) } });
  return res.ok;
}


// --- Inventory Entries (Direct Stock adjustments) ---
export async function getInventoryEntries(this: ApiClient, warehouseId?: string, search?: string, showZero?: boolean): Promise<InventoryEntry[]>;
export async function getInventoryEntries(this: ApiClient, warehouseId: string | undefined, search: string, showZero: boolean, page: number, limit: number): Promise<{ items: InventoryEntry[]; total: number; page: number; limit: number; totalPages: number }>;
export async function getInventoryEntries(this: ApiClient, warehouseId?: string, search = '', showZero = false, page?: number, limit?: number): Promise<InventoryEntry[] | { items: InventoryEntry[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams({ search });
  if (warehouseId && warehouseId !== 'all') params.set('warehouseId', warehouseId);
  if (showZero) params.set('showZero', 'true');
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const res = await this.request(`${API_BASE}/inventory-entries?${params.toString()}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<InventoryEntry>(payload, page, limit || 50) : payload;
}

export async function getFinishedGoodsExpiryAlerts(this: ApiClient, days = 30): Promise<{ alerts: ExpiryAlert[]; total: number; expiredCount: number; expiringSoonCount: number }> {
  const res = await this.request(`${API_BASE}/inventory-entries/expiry-alerts?days=${days}`);
  return res.json();
}

export async function createInventoryEntry(this: ApiClient, data: Partial<InventoryEntry>, idempotencyKey?: string): Promise<InventoryEntry> {
  const res = await this.request(`${API_BASE}/inventory-entries`, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('inventory-entry') }, body: JSON.stringify(data) });
  return res.json();
}

export async function getRecentStockMovements(this: ApiClient, filters: { warehouseId?: string; productId?: string; limit?: number } = {}): Promise<{ items: StockMovementFeedItem[]; total: number; limit: number }> {
  const params = new URLSearchParams();
  if (filters.warehouseId) params.set('warehouseId', filters.warehouseId);
  if (filters.productId) params.set('productId', filters.productId);
  if (filters.limit) params.set('limit', String(filters.limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/inventory-entries/recent-movements${query}`);
  return res.json();
}

export async function getStockLedger(this: ApiClient, productId: string, warehouseId?: string, packing?: number, vendorId?: string, startDate?: string, endDate?: string): Promise<StockLedger[]> {
  let url = `${API_BASE}/inventory-entries/ledger/${productId}?`;
  const params = new URLSearchParams();
  if (warehouseId) params.append('warehouseId', warehouseId);
  if (packing) params.append('packing', packing.toString());
  if (vendorId) params.append('vendorId', vendorId);
  if (startDate) params.append('startDate', startDate);
  if (endDate) params.append('endDate', endDate);
  url += params.toString();
  const res = await this.request(url);
  return res.json();
}


// --- Stock Movements ---
export async function getStockMovements(this: ApiClient, params?: {
    direction?: string;
    type?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<StockMovement[] | { items: StockMovement[]; total: number; page: number; limit: number; totalPages: number }> {
  const q = new URLSearchParams();
  if (params?.direction) q.set('direction', params.direction);
  if (params?.type) q.set('type', params.type);
  if (params?.status) q.set('status', params.status);
  if (params?.search) q.set('search', params.search);
  if (params?.page) q.set('page', String(params.page));
  if (params?.limit) q.set('limit', String(params.limit));
  const res = await this.request(`${API_BASE}/stock-movements?${q.toString()}`);
  return res.json();
}

export async function getStockMovement(this: ApiClient, id: string): Promise<StockMovement> {
  const res = await this.request(`${API_BASE}/stock-movements/${id}`);
  return res.json();
}

export async function getDeadStock(this: ApiClient): Promise<DeadStockItem[]>;
export async function getDeadStock(this: ApiClient, page: number, limit: number): Promise<{ items: DeadStockItem[]; total: number; page: number; limit: number; totalPages: number }>;
export async function getDeadStock(this: ApiClient, page?: number, limit?: number): Promise<DeadStockItem[] | { items: DeadStockItem[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/dispatches/dead-stock${query}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<DeadStockItem>(payload, page, limit || 50) : payload;
}


// ─── Stock Transfers ───
export async function getStockTransfers(this: ApiClient): Promise<StockTransfer[]>;
export async function getStockTransfers(this: ApiClient, page: number, limit: number): Promise<{ items: StockTransfer[]; total: number; page: number; limit: number; totalPages: number }>;
export async function getStockTransfers(this: ApiClient, page?: number, limit?: number): Promise<StockTransfer[] | { items: StockTransfer[]; total: number; page: number; limit: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (limit !== undefined) params.set('limit', String(limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/inventory/transfers${query}`);
  const payload = await res.json();
  return page !== undefined ? normalizePaginatedArray<StockTransfer>(payload, page, limit || 50) : payload;
}

export async function createStockTransfer(this: ApiClient, data: Partial<StockTransfer>): Promise<StockTransfer> {
  const res = await this.request(`${API_BASE}/inventory/transfers`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey('stock-transfer-create') }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function approveStockTransfer(this: ApiClient, id: string): Promise<StockTransfer> {
  const res = await this.request(`${API_BASE}/inventory/transfers/${id}/approve`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`stock-transfer-approve-${id}`) } });
  return res.json();
}

export async function rejectStockTransfer(this: ApiClient, id: string, reason?: string): Promise<StockTransfer> {
  const res = await this.request(`${API_BASE}/inventory/transfers/${id}/reject`, { method: 'PATCH', headers: { 'Idempotency-Key': createMutationKey(`stock-transfer-reject-${id}`) }, body: JSON.stringify({ reason }) });
  return res.json();
}

export async function shipStockTransfer(this: ApiClient, id: string): Promise<StockTransfer> {
  const res = await this.request(`${API_BASE}/inventory/transfers/${id}/ship`, { method: 'PATCH', headers: { 'Idempotency-Key': `stock-transfer-ship-${id}` } });
  return res.json();
}

export async function receiveStockTransfer(this: ApiClient, id: string): Promise<StockTransfer> {
  const res = await this.request(`${API_BASE}/inventory/transfers/${id}/receive`, { method: 'PATCH', headers: { 'Idempotency-Key': `stock-transfer-receive-${id}` } });
  return res.json();
}

export async function cancelStockTransfer(this: ApiClient, id: string): Promise<StockTransfer> {
  const res = await this.request(`${API_BASE}/inventory/transfers/${id}/cancel`, { method: 'PATCH', headers: { 'Idempotency-Key': `stock-transfer-cancel-${id}` } });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getInventories(search?: string): Promise<ConsolidatedInventory[]>;
    getConsolidatedInventory(search?: string): Promise<ConsolidatedInventory[]>;
    getConsolidatedInventory(search: string, page: number, limit: number): Promise<{ items: ConsolidatedInventory[]; total: number; page: number; limit: number; totalPages: number }>;
    getConsolidatedInventory(search?: string, page?: number, limit?: number): Promise<ConsolidatedInventory[] | { items: ConsolidatedInventory[]; total: number; page: number; limit: number; totalPages: number }>;
    getInventoryReconciliation(filters?: { warehouseId?: string; productId?: string; limit?: number }): Promise<InventoryReconciliationReport>;
    getReconciliationRuns(limit?: number): Promise<{ runs: ReconciliationRunSummary[]; count: number }>;
    runReconciliation(): Promise<{ counts: ReconciliationRunSummary['counts']; decisionId: string | null }>;
    addStock(data: StockReceiptInput, idempotencyKey?: string): Promise<InventoryEntry>;
    updateInventoryEntryMetadata(id: string, data: Pick<InventoryEntry, 'purchaseRate' | 'purchaseRateBasis'>): Promise<InventoryEntry>;
    adjustStock(id: string, data: StockAdjustmentInput, idempotencyKey?: string): Promise<InventoryEntry>;
    getWarehouses(): Promise<Warehouse[]>;
    createWarehouse(data: Partial<Warehouse>): Promise<Warehouse>;
    updateWarehouse(id: string, data: Partial<Warehouse>): Promise<Warehouse>;
    deleteWarehouse(id: string): Promise<boolean>;
    getInventoryEntries(warehouseId?: string, search?: string, showZero?: boolean): Promise<InventoryEntry[]>;
    getInventoryEntries(warehouseId: string | undefined, search: string, showZero: boolean, page: number, limit: number): Promise<{ items: InventoryEntry[]; total: number; page: number; limit: number; totalPages: number }>;
    getInventoryEntries(warehouseId?: string, search?: string, showZero?: boolean, page?: number, limit?: number): Promise<InventoryEntry[] | { items: InventoryEntry[]; total: number; page: number; limit: number; totalPages: number }>;
    getFinishedGoodsExpiryAlerts(days?: number): Promise<{ alerts: ExpiryAlert[]; total: number; expiredCount: number; expiringSoonCount: number }>;
    createInventoryEntry(data: Partial<InventoryEntry>, idempotencyKey?: string): Promise<InventoryEntry>;
    getRecentStockMovements(filters?: { warehouseId?: string; productId?: string; limit?: number }): Promise<{ items: StockMovementFeedItem[]; total: number; limit: number }>;
    getStockLedger(productId: string, warehouseId?: string, packing?: number, vendorId?: string, startDate?: string, endDate?: string): Promise<StockLedger[]>;
    getStockMovements(params?: { direction?: string; type?: string; status?: string; search?: string; page?: number; limit?: number; }): Promise<StockMovement[] | { items: StockMovement[]; total: number; page: number; limit: number; totalPages: number }>;
    getStockMovement(id: string): Promise<StockMovement>;
    getDeadStock(): Promise<DeadStockItem[]>;
    getDeadStock(page: number, limit: number): Promise<{ items: DeadStockItem[]; total: number; page: number; limit: number; totalPages: number }>;
    getDeadStock(page?: number, limit?: number): Promise<DeadStockItem[] | { items: DeadStockItem[]; total: number; page: number; limit: number; totalPages: number }>;
    getStockTransfers(): Promise<StockTransfer[]>;
    getStockTransfers(page: number, limit: number): Promise<{ items: StockTransfer[]; total: number; page: number; limit: number; totalPages: number }>;
    getStockTransfers(page?: number, limit?: number): Promise<StockTransfer[] | { items: StockTransfer[]; total: number; page: number; limit: number; totalPages: number }>;
    createStockTransfer(data: Partial<StockTransfer>): Promise<StockTransfer>;
    approveStockTransfer(id: string): Promise<StockTransfer>;
    rejectStockTransfer(id: string, reason?: string): Promise<StockTransfer>;
    shipStockTransfer(id: string): Promise<StockTransfer>;
    receiveStockTransfer(id: string): Promise<StockTransfer>;
    cancelStockTransfer(id: string): Promise<StockTransfer>;
    getStocktakes(filters?: { status?: StocktakeStatus; warehouseId?: string; page?: number; limit?: number }): Promise<Stocktake[]>;
    createStocktake(input: StocktakeInput, idempotencyKey?: string): Promise<Stocktake>;
    completeStocktake(id: string): Promise<Stocktake>;
  }
}

// --- Stocktakes (cycle counts) ---
export type StocktakeStatus = 'draft' | 'completed' | 'cancelled';

export type StocktakeItem = {
  productId: string;
  productName: string;
  batchNo: string;
  expectedQty: number;
  countedQty: number;
  varianceQty: number;
  notes: string;
};

export type Stocktake = {
  _id: string;
  stocktakeNo: string;
  warehouseId: string;
  warehouseName: string;
  date: string;
  items: StocktakeItem[];
  totalVarianceBoxes: number;
  status: StocktakeStatus;
  performedBy: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
};

export type StocktakeDraftItem = {
  productId: string;
  productName?: string;
  batchNo?: string;
  expectedQty?: number;
  countedQty?: number;
  notes?: string;
};

export type StocktakeInput = {
  warehouseId: string;
  warehouseName: string;
  items: StocktakeDraftItem[];
  notes?: string;
};

export async function getStocktakes(
  this: ApiClient,
  filters: { status?: StocktakeStatus; warehouseId?: string; page?: number; limit?: number } = {},
): Promise<Stocktake[]> {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.warehouseId) params.set('warehouseId', filters.warehouseId);
  if (filters.page !== undefined) params.set('page', String(filters.page));
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  const res = await this.request(`${API_BASE}/stocktakes${query}`);
  const body = await res.json();
  // The route answers `{ items, total }` once a window is asked for, and a bare array otherwise.
  return Array.isArray(body) ? body : body.items;
}

export async function createStocktake(this: ApiClient, input: StocktakeInput, idempotencyKey?: string): Promise<Stocktake> {
  const res = await this.request(`${API_BASE}/stocktakes`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey || createMutationKey('stocktake-create') },
    body: JSON.stringify(input),
  });
  return res.json();
}

/** Posts the variances. The server refuses when stock moved since the count was taken. */
export async function completeStocktake(this: ApiClient, id: string): Promise<Stocktake> {
  const res = await this.request(`${API_BASE}/stocktakes/${id}/complete`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`stocktake-complete-${id}`) },
  });
  return res.json();
}

export const inventoryMethods = {
  getStocktakes,
  createStocktake,
  completeStocktake,
  getInventories,
  getConsolidatedInventory,
  getInventoryReconciliation,
  getReconciliationRuns,
  runReconciliation,
  addStock,
  updateInventoryEntryMetadata,
  adjustStock,
  getWarehouses,
  createWarehouse,
  updateWarehouse,
  deleteWarehouse,
  getInventoryEntries,
  getFinishedGoodsExpiryAlerts,
  createInventoryEntry,
  getRecentStockMovements,
  getStockLedger,
  getStockMovements,
  getStockMovement,
  getDeadStock,
  getStockTransfers,
  createStockTransfer,
  approveStockTransfer,
  rejectStockTransfer,
  shipStockTransfer,
  receiveStockTransfer,
  cancelStockTransfer,
};
