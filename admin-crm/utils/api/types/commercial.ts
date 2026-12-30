import type { RawMaterial } from './manufacturing/core';

/** Ageing brackets the receivables report is grouped into. */
export type Paginated<T> = {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export type AgeingBucket = 'notDue' | 'b0_30' | 'b31_60' | 'b61_90' | 'b90_plus';
/** Party rows arrive ordered by this column, largest first. */
export type AgeingSort = 'totalOutstanding' | AgeingBucket;

/** What `GET /payments/ageing` returns, as `services/invoiceAgingService.js` builds it. */
export type ReceivableAgeingInvoice = {
  _id: string;
  invoiceNo?: string;
  date: string;
  dueDate: string;
  amount: number;
  amountPaid: number;
  balanceDue: number;
  daysOld: number;
  daysOverdue: number;
  bracket: 'Not due' | '0-30' | '31-60' | '61-90' | '90+';
};

export type ReceivableAgeingParty = Record<AgeingBucket, number> & {
  partyId: string | null;
  customerName: string;
  totalOutstanding: number;
  invoices: ReceivableAgeingInvoice[];
};

export type ReceivableAgeingResponse = {
  summary: Record<AgeingBucket | 'totalOutstanding', number>;
  customers: ReceivableAgeingParty[];
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
  bucket?: AgeingBucket;
};

export type Contact = {
  _id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  stage: string;
  dealValue: number;
  productInterest?: string[];
  estimatedVolume?: string;
  city?: string;
  leadSource: string;
  createdAt: string;
  interactions: { type: string; note: string; date: string }[];
};

export type ContactSummary = {
  totalLeads: number;
  totalPipeline: number;
  wonTotal: number;
  byStage: Record<string, { count: number; dealValue: number }>;
};

export type Task = {
  _id: string;
  title: string;
  desc: string;
  priority: string;
  dueDate: string;
  completed: boolean;
  contactId: string | null;
};

export type Activity = {
  _id: string;
  type: string;
  text: string;
  date: string;
};

export type DashboardStats = {
  totalPipeline: number;
  closedWon: number;
  activeLeadsCount: number;
  pendingTasksCount: number;
  totalWebSales?: number;
  activeWebOrdersCount?: number;
  completedWebOrdersCount?: number;
  webQueriesCount?: number;
};

/**
 * What `GET /dashboard/summary` answers. A block the caller is not permitted to see is
 * null, so a screen gates on permission and falls back to a placeholder, not to zero.
 */
export type DashboardSummary = {
  counts: {
    contacts: number | null;
    products: number | null;
    customers: number | null;
    vendors: number | null;
    challans: number | null;
  };
  lowStock: Array<{
    id: string;
    name: string;
    sku: string;
    stockLevel: number;
    minReorder: number;
  }> | null;
  receivables: number | null;
  payables: number | null;
};

/**
 * What `GET /dashboard/financials` answers: the period revenue, the financial-year monthly
 * series and the stock-value estimate, computed server-side so the browser never holds the
 * invoice book. `monthly.values` is April to March, twelve entries.
 */
export type DashboardFinancials = {
  range: { id: 'thisMonth' | 'lastMonth' | 'thisQuarter'; from: string; to: string };
  revenue: number;
  monthly: { fy: number; values: number[]; availableFys: number[] };
  purchaseInvoicesValue: number;
  salesCostEstimate: number;
  netPurchaseCostEstimate: number;
  hasSales: boolean;
};

export type Customer = {
  _id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  regularBalance: number;
  cashBalance: number;
  outstandingInvoices: number;
  salesVolume: number;
  createdAt: string;
  gstin?: string;
  state?: string;
  contactPerson?: string;
  pan?: string;
  placeOfSupply?: string;
  paymentTerms?: string;
  billingAddress?: {
    street: string;
    pin: string;
    city: string;
    state: string;
  };
  shippingAddress?: {
    street: string;
    pin: string;
    city: string;
    state: string;
  };
  shippingSameAsBilling?: boolean;
  customerType?: 'gst' | 'cash';
  customerSegment?: 'b2c' | 'b2b' | 'doctor';
  partySubType?: 'individual' | 'retailer' | 'pharmacy' | 'distributor' | 'super_stockist' | 'wholesaler' | 'stockist' | 'hospital' | 'clinic' | 'institution' | 'doctor' | 'other';
  salesTerritory?: string;
  linkedDoctorId?: string;
  recordTracking?: 'invoice_ledger' | 'cash_ledger';
  discountPercent?: number;
};

export type Vendor = {
  _id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  productCategory: string;
  regularBalance: number;
  cashBalance: number;
  paymentTerms: string;
  createdAt: string;
  gstin?: string;
  state?: string;
  registeredName?: string;
  displayName?: string;
  contactPerson?: string;
  addressPin?: string;
  addressCity?: string;
  pan?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankName?: string;
  bankBranch?: string;
  recordTracking?: 'invoice_ledger' | 'cash_ledger';
  manufacturingLicenseNo?: string;
  manufacturingLicenseExpiry?: string | null;
};

export type Product = {
  _id: string;
  name: string;
  sku: string;
  price: number;
  mrp?: number;
  discount?: number;
  /** Website promo, set by `updateProductPricing`; see `models/Product.js:9-11`. */
  discountLabel?: string;
  websitePromoActive?: boolean;
  stockLevel: number;
  category: string;
  minReorder: number;
  hsnCode?: string;
  gstRate?: number;
  productType?: string;
  size?: string;
  colour?: string;
  shape?: string;
  weight?: string;
  vendorId?: string;
  vendorName?: string;
  image?: string;
  description?: string;
  disease?: string;
  ingredients?: string;
  suggestedDosage?: string;
  benefits?: string;
  parentId?: string | null;
};

export type ChallanItem = {
  productId?: string;
  name: string;
  qty: number;
  billableQty?: number | null;
  freeQty?: number;
  rate?: number;
  packing?: number;
  vendorId?: string;
  vendorName?: string;
  gstRate?: number;
  hsnCode?: string;
  batchNo?: string;
  qcStatus?: 'under_test' | 'approved' | 'rejected';
  mfgDate?: string | null;
  expiryDate?: string | null;
};

export type Challan = {
  _id: string;
  challanNo: string;
  partyName: string;
  partyAddress: string;
  shippingAddress?: string;
  partyCity: string;
  stateOfSupply?: string;
  gstin?: string;
  date: string;
  warehouseId?: string;
  warehouseName?: string;
  destinationWarehouseId?: string;
  destinationWarehouseName?: string;
  items: ChallanItem[];
  status: string;
  challanType?: 'sale' | 'transfer' | 'production_transfer';
  inventoryPostingStatus?: 'not_posted' | 'posting' | 'posted' | 'reversed';
  customerId?: string;
  salesOrderId?: string;
  /** The model's enum is `['regular', 'pakka', 'cash']`; the ledger filters on it by mode. */
  mode: 'regular' | 'pakka' | 'cash';
  baseAmount?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  roundOff?: number;
  freightAmount?: number;
  internalFreightExpense?: number;
  nettTotal?: number;
  convertedToInvoice?: boolean;
  invoiceId?: string;
  invoiceNo?: string;
  createdAt?: string;
  updatedAt?: string;
};

/** `GET /challans` paginates under a `pagination` key rather than the flat `Paginated` shape. */
export type ChallanPage = {
  data: Challan[];
  pagination: { page: number; limit: number; total: number; pages: number };
  /** Firm-wide draft count, so a tab badge does not depend on which page is loaded. */
  counts?: { draft: number };
};

/** One row of the GST filing queue: a period, a return type, and its evidence state. */
export type GstFilingQueueRow = {
  period: string;
  returnType: 'gstr1' | 'gstr3b';
  dueDate: string;
  filed: boolean;
  arn: string;
  filedDate: string | null;
  filedBy: string;
  overdue: boolean;
};

export type Payment = {
  _id: string;
  type: 'receive' | 'make';
  partyType: 'Customer' | 'Vendor' | 'Clearing';
  partyId?: string;
  partyName: string;
  amount: number;
  mode: 'regular' | 'cash';
  paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque' | 'UPI';
  referenceNo: string;
  notes: string;
  date: string;
  createdByUserId?: string | null;
  createdByName?: string;
  approvedByUserId?: string | null;
  approvedByName?: string;
  approvedAt?: string | null;
};

export type ProductQuery = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  productName: string;
  productId?: string;
  query: string;
  image?: string;
  status: 'pending' | 'contacted' | 'converted' | 'closed';
  createdAt: string;
  updatedAt: string;
};

