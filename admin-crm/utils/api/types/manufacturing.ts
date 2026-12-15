export type RawMaterial = {
  _id: string;
  name: string;
  materialType?: 'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other';
  packagingType?: string;
  materialGrade?: string;
  specification?: string;
  sku: string;
  unit: string;
  category?: string;
  minReorder: number;
  stockLevel?: number;
  botanicalName?: string;
  acceptedScientificName?: string;
  family?: string;
  genus?: string;
  species?: string;
  botanicalAuthority?: string;
  taxonomicRank?: string;
  taxonomicStatus?: string;
  botanicalSynonyms?: string[];
  commonNames?: string[];
  taxonomySource?: string;
  taxonomyVerifiedAt?: string;
  therapeuticUses?: string[];
  rasa?: string[];
  virya?: string;
  vipaka?: string;
  guna?: string[];
  dosage?: string;
  botanicalDescription?: string;
  partUsed?: string;
  pharmacopoeialStandard?: string;
  monographRef?: string;
  isScheduleE1?: boolean;
  cleaningLossPercent?: number;
};

export type RawMaterialEntry = {
  _id: string;
  rawMaterialId: string | { _id: string; name: string; sku: string; unit: string; category?: string; botanicalName?: string };
  batchNo: string;
  qty: number;
  reservedQty?: number;
  qcStatus?: 'under_test' | 'approved' | 'rejected';
  purchaseRate: number;
  vendorId?: string;
  vendorName?: string;
  expiryDate?: string;
  createdAt: string;
  warehouseId?: string;
  warehouseName?: string;
};

export type BOMIngredient = {
  rawMaterialId: string | { _id: string; name: string; sku: string; unit: string };
  qtyRequired: number;
  itemType?: 'formulation' | 'packaging';
  stageName?: string;
  isPrintedMaterial?: boolean;
};

export type BillOfMaterials = {
  _id: string;
  productId: string | { _id: string; name: string; sku: string; size?: string };
  batchYieldSize: number;
  ingredients: BOMIngredient[];
  isActive?: boolean;
  productionNotes?: string;
  overheadCost?: number;
  stages?: { name: string; targetDurationDays?: number }[];
  defaultProductionType?: 'in_house' | 'job_work';
  defaultJobWorkMode?: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  defaultPackagingMode?: 'packed_by_vendor' | 'self_packed';
  defaultJobWorkerId?: string | null;
  recipeName?: string;
  isDefault?: boolean;
  formulationBasis?: number;
  formulationBasisUnit?: string;
};

export type ManufacturingStage = {
  name: string;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped' | 'failed';
  startedAt?: string;
  completedAt?: string;
  completedBy?: string;
  performedByName?: string;
  verifiedByName?: string;
  targetDurationDays?: number;
  targetDurationHours?: number;
  targetCompletionDate?: string | null;
  notes?: string;
  inputQty?: number;
  outputQty?: number;
  lossQty?: number;
  lossPercent?: number;
  lossReason?: string;
};

export type BatchProductionIngredient = {
  rawMaterialId: string | { _id: string; name: string; sku: string; unit: string; category?: string };
  rawMaterialEntryId: string | { _id: string };
  qtyConsumed: number;
  batchNo: string;
  stageIndex?: number;
};

export type BatchProductionYield = {
  productId: string | { _id: string; name?: string; sku?: string; size?: string; packing?: number };
  actualYieldQty: number;
  packing?: number;
  size?: string;
  productName?: string;
};

export type BatchProductionPlannedYield = {
  productId: string | { _id: string; name?: string; sku?: string; size?: string };
  plannedQty: number;
  size?: string;
};

export type MaterialDispensingItem = {
  rawMaterialId: string | { _id: string; name?: string; unit?: string; sku?: string };
  rawMaterialEntryId: string | { _id: string };
  materialName: string;
  lotNo: string;
  qtyDispensed: number;
  qtyWasted: number;
  wastageReason: string;
  unit: string;
};

