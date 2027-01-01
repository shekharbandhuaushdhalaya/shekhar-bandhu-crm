import type { Challan, Customer, Invoice, Payment, Product } from './commercial';
import type { CreditNote, Order } from './operations';

export interface SalesReturnItem {
  productId: string;
  name: string;
  batchNo: string;
  sourceInventoryEntryId?: string | null;
  qty: number;
  billableQty: number;
  freeQty: number;
  packing: number;
  rate: number;
  gstRate: number;
  condition: 'saleable' | 'damaged' | 'expired' | 'other';
  reason: string;
  qcDisposition: 'pending' | 'approved' | 'rejected';
  qcReviewedByName: string;
  qcReviewedAt: string | null;
  qcReviewNotes: string;
}

export interface SalesReturn {
  _id: string;
  returnNo: string;
  customerId: string;
  customerName: string;
  invoiceId: string | null;
  invoiceNo: string;
  challanId: string | null;
  challanNo: string;
  warehouseId: string;
  status: 'draft' | 'posted' | 'reversed' | 'cancelled';
  resolution: 'credit_note' | 'refund' | 'replacement' | 'none';
  items: SalesReturnItem[];
  totalAmount: number;
  postedAt: string | null;
  creditNoteId: string | null;
  reversedAt: string | null;
  reversalReason: string;
  requestedByName: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SalesReturnPage {
  items: SalesReturn[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Posting returns the return and, when one was raised, its credit note. */
export interface SalesReturnPostResult {
  return: SalesReturn;
  creditNote: CreditNote | null;
}

export interface SalesReturnCreateInput {
  challanId: string;
  warehouseId?: string;
  resolution?: 'credit_note' | 'none';
  items: Array<{
    productId: string;
    name?: string;
    batchNo?: string;
    qty: number;
    packing?: number;
    vendorId?: string;
    condition?: 'saleable' | 'damaged' | 'expired' | 'other';
    reason?: string;
  }>;
}

export interface QuotationConversionResult {
  message: string;
  order: { _id: string; orderNo: string };
  challan: { _id: string; challanNo: string };
  quotation: { _id: string; quotationNo?: string };
}

export interface SalesHierarchyUserRef {
  _id: string;
  name?: string;
  email?: string;
  role?: string;
}

/** `GET /mr-governance/hierarchy` populates `userId`/`parentUserId`, so they arrive as objects. */
export interface SalesHierarchyNode {
  _id: string;
  userId: string | SalesHierarchyUserRef;
  title: string;
  levelKey: string;
  levelOrder: number;
  parentUserId: string | SalesHierarchyUserRef | null;
  region: string;
  zone: string;
  territories: string[];
  delegatedToUserId?: string | null;
  isActive: boolean;
  effectiveFrom?: string;
  effectiveUntil?: string | null;
}

export interface TradeDiscountMatrixUpdateResult {
  success: boolean;
  tradeDiscountMatrix: Record<string, number>;
}

/** `GET /sales-workflow/dashboard`: today's window unless `from`/`to` are supplied. */
export interface SalesDashboard {
  period: { start: string; end: string };
  kpis: {
    sales: number;
    orders: number;
    invoices: number;
    collections: number;
    pendingApprovals: number;
    partiallyFulfilled: number;
  };
  /** Net order value keyed by the person or channel credited with it. */
  bySource: Record<string, number>;
}

export interface SalesScheme {
  _id: string;
  name: string;
  code: string;
  active?: boolean;
  validFrom?: string;
  validUntil?: string | null;
  customerTypes?: string[];
  customerIds?: string[];
  productId: string;
  minQty?: number;
  freeQty?: number;
  discountPercent?: number;
  maxApplicationsPerOrder?: number;
  stackable?: boolean;
  notes?: string;
}

export interface SalesCommissionRow {
  orderId: string;
  orderNo?: string;
  personId?: string | null;
  personName?: string;
  netSales: number;
  rate: number;
  commission: number;
}

/**
 * `GET /sales-workflow/commissions`: current month unless `from`/`to` are supplied.
 * `rows` is one page of orders; `total` covers the whole period, so paging never
 * changes what it means.
 */
export interface SalesCommissionReport {
  from: string;
  to: string;
  rows: SalesCommissionRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  totalCount: number;
}

/** `GET /sales-workflow/search`: ten rows per collection, matched by regex. */
export interface SalesWorkspaceSearch {
  customers: Customer[];
  orders: Order[];
  challans: Challan[];
  invoices: Invoice[];
  products: Product[];
}

export interface PaymentPromise {
  _id: string;
  customerId: string;
  customerName: string;
  invoiceId?: string | null;
  invoiceNo?: string;
  amount: number;
  promisedDate: string;
  status: 'pending' | 'kept' | 'missed' | 'cancelled';
  assignedMrId?: string | null;
  assignedMrName?: string;
  notes?: string;
  resolvedAt?: string | null;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** Invoices carry their own outstanding balance in the collections views. */
export interface InvoiceWithBalance extends Invoice {
  balance: number;
}

/** `GET /sales-intelligence/collections`. */
export interface SalesCollectionsReport {
  buckets: {
    dueToday: number;
    days1to30: number;
    days31to60: number;
    days60plus: number;
  };
  rows: (InvoiceWithBalance & { daysOverdue: number })[];
  promises: PaymentPromise[];
}

/** `GET /sales-intelligence/action-center`. */
export interface SalesActionCenter {
  counts: {
    partialOrders: number;
    pendingApprovals: number;
    paymentPromises: number;
    dormantCustomers: number;
    overdueInvoices: number;
  };
  partialOrders: Order[];
  pendingApprovals: Order[];
  promises: PaymentPromise[];
  dormantCustomers: Array<Pick<Customer, '_id' | 'name' | 'company' | 'phone'>>;
  overdueInvoices: InvoiceWithBalance[];
}

export interface LostSale {
  _id: string;
  customerId?: string | null;
  customerName?: string;
  productId: string;
  productName: string;
  requestedQty: number;
  estimatedValue?: number;
  reason: 'out_of_stock' | 'price' | 'competitor' | 'delivery_time' | 'customer_cancelled' | 'other';
  notes?: string;
  mrId?: string | null;
  source?: 'sales' | 'mr' | 'website' | 'phone' | 'other';
  occurredAt?: string;
}

/** `GET /sales-intelligence/lost-sales`, grouped by reason and product on the server. */
export interface LostSalesReport {
  totalLostValue: number;
  rows: LostSale[];
  byReason: Record<string, number>;
  byProduct: Record<string, number>;
}

/** `GET /sales-intelligence/margin-report` — margin is estimated from purchase rates. */
export interface OrderMarginRow {
  orderId: string;
  orderNo?: string;
  customer?: string;
  revenue: number;
  estimatedCogs: number;
  margin: number;
  marginPercent: number;
}

export interface CreditHealth {
  label: 'GOOD' | 'WATCH' | 'RISK';
  score: number;
  totalOutstanding: number;
  overdueValue: number;
  creditLimit: number;
  availableCredit: number | null;
  utilizationPercent: number | null;
  missedPromises: number;
}

export interface CustomerActivityRow {
  type: 'order' | 'challan' | 'invoice' | 'payment';
  date?: string;
  label: string;
  amount?: number;
  status?: string;
}

/** `GET /sales-intelligence/customers/:id/360`. */
export interface Customer360 {
  customer: Customer;
  summary: {
    monthSales: number;
    lastSale: string | null;
    openOrders: number;
    creditHealth: CreditHealth;
  };
  orders: Order[];
  challans: Challan[];
  invoices: Invoice[];
  payments: Payment[];
  visits: Array<{ _id: string; date?: string; doctorName?: string; [key: string]: unknown }>;
  promises: PaymentPromise[];
  activity: CustomerActivityRow[];
}