export type Inventory = {
  _id: string;
  warehouse: string;
  itemSku: string;
  itemName: string;
  qty: number;
  minReorder: number;
  val: number;
};

export type WarehouseType = 'main' | 'manufacturing' | 'dealer_consignment';

export type Warehouse = {
  _id: string;
  name: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  contactPerson: string;
  phone: string;
  /** A `manufacturing` warehouse is a unit's production house and carries its unit. */
  type?: WarehouseType;
  manufacturingUnitId?: string | null;
  createdAt: string;
};

export type ManufacturingUnit = {
  _id: string;
  name: string;
  code: string;
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  contactPerson: string;
  phone: string;
  isActive: boolean;
  createdAt: string;
};

export type InventoryEntry = {
  _id: string;
  warehouseId: string;
  warehouseName: string;
  productId: string;
  productType: string;
  size?: string;
  colour: string;
  shape: string;
  weight: string;
  hsnCode: string;
  vendorId?: string;
  vendorName: string;
  qtyBoxes: number;
  purchaseRate?: number;
  purchaseRateBasis?: 'unknown' | 'per_box' | 'per_piece';
  updatedAt: string;
  packing: number;
  batchNo?: string;
  unitCostPerBox?: number;
  costStatus?: 'verified' | 'missing';
  mfgDate?: string;
  expiryDate?: string;
  manufacturingUnitId?: string;
  manufacturingUnitName?: string;
};