/** What the client posts: the server resolves materialName and lotNo from the entry. */
export type MaterialDispensingInput = {
  rawMaterialId: string;
  rawMaterialEntryId: string;
  qtyDispensed: number;
  qtyWasted: number;
  wastageReason: string;
  unit: string;
};

export type MaterialDispensing = {
  _id: string;
  dispensingNo: string;
  batchId: string;
  batchNo: string;
  stageIndex: number;
  stageName: string;
  items: MaterialDispensingItem[];
  status: 'pending_verification' | 'verified' | 'rejected';
  dispensedBy: string;
  dispensedByName: string;
  dispensedAt: string;
  verifiedBy?: string | null;
  verifiedByName?: string;
  verifiedAt?: string | null;
  verificationNotes?: string;
};

export type BatchIngredientReservation = {
  rawMaterialId: string | { _id: string; name?: string; unit?: string; sku?: string };
  rawMaterialEntryId: string | { _id: string };
  qtyReserved: number;
  batchNo: string;
  stageName?: string;
};

export type BatchProduction = {
  _id: string;
  batchNo: string;
  productId: string | { _id: string; name: string; sku: string; size?: string; packing?: number; price?: number };
  bomId?: string;
  plannedQty: number;
  actualYieldQty: number;
  status: 'draft' | 'in_progress' | 'qc_hold' | 'completed' | 'cancelled';
  stages: ManufacturingStage[];
  wasteQty: number;
  wasteReason: string;
  variancePercent: number;
  ingredientsConsumed: BatchProductionIngredient[];
  manufacturingUnitId?: string;
  manufacturingUnitName?: string;
  startDate?: string;
  endDate?: string;
  qcNotes?: string;
  qcPassedBy?: string;
  rawMaterialCost?: number;
  unitProductionCost?: number;
  createdAt: string;
  productionType?: string;
  overheadCost?: number;
  qcParameters?: {
    organoleptic?: string;
    moistureContent?: number;
    ashValue?: number;
    pHValue?: number;
    disintegrationTime?: number;
    heavyMetals?: string;
    microbialLimit?: string;
    labReportRef?: string;
  };
  supportingDocuments?: { name: string; url: string; uploadedAt?: string }[];
  bomSnapshot?: {
    recipeName?: string;
    recipeVersion?: string;
    ingredients?: {
      rawMaterialId: string | { _id: string; name: string; sku: string; unit: string };
      itemType?: string;
      qtyRequired: number;
      qtyRequiredForBatch?: number;
      stageName?: string;
    }[];
    stages?: { name: string; targetDurationDays?: number }[];
    formulationBasis?: number;
    formulationBasisUnit?: string;
  };
  yields?: BatchProductionYield[];
  plannedYields?: BatchProductionPlannedYield[];
  packagingMode?: 'packed_by_vendor' | 'self_packed';
  ingredientsReserved?: BatchIngredientReservation[];
  packagingDeducted?: boolean;
  jobWorkerId?: string;
  releasedBy?: string | null;
  releasedByName?: string;
  releasedAt?: string | null;
  qcStatus?: 'pending' | 'pending_qa_review' | 'approved' | 'rejected';
  qcTests?: BatchQcTest[];
  qcSpecificationId?: string | null;
  qcSpecificationVersion?: string;
  qcPassedByUser?: string | null;
  qcApprovedByName?: string;
  qcApprovedAt?: string | null;
};

export type Complaint = {
  _id: string;
  complaintNo: string;
  type: 'complaint' | 'return' | 'exchange';
  customerId?: string;
  customerName: string;
  customerPhone: string;
  invoiceId?: string;
  invoiceNo: string;
  productName: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high';
  resolution: string;
  resolvedBy: string;
  resolvedAt?: string;
  assignedTo: string;
  createdAt: string;
};

export type SampleItem = {
  productId?: string;
  productName: string;
  qty: number;
  size?: string;
  mrp: number;
};

export type Sample = {
  _id: string;
  sampleNo: string;
  givenTo: string;
  designation: string;
  phone: string;
  location: string;
  purpose: string;
  items: SampleItem[];
  totalMrpValue: number;
  givenBy: string;
  date: string;
  followUpDate?: string;
  notes: string;
  status: 'given' | 'follow_up_done' | 'converted' | 'no_response';
  createdAt: string;
};

