const { z } = require('zod');

// Shape-only request schemas. Presence and business rules stay in the handlers so
// their domain codes (BATCH_QR_NOT_ISSUED, BATCH_COMPLETION_REQUIRED, ...) survive.
const numeric = z.union([z.number(), z.string()]);
const bpSchemas = {
  aggregateSufficiency: z.object({ batchIds: z.array(z.string()).optional() }).passthrough(),
  lineClearance: z.object({
    previousBatchNo: z.string().optional(),
    checklist: z.object({
      equipmentCleaned: z.boolean().optional(),
      previousMaterialsRemoved: z.boolean().optional(),
      previousLabelsDocumentsRemoved: z.boolean().optional(),
      areaVisuallyInspected: z.boolean().optional(),
    }).passthrough().optional(),
    notes: z.string().optional(),
    phase: z.string().optional(),
  }).passthrough(),
  approveBmr: z.object({ acknowledgeUnverifiedRefs: z.boolean().optional() }).passthrough().default({}),
  qcTests: z.object({
    tests: z.array(z.unknown()).optional(),
    qcSpecificationId: z.string().optional(),
  }).passthrough(),
  qcApproval: z.object({ notes: z.string().optional() }).passthrough().default({}),
  correction: z.object({
    reason: z.string().optional(),
    updates: z.record(z.string(), z.unknown()).optional(),
  }).passthrough(),
  labelReconciliation: z.object({ items: z.array(z.unknown()).optional() }).passthrough(),
  labelVerify: z.object({ discrepancyNote: z.string().optional() }).passthrough().default({}),
  jobWorkDispatch: z.object({
    jobWorkerId: z.string().optional(),
    jobWorkerName: z.string().optional(),
    expectedYieldQty: numeric.optional(),
    jobWorkCharges: z.unknown().optional(),
  }).passthrough(),
  jobWorkReceive: z.object({
    receivedYieldQty: numeric.optional(),
    jobWorkerCertificateRef: z.string().optional(),
    coaDocumentRef: z.string().optional(),
    status: z.string().optional(),
  }).passthrough(),
  dualEsign: z.object({ role: z.string().optional(), comments: z.string().optional() }).passthrough(),
  qrRevoke: z.object({ reason: z.string().optional() }).passthrough().default({}),
};

module.exports = bpSchemas;
