export interface PurchaseOrderItem {
  rawMaterialId?: string | null;
  productId?: string | null;
  name: string;
  qtyOrdered: number;
  qtyReceived: number;
  unitPrice: number;
  unit: string;
  hsnCode: string;
  gstRate: number;
}

export interface PurchaseOrder {
  _id: string;
  poNo: string;
  vendorId: string;
  vendorName: string;
  sourceRequisitionId?: string | null;
  sourceQuotationId?: string | null;
  procurementExceptionReason?: string;
  orderDate: string;
  expectedDeliveryDate: string | null;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  status: 'draft' | 'approved' | 'partially_received' | 'completed' | 'cancelled';
  notes: string;
  items: PurchaseOrderItem[];
  approvedBy: string;
  approvedAt: string | null;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PurchaseRequisitionItem {
  itemType: 'raw_material' | 'finished_product';
  rawMaterialId?: string | null;
  productId?: string | null;
  name: string;
  qtyRequested: number;
  unit: string;
  estimatedUnitPrice?: number | null;
  notes?: string;
}

export interface PurchaseRequisition {
  _id: string;
  requisitionNo: string;
  requestedByUserId: string;
  requestedByName: string;
  department: string;
  requiredByDate: string | null;
  justification: string;
  items: PurchaseRequisitionItem[];
  status: 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'converted' | 'cancelled';
  submittedAt: string | null;
  approvedByName: string;
  approvedAt: string | null;
  rejectedByName: string;
  rejectedAt: string | null;
  rejectionReason: string;
  selectedQuotationId: string | null;
  purchaseOrderId: string | null;
  createdAt?: string;
}

export interface PurchaseRequisitionPage {
  items: PurchaseRequisition[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SupplierQuotationItem {
  itemType: 'raw_material' | 'finished_product';
  rawMaterialId?: string | null;
  productId?: string | null;
  name: string;
  qtyQuoted: number;
  unit: string;
  unitPrice: number;
  gstRate: number;
  lineBase: number;
  lineTax: number;
}

export interface SupplierQuotation {
  _id: string;
  quotationNo: string;
  requisitionId: string;
  vendorId: string;
  vendorName: string;
  vendorQuoteReference: string;
  quoteDate: string;
  validUntil: string;
  items: SupplierQuotationItem[];
  subtotal: number;
  taxAmount: number;
  freightAmount: number;
  otherCharges: number;
  totalAmount: number;
  deliveryLeadTimeDays: number;
  paymentTerms: string;
  evidenceRef: string;
  notes: string;
  status: 'pending_review' | 'selected' | 'rejected' | 'expired' | 'converted';
  submittedByUserId: string;
  submittedByName: string;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNotes: string;
  rejectionReason: string;
  createdAt?: string;
}

export interface SupplierQuotationList {
  requisitionId: string;
  requisitionNo: string;
  selectedQuotationId: string | null;
  quotations: Array<SupplierQuotation & {
    /** Landed cost the route computes for comparison; it is not an award. */
    landedCost: number;
    isLowestLandedCost: boolean;
  }>;
}

export interface SupplierQuotationSelection {
  quotation: SupplierQuotation;
  requisition: PurchaseRequisition;
}

export interface RawMaterialQualitySpecificationTest {
  code: string;
  name: string;
  category: string;
  specification: string;
  unit: string;
  methodReference: string;
  mandatory: boolean;
}

export interface RawMaterialQualitySpecification {
  _id: string;
  rawMaterialId: string;
  materialName: string;
  materialSku: string;
  materialType: string;
  pharmacopoeialStandard: string;
  monographReference: string;
  specificationVersion: string;
  effectiveDate: string;
  status: 'draft' | 'approved' | 'superseded';
  tests: RawMaterialQualitySpecificationTest[];
  sourceNote: string;
  createdByUserId: string | null;
  createdByName: string;
  approvedByUserId: string | null;
  approvedByName: string;
  approvedAt: string | null;
  createdAt?: string;
}

export interface QuarantineInspectionResult {
  testCode: string;
  testName: string;
  methodReference: string;
  specification: string;
  result: string;
  unit?: string;
  outcome: 'pass' | 'fail';
  evidenceRef?: string;
}

export interface RawMaterialQuarantineLot {
  _id: string;
  quarantineLotNo: string;
  herbName: string;
  botanicalName: string;
  batchNo: string;
  supplierName: string;
  qty: number;
  unit: string;
  receivedDate: string;
  quarantineStatus: 'under_testing' | 'released' | 'rejected';
  testReportNo: string;
  qcSpecificationVersion: string;
  qcSpecificationTests: RawMaterialQualitySpecificationTest[];
  inspectionRecordedByUserId: string | null;
  inspectionRecordedByName: string;
  inspectionRecordedAt: string | null;
  inspectionResults: QuarantineInspectionResult[];
  testingDate: string | null;
  expiryDate: string | null;
  testedBy: string;
  releasedBy: string;
  remarks: string;
  rawMaterialId: string;
  rawMaterialEntryId: string;
  createdAt?: string;
}

export interface RawMaterialQuarantinePage {
  items: RawMaterialQuarantineLot[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface GoodsReceivedNoteItem {
  poItemId: string;
  rawMaterialId?: string | null;
  productId?: string | null;
  name: string;
  qtyReceived: number;
  qtyAccepted: number;
  qtyRejected: number;
  batchNo: string;
  supplierCoaRef: string;
  supplierCoaNo: string;
  supplierCoaDate: string | null;
  supplierCoaLabName: string;
  supplierCoaBatchNo: string;
  supplierCoaDocumentRef: string;
  supplierCoaReviewStatus: 'not_reviewed' | 'reviewed';
  supplierCoaReviewedByName: string;
  supplierCoaReviewedAt: string | null;
  mfgDate: string | null;
  expiryDate: string | null;
  rejectionReason: string;
}

export interface GoodsReceivedNote {
  _id: string;
  grnNo: string;
  poId: string;
  poNo: string;
  vendorId: string;
  vendorName: string;
  warehouseId: string;
  receivedDate: string;
  gateEntryNo: string;
  vehicleNo: string;
  driverName: string;
  transporterName: string;
  eWayBillNo: string;
  gateInAt: string | null;
  grossWeight: number;
  tareWeight: number;
  netWeight: number;
  weightUnit: 'kg' | 'g' | 'mt';
  weighmentSlipRef: string;
  status: 'draft' | 'pending_verification' | 'verified' | 'rejected';
  receivedByUserId: string;
  receivedByName: string;
  verifiedByName: string;
  verifiedAt: string | null;
  verificationNotes: string;
  rejectionReason: string;
  returnReservationVersion: number;
  replacementReservationVersion: number;
  notes: string;
  items: GoodsReceivedNoteItem[];
  createdAt?: string;
}

export interface GoodsReceivedNotePage {
  items: GoodsReceivedNote[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SupplierReturn {
  _id: string;
  returnNo: string;
  grnId: string;
  grnNo: string;
  poId: string;
  poNo: string;
  vendorId: string;
  vendorName: string;
  itemIndex: number;
  returnType: 'rejected_quantity' | 'accepted_stock';
  rawMaterialId?: string | null;
  productId?: string | null;
  itemName: string;
  batchNo: string;
  qty: number;
  unit: string;
  reason: string;
  resolutionType: 'return_to_supplier' | 'replacement_requested' | 'debit_note_requested';
  status: 'pending_approval' | 'approved' | 'rejected' | 'dispatched' | 'closed' | 'cancelled';
  requestedByName: string;
  reviewedByName: string;
  reviewedAt: string | null;
  reviewNotes: string;
  rejectionReason: string;
  dispatchRef: string;
  dispatchedByName: string;
  dispatchedAt: string | null;
  supplierReference: string;
  replacementBatchNo: string;
  replacementGrnNo: string;
  supplierDebitNoteRef: string;
  supplierDebitNoteDate: string | null;
  resolvedByName: string;
  resolvedAt: string | null;
  createdAt?: string;
}