export type SalesTarget = {
  _id: string;
  agentId: string;
  agentName: string;
  month: number;
  year: number;
  targetAmount: number;
  notes: string;
  createdAt: string;
};

export type CommissionReport = {
  commissionRate: number;
  agents: {
    agentName: string;
    totalSales: number;
    invoiceCount: number;
    commission: number;
  }[];
};

export type StockMovementItem = {
  productId?: string;
  productName: string;
  qty: number;
  packing?: number;
  rate?: number;
  discountPercent?: number;
  gstRate?: number;
  batchNo?: string;
  mfgDate?: string;
  expiryDate?: string;
  mrp?: number;
  hsnCode?: string;
  size?: string;
};

export type StockMovement = {
  _id: string;
  docNo: string;
  direction: 'in' | 'out';
  type: 'sale' | 'sample' | 'order' | 'return' | 'purchase' | 'transfer_out' | 'transfer_in' | 'damage' | 'production';
  billingMode?: 'cash' | 'regular';
  date: string;
  warehouseId?: string;
  warehouseName?: string;
  partyType?: 'customer' | 'mr' | 'vendor' | '';
  partyId?: string;
  partyName?: string;
  partyGstin?: string;
  partyAddress?: string;
  items: StockMovementItem[];
  baseAmount?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  roundOff?: number;
  totalAmount: number;
  isFree?: boolean;
  status: 'draft' | 'dispatched' | 'received' | 'cancelled';
  convertedToInvoice?: boolean;
  invoiceId?: string;
  invoiceNo?: string;
  sourceDocType?: string;
  sourceDocId?: string;
  notes?: string;
  medicalRepName?: string;
  doctorName?: string;
  transporter?: string;
  courierName?: string;
  lrNo?: string;
  vehicleNo?: string;
  trackingId?: string;
  totalBoxes?: number;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
};

export type Dispatch = {
  _id: string;
  dispatchNo: string;
  invoiceId?: string;
  invoiceNo: string;
  challanId?: string;
  challanNo?: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  dispatchDate: string;
  transporter: string;
  lrNo: string;
  vehicleNo: string;
  courierName: string;
  trackingId: string;
  trackingUrl: string;
  totalBoxes: number;
  totalWeight: string;
  freightCharge: number;
  status: 'pending' | 'dispatched' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'returned';
  deliveredAt?: string;
  notes: string;
  createdAt: string;
};

export type DeadStockItem = {
  productId: string;
  productName: string;
  productSku: string;
  price: number;
  size: string;
  warehouseId: string;
  warehouseName: string;
  qtyBoxes: number;
  stockValue: number;
  lastMovementDate: string;
  daysSinceMovement: number;
};

export type ExpiryAlert = {
  _id: string;
  warehouseName: string;
  productType: string;
  size: string;
  batchNo: string;
  qtyBoxes: number;
  expiryDate: string;
  daysToExpiry: number;
  status: 'expired' | 'expiring_soon';
};

/** One consumed material on the BMR, enriched with its pharmacopoeia reference. */
export type BmrIngredient = {
  name: string | null;
  botanicalName: string | null;
  partUsed: string | null;
  pharmacopoeialStandard: string | null;
  monographRef: string | null;
  pharmacopoeiaReference: {
    source: string | null;
    verified: boolean;
    standard: string | null;
    monographRef: string | null;
  } | null;
  isScheduleE1: boolean;
  code: string | null;
  rawMaterialId: string | null;
  rawMaterialEntryId: string | null;
  stockLotNo: string | null;
  batchNo: string | null;
  qtyConsumed: number | null;
  qtyWasted: number;
  wastageReason: string | null;
  unit: string | null;
  purchaseRate: number | null;
  itemCost: number | null;
  stageIndex: number | null;
  dispensingNo: string | null;
};

export type BmrYield = {
  productId: string | null;
  plannedQty?: number | null;
  actualYieldQty?: number | null;
  packing?: number | null;
  size: string | null;
  productName: string | null;
};

