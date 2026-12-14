import type { Permission } from './permissionKeys';

/**
 * Global search: which sources a user may query and where each result type navigates.
 * Pure and framework-free so access rules and deep links can be tested directly.
 * The server still enforces permissions on every source endpoint; this only avoids
 * issuing requests the user is not allowed to make and keeps their results out of the UI.
 */

export type SearchSource =
  | 'customers' | 'vendors' | 'products' | 'salesInvoices' | 'purchaseInvoices' | 'payments'
  | 'medicalReps' | 'batches' | 'goodsReceivedNotes' | 'dispatches' | 'salesReturns' | 'auditLogs' | 'purchaseOrders';

export const SEARCH_SOURCE_PERMISSIONS: Record<SearchSource, Permission> = {
  customers: 'customer:view',
  vendors: 'vendor:view',
  products: 'product:view',
  salesInvoices: 'invoice:view',
  purchaseInvoices: 'invoice:view',
  payments: 'payment:view',
  medicalReps: 'mr:view',
  batches: 'manufacturing:view',
  goodsReceivedNotes: 'vendor:view',
  dispatches: 'dispatch:view',
  salesReturns: 'salesreturn:view',
  auditLogs: 'audit:view',
  purchaseOrders: 'vendor:view',
};

/** Sources a user can query, given a permission check. */
export function permittedSearchSources(can: (permission: string) => boolean): SearchSource[] {
  return (Object.keys(SEARCH_SOURCE_PERMISSIONS) as SearchSource[]).filter(source => can(SEARCH_SOURCE_PERMISSIONS[source]));
}

export type SearchResultType =
  | 'route' | 'customer' | 'vendor' | 'product' | 'sale_invoice' | 'purchase_invoice' | 'payment'
  | 'mr' | 'batch' | 'grn' | 'dispatch' | 'salesReturn' | 'audit' | 'purchaseOrder';

/**
 * One row in the search list. Each source returns a different record, and the list reads
 * whichever label that record happens to carry, so the shared fields are declared optional
 * here rather than unioning thirteen API models.
 */
export interface SearchItem {
  _type: SearchResultType;
  _id?: string;
  name?: string;
  companyName?: string;
  invoiceNumber?: string;
  invoiceNo?: string;
  receiptNo?: string;
  receiptNumber?: string;
  batchNo?: string;
  grnNo?: string;
  dispatchNo?: string;
  returnNo?: string;
  description?: string;
  action?: string;
  poNo?: string;
  icon?: string;
  path?: string;
  params?: Record<string, string>;
}

export type SearchTarget = string | { pathname: string; params?: Record<string, string | undefined> };

/** Navigation target for a result row, or null for an unknown result type. */
export function searchTarget(item: SearchItem): SearchTarget | null {
  switch (item?._type) {
    case 'route': return item.path ? (item.params ? { pathname: item.path, params: item.params } : item.path) : null;
    case 'customer': return { pathname: '/parties/customers', params: { search: item.name || item.companyName } };
    case 'vendor': return { pathname: '/parties/vendors', params: { search: item.name || item.companyName } };
    case 'product': return { pathname: '/products', params: { search: item.name } };
    case 'sale_invoice': return { pathname: '/invoices/sale', params: { search: item.invoiceNumber || item.invoiceNo } };
    case 'purchase_invoice': return { pathname: '/invoices/purchase', params: { search: item.invoiceNumber || item.invoiceNo } };
    case 'payment': return { pathname: '/payments', params: { search: item.receiptNo || item.receiptNumber } };
    case 'mr': return { pathname: '/medicalreps', params: { search: item.name } };
    case 'batch': return { pathname: '/manufacturing', params: { tab: 'batches', search: item.batchNo } };
    case 'grn': return { pathname: '/grn', params: { search: item.grnNo, status: 'all' } };
    case 'dispatch': return { pathname: '/inventorydispatch', params: { search: item.dispatchNo, allDates: '1' } };
    case 'salesReturn': return { pathname: '/sales-returns', params: { returnId: item._id } };
    case 'audit': return { pathname: '/audit', params: { search: item.description || item.action } };
    case 'purchaseOrder': return { pathname: '/purchase-orders', params: { search: item.poNo, poId: item._id } };
    default: return null;
  }
}
