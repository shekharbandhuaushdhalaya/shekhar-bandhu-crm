import type { BatchProduction, RawMaterial } from './core';

// --- Computed reconciliation, job-work and e-signature payloads ---
export interface MaterialConsumptionReconciliation {
  ok: boolean;
  checkedBatches: number;
  reconciledBatches: number;
  discrepancyBatches: number;
  discrepancyCount: number;
  consumptionVariances: Array<{ batchNo: string; lines: Array<{ name: string; status: string }> }>;
  varianceLineCount: number;
  truncated: boolean;
  discrepancies: Array<{ batchNo: string; issueCodes: string[]; issueCount: number }>;
}

export interface PackagingReconciliationItem {
  rawMaterialId: string;
  materialName: string;
  qtyIssued: number;
  qtyUsed: number;
  qtyDamaged: number;
  qtyReturnedToStore: number;
  unaccountedQty: number;
  discrepancyPct: number;
  discrepancyFlagged: boolean;
  auditStatus: string;
  reconciled: boolean;
  reconciledByName: string;
  reconciledAt: string | null;
  discrepancyNote: string;
}

export interface PackagingReconciliationResult {
  success: boolean;
  batchId: string;
  overallAuditStatus: string;
  reconciledItems: PackagingReconciliationItem[];
}

export interface PackagingReconciliationReport {
  documentType: string;
  title: string;
  notice: string;
  officialRegulatoryReport: boolean;
  firmDetails: { name: string | null; address: string | null; manufacturingLicenseNo: string | null; gmpCertificateNo: string | null };
  batchDetails: { batchNo: string | null; productName: string | null; status: string | null; manufacturingDate: string | null; expiryDate: string | null };
  auditSummary: { totalPackagingItems: number; auditResult: string; maxDiscrepancyPct: number | null };
  reconciliationItems: PackagingReconciliationItem[];
}

export interface JobWorkOrderSummary {
  batchNo: string;
  productName: string;
  jobWorkerName: string;
  dispatchedQty: number;
  receivedQty: number;
  conversionLossPct: number;
  jobWorkCharges: number;
  status: string;
}

export interface JobWorkSummary {
  totalJobWorkOrders: number;
  totalJobWorkCharges: number;
  averageConversionLossPct: number;
  orders: JobWorkOrderSummary[];
}

export interface JobWorkDispatchResult {
  success: boolean;
  message: string;
  challanNo: string;
  batch: BatchProduction;
}

export interface JobWorkReceiveResult {
  success: boolean;
  message: string;
  batch: BatchProduction;
}

export interface BmrDualEsignResult {
  success: boolean;
  auditRecorded: boolean;
  stage: { name: string; status: string };
  message: string;
}

export interface BatchComplaintCluster {
  _id: string;
  complaintCount: number;
  productName: string;
  lastComplaintDate: string;
  complaints: Array<{ id: string; complaintNo: string; customerName: string; description: string }>;
  autoCapaTriggered: boolean;
}

export interface RawMaterialPage {
  data: RawMaterial[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Result of a manual stock correction; `diff` is signed (negative = written off). */
export interface RawMaterialStockAdjustment {
  message: string;
  diff?: number;
  currentStock?: number;
  newStock?: number;
  stockLevel?: number;
}

/** One MR-to-doctor sample handover, costed from the MR bag's purchase-rate basis. */
export interface MrSampleIssuance {
  _id: string;
  mrId: string;
  visitId: string | null;
  doctorId: string;
  productId: string;
  qty: number;
  unitCost: number | null;
  costStatus: string;
  date: string;
}

/** One entry of `POST /bom`'s optional `stages` list; the route turns `targetDurationDays` into stage hours. */
export interface BomStageInput {
  name: string;
  targetDurationDays?: number;
}

/** Body of `POST /manufacturing/quality-specifications`. */
export interface QualitySpecificationInput {
  productId?: string;
  systemOfMedicine?: string;
  dosageForm?: string;
  pharmacopoeialStandard?: string;
  monographReference?: string;
  specificationVersion?: string;
  effectiveDate?: string | number;
  tests?: unknown[];
  sourceNote?: string;
}

/** Body of `POST /manufacturing/equipment`. */
export interface ManufacturingEquipmentInput {
  code: string;
  name: string;
  category: 'mixer' | 'drier' | 'pulverizer' | 'tableting' | 'filling' | 'packaging' | 'qc_instrument' | 'other';
  manufacturingUnitId: string;
  calibrationFrequencyDays?: number;
  notes?: string;
}

/** Body of `POST /manufacturing/equipment/:id/calibrate`. */
export interface EquipmentCalibrationInput {
  certificateNo?: string | number;
  certificateRef?: string;
  calibratedOn?: string | number;
  nextCalibrationDue?: string | number;
  notes?: string;
}

/** Body of `POST /batch-productions/:id/job-work/dispatch`. */
export interface JobWorkDispatchInput {
  jobWorkerId?: string;
  jobWorkerName?: string;
  expectedYieldQty?: number | string;
  jobWorkCharges?: unknown;
}

/** Body of `POST /batch-productions/:id/job-work/receive`. */
export interface JobWorkReceiveInput {
  receivedYieldQty?: number | string;
  jobWorkerCertificateRef?: string;
  coaDocumentRef?: string;
  status?: string;
}

/** Body of `POST /batch-productions/:id/stages/:index/dual-esign`. */
export interface BmrDualEsignInput {
  role?: string;
  comments?: string;
}

/** A doctor row from `GET /medical-reps/tour-plans/suggest`. */
export interface TourPlanDoctorSuggestion {
  _id: string;
  name: string;
  clinicName: string;
  specialization: string;
  category: string;
  preferredTime: string;
  preferredVisitDay: string;
  address: string;
  city: string;
  latitude?: number;
  longitude?: number;
  distanceKm: number | null;
}

/** A draft plan created by `POST /analytics/material-requirements-plan/create-production-plans`. */
export interface MrpCreatedPlan {
  _id: string;
  planNo: string;
  title: string;
  status: string;
  [key: string]: unknown;
}
