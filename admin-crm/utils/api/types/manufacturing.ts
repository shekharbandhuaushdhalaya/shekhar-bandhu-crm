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
  stages?: any[];
  defaultProductionType?: string;
  defaultJobWorkMode?: string;
  defaultPackagingMode?: string;
  defaultJobWorkerId?: string | null;
  recipeName?: string;
  isDefault?: boolean;
};

export type ManufacturingStage = {
  name: string;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped' | 'failed';
  startedAt?: string;
  completedAt?: string;
  completedBy?: string;
  notes?: string;
  inputQty?: number;
  outputQty?: number;
  lossQty?: number;
  lossPercent?: number;
  lossReason?: string;
};

export type BatchProductionIngredient = {
  rawMaterialId: string | { _id: string; name: string; sku: string; unit: string };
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

export type BMRReportIngredient = {
  name: string;
  code: string;
  batchNo: string;
  qtyConsumed: number;
  unit: string;
  purchaseRate: number;
  itemCost: number;
};

export type BMRReportYield = {
  productId: string;
  plannedQty?: number;
  actualYieldQty?: number;
  packing?: number;
  size: string;
  productName: string;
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

export type BOMSnapshotIngredient = {
  rawMaterialId: string;
  itemType: string;
  qtyRequired: number;
};

export type BOMSnapshot = {
  recipeName: string;
  recipeVersion: string;
  ingredients: BOMSnapshotIngredient[];
  overheadCost: number;
  stages: { name: string; targetDurationDays: number }[];
};

export type BMRReport = {
  batchNo: string;
  productName: string;
  productSku: string;
  productPrice: number;
  productSize?: string;
  plannedQty: number;
  actualYieldQty: number;
  plannedYields: BMRReportYield[];
  yields: BMRReportYield[];
  wasteQty: number;
  wasteReason: string;
  variancePercent: number;
  status: string;
  startDate: string;
  endDate?: string;
  qcNotes: string;
  qcPassedBy: string;
  rawMaterialCost: number;
  unitProductionCost: number;
  stages: ManufacturingStage[];
  ingredients: BMRReportIngredient[];
  bomSnapshot?: BOMSnapshot | null;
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
