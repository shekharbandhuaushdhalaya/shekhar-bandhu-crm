const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const MANUFACTURING_STAGES = [
  'Raw Material Verification & Weighing',
  'Primary Processing (Swasan/Mardan)',
  'Mixing & Blending',
  'Forming (Vati/Gutika)',
  'Drying',
  'QC Testing',
  'Packaging & Labeling'
];

const stageSchema = new mongoose.Schema({
  name: { type: String, required: true },
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'completed', 'skipped', 'failed'],
    default: 'pending'
  },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  completedBy: { type: String, default: '' },
  performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  performedByName: { type: String, default: '' },
  operatorTrainingRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'TrainingRecord', default: null },
  operatorTrainingTopic: { type: String, default: '' },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verifiedByName: { type: String, default: '' },
  verifiedAt: { type: Date, default: null },
  notes: { type: String, default: '' },
  targetDurationDays: { type: Number, default: 1 },   // legacy: kept for backward compat
  targetDurationHours: { type: Number, default: 8 },   // preferred: duration in hours
  targetCompletionDate: { type: Date, default: null },
  // Stage-wise material quantity tracking (for process loss)
  inputQty: { type: Number, default: 0 },       // material qty entering this stage (kg/L)
  outputQty: { type: Number, default: 0 },       // material qty after this stage
  lossQty: { type: Number, default: 0 },         // loss at this stage (inputQty - outputQty)
  lossPercent: { type: Number, default: 0 },     // (lossQty / inputQty) * 100
  lossReason: { type: String, default: '' },     // evaporation, sediment, spillage, etc. (legacy)
  lossItems: [{                                     // per-material loss breakdown
    rawMaterialId: { type: mongoose.Schema.Types.ObjectId, ref: 'RawMaterial' },
    qty: { type: Number, default: 0 },
    reason: { type: String, default: '' }
  }],
  ingredientsDeducted: { type: Boolean, default: false },
  // GMP Equipment & Environmental Logging
  equipmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipment', default: null },
  equipmentName: { type: String, default: '', trim: true },
  equipmentCalibrationStatus: { type: String, enum: ['valid','due','expired','unknown'], default: 'unknown' },
  equipmentCalibrationCertificateNo: { type: String, default: '' },
  sopNo: { type: String, default: '' },
  sopVersion: { type: String, default: '' },
  processParameters: [{ key: String, value: String, unit: String }],
  temperatureCelsius: { type: Number, default: null },
  humidityPct: { type: Number, default: null },
  ambientVerified: { type: Boolean, default: false },
  // Feature 13: Dual E-Signature Audit Trail
  isDualSigned: { type: Boolean, default: false },
  chemistSignature: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    userName: { type: String, default: '' },
    signedAt: { type: Date, default: null },
    signatureHash: { type: String, default: '' },
    comments: { type: String, default: '' }
  },
  qaSignature: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    userName: { type: String, default: '' },
    signedAt: { type: Date, default: null },
    signatureHash: { type: String, default: '' },
    comments: { type: String, default: '' }
  }
}, { _id: false });