export type BmrLineClearance = {
  _id?: string;
  phase: 'manufacturing' | 'filling' | 'packing';
  cleared: boolean;
  previousBatchNo: string;
  notes: string;
  submittedByName: string;
  submittedAt: string | null;
  clearedByName: string;
  clearedAt: string | null;
  verifiedByName: string;
  verifiedAt: string | null;
};

export type BatchQcTest = {
  code: string;
  name: string;
  category?: string;
  specification?: string;
  unit?: string;
  methodReference?: string;
  result?: string | null;
  numericResult?: number | null;
  status: 'not_tested' | 'pending' | 'pass' | 'fail';
  testedByName?: string;
  testedAt?: string | null;
  remarks?: string;
  attemptNo?: number;
};

export type BmrLabelReconciliationRow = {
  rawMaterialId: string;
  name: string;
  qtyIssued: number;
  qtyUsed: number;
  qtyDamaged: number;
  qtyReturnedToStore: number;
  unaccountedQty: number;
  discrepancyPct: number;
  discrepancyFlagged: boolean;
  auditStatus: 'passed' | 'flagged' | 'pending';
  reconciled: boolean;
  reconciledAt?: string | null;
};

export type BmrRetentionSample = {
  _id?: string;
  batchNo: string;
  productName: string;
  qtyRetained: number;
  unit: string;
  storageLocation: string;
  retainedByName: string;
  retainedAt: string;
  retentionUntil: string;
  status: 'stored' | 'disposed' | 'used_for_investigation';
};

export type BmrBatchVerificationQr = {
  qrImageDataUrl?: string;
  verifyUrl?: string;
  scanCount?: number;
};

/** The pinned formula the batch was executed against, copied at creation. */
export type BmrBomSnapshot = {
  recipeName: string;
  recipeVersion: string;
  formulationBasis: number;
  formulationBasisUnit: string;
  formulationOutputQty: number | null;
  formulationOutputUnit: string;
  ingredients: {
    rawMaterialId: string;
    itemType: string;
    qtyRequired: number;
    qtyRequiredForBatch: number | null;
    stageName: string;
  }[];
  overheadCost: number;
  stages: { name: string; targetDurationDays?: number; targetDurationHours?: number }[];
};

/**
 * `GET /batch-productions/:id/bmr-report`. Deliberately not a certificate: every
 * identity and signature field is a value the system recorded, and a missing one
 * is `null` rather than an invented default.
 */
export type BMRReport = {
  documentType: string;
  title: string;
  notice: string;
  officialStatutoryForm: boolean;
  documentStatus: 'READY_FOR_QA_REVIEW' | 'DRAFT_INCOMPLETE';
  bmrComplete: boolean;
  missingEvidence: string[];
  generatedAt: string;
  batchNo: string | null;
  batchVerificationQr: BmrBatchVerificationQr | null;
  hasUnverifiedReferences: boolean;
  unverifiedIngredients: {
    rawMaterialId: string | null;
    name: string | null;
    botanicalName: string | null;
    monographRef: string | null;
    source: string | null;
  }[];
  missingPharmacopoeiaReferences: { rawMaterialId: string | null; name: string | null }[];
  organizationDetails: {
    firmName: string | null;
    firmAddress: string | null;
    manufacturingLicenseNo: string | null;
    gmpCertificateNo: string | null;
    stateUtCode: string | null;
  };
  productDetails: {
    name: string | null;
    sku: string | null;
    price: number | null;
    size: string | null;
    category: string | null;
  };
  plannedQty: number | null;
  actualYieldQty: number | null;
  mfgDate: string | null;
  expiryDate: string | null;
  shelfLifeMonths: number | null;
  bmrApproval: { userId: string | null; name: string | null; approvedAt: string | null };
  independentQaRelease: { userId: string; name: string; releasedAt: string } | null;
  plannedYields: BmrYield[];
  yields: BmrYield[];
  wasteQty: number | null;
  wasteReason: string | null;
  variancePercent: number | null;
  batchStatus: string | null;
  startDate: string | null;
  endDate: string | null;
  qcNotes: string | null;
  qcPassedBy: string | null;
  qcStatus: string | null;
  qcParameters: Record<string, unknown> | null;
  qcSpecification: {
    id: string;
    version: string | null;
    status: string | null;
    approvedBy: string | null;
    approvedAt: string | null;
  } | null;
  qcTests: BatchQcTest[];
  rawMaterialCost: number | null;
  overheadCost: number | null;
  unitProductionCost: number | null;
  stages: ManufacturingStage[];
  ingredients: BmrIngredient[];
  bomSnapshot: BmrBomSnapshot | null;
  materialDispensingRecords: unknown[];
  lineClearance: BmrLineClearance[];
  labelReconciliation: BmrLabelReconciliationRow[];
  retentionSamples: BmrRetentionSample[];
};

