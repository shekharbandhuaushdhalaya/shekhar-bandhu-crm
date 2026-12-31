import type { ManufacturingStage, MaterialConsumptionReconciliation, TraceChallan, TraceFinishedGood, TraceProductionBatch, TraceRawMaterialEntry } from './manufacturing';

export type TraceInvoice = {
  _id: string; invoiceNo: string; customerName: string;
  status: string; isFinalized?: boolean; type: string; date: string; amount: number;
  warehouseName: string;
  paymentTransactionId: string;
  items: { name: string; qty: number; packing: number }[];
};

export type TraceDispatch = {
  _id: string; dispatchNo: string; customerName: string;
  status: string; dispatchDate: string; transporter: string;
  lrNo: string; trackingId: string;
  items: { name: string; qty: number; packing: number }[];
};

export type TraceResult = {
  batchNo: string;
  rawMaterialEntries: TraceRawMaterialEntry[];
  productionBatches: TraceProductionBatch[];
  finishedGoodsEntries: TraceFinishedGood[];
  challans: TraceChallan[];
  invoices: TraceInvoice[];
  dispatches: TraceDispatch[];
  materialSku?: string;
  materialName?: string;
};

export type RolePermissionConfig = {
  _id: string; role: string; permissions: string[]; mfaPermissions?: string[]; label: string; description: string; isCustom?: boolean;
  workspaceProfile?: 'office' | 'mr' | 'factory' | 'accounts';
};

export type RBACPermissionsResponse = {
  allPermissions: string[];
  grouped: Record<string, string[]>;
  roles: RolePermissionConfig[];
};

export type PaymentOrderResponse = {
  orderId: string; amount: number; currency: string;
  receipt: string; keyId: string; invoiceNo: string;
  customerName: string; customerEmail: string; customerPhone: string;
};

export type PaymentVerifyResponse = {
  success: boolean; message: string;
  invoice: { _id: string; invoiceNo: string; status: string; paymentTransactionId: string };
};

/** A recorded daily stock valuation. Money fields are omitted when the caller cannot see value. */
export type ManufacturingStockSnapshot = {
  dateString: string;
  netRawMaterialValue?: number | null;
  netFinishedGoodsValue?: number | null;
  totalValuation?: number | null;
};

export type ManufacturingAnalytics = {
  netRawMaterialValue: number | null;
  netFinishedGoodsValue: number | null;
  /** Set when the caller lacks inventory:viewValue; the valuation figures are null. */
  valuationHidden?: boolean;
  stockSnapshotDate?: string;
  stockSnapshots?: ManufacturingStockSnapshot[];
  batchesCount?: { total: number; completed: number; rejected: number; inProgress: number; qcHold: number };
  yieldStats?: { totalYield: number; totalWaste: number };
  productSummary?: {
    productId: string;
    productName: string;
    sku: string;
    batchCount: number;
    completedCount: number;
    totalYield: number;
    totalWaste: number;
  }[];
  teamSummary?: {
    manufacturingUnitId: string | null;
    manufacturingUnitName: string;
    batchCount: number;
    completedCount: number;
    totalYield: number;
  }[];
  qcSummary?: { pending: number; pendingQaReview: number; approved: number; rejected: number };
  /** Attached by the dashboard once the reconciliation report has been fetched. */
  materialConsumptionReconciliation?: MaterialConsumptionReconciliation | { error: string };
  yieldPerformance: {
    batchNo: string;
    productName: string;
    plannedQty: number;
    actualYieldQty: number;
    efficiency: number;
  }[];
  timeline: {
    id: string;
    batchNo: string;
    productName: string;
    productSku?: string;
    plannedQty: number;
    actualYieldQty: number;
    status: string;
    startDate: string;
    endDate?: string;
    stages?: ManufacturingStage[];
  }[];
};

export type OrderItem = {
  productId: string;
  name: string;
  qty: number;
  price: number;
  size?: string;
  deductedBoxes?: number;
  fulfilledQty?: number;
  backorderedQty?: number;
  freeQty?: number;
  discountPercent?: number;
  pricingSource?: string;
  schemeCode?: string;
};

export type OrderStatus = 'draft' | 'pending' | 'processing' | 'partially_fulfilled' | 'fulfilled' | 'shipped' | 'delivered' | 'cancelled';

/** `PATCH /orders/:id/status` only accepts these. Shipping and delivery are owned by
 *  Dispatch records, and cancellation has its own endpoint, so the route answers 409
 *  for the rest of `OrderStatus`. */