export type ConsolidatedInventory = {
  _id: string;
  productId: string;
  vendorId: string;
  productType: string;
  size?: string;
  colour: string;
  shape: string;
  weight: string;
  hsnCode: string;
  vendorName: string;
  totalBoxes: number;
  val?: number;
  warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
  packing: number;
  batchNo?: string;
  mfgDate?: string;
  expiryDate?: string;
  manufacturingUnitId?: string;
  manufacturingUnitName?: string;
};

export type StockLedger = {
  _id: string;
  productId: string;
  warehouseId: string;
  warehouseName: string;
  type: 'IN' | 'OUT' | 'ADJUSTMENT';
  qtyBoxes: number;
  balanceBoxes: number;
  reference: string;
  note: string;
  createdBy: string;
  createdAt: string;
  packing: number;
  vendorId?: string;
  vendorName?: string;
  batchNo?: string;
  mfgDate?: string;
  expiryDate?: string;
  manufacturingUnitId?: string;
  manufacturingUnitName?: string;
};

/** `GET /inventory-entries/recent-movements` populates productId with the four fields it displays. */
export type StockMovementFeedItem = Omit<StockLedger, 'productId'> & {
  productId: string | Pick<Product, 'productType' | 'size' | 'colour' | 'shape'>;
};

export type InvoiceItem = {
  productId?: string;
  rawMaterialId?: string;
  itemType?: 'product' | 'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other';
  name: string;
  qty: number;
  boxes: number;
  packing: number;
  unit?: string;
  mrp?: number;
  discountPercent?: number;
  discountAmount?: number;
  rate: number;
  qtyBoxes?: number;
  hsnCode?: string;
  gstRate: number;
  batchNo?: string;
  mfgDate?: string;
  expiryDate?: string;
};

/** The dispatch raised against an invoice. `GET /invoices` attaches it per row. */
export interface InvoiceDispatch {
  _id: string;
  dispatchNo: string;
  invoiceNo?: string;
  challanNo?: string;
  customerName?: string;
  dispatchDate?: string;
  transporter?: string;
  lrNo?: string;
  vehicleNo?: string;
  courierName?: string;
  trackingId?: string;
  trackingUrl?: string;
  totalBoxes?: number;
  totalWeight?: string;
  freightCharge?: number;
  status: 'pending' | 'dispatched' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'returned';
  deliveredAt?: string | null;
  notes?: string;
}