export type BatchGenealogyIngredient = {
  rawMaterialId: { _id: string; name: string; sku: string; unit: string } | string;
  rawMaterialEntryId: string;
  qtyConsumed: number;
  batchNo: string;
  sourceBatch: {
    vendorName: string;
    purchaseRate: number;
    originalQty: number;
    expiryDate?: string;
  } | null;
};

export type BatchGenealogy = {
  batchNo: string;
  productName: string;
  productSku: string;
  status: string;
  startDate?: string;
  endDate?: string;
  plannedQty: number;
  actualYieldQty: number;
  wasteQty: number;
  wasteReason: string;
  variancePercent: number;
  ingredients: BatchGenealogyIngredient[];
};

export type RawMaterialGenealogyBatch = {
  batchProductionId: string;
  batchNo: string;
  productName: string;
  productSku: string;
  status: string;
  totalConsumed: number;
  unit: string;
  startDate?: string;
  endDate?: string;
  plannedQty: number;
  actualYieldQty: number;
  wasteQty: number;
  variancePercent: number;
};

export type MaterialBatchSearchResult = {
  rawMaterialBatchNo: string;
  rawMaterialName: string;
  rawMaterialSku: string;
  totalBatchesUsedIn: number;
  batches: {
    batchProductionId: string;
    batchNo: string;
    productName: string;
    productSku: string;
    status: string;
    totalConsumed: number;
    unit: string;
  }[];
};

/** `GET /batch-productions/genealogy/search` returns one of two shapes, tagged by `type`. */
export type GenealogySearchResult =
  | { type: 'batch'; data: BatchGenealogy }
  | { type: 'material_batch'; data: MaterialBatchSearchResult };

export type RawMaterialGenealogy = {
  rawMaterial: { _id: string; name: string; sku: string; unit: string };
  totalBatchesUsedIn: number;
  batches: RawMaterialGenealogyBatch[];
};

export type TraceRawMaterialEntry = {
  _id: string; materialName: string; materialSku: string; unit: string;
  category?: string;
  /** Quantity the batch started with; `qty` is what remains. */
  initialQty?: number;
  qty: number; batchNo?: string; purchaseRef?: string; purchaseRate?: number;
  vendorName: string; warehouseName?: string; expiryDate?: string;
  createdAt: string; cleaningNotes?: string;
};

export type TraceProductionBatch = {
  relation: string; batchProductionId: string; batchNo: string;
  productName: string; productSku: string; status: string;
  plannedQty: number; actualYieldQty: number; qtyConsumed?: number;
  wasteQty?: number; wasteReason?: string; variancePercent?: number;
  rawMaterialCost?: number; unitProductionCost?: number;
  warehouseName?: string;
  ingredientsConsumed?: {
    rawMaterialId?: string; batchNo?: string; materialName?: string;
    qtyConsumed?: number; vendorName?: string;
  }[];
  startDate?: string; endDate?: string; stages?: ManufacturingStage[];
};

export type TraceFinishedGood = {
  _id: string; productName: string; productSku: string;
  warehouseName: string; manufacturingUnitName?: string;
  qtyBoxes: number; packing: number;
  vendorName: string; mfgDate?: string; expiryDate?: string;
};