export type ManuallyAssignableOrderStatus = 'draft' | 'pending' | 'processing';

/** A Challan the order was fulfilled through, as summarised by `enrichOrders()`. */
export type OrderChallanSummary = {
  _id: string;
  salesOrderId: string;
  challanNo: string;
  status: string;
  inventoryPostingStatus?: string;
  invoiceId?: string | null;
  invoiceNo?: string | null;
  date?: string;
  createdAt?: string;
};

/** An Invoice reachable from the order or one of its Challans, as summarised by `enrichOrders()`. */
export type OrderInvoiceSummary = {
  _id: string;
  invoiceNo?: string;
  status?: string;
  isFinalized?: boolean;
  date?: string;
  amount?: number;
  createdAt?: string;
};

/** A Dispatch raised against one of the order's Challans, as summarised by `enrichOrders()`. */
export type OrderDispatchSummary = {
  _id: string;
  challanId: string;
  dispatchNo?: string;
  status?: string;
  trackingId?: string;
  courierName?: string;
  deliveredAt?: string | null;
  createdAt?: string;
};

export type Order = {
  _id: string;
  orderNo?: string;
  clientOrderRef?: string;
  orderChannel?: 'crm' | 'portal' | 'website' | 'phone' | 'mr' | 'other';
  customerId?: string | null;
  name: string;
  email: string;
  phone: string;
  shippingAddress: string;
  billingAddress?: string;
  customerPoNo?: string;
  expectedDeliveryDate?: string | null;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  paymentTerms?: string;
  creditDays?: number;
  warehouseId?: string | null;
  warehouseName?: string;
  items: OrderItem[];
  totalAmount: number;
  status: OrderStatus;
  sourceType?: 'direct' | 'mr' | 'salesperson' | 'distributor' | 'online' | 'referral' | 'existing_customer';
  sourcePersonId?: string | null;
  sourcePersonName?: string;
  pricingSummary?: { subtotal: number; discount: number; schemeBenefit: number };
  challanIds?: string[];
  invoiceIds?: string[];
  mrId?: string | null;
  mrName?: string;
  visitId?: string | null;
  commissionAmount?: number;
  incentiveCredited?: boolean;
  courierName?: string;
  trackingId?: string;
  courierLink?: string;
  adminNotes?: string;
  notifications?: string[];
  approvalStatus?: 'none' | 'pending_approval' | 'approved' | 'rejected';
  approvalRequired?: boolean;
  createdByName?: string;
  approvedBy?: string;
  approvedAt?: string | null;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
  // Added by the list route's enrichOrders(): fulfilment and document rollups.
  hasInvoice?: boolean;
  invoiceNo?: string | null;
  hasChallan?: boolean;
  challanNo?: string | null;
  hasDispatch?: boolean;
  dispatchNo?: string | null;
  challans?: OrderChallanSummary[];
  invoices?: OrderInvoiceSummary[];
  dispatches?: OrderDispatchSummary[];
};

/** `PUT /orders/:id` body. The route validates against `orderSchema.partial()` and
 *  applies only supplied keys, so every field is optional. */
export type OrderUpdatePayload = {
  name?: string;
  email?: string;
  phone?: string;
  shippingAddress?: string;
  items?: OrderItem[];
  totalAmount?: number;
  status?: Order['status'];
  courierName?: string;
  trackingId?: string;
  courierLink?: string;
  adminNotes?: string;
};

export type MrAssignment = {
  _id: string;
  mrId: string;
  entityType: 'doctor' | 'chemist' | 'stockist' | 'institution' | 'distributor' | 'other';
  entityId?: string | null;
  entityName: string;
  entityPhone?: string;
  territory?: string;
  area?: string;
  role: 'primary' | 'secondary' | 'temporary';
  priority: 'A' | 'B' | 'C' | 'normal';
  preferredVisitDays?: string[];
  preferredVisitTime?: string;
  startDate?: string;
  endDate?: string | null;
  notes?: string;
  isActive: boolean;
  createdAt: string;
};