export type Invoice = {
  _id: string;
  invoiceNo: string;
  /** Required on the document; `POST /invoices` sets it from the route the client calls. */
  type: 'sale' | 'purchase';
  customerName?: string;
  supplierName?: string;
  prescribingDoctorId?: string | {
    _id: string;
    name?: string;
    clinicName?: string;
    specialization?: string;
    category?: string;
    city?: string;
  } | null;
  doctorName?: string;
  partyAddress?: string;
  shippingAddress?: string;
  date: string;
  dueDate?: string;
  amount: number;
  amountPaid?: number;
  status: string;
  /** Model enum: `['regular', 'cash', 'pakka', 'non_gst']` (`models/Invoice.js:78`). */
  mode: 'regular' | 'cash' | 'pakka' | 'non_gst';
  baseAmount?: number;
  totalMrp?: number;
  totalDiscount?: number;
  gstRate?: number;
  hsnCode?: string;
  cgst?: number;
  sgst?: number;
  igst?: number;
  roundOff?: number;
  freightAmount?: number;
  cartageAmount?: number;
  stateOfSupply?: string;
  gstin?: string;
  warehouseId?: string;
  warehouseName?: string;
  items?: InvoiceItem[];
  subTotal?: number;
  grandTotal?: number;
  vendorName?: string;
  partyGstin?: string;
  deductInventory?: boolean;
  isFinalized?: boolean;
  transport?: string;
  vehicleNo?: string;
  ewayBillNo?: string;
  /** The receipt a purchase bill is matched against; empty means it is not matched. */
  grnNo?: string;
  irn?: string;
  internalFreightExpense?: number;
  qrCode?: string;
  supportingDocuments?: DocumentAttachment[];
  /** Populated by the list route, not stored on the invoice. */
  dispatch?: InvoiceDispatch | null;
  firmDetails?: {
    name?: string;
    address?: string;
    email?: string;
    phone?: string;
    gstin?: string;
    bankName?: string;
    bankAccountNo?: string;
    bankIfsc?: string;
    bankBranch?: string;
  };
};

export type QuotationItem = {
  productId?: string;
  name: string;
  qty: number;
  boxes: number;
  packing: number;
  rate: number;
  mrp?: number;
  discountPercent?: number;
  discountAmount?: number;
  batchNo?: string;
  expiryDate?: string;
  hsnCode?: string;
  gstRate: number;
};

export type Quotation = {
  _id: string;
  quotationNo: string;
  customerName?: string;
  partyAddress?: string;
  shippingAddress?: string;
  date: string;
  amount: number;
  status: string;
  baseAmount?: number;
  gstRate?: number;
  hsnCode?: string;
  cgst?: number;
  sgst?: number;
  igst?: number;
  roundOff?: number;
  freightAmount?: number;
  stateOfSupply?: string;
  gstin?: string;
  items?: QuotationItem[];
  warehouseName?: string;
  mode?: string;
  isFinalized?: boolean;
  warehouseId?: string;
  /** Set once the quotation has been converted into a Sales Order + Sale Challan. */
  convertedToChallan?: boolean;
};

export type MockDataType = {
  contacts: Contact[];
  tasks: Task[];
  activities: Activity[];
  customers: Customer[];
  vendors: Vendor[];
  products: Product[];
  challans: Challan[];
  inventories: Inventory[];
  saleInvoices: Invoice[];
  purchaseInvoices: Invoice[];
  quotations?: Quotation[];
  warehouses?: Warehouse[];
  inventoryEntries?: InventoryEntry[];
  stockLedgers?: StockLedger[];
  payments?: Payment[];
  queries?: ProductQuery[];
};

/** `POST /analytics/ask` — a prose answer plus the rows it was derived from. */
export interface AiAnalyticsAnswer {
  answer?: string;
  message?: string;
  data?: unknown[];
}

/** One entry of `GET /analytics/metric-definitions`; the server freezes these in
 *  services/metricDictionary.js so the UI can state how each number is calculated. */
export interface MetricDefinition {
  id: string;
  label: string;
  category: string;
  source: string[];
  filters: string[];
  calculation: string;
  unit: string;
  dateField: string;
  requiredPermission: string;
  drilldownPath: string;
  limitations: string[];
}

export interface MetricDictionary {
  version: string;
  metrics: MetricDefinition[];
}

export interface DemandForecastBacktestMetrics {
  maeBoxes: number | null;
  wapePercent: number | null;
  mapePercent: number | null;
  evaluatedProductMonths: number;
  zeroActualProductMonths: number;
  actualBoxes: number;
  absoluteErrorBoxes: number;
}

/** `GET /analytics/demand-forecasting/backtest`; the window dates arrive as ISO strings. */
export interface DemandForecastBacktest {
  method: string;
  unit: string;
  evaluationWindowStart: string;
  evaluationWindowEndExclusive: string;
  historyWindowStart: string;
  historyWindowEndExclusive: string;
  evaluationMonths: string[];
  metrics: DemandForecastBacktestMetrics;
  results: Array<{
    productId: string;
    productName: string;
    month: string;
    forecastBoxes: number;
    actualBoxes: number;
    absoluteErrorBoxes: number;
    percentageError: number | null;
  }>;
}