export type TraceChallan = {
  _id: string; challanNo: string; partyName: string;
  status: string; date: string; warehouseName: string;
  items: { name: string; qty: number; packing: number }[];
};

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

// --- Quality specifications, equipment, deviations and post-market records ---
export interface ProductQualitySpecificationTest {
  code: string;
  name: string;
  category: string;
  specification: string;
  unit: string;
  methodReference: string;
  mandatory: boolean;
}

export interface ProductQualitySpecification {
  _id: string;
  productId: string | { _id: string; name?: string; sku?: string; size?: string };
  systemOfMedicine: string;
  dosageForm: string;
  pharmacopoeialStandard: string;
  monographReference: string;
  specificationVersion: string;
  effectiveDate: string;
  status: 'draft' | 'approved' | 'superseded';
  createdByName: string;
  tests: ProductQualitySpecificationTest[];
  approvedByName: string;
  approvedAt: string | null;
  sourceNote: string;
  createdAt?: string;
}

export interface ManufacturingEquipment {
  _id: string;
  code: string;
  name: string;
  category: string;
  /** `GET /manufacturing/equipment` populates this with `name`, so it arrives as an object. */
  manufacturingUnitId: string | { _id: string; name?: string } | null;
  calibrationDueDate: string | null;
  lastMaintenanceDate: string | null;
  status: string;
  notes: string;
  calibrationFrequencyDays: number;
  /** Route-computed: whether `calibrationDueDate` has already passed. */
  calibrationOverdue?: boolean;
}

export interface ManufacturingDeviation {
  _id: string;
  deviationNo: string;
  batchId: string | null;
  recallId: string | null;
  batchNo: string;
  stageId: string;
  stageName: string;
  deviationType: string;
  description: string;
  rootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  status: string;
  reportedBy: string;
  sourceTestCode: string;
  sourceSpecificationVersion: string;
  signedOffByName: string;
  signedOffAt: string | null;
  effectivenessCheck: string;
  effectivenessEvidenceRef: string;
  closureVerifiedByName: string;
  closureVerifiedAt: string | null;
  closedAt: string | null;
  createdAt?: string;
}

export interface StabilityStudy {
  _id: string;
  productId: string | { _id: string; name?: string };
  batchId: string | { _id: string; batchNo?: string };
  studyType: 'accelerated' | 'real_time';
  durationMonthsStudied: number;
  grantedShelfLifeYears: number;
  reportRef: string;
  reportSubmittedAt: string | null;
  submittedToLicensingAuthority: boolean;
  realTimeFollowUpDueBy: string | null;
  status: 'open' | 'follow_up_due' | 'closed';
  notes: string;
  createdAt?: string;
}

export interface RecallAffectedDispatch {
  challanNo?: string;
  partyName?: string;
  qty?: number;
  date?: string;
}

export interface ProductRecall {
  _id: string;
  recallNo: string;
  batchNo: string;
  batchId: string | null;
  stockHoldApplied: boolean;
  heldStockEntryCount: number;
  heldStockBoxes: number;
  containmentAppliedAt: string | null;
  productId: string | null;
  productName: string;
  reason: string;
  severity: 'class_I' | 'class_II' | 'class_III';
  affectedDispatches: RecallAffectedDispatch[];
  totalAffectedQty: number;
  recalledQty: number;
  status: 'initiated' | 'in_progress' | 'completed' | 'closed';
  initiatedBy: string;
  statusUpdatedByName: string;
  statusUpdatedAt: string | null;
  closureNotes: string;
  createdAt?: string;
}

export interface VendorQualification {
  _id: string;
  vendorId: string;
  vendorName: string;
  qualificationStatus: string;
  auditDate: string | null;
  nextAuditDue: string | null;
  auditorName: string;
  proposedQualificationStatus: 'approved' | 'conditional' | 'disqualified';
  verifiedByName: string;
  verifiedAt: string | null;
  verificationNotes: string;
  gmpComplianceScore: number | null;
  findings: string;
  createdAt?: string;
}