export type MedicalRepresentative = {
  _id: string;
  name: string;
  phone: string;
  email?: string;
  code?: string;
  photo?: string;
  territory?: string;
  territories?: string[];
  division?: string;
  team?: string;
  designation?: string;
  employmentType?: 'full_time' | 'part_time' | 'contract' | 'other';
  backupMrId?: string | null;
  defaultVisitTypes?: string[];
  targetConfig?: { sales?: number; visits?: number; newDoctors?: number; followUps?: number; orders?: number };
  reportingTo?: { _id: string; name: string; email: string } | null;
  dateOfJoining?: string;
  isActive: boolean;
  monthlyTarget: number;
  address?: string;
  alternatePhone?: string;
  notes?: string;
  createdAt: string;
};

export type MrDailyLog = {
  _id: string;
  mrId: string;
  date: string;
  checkIn: { time?: string; latitude?: number; longitude?: number; photo?: string; location?: string };
  checkOut: { time?: string; latitude?: number; longitude?: number; photo?: string; location?: string };
  startKmReading?: number;
  endKmReading?: number;
  totalDistance?: number;
  gpsDistance?: number;
  status: 'checked_in' | 'checked_out';
  notes?: string;
};

export type MrVisit = {
  _id: string;
  mrId: string | { _id: string; name: string; code?: string; phone?: string };
  dailyLogId?: string;
  date: string;
  doctorId?: string;
  doctorName: string;
  clinicName?: string;
  specialization?: string;
  address?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  checkIn: { time?: string; photo?: string };
  checkOut: { time?: string; photo?: string };
  purpose: string;
  visitType?: string;
  outcome?: string;
  followUpAt?: string | null;
  sampleDetails?: { productId?: string | { _id: string; name?: string }; name?: string; qty?: number }[];
  promotedProducts?: { productId?: string; name?: string; response?: string }[];
  orderTaken: boolean;
  orderAmount: number;
  feedback?: string;
  doctorVerified: boolean;
  status: string;
  notes?: string;
};