export interface DeliveryEvidence {
  poNo: string;
  expectedDeliveryDate: string;
  actualFinalReceiptDate: string;
  onTime: boolean;
}

/** `buildSupplierScorecard` — raw evidence, no composite rating. */
export interface SupplierScorecard {
  period: { from?: string; to?: string };
  purchaseOrderCount: number;
  totalPurchaseOrderValue: number;
  completedOrdersWithPromisedDate: number;
  onTimeDeliveryCount: number;
  lateDeliveryCount: number;
  onTimeDeliveryRate: number | null;
  receivedQuantity: number;
  acceptedQuantity: number;
  rejectedQuantity: number;
  acceptanceRate: number | null;
  rejectionRate: number | null;
  supplierReturnRequestCount: number;
  supplierReturnQuantity: number;
  supplierReturnRate: number | null;
  rawMaterialsOnPurchaseOrders: number;
  currentlyQualifiedRawMaterials: number;
  currentQualificationCoverage: number;
  qualifiedRawMaterialIds: string[];
  deliveryEvidence: DeliveryEvidence[];
}

export interface SupplierScorecardResponse {
  vendor: { _id: string; name: string };
  scorecard: SupplierScorecard;
  scoringPolicy: string;
}

/** One row of `GET /purchase-orders/vendor-activity/:vendorId`. */
export interface VendorActivityEvent {
  id: string;
  type: string;
  date: string;
  reference: string;
  detail: string;
  amount: number | null;
  /** Only goods receipts and supplier returns have a source screen to open. */
  sourceRoute?: string | null;
}

export interface VendorActivityTimeline {
  events: VendorActivityEvent[];
  counts: Record<string, number>;
}

/** A connected social profile; `accessToken` is never returned. */
export interface SocialAccount {
  _id: string;
  platform: string;
  accountId: string;
  accountName?: string;
  followersCount?: string;
  isActive?: boolean;
  connectedAt?: string;
}

/** One platform's outcome from `POST /social/publish`. */
export interface SocialPublishResult {
  platform: string;
  id?: string;
  link?: string;
}

/** One platform's failure from `POST /social/publish`. */
export interface SocialPublishError {
  platform: string;
  error: string;
}

export interface DocumentAttachment {
  name: string;
  url: string;
}

/** A quantity break on a customer's special price; the server applies the best match. */
export interface CustomerPricingTier {
  minQty: number;
  discountPercent?: number;
  fixedRate?: number | null;
}

/** A customer's standing price for one product or raw material. */
export interface CustomerPricingRule {
  _id: string;
  customerId: string;
  productId?: Pick<Product, '_id' | 'name' | 'sku'> & { price?: number; mrp?: number } | null;
  rawMaterialId?: Pick<RawMaterial, '_id' | 'name' | 'sku'> | null;
  customRate?: number | null;
  discountPercent?: number;
  volumeTiers?: CustomerPricingTier[];
  validUntil?: string | null;
}

/** The upsert body for `PUT /api/customer-pricing/:customerId`. */
export interface CustomerPricingInput {
  productId?: string | null;
  rawMaterialId?: string | null;
  customRate?: number | null;
  discountPercent?: number;
  volumeTiers?: CustomerPricingTier[];
  validUntil?: string | null;
}

/** A commission policy version. Creation is a proposal; a different reviewer must approve it. */
export interface CommissionPolicy {
  _id: string;
  name: string;
  active: boolean;
  approvalStatus: 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'superseded';
  createdByUserId?: string | null;
  createdByName?: string;
  submittedAt?: string | null;
  approvedByUserId?: string | null;
  approvedByName?: string;
  approvedAt?: string | null;
  rejectedByName?: string;
  rejectedAt?: string | null;
  rejectionReason?: string;
  appliesTo: 'mr' | 'salesperson' | 'all';
  personId?: string | null;
  basis: 'net_sales' | 'collections';
  percent: number;
  slabs?: { min: number; max?: number | null; percent: number }[];
  validFrom: string;
  validUntil?: string | null;
}

/** The proposal body for `POST /api/mr-incentives/commission-policies`. */
export interface CommissionPolicyInput {
  name: string;
  appliesTo: 'mr' | 'all';
  personId?: string | null;
  basis: 'net_sales' | 'collections';
  percent: number;
  validFrom: string;
  validUntil?: string | null;
}
