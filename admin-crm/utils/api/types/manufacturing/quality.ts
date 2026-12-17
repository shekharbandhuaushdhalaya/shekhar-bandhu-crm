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

export type DrugLicenceType = 'Ayush_Form_25D' | 'Ayush_Form_28D' | 'Wholesale_20B' | 'Retail_20' | 'GMP_Certificate' | 'Other';

export interface DrugLicence {
  _id: string;
  licenseNo: string;
  title: string;
  licenseType: DrugLicenceType;
  issuingAuthority: string;
  state: string;
  issuedDate: string;
  expiryDate: string;
  /** Derived by the server from `expiryDate`; the stored field is only a cache. */
  status: 'valid' | 'expiring_soon' | 'expired';
  renewalAppliedDate: string | null;
  notes: string;
}

export interface DrugLicenceInput {
  licenseNo: string;
  title: string;
  licenseType: DrugLicenceType;
  issuingAuthority: string;
  state?: string;
  issuedDate?: string;
  expiryDate: string;
  notes?: string;
}

export type DrugLicenceUpdate = Partial<Omit<DrugLicenceInput, 'expiryDate'>> & {
  expiryDate?: string;
  renewalAppliedDate?: string | null;
};