export type Doctor = {
  _id: string;
  name: string;
  clinicName?: string;
  specialization?: string;
  specialty?: string;
  category?: 'A' | 'B' | 'C' | '';
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
  birthday?: string | Date;
  anniversary?: string | Date;
  preferredTime?: string;
  preferredVisitDay?: string;
  monthlySampleQuota?: number | null;
  assignedMrId?: string | { _id: string; name?: string } | null;
  areaName?: string;
  linkedContactId?: string;
  linkedCustomerId?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type MrExpense = {
  _id: string;
  mrId: string | { _id: string; name: string; code?: string; phone?: string };
  date: string;
  category: string;
  amount: number;
  description?: string;
  receiptUrl?: string;
  latitude?: number;
  longitude?: number;
  location?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'reversed';
  createdBy?: string | null;
  createdByName?: string;
  cancelledBy?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string;
  approvedBy?: { _id: string; name?: string } | null;
  approvedAt?: string;
  rejectionReason?: string;
  reversedBy?: string | { _id: string; name?: string } | null;
  reversedAt?: string | null;
  reversalReason?: string;
  reversalReference?: string;
};

export type MrDashboardSummary = {
  mrs: {
    _id: string;
    name: string;
    code?: string;
    phone: string;
    photo?: string;
    territory?: string;
    monthlyTarget: number;
    visits: number;
    orders: number;
    orderValue: number;
    expenses: number;
    daysWorked: number;
    totalDistance: number;
  }[];
  totals: { visits: number; orders: number; orderValue: number; expenses: number; distance: number };
};

export type CampaignAnalytics = {
  impressions: number;
  clicks: number;
  leads: number;
  conversions: number;
  revenue: number;
};

/** Visible to every `campaign:view` holder: the document's own budget and spend, summed. */
export type CampaignTotals = { campaigns: number; budget: number; spent: number };

/** `GET /campaigns/analytics` — needs `campaign:analytics`, because it reads `analytics.*`.
 *  `ctr` and `conversionRate` are percentages; `returnOnSpend` is a ratio (revenue per rupee
 *  spent), so it prints as a multiple, not with a percent sign. */
export type CampaignPerformance = {
  totals: CampaignAnalytics & {
    campaigns: number;
    budget: number;
    spent: number;
    ctr: number;
    conversionRate: number;
    returnOnSpend: number;
  };
  byPlatform: { platform: string; campaigns: number; spent: number; leads: number; revenue: number }[];
  generatedAt: string;
};

export type Campaign = {
  _id: string;
  name: string;
  platform: 'social_media' | 'email' | 'sms' | 'whatsapp' | 'google' | 'other';
  status: 'draft' | 'scheduled' | 'running' | 'paused' | 'completed' | 'cancelled';
  startDate: string | null;
  endDate: string | null;
  budget: number;
  spent: number;
  targetAudience: string;
  content: string;
  notes: string;
  // Omitted by the server for callers without campaign:analytics.
  analytics?: CampaignAnalytics;
  createdBy: { _id: string; name: string; email: string } | null;
  launchedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

// A campaign payment. `spent` on the campaign is the sum of the posted lines.
export type CampaignSpendLine = {
  _id: string;
  campaignId: string;
  amount: number;
  date: string;
  vendorName: string;
  paymentMode: 'cash' | 'bank_transfer' | 'upi' | 'cheque';
  reference: string;
  notes: string;
  journalEntryId: string | null;
  /** True when a journal entry exists; false when the line is recorded but not posted. */
  posted: boolean;
  ledgerStatus: 'posted' | 'reversed';
  reversalReason: string;
  createdAt: string;
};

export type MrSampleStock = {
  _id: string;
  mrId: string;
  productId: string | {
    _id: string;
    name?: string;
    sku?: string;
    productType?: string;
    packing?: number;
    stockLevel?: number;
  };
  qty: number;
  lastIssuedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type MrpDrivenByProduct = {
  productId: string;
  productName: string;
  shortfallUnits: number;
  requiredQtyForProduct: number;
};

export type MrpSuggestion = {
  rawMaterialId: string;
  rawMaterialName: string;
  unit: string;
  category?: string;
  requiredForProduction: number;
  currentAvailableStock: number;
  minReorderThreshold: number;
  suggestedPurchaseQty: number;
  drivenByProducts: MrpDrivenByProduct[];
  preferredVendor: {
    vendorId: string | null;
    vendorName: string;
  };
};

export type MrpResponse = {
  generatedAt: string;
  suggestions: MrpSuggestion[];
};

export interface CreditNote {
  _id: string;
  noteNo: string;
  type: 'credit_note' | 'debit_note';
  partyType: 'Customer' | 'Vendor';
  partyId?: string;
  partyName: string;
  invoiceNo?: string;
  baseAmount?: number;
  taxAmount?: number;
  gstRate?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  totalAmount: number;
  reason?: string;
  status: 'draft' | 'finalized' | 'cancelled';
  date: string;
}

export interface StockTransfer {
  _id: string;
  transferNo: string;
  fromWarehouseId: string;
  fromWarehouseName: string;
  toWarehouseId: string;
  toWarehouseName: string;
  items: {
    productId: string;
    productName: string;
    qtyBoxes: number;
    packing: number;
    batchNo: string;
  }[];
  status: 'pending' | 'in_transit' | 'completed' | 'cancelled';
  notes?: string;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  challanId?: string;
  challanNo?: string;
  shippedAt?: string;
  receivedAt?: string;
  cancelledAt?: string;
  createdAt?: string;
}

export type StockReceiptInput = {
  warehouseId: string;
  productId: string;
  qtyBoxes: number;
  reference?: string;
  note?: string;
  createdBy?: string;
  vendorId?: string;
  vendorName?: string;
  packing?: number;
  batchNo?: string;
  mfgDate?: string;
  expiryDate?: string;
  createdAt?: string;
};

export type StockAdjustmentInput = {
  qtyBoxes: number;
  type: string;
  reference?: string;
  note?: string;
  createdBy?: string;
  createdAt?: string;
};

export type InventoryDiscrepancyRow = {
  warehouseId: string;
  productId?: string;
  rawMaterialId?: string;
  vendorId?: string;
  packing?: number;
  batchNo?: string;
  storedQty?: number;
  ledgerQty?: number;
  difference: number;
};

export type OrphanPostedChallan = {
  _id: string;
  challanNo?: string;
};

export type InventoryReconciliationReport = {
  ok: boolean;
  complete: boolean;
  truncated: boolean;
  discrepancies: InventoryDiscrepancyRow[];
  rawMaterialDiscrepancies: InventoryDiscrepancyRow[];
  orphanPostedChallans: OrphanPostedChallan[];
  checkedInventorySlots: number;
  checkedLedgerRows: number;
  checkedRawMaterialLedgerRows: number;
  checkedRawMaterialLots: number;
  checkedFinalizedChallans: number;
  discrepancyCounts: {
    inventory: number;
    rawMaterials: number;
    orphanPostedChallans: number | null;
  };
};