export interface PharmacopoeiaEntry {
  _id: string;
  ayurvedicName: string;
  botanicalName: string;
  family: string;
  partUsed: string;
  pharmacopoeialStandard: string;
  monographRef: string;
  synonyms?: string[];
  therapeuticUses?: string[];
  rasa?: string[];
  guna?: string[];
  virya: string;
  vipaka: string;
  dosage: string;
  description: string;
  source: string;
  verified: boolean;
  /** Optional: lean reads of records created before the flag existed omit it. */
  isScheduleE1?: boolean;
}

export interface HerbDetails {
  query: string;
  matchedName: string;
  scientificName: string;
  botanicalName: string;
  partUsed: string;
  pharmacopoeialStandard: string;
  category: string;
  synonyms: string[];
  family?: string;
  genus?: string;
  species?: string;
  botanicalAuthority?: string;
  taxonomicRank?: string;
  taxonomicStatus?: string;
  acceptedScientificName?: string;
  commonNames?: string[];
  botanicalSynonyms?: string[];
  therapeuticUses?: string[];
  rasa?: string[];
  virya?: string;
  vipaka?: string;
  dosage?: string;
  guna?: string[];
  description?: string;
  /** Which taxonomy source answered: monograph DB, GBIF or the LLM fallback. */
  taxonomySource?: string;
  taxonomyVerifiedAt?: string | null;
  source?: string;
}

export interface PharmacopoeiaImportResult {
  message: string;
  importedCount: number;
  skippedCount: number;
  createdItems: Array<{ _id: string; name: string }>;
}

export interface CertificateOfAnalysis {
  _id: string;
  coaNumber: string;
  documentType: string;
  officialCertificate: boolean;
  batchNo: string;
  productName: string;
  manufacturingLicenseNo: string;
  gmpCertificateNo: string;
  pharmacopoeialStandard: string;
  specificationVersion: string;
  specificationSource: string;
  dosageForm: string;
  manufacturingDate: string | null;
  expiryDate: string | null;
  testingDate: string | null;
  sampleQuantityTested: string;
  organolepticTests: { color: string; odor: string; taste: string; appearance: string; passed: boolean };
  physicochemicalTests: {
    lossOnDryingPercent: number | null;
    lossOnDryingLimit: string;
    totalAshPercent: number | null;
    totalAshLimit: string;
    acidInsolubleAshPercent: number | null;
    acidInsolubleAshLimit: string;
    alcoholSolubleExtractivePercent: number | null;
    waterSolubleExtractivePercent: number | null;
    phValue: number | null;
    phLimit: string;
    disintegrationTimeMinutes: number | null;
    disintegrationLimit: string;
    specificGravity: number | null;
    brix: number | null;
    passed: boolean;
  };
  heavyMetalTests: { leadPpm: number | null; cadmiumPpm: number | null; mercuryPpm: number | null; arsenicPpm: number | null; passed: boolean };
  microbialTests: {
    totalPlateCountCfu: number | null;
    totalPlateCountLimit: string;
    yeastMoldCfu: number | null;
    yeastMoldLimit: string;
    eColi: string;
    salmonella: string;
    staphylococcusAureus: string;
    pseudomonasAeruginosa: string;
    passed: boolean;
  };
  aflatoxinsAndPesticides: { aflatoxins: string; pesticideResidues: string; passed: boolean };
  tests: Array<{
    code: string;
    name: string;
    category?: string;
    mandatory: boolean;
    specification?: string;
    unit?: string;
    methodReference?: string;
    result?: string;
    numericResult?: number;
    status: 'not_tested' | 'pending' | 'pass' | 'fail';
    testedByName?: string;
    testedAt?: string;
    remarks?: string;
  }>;
  /** Optional pre-rendered result table; the print template falls back to the default panel set. */
  testResults?: Array<{ parameter: string; specification: string; result: string; status: string }>;
  overallResult: string;
  status: string;
  testedBy: string;
  approvedBy: string;
  approvedAt: string | null;
  remarks: string;
  qcCompleted: boolean;
  qaReviewedByName: string;
}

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
