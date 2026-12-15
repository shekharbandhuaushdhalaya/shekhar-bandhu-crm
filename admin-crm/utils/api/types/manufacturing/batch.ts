import type { BatchProduction, BillOfMaterials } from './core';

// --- Batch, pack-serial and QC payloads ---
export interface BillOfMaterialsPage {
  data: BillOfMaterials[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** The batch list skips `page`-style counters and reports `skip` instead. */
export interface BatchProductionPage {
  data: BatchProduction[];
  total: number;
  limit: number;
  skip: number;
}

/** A pack label as the serialisation route projects it. The id is `id`, not `_id`, and the QR
 *  is rendered server-side so the signing secret never reaches the client. */
export interface PackSerial {
  id: string;
  serial: string;
  batchNo: string;
  status: 'active' | 'revoked';
  issuedAt: string;
  scanCount: number;
  lastScannedAt: string | null;
  verifyUrl: string | null;
  qrImageDataUrl: string | null;
}

export interface PackSerialPage {
  batchId: string;
  batchNo: string;
  items: PackSerial[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PackSerialGeneration {
  batchId: string;
  batchNo: string;
  inserted: number;
  total: number;
  sourceStockRows: number;
  expectedPackCount: number;
}

export interface PackSerialRevocation {
  success: boolean;
  serial: string;
  revokedAt: string;
}

export interface BatchQcApprovalResult {
  batch: BatchProduction;
  message: string;
}

export interface BatchCompletionChallan {
  _id: string;
  challanNo: string;
  status: string;
  challanType: string;
  sourceWarehouseId: string;
  sourceWarehouseName: string;
  destinationWarehouseId: string;
  destinationWarehouseName: string;
}

export interface BatchCompletionResult {
  batch: BatchProduction;
  challan: BatchCompletionChallan | null;
}

export interface BatchQcTestResult {
  code: string;
  result: string;
  status: 'pass' | 'fail';
}

export interface BatchQcDeviationRef {
  id: string;
  deviationNo: string;
  sourceTestCode: string;
}

export interface BatchQcTestsResult {
  batch: BatchProduction;
  qcStatus: string;
  mandatoryTests: number;
  recordedTests: number;
  mandatoryTestsPassed: boolean;
  /** True when a recorded test failed and the batch is now on QC hold. */
  deviationRequired: boolean;
  deviations: BatchQcDeviationRef[];
  message: string;
}

export interface BatchLifecycleCockpit {
  batch: {
    id: string;
    batchNo: string;
    product: { _id: string; name?: string; sku?: string } | string | null;
    status: string;
    plannedQty: number;
    actualYieldQty: number;
    mfgDate: string | null;
    expiryDate: string | null;
  };
  lifecycle: {
    bmr: { approved: boolean; approvedBy: string | null; approvedAt: string | null };
    production: {
      totalStages: number;
      completedStages: number;
      skippedStages: number;
      pendingStages: number;
      failedStages: number;
      qcStageStatus: string;
    };
    qc: { status: string; specificationVersion: string; mandatoryTestCount: number; missingTests: string[]; failedTestCount: number };
    qa: { approved: boolean; approvedBy: string; approvedAt: string | null };
    marketRelease: { released: boolean; releasedBy: string; releasedAt: string | null };
    qr: { issued: boolean; issuedAt: string | null; revoked: boolean; revokedAt: string | null };
  };
  qualityEvidence: {
    lineClearances: Array<{ phase: string; complete: boolean; submittedAt: string | null; verifiedAt: string | null; clearedAt: string | null }>;
    dispensing: { total: number; verified: number; pending: number; rejected: number };
    retentionSamples: { total: number; currentlyValid: number; issues: string[] };
    openDeviations: Array<{ id: string; deviationNo: string; deviationType: string; status: string; description: string }>;
    recalls: Array<{ id: string; recallNo: string; status: string; severity: string; initiatedAt: string | null }>;
  };
  traceability: {
    consumedMaterialLots: number;
    reservedMaterialLots: number;
    finishedStock: { entryCount: number; quantityBoxes: number; blockedEntryCount: number };
    dispatchDocuments: Array<{
      id: string;
      challanNo: string;
      type: string;
      status: string;
      inventoryPostingStatus: string;
      date: string | null;
      destination: string;
      partyName: string;
    }>;
    physicalDispatches: Array<{
      id: string;
      dispatchNo: string;
      challanNo: string;
      invoiceNo: string;
      customerName: string;
      status: string;
      dispatchDate: string | null;
      deliveredAt: string | null;
      totalBoxes: number;
    }>;
    saleInvoices: Array<{ id: string; invoiceNo: string; date: string | null; customerName: string; amount: number; status: string }>;
  };
  releaseReadiness: { ready: boolean; blockers: string[] };
}