const batchProductionSchema = new mongoose.Schema({
  batchNo: { type: String, required: true, trim: true },
  productionPlanId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductionPlan' },
  plannedBatchIndex: { type: Number, min: 0 },
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
  },
  bomId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'BillOfMaterials',
    default: null,
  },
  bomSnapshot: {
    recipeName: { type: String, default: '' },
    recipeVersion: { type: String, default: '' },
    formulationBasis: { type: Number, default: 100 },
    formulationBasisUnit: { type: String, default: 'ml', trim: true },
    formulationOutputQty: { type: Number, default: null },
    formulationOutputUnit: { type: String, default: '', trim: true },
    ingredients: [{
      rawMaterialId: { type: mongoose.Schema.Types.ObjectId, ref: 'RawMaterial' },
      itemType: { type: String, default: 'formulation' },
      qtyRequired: { type: Number, default: 0 },
      qtyRequiredForBatch: { type: Number, default: null },
      stageName: { type: String, default: '', trim: true }
    }],
    overheadCost: { type: Number, default: 0 },
    stages: [{ name: String, targetDurationDays: Number, targetDurationHours: Number }]
  },
  manufacturingUnitId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ManufacturingUnit',
    required: true,
  },
  manufacturingUnitName: { type: String, default: '' },
  plannedQty: { type: Number, required: true },
  actualYieldQty: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['draft', 'in_progress', 'qc_hold', 'completed', 'cancelled', 'rejected'],
    default: 'draft',
  },
  stages: { type: [stageSchema], default: () => MANUFACTURING_STAGES.map(name => ({ name, status: 'pending' })) },
  wasteQty: { type: Number, default: 0 },
  wasteReason: { type: String, default: '' },
  variancePercent: { type: Number, default: 0 },
  ingredientsConsumed: [
    {
      rawMaterialId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'RawMaterial',
        required: true,
      },
      rawMaterialEntryId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'RawMaterialEntry',
        required: true,
      },
      qtyConsumed: { type: Number, required: true },
      qtyWasted: { type: Number, default: 0 },
      wastageReason: { type: String, default: '' },
      batchNo: { type: String, required: true },
      stageIndex: { type: Number, default: null },
      dispensingNo: { type: String, default: '' },
    }
  ],
  ingredientsReserved: [
    {
      rawMaterialId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'RawMaterial',
        required: true,
      },
      rawMaterialEntryId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'RawMaterialEntry',
        required: true,
      },
      qtyReserved: { type: Number, required: true },
      batchNo: { type: String, required: true },
      stageName: { type: String, default: '', trim: true },
    }
  ],
  packagingDeducted: { type: Boolean, default: false },
  plannedYields: [
    {
      productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
      plannedQty: { type: Number, required: true },
      size: { type: String, default: '' }
    }
  ],
  yields: [
    {
      productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
      actualYieldQty: { type: Number, required: true },
      packing: { type: Number, default: 1 },
      size: { type: String, default: '' }
    }
  ],
  startDate: { type: Date, default: null },
  endDate: { type: Date, default: null },
  mfgDate: { type: Date, default: null },
  expiryDate: { type: Date, default: null },
  shelfLifeMonths: { type: Number, default: null },
  qcNotes: { type: String, default: '' },
  qcPassedBy: { type: String, default: '' },
  qcPassedByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  qcApprovedByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  qcApprovedByName: { type: String, default: '' },
  qcApprovedAt: { type: Date, default: null },
  qcApprovalNotes: { type: String, default: '' },
  recallHold: {
    active: { type: Boolean, default: false },
    recallId: { type: mongoose.Schema.Types.ObjectId, ref: 'Recall', default: null },
    initiatedAt: { type: Date, default: null },
    initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, default: '' }
  },
  releasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  releasedByName: { type: String, default: '' },
  releasedAt: { type: Date, default: null },
  qcStatus: { type: String, enum: ['pending', 'pending_qa_review', 'approved', 'rejected'], default: 'pending' },
  qcSpecificationId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductQualitySpecification', default: null },
  qcSpecificationVersion: { type: String, default: '' },
  qcTests: [{
    code: { type: String, required: true }, name: { type: String, required: true }, category: String,
    specification: String, unit: String, methodReference: String, result: String, numericResult: Number,
    status: { type: String, enum: ['not_tested','pending','pass','fail'], default: 'not_tested' },
    testedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, testedByName: String, testedAt: Date, remarks: String,
    deviationCapaId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeviationCapa', default: null },
    attemptNo: { type: Number, default: 1, min: 1 },
    retestOf: { type: mongoose.Schema.Types.ObjectId, default: null }
  }],
  qcParameters: {
    organoleptic: { type: String, default: '' },
    moistureContent: { type: Number, default: null },
    moistureLimit: { type: String, default: '' },
    ashValue: { type: Number, default: null },
    ashValueLimit: { type: String, default: '' },
    pHValue: { type: Number, default: null },
    pHLimit: { type: String, default: '' },
    disintegrationTime: { type: Number, default: null },
    disintegrationLimit: { type: String, default: '' },
    heavyMetals: { type: String, default: '' },
    microbialLimit: { type: String, default: '' },
    labReportRef: { type: String, default: '' },
    testStandardRef: { type: String, default: '' }
  },
  deviations: [{
    type: { type: String, enum: ['yield_variance', 'qc_parameter', 'process_loss', 'other'], required: true },
    description: { type: String, required: true },
    detectedAt: { type: Date, default: Date.now },
    rootCause: { type: String, default: '' },
    correctiveAction: { type: String, default: '' },
    investigatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['open', 'investigating', 'closed'], default: 'open' }
  }],
  bmrApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  bmrApprovedByName: { type: String, default: '' },
  bmrApprovedAt: { type: Date, default: null },
  lineClearanceRecords: [{
    phase: { type: String, enum: ['manufacturing','filling','packing'], required: true },
    cleared: { type: Boolean, default: false }, clearedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    clearedByName: { type: String, default: '' }, clearedAt: { type: Date, default: null },
    checklist: { equipmentCleaned: Boolean, previousMaterialsRemoved: Boolean, previousLabelsDocumentsRemoved: Boolean, areaVisuallyInspected: Boolean }, notes: String
  }],
  labelReconciliation: [{
    rawMaterialId: { type: mongoose.Schema.Types.ObjectId, ref: 'RawMaterial', required: true },
    name: { type: String, required: true },
    qtyIssued: { type: Number, required: true, min: 0 },
    qtyUsed: { type: Number, default: 0, min: 0 },
    qtyDamaged: { type: Number, default: 0, min: 0 },
    qtyReturnedToStore: { type: Number, default: 0, min: 0 },
    unaccountedQty: { type: Number, default: 0 },
    discrepancyPct: { type: Number, default: 0 },
    discrepancyFlagged: { type: Boolean, default: false },
    auditStatus: { type: String, enum: ['passed', 'flagged', 'pending'], default: 'pending' },
    reconciled: { type: Boolean, default: false },
    reconciledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reconciledByName: { type: String, default: '' },
    reconciledAt: { type: Date, default: null },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedByName: { type: String, default: '' },
    verifiedAt: { type: Date, default: null },
    discrepancyNote: { type: String, default: '' }
  }],
  rawMaterialCost: { type: Number, default: 0 },
  overheadCost: { type: Number, default: 0 },
  unitProductionCost: { type: Number, default: 0 },
  productionType: {
    type: String,
    enum: ['in_house', 'job_work'],
    default: 'in_house'
  },
  jobWorkMode: {
    type: String,
    enum: ['raw_materials_supplied', 'direct_purchase', 'none'],
    default: 'none'
  },
  packagingMode: {
    type: String,
    enum: ['packed_by_vendor', 'self_packed'],
    default: 'packed_by_vendor'
  },
  jobWorkerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vendor',
    default: null
  },
  jobWorkerName: { type: String, default: '' },
  jobWorkerChallanRef: { type: String, default: '' }, // Outward delivery challan reference
  jobWorkerCertificateRef: { type: String, default: '' }, // Job Worker Batch Certificate number
  coaDocumentRef: { type: String, default: '' }, // Certificate of Analysis uploaded reference
  jobWorkCharges: { type: Number, default: 0 }, // Billable service charges for outsourcing
  jobWorkStatus: {
    type: String,
    enum: ['pending', 'dispatched_to_vendor', 'received_partially', 'received_fully', 'closed'],
    default: 'pending'
  },
  dispatchedAt: { type: Date, default: null },
  expectedYieldQty: { type: Number, default: 0 },
  receivedYieldQty: { type: Number, default: 0 },
  conversionLossPct: { type: Number, default: 0 },
  jobWorkDispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  productionTransferChallanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Challan', default: null },
  productionTransferChallanNo: { type: String, default: '' },
  productionStockPostedAt: { type: Date, default: null },
  productionStockPostedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  productionStockTransactionId: { type: String, default: undefined, trim: true },
  batchVerification: {
    tokenHash: { type: String, select: false },
    issuedAt: { type: Date, default: null },
    scanCount: { type: Number, default: 0, min: 0 },
    lastScannedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revocationReason: { type: String, default: '', maxlength: 500 }
  },
  supportingDocuments: [
    {
      name: { type: String, required: true },
      url: { type: String, required: true },
      uploadedAt: { type: Date, default: Date.now }
    }
  ]
}, { timestamps: true });

batchProductionSchema.index({ 'ingredientsConsumed.rawMaterialEntryId': 1 });
batchProductionSchema.index({ 'batchVerification.tokenHash': 1 }, { unique: true, partialFilterExpression: { 'batchVerification.tokenHash': { $type: 'string' } } });
batchProductionSchema.index({ productionPlanId: 1, plannedBatchIndex: 1 }, {
  unique: true,
  partialFilterExpression: { productionPlanId: { $type: 'objectId' }, plannedBatchIndex: { $type: 'number' } }
});
batchProductionSchema.index({ productionTransferChallanId: 1 }, { sparse: true });
batchProductionSchema.index({ manufacturingUnitId: 1, status: 1, endDate: -1 });

batchProductionSchema.index({ batchNo: 1 }, { unique: true });
batchProductionSchema.plugin(tenantPlugin);
const BatchProduction = mongoose.model('BatchProduction', batchProductionSchema);
module.exports = BatchProduction;
module.exports.MANUFACTURING_STAGES = MANUFACTURING_STAGES;
