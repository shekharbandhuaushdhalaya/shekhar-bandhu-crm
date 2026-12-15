const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const DeviationCapa = require('../../../models/DeviationCapa');
const InventoryEntry = require('../../../models/InventoryEntry');
const LineClearance = require('../../../models/LineClearance');
const MaterialDispensing = require('../../../models/MaterialDispensing');
const Recall = require('../../../models/Recall');
const RetentionSample = require('../../../models/RetentionSample');
const { authorize } = require('../../../middleware/authorize');
const bpSchemas = require('../../../validation/batchProductionSchemas');
const { createBatchVerificationQr } = require('../../../services/batchVerificationQr');
const { generateAtomicDocumentNumber } = require('../../../utils/documentCounter');
const { getOpenBatchDeviationReleaseSummary } = require('../../../services/batchDeviationReleaseGate');
const { hasCurrentVerifiedCalibration } = require('../../../services/equipmentCalibrationEvidence');
const idempotency = require('../../../middleware/requiredIdempotency');
const { loadEquipmentCalibrationById } = require('../../../services/batchReleaseReadService');
const { loadQcRetestCapaReadData } = require('../../../services/qcRetestCapaReadService');
const logger = require('../../../utils/logger');
const { safeMessage } = require('../../../utils/httpErrors');
const { validate } = require('../../../middleware/validate');
const { withTransaction } = require('../../../utils/withTransaction');
const { getRetentionSampleIssues, getPackagingReconciliationIssues, getMaterialGenealogyIssues } = require('../../../utils/batchProductionIssues');

const router = express.Router();

// PATCH /api/batch-productions/:id/release — Market release approval separate from QC inspection
// PATCH /api/batch-productions/:id/qc-tests — Record actual results against the pinned approved product specification.
router.patch('/:id/qc-tests', authorize('manufacturing:complete'), idempotency, validate(bpSchemas.qcTests), async (req, res) => {
  try {
    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (!req.user || !req.user.id || !req.user.name) {
      return res.status(401).json({ error: 'Authenticated QC analyst identity is required to record test results' });
    }
    if (batch.status === 'cancelled' || batch.status === 'rejected' || batch.releasedBy) {
      return res.status(409).json({ error: 'QC test results cannot be added to cancelled, rejected or released batches' });
    }
    const isQcRetestHold = batch.status === 'qc_hold' && batch.qcStatus === 'rejected';
    if (batch.status !== 'completed' && !isQcRetestHold) {
      return res.status(409).json({ error: 'Specification-linked finished-product QC testing is available only after batch completion or an authorised retest following closed CAPA', code: 'BATCH_COMPLETION_REQUIRED' });
    }
    const tests = req.body.tests;
    if (!Array.isArray(tests) || tests.length === 0) {
      return res.status(400).json({ error: 'At least one actual QC test result is required' });
    }
    const ProductQualitySpecification = require('../../../models/ProductQualitySpecification');

    const specificationId = batch.qcSpecificationId ? String(batch.qcSpecificationId) : req.body.qcSpecificationId;
    if (typeof specificationId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(specificationId)) {
      return res.status(409).json({ error: 'Select an approved product-specific quality specification before recording QC tests' });
    }
    const spec = await ProductQualitySpecification.findById(specificationId).lean();
    const productId = batch.productId && batch.productId._id ? batch.productId._id : batch.productId;
    if (!spec || spec.status !== 'approved' || String(spec.productId) !== String(productId) ||
      !spec.approvedBy || !spec.approvedAt || (spec.effectiveDate && new Date(spec.effectiveDate) > new Date())) {
      return res.status(409).json({ error: 'QC tests require an effective, approved specification for this exact product' });
    }
    const specTests = new Map((spec.tests || []).map(test => [String(test.code || '').trim().toLowerCase(), test]));
    if (!specTests.size) return res.status(409).json({ error: 'Approved product quality specification has no test requirements' });
    const latestTestsByCode = new Map();
    for (const recordedTest of (batch.qcTests || [])) {
      latestTestsByCode.set(String(recordedTest.code || '').trim().toLowerCase(), recordedTest);
    }
    const unresolvedFailures = Array.from(latestTestsByCode.values())
      .filter(test => String(test.status || '').toLowerCase() === 'fail');
    if (unresolvedFailures.some(test => !test.deviationCapaId)) {
      return res.status(409).json({ error: 'QC retest is blocked because the failed result has no linked Deviation/CAPA record', code: 'QC_RETEST_CAPA_REQUIRED' });
    }
    const retestCapasById = await loadQcRetestCapaReadData({
      failedTests: unresolvedFailures,
      DeviationCapa
    });
    if (unresolvedFailures.some(test => {
      const deviation = retestCapasById.get(String(test.deviationCapaId));
      return !deviation || deviation.status !== 'closed';
    })) {
      return res.status(409).json({ error: 'QC retest is blocked until every failed-test Deviation/CAPA is independently verified and closed', code: 'QC_RETEST_CAPA_OPEN' });
    }
    const submittedCodes = new Set();
    const normalized = [];
    for (const item of tests) {
      const code = String(item.code || '').trim();
      const key = code.toLowerCase();
      const specTest = specTests.get(key);
      if (!code || !specTest) return res.status(400).json({ error: 'Every QC test code must exist in the approved product specification', code });
      const previousAttempt = latestTestsByCode.get(key);
      if (submittedCodes.has(key) || (previousAttempt && String(previousAttempt.status || '').toLowerCase() !== 'fail')) {
        return res.status(409).json({ error: 'A QC result for test ' + code + ' is already recorded; only a failed test with a closed linked CAPA may be retested' });
      }
      submittedCodes.add(key);
      const status = String(item.status || 'pending').toLowerCase();
      if (!['pending', 'pass', 'fail'].includes(status)) {
        return res.status(400).json({ error: 'QC test status must be pending, pass or fail', code });
      }
      const hasTextResult = item.result !== undefined && item.result !== null && String(item.result).trim() !== '';
      const hasNumericResult = item.numericResult !== undefined && item.numericResult !== null &&
        Number.isFinite(Number(item.numericResult));
      if (!hasTextResult && !hasNumericResult) {
        return res.status(400).json({ error: 'An actual text or numeric result is required for QC test ' + code });
      }
      normalized.push({
        code: specTest.code,
        name: specTest.name,
        category: specTest.category || 'other',
        specification: specTest.specification,
        unit: specTest.unit || '',
        methodReference: specTest.methodReference || '',
        result: hasTextResult ? String(item.result).trim() : '',
        numericResult: hasNumericResult ? Number(item.numericResult) : null,
        status,
        testedBy: req.user.id,
        testedByName: req.user.name,
        testedAt: new Date(),
        remarks: String(item.remarks || '').trim(),
        attemptNo: previousAttempt ? Number(previousAttempt.attemptNo || 1) + 1 : 1,
        retestOf: previousAttempt && previousAttempt._id ? previousAttempt._id : null
      });
    }

    const outcome = await withTransaction(async session => {
      const current = await BatchProduction.findOne({
        _id: batch._id,
        updatedAt: batch.updatedAt,
        status: batch.status,
        qcStatus: batch.qcStatus,
        releasedBy: null
      }).session(session);
      if (!current) {
        throw Object.assign(new Error('Batch changed while QC results were being recorded. Reload the batch and review its latest QC history.'), {
          statusCode: 409, code: 'QC_TEST_CONFLICT'
        });
      }
      const currentSpec = await ProductQualitySpecification.findById(spec._id).session(session).lean();
      if (!currentSpec || currentSpec.status !== 'approved' ||
        String(currentSpec.productId) !== String(productId) ||
        String(currentSpec.specificationVersion || '') !== String(spec.specificationVersion || '') ||
        !currentSpec.approvedBy || !currentSpec.approvedAt ||
        (currentSpec.effectiveDate && new Date(currentSpec.effectiveDate) > new Date())) {
        throw Object.assign(new Error('The approved QC specification changed while results were being recorded. Reload and retry against the current approved version.'), {
          statusCode: 409, code: 'QC_SPECIFICATION_CONFLICT'
        });
      }
      const currentLatestByCode = new Map();
      for (const recordedTest of (current.qcTests || [])) {
        currentLatestByCode.set(String(recordedTest.code || '').trim().toLowerCase(), recordedTest);
      }
      const currentFailedTests = Array.from(currentLatestByCode.values())
        .filter(test => String(test.status || '').toLowerCase() === 'fail');
      if (currentFailedTests.some(test => !test.deviationCapaId)) {
        throw Object.assign(new Error('QC retest is blocked because a failed result has no linked Deviation/CAPA record.'), {
          statusCode: 409, code: 'QC_RETEST_CAPA_REQUIRED'
        });
      }
      const currentRetestCapasById = await loadQcRetestCapaReadData({
        failedTests: currentFailedTests,
        DeviationCapa,
        session
      });
      if (currentFailedTests.some(test => {
        const deviation = currentRetestCapasById.get(String(test.deviationCapaId));
        return !deviation || deviation.status !== 'closed';
      })) {
        throw Object.assign(new Error('QC retest is blocked until every failed-test Deviation/CAPA is independently verified and closed.'), {
          statusCode: 409, code: 'QC_RETEST_CAPA_OPEN'
        });
      }
      for (const test of normalized) {
        const key = String(test.code || '').trim().toLowerCase();
        const previousAttempt = currentLatestByCode.get(key);
        if (previousAttempt && String(previousAttempt.status || '').toLowerCase() !== 'fail') {
          throw Object.assign(new Error('A QC result was recorded concurrently. Reload the batch before submitting another result.'), {
            statusCode: 409, code: 'QC_TEST_CONFLICT'
          });
        }
        if (previousAttempt) {
          test.attemptNo = Number(previousAttempt.attemptNo || 1) + 1;
          test.retestOf = previousAttempt._id || null;
        }
      }

      current.qcSpecificationId = currentSpec._id;
      current.qcSpecificationVersion = currentSpec.specificationVersion || '';
      current.qcTests = (current.qcTests || []).concat(normalized);
      const allResults = new Map();
      for (const test of current.qcTests) allResults.set(String(test.code || '').trim().toLowerCase(), test);
      const latestResults = Array.from(allResults.values());
      const mandatory = (currentSpec.tests || []).filter(test => test.mandatory !== false);
      const failed = latestResults.some(test => String(test.status || '').toLowerCase() === 'fail');
      const mandatoryPassed = mandatory.length > 0 && mandatory.every(test =>
        String((allResults.get(String(test.code || '').trim().toLowerCase()) || {}).status || '').toLowerCase() === 'pass'
      );
      const createdDeviations = [];
      if (failed) {

        current.qcStatus = 'rejected';
        current.qcPassedByUser = req.user.id;
        current.qcPassedBy = req.user.name;
        current.status = 'qc_hold';
        for (let index = 0; index < normalized.length; index += 1) {
          const failedTest = normalized[index];
          if (String(failedTest.status || '').toLowerCase() !== 'fail') continue;
          const qcTestRecord = current.qcTests[current.qcTests.length - normalized.length + index];
          const deviationNo = await generateAtomicDocumentNumber('deviationNo_DEV', 'DEV-', 5, session);
          const resultText = failedTest.result || String(failedTest.numericResult);
          const [deviation] = await DeviationCapa.create([{
            deviationNo,
            batchId: current._id,
            batchNo: current.batchNo,
            deviationType: 'qc_failure',
            description: 'Finished-product QC test ' + failedTest.code + ' failed against approved specification ' +
              (currentSpec.specificationVersion || '') + '. Recorded result: ' + resultText +
              (failedTest.unit ? ' ' + failedTest.unit : '') + '. Specification: ' + (failedTest.specification || ''),
            reportedBy: req.user.name,
            reportedByUser: req.user.id,
            sourceTestCode: failedTest.code,
            sourceQcTestId: qcTestRecord && qcTestRecord._id ? qcTestRecord._id : null,
            sourceSpecificationId: currentSpec._id,
            sourceSpecificationVersion: currentSpec.specificationVersion || '',
            status: 'open'
          }], { session });
          if (deviation && qcTestRecord) qcTestRecord.deviationCapaId = deviation._id;
          if (deviation) createdDeviations.push(deviation);
        }
      } else if (mandatoryPassed) {
        current.status = 'completed';
        current.qcStatus = 'pending_qa_review';
        current.qcPassedByUser = req.user.id;
        current.qcPassedBy = req.user.name;
        current.qcApprovedByUser = null;
        current.qcApprovedByName = '';
        current.qcApprovedAt = null;
        current.qcApprovalNotes = '';
      } else {
        current.status = 'completed';
        current.qcStatus = 'pending';
        current.qcPassedByUser = null;
        current.qcPassedBy = '';
        current.qcApprovedByUser = null;
        current.qcApprovedByName = '';
        current.qcApprovedAt = null;
        current.qcApprovalNotes = '';
      }
      await current.save({ session });
      return { batch: current, mandatoryTests: mandatory.length, mandatoryPassed, failed, createdDeviations };
    });
    if (req.io) req.io.emit('mfg_batch_updated', outcome.batch);
    res.json({
      batch: outcome.batch,
      qcStatus: outcome.batch.qcStatus,
      mandatoryTests: outcome.mandatoryTests,
      recordedTests: outcome.batch.qcTests.length,
      mandatoryTestsPassed: outcome.mandatoryPassed,
      deviationRequired: outcome.failed,
      deviations: (outcome.createdDeviations || []).map(deviation => ({
        id: deviation._id,
        deviationNo: deviation.deviationNo,
        sourceTestCode: deviation.sourceTestCode
      })),
      message: outcome.failed ? 'One or more recorded tests failed. Batch is on QC hold and requires deviation investigation.' :
        (outcome.mandatoryPassed ? 'All mandatory tests are recorded as passed. Independent QA disposition approval is now required.' :
          'QC results recorded. Remaining mandatory tests must be completed before QC approval.')
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the batch operation'), ...(err.code ? { code: err.code } : {}) });
  }
});

router.patch('/:id/qc-approval', authorize('manufacturing:qcApprove'), idempotency, validate(bpSchemas.qcApproval), async (req, res) => {
  try {
    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    if (!reviewerId || !reviewerName) return res.status(401).json({ error: 'Authenticated QA reviewer identity is required' });
    if (!notes) return res.status(400).json({ error: 'QA disposition review notes are required' });
    if (batch.qcStatus !== 'pending_qa_review') return res.status(409).json({ error: 'Only QC dispositions pending QA review can be approved' });
    if (!batch.qcPassedByUser || String(batch.qcPassedByUser) === String(reviewerId)) {
      return res.status(409).json({ error: 'QC analyst cannot independently approve their own test disposition' });
    }
    if (batch.status !== 'completed' || batch.releasedBy) return res.status(409).json({ error: 'Only completed, unreleased batches can receive QA disposition approval' });
    const ProductQualitySpecification = require('../../../models/ProductQualitySpecification');
    const spec = await ProductQualitySpecification.findById(batch.qcSpecificationId).lean();
    const batchProductId = batch.productId && batch.productId._id ? batch.productId._id : batch.productId;
    if (!spec || spec.status !== 'approved' || !spec.approvedBy || !spec.approvedAt ||
      String(spec.productId) !== String(batchProductId) ||
      (spec.effectiveDate && new Date(spec.effectiveDate) > new Date())) {
      return res.status(409).json({ error: 'An effective, approved specification with approval evidence for this exact product is required for QA disposition review' });
    }
    if (String(batch.qcSpecificationVersion || '') !== String(spec.specificationVersion || '')) {
      return res.status(409).json({ error: 'The batch QC specification version does not match the approved specification record' });
    }
    const results = new Map();
    for (const test of (batch.qcTests || [])) results.set(String(test.code || '').trim().toLowerCase(), test);
    const latestResults = Array.from(results.values());
    const mandatory = (spec.tests || []).filter(test => test.mandatory !== false);
    const allPassed = mandatory.length > 0 && mandatory.every(test => {
      const result = results.get(String(test.code || '').trim().toLowerCase());
      return result && result.status === 'pass' && (String(result.result || '').trim() || Number.isFinite(result.numericResult));
    });
    if (!allPassed || latestResults.some(test => test.status === 'fail')) {
      return res.status(409).json({ error: 'All mandatory tests must have actual passing results and no recorded test may have failed' });
    }

    const approvedBatch = await withTransaction(async session => {
      const current = await BatchProduction.findOne({
        _id: batch._id,
        updatedAt: batch.updatedAt,
        status: 'completed',
        qcStatus: 'pending_qa_review',
        releasedBy: null
      }).session(session);
      if (!current || !current.qcPassedByUser || String(current.qcPassedByUser) === String(reviewerId)) {
        throw Object.assign(new Error('Batch QC evidence changed or was approved concurrently. Reload and review the latest QC results.'), {
          statusCode: 409, code: 'QC_APPROVAL_CONFLICT'
        });
      }
      const currentSpec = await ProductQualitySpecification.findById(current.qcSpecificationId).session(session).lean();
      if (!currentSpec || currentSpec.status !== 'approved' || !currentSpec.approvedBy || !currentSpec.approvedAt ||
        String(currentSpec.productId) !== String(batchProductId) ||
        String(currentSpec.specificationVersion || '') !== String(batch.qcSpecificationVersion || '') ||
        (currentSpec.effectiveDate && new Date(currentSpec.effectiveDate) > new Date())) {
        throw Object.assign(new Error('The approved QC specification changed during QA disposition review. Reload and retry.'), {
          statusCode: 409, code: 'QC_SPECIFICATION_CONFLICT'
        });
      }
      const currentResults = new Map();
      for (const test of (current.qcTests || [])) currentResults.set(String(test.code || '').trim().toLowerCase(), test);
      const currentLatestResults = Array.from(currentResults.values());
      const currentMandatory = (currentSpec.tests || []).filter(test => test.mandatory !== false);
      const currentAllPassed = currentMandatory.length > 0 && currentMandatory.every(test => {
        const result = currentResults.get(String(test.code || '').trim().toLowerCase());
        return result && result.status === 'pass' && (String(result.result || '').trim() || Number.isFinite(result.numericResult));
      });
      if (!currentAllPassed || currentLatestResults.some(test => test.status === 'fail')) {
        throw Object.assign(new Error('QC results changed during QA disposition review; all mandatory tests must still pass.'), {
          statusCode: 409, code: 'QC_APPROVAL_CONFLICT'
        });
      }
      current.qcStatus = 'approved';
      current.qcApprovedByUser = reviewerId;
      current.qcApprovedByName = reviewerName;
      current.qcApprovedAt = new Date();
      current.qcApprovalNotes = notes;
      await current.save({ session });
      return current;
    });
    req.io?.emit('mfg_batch_updated', approvedBatch);
    return res.json({ batch: approvedBatch, message: 'Independent QA disposition approved; separate market release approval is still required' });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the batch operation'), ...(err.code ? { code: err.code } : {}) });
  }
});

router.patch('/:id/release', authorize('manufacturing:release'), idempotency, async (req, res) => {
  try {
    let batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (!req.user || !req.user.id || !req.user.name) {
      return res.status(401).json({ error: 'Authenticated independent QA releaser identity is required' });
    }
    if (batch.status !== 'completed' || batch.qcStatus !== 'approved') {
      return res.status(400).json({ error: 'Batch must be completed and QC approved before market release' });
    }
    if (!batch.bmrApprovedBy || !batch.bmrApprovedAt) {
      return res.status(400).json({ error: 'Pre-execution BMR approval is required before market release' });
    }
    if (!batch.qcPassedByUser || !batch.qcPassedBy) {
      return res.status(400).json({ error: 'Identified QC analyst disposition is required before market release' });
    }
    if (String(batch.qcPassedByUser) === String(req.user.id)) {
      return res.status(409).json({ error: 'Independent QA release is required; the QC analyst cannot release the same batch' });
    }
    const criticalStages = (batch.stages || []).filter(s => String(s.name || '').trim().toLowerCase() !== 'qc testing');
    if (criticalStages.some(s => s.status !== 'completed' && s.status !== 'skipped')) return res.status(400).json({ error: 'All critical manufacturing stages must be completed or formally skipped before market release' });
    if (criticalStages.some(s => ['completed', 'skipped'].includes(s.status) &&
      (!s.performedBy || !s.verifiedBy || !s.verifiedAt || String(s.performedBy) === String(s.verifiedBy)))) {
      return res.status(400).json({ error: 'Every completed or skipped critical manufacturing stage requires independent operator and verifier identities with verification timestamp before market release' });
    }
    if (criticalStages.some(s => s.status === 'skipped' && !String(s.notes || '').trim())) {
      return res.status(400).json({ error: 'Every skipped critical manufacturing stage requires a documented reason before market release' });
    }
    if (criticalStages.some(s => s.status === 'completed' && !s.isDualSigned)) return res.status(400).json({ error: 'Every completed critical manufacturing stage must have independent Chemist and QA signatures' });
    // Calibration may expire after a manufacturing stage is completed; re-check
    // the live equipment record at release rather than trusting the stage snapshot.
    const equipmentStages = criticalStages.filter(stage => stage.equipmentId);
    if (equipmentStages.length) {
      const Equipment = require('../../../models/Equipment');
      const equipmentById = await loadEquipmentCalibrationById(equipmentStages, Equipment);
      for (const stage of equipmentStages) {
        const equipment = equipmentById.get(String(stage.equipmentId));
        if (!equipment || equipment.status !== 'active' || !hasCurrentVerifiedCalibration(equipment, new Date())) {
          return res.status(409).json({
            error: 'Current, independently verified equipment calibration evidence is required at market release',
            code: 'EQUIPMENT_CALIBRATION_STALE',
            stageName: stage.name || '',
            equipmentId: String(stage.equipmentId)
          });
        }
      }
    }
    const ProductQualitySpecification = require('../../../models/ProductQualitySpecification');

    const spec = batch.qcSpecificationId ? await ProductQualitySpecification.findById(batch.qcSpecificationId).lean() : null;
    const productId = batch.productId && batch.productId._id ? batch.productId._id : batch.productId;
    if (!spec || spec.status !== 'approved' || String(spec.productId) !== String(productId) ||
      !spec.approvedBy || !spec.approvedAt || (spec.effectiveDate && new Date(spec.effectiveDate) > new Date())) {
      return res.status(400).json({ error: 'An effective, approved product-specific quality specification with approval evidence is required before market release' });
    }
    const mandatory = (spec.tests || []).filter(t => t.mandatory !== false);
    if (!mandatory.length) return res.status(400).json({ error: 'Approved product quality specification has no mandatory test requirements' });
    const results = batch.qcTests || [];
    const latestResultsByCode = new Map();
    for (const test of results) latestResultsByCode.set(String(test.code || '').trim().toLowerCase(), test);
    const latestResults = Array.from(latestResultsByCode.values());
    if (latestResults.some(test => String(test.status || '').toLowerCase() === 'fail')) return res.status(400).json({ error: 'A failed latest finished-product QC test prevents market release; investigate and close its linked Deviation/CAPA before retesting' });
    const missing = mandatory.filter(t => {
      const result = latestResultsByCode.get(String(t.code || '').trim().toLowerCase());
      return !result || String(result.status || '').toLowerCase() !== 'pass' ||
        !result.testedBy || !result.testedByName || !result.testedAt ||
        ((result.result === undefined || result.result === null || String(result.result).trim() === '') &&
          (result.numericResult === undefined || result.numericResult === null));
    });
    if (missing.length) return res.status(400).json({
      error: 'Mandatory QC tests must have passed with tester identity, timestamp and recorded result',
      tests: missing.map(t => t.code)
    });
    const qaIsTestAnalyst = results.some(result => result.testedBy && String(result.testedBy) === String(req.user.id));
    if (qaIsTestAnalyst) {
      return res.status(409).json({ error: 'Independent QA release is required; a QC test analyst cannot release the same batch' });
    }
    const [clearances, dispensingRecords, retentionSamples, deviationRows, existingRecall] = await Promise.all([
      LineClearance.find({ batchId: batch._id }).lean(),
      MaterialDispensing.find({ batchId: batch._id }).lean(),
      RetentionSample.find({ batchId: batch._id }).lean(),
      DeviationCapa.find({ batchId: batch._id, status: { $ne: 'closed' } }).lean(),
      Recall.findOne({
        $or: [{ batchId: batch._id }, { batchNo: batch.batchNo }]
      }).select('_id recallNo status').lean()
    ]);
    const materialGenealogyIssues = getMaterialGenealogyIssues(batch, dispensingRecords);
    if (materialGenealogyIssues.length) return res.status(400).json({
      error: 'Batch material genealogy and formula reconciliation must be complete before market release',
      code: 'MATERIAL_GENEALOGY_INCOMPLETE',
      missingEvidence: materialGenealogyIssues
    });

    const retentionIssues = getRetentionSampleIssues(batch, retentionSamples);
    if (retentionIssues.length) return res.status(400).json({
      error: 'Batch retention-sample evidence is incomplete',
      code: 'RETENTION_SAMPLE_INCOMPLETE',
      missingEvidence: retentionIssues
    });
    const packagingIssues = getPackagingReconciliationIssues(batch, dispensingRecords);
    if (packagingIssues.length) return res.status(400).json({
      error: 'Self-packed batch packaging reconciliation must pass independent verification before market release',
      code: 'PACKAGING_RECONCILIATION_INCOMPLETE',
      missingEvidence: packagingIssues
    });

    const openBatchDeviations = getOpenBatchDeviationReleaseSummary(deviationRows);
    if (openBatchDeviations.length) return res.status(409).json({
      error: 'All batch-linked deviations and CAPA records must be independently verified and closed before market release',
      code: 'BATCH_DEVIATION_OPEN',
      deviations: openBatchDeviations
    });
    for (const phase of ['manufacturing', 'filling', 'packing']) {
      const c = clearances.find(x => x.phase === phase);
      if (!c || !c.cleared || !c.submittedBy || !c.verifiedBy ||
        String(c.submittedBy) === String(c.verifiedBy) || !c.verifiedAt || !c.clearedBy || !c.clearedAt ||
        !c.checklist?.equipmentCleaned || !c.checklist?.previousMaterialsRemoved ||
        !c.checklist?.previousLabelsDocumentsRemoved || !c.checklist?.areaVisuallyInspected) {
        return res.status(400).json({ error: `Approved ${phase} line clearance with reviewer identity and timestamp is required before market release` });
      }
    }

    if (batch.recallHold?.active || existingRecall) {
      return res.status(409).json({
        error: 'A recalled batch cannot be released; recall containment remains in force even after recall closure',
        code: 'BATCH_RECALL_HOLD',
        recallNo: existingRecall?.recallNo || null
      });
    }
    if (batch.releasedBy) return res.status(409).json({ error: 'Batch has already received independent market release' });
    const releasedAt = new Date();
    batch = await withTransaction(async session => {
      const current = await BatchProduction.findOne({
        _id: batch._id, updatedAt: batch.updatedAt, status: 'completed', qcStatus: 'approved',
        $or: [{ releasedBy: null }, { releasedBy: { $exists: false } }]
      }).session(session);
      if (!current) throw Object.assign(new Error('Batch was released or changed concurrently; refresh and retry'), { code: 'BATCH_RELEASE_CONFLICT' });
      if (current.recallHold?.active) {
        throw Object.assign(new Error('A recalled batch cannot be released; recall containment remains in force'), { code: 'BATCH_RECALL_HOLD' });
      }
      const transactionalRecall = await Recall.findOne({
        $or: [{ batchId: current._id }, { batchNo: current.batchNo }]
      }).session(session).select('_id recallNo').lean();
      if (transactionalRecall) {
        throw Object.assign(new Error('A recall record exists for this batch; market release is permanently blocked'), { code: 'BATCH_RECALL_HOLD' });
      }
      // Re-read every mutable quality/release evidence source in the same transaction.
      // Batch.updatedAt protects embedded BMR/QC results; these reads protect separate
      // specification, line-clearance, dispensing and retention documents.
      const transactionalSpec = current.qcSpecificationId
        ? await ProductQualitySpecification.findById(current.qcSpecificationId).session(session).lean()
        : null;
      const currentProductId = current.productId && current.productId._id ? current.productId._id : current.productId;
      if (!transactionalSpec || transactionalSpec.status !== 'approved' ||
          String(transactionalSpec.productId) !== String(currentProductId) ||
          !transactionalSpec.approvedBy || !transactionalSpec.approvedAt ||
          (transactionalSpec.effectiveDate && new Date(transactionalSpec.effectiveDate) > releasedAt)) {
        throw Object.assign(new Error('Approved effective product quality specification changed before release'), { code: 'BATCH_RELEASE_EVIDENCE_STALE' });
      }
      const transactionalClearances = await LineClearance.find({ batchId: current._id }).session(session).lean();
      for (const phase of ['manufacturing', 'filling', 'packing']) {
        const clearance = transactionalClearances.find(row => row.phase === phase);
        if (!clearance || !clearance.cleared || !clearance.submittedBy || !clearance.verifiedBy ||
            String(clearance.submittedBy) === String(clearance.verifiedBy) || !clearance.verifiedAt ||
            !clearance.clearedBy || !clearance.clearedAt ||
            !clearance.checklist?.equipmentCleaned || !clearance.checklist?.previousMaterialsRemoved ||
            !clearance.checklist?.previousLabelsDocumentsRemoved || !clearance.checklist?.areaVisuallyInspected) {
          throw Object.assign(new Error(`Approved ${phase} line clearance changed before release`), { code: 'BATCH_RELEASE_EVIDENCE_STALE' });
        }
      }
      const transactionalDispensing = await MaterialDispensing.find({ batchId: current._id }).session(session).lean();
      const transactionalGenealogyIssues = getMaterialGenealogyIssues(current, transactionalDispensing);
      if (transactionalGenealogyIssues.length) {
        throw Object.assign(new Error('Material genealogy changed before release'), { code: 'BATCH_RELEASE_EVIDENCE_STALE' });
      }
      const transactionalPackagingIssues = getPackagingReconciliationIssues(current, transactionalDispensing);
      if (transactionalPackagingIssues.length) {
        throw Object.assign(new Error('Packaging reconciliation changed before release'), { code: 'BATCH_RELEASE_EVIDENCE_STALE' });
      }
      const transactionalRetention = await RetentionSample.find({ batchId: current._id }).session(session).lean();
      if (getRetentionSampleIssues(current, transactionalRetention, releasedAt).length) {
        throw Object.assign(new Error('Retention sample evidence changed before release'), { code: 'BATCH_RELEASE_EVIDENCE_STALE' });
      }
      // Re-read mutable equipment evidence in the same transaction as release.
      // The preflight check gives a fast, specific response; this second check
      // prevents a calibration update completed before the release transaction
      // from being missed between preflight and the inventory-release write.
      const Equipment = require('../../../models/Equipment');
      const equipmentStagesInTransaction = (current.stages || []).filter(stage => stage.equipmentId);
      const equipmentByIdInTransaction = await loadEquipmentCalibrationById(
        equipmentStagesInTransaction,
        Equipment,
        session
      );
      for (const stage of equipmentStagesInTransaction) {
        const equipment = equipmentByIdInTransaction.get(String(stage.equipmentId));
        if (!equipment || equipment.status !== 'active' || !hasCurrentVerifiedCalibration(equipment, releasedAt)) {
          throw Object.assign(new Error('Current, independently verified equipment calibration evidence is required at market release'), {
            code: 'EQUIPMENT_CALIBRATION_STALE'
          });
        }
      }
      const openBatchDeviationsInTransaction = getOpenBatchDeviationReleaseSummary(await DeviationCapa.find({
        batchId: current._id, status: { $ne: 'closed' }
      }).session(session).lean());
      if (openBatchDeviationsInTransaction.length) {
        throw Object.assign(new Error('All batch-linked deviations and CAPA records must be independently verified and closed before market release'), {
          code: 'BATCH_DEVIATION_OPEN'
        });
      }
      current.releasedBy = req.user.id;
      current.releasedByName = req.user.name;
      current.releasedAt = releasedAt;
      await current.save({ session });
      await InventoryEntry.updateMany(
        { productionBatchId: current._id, marketReleased: false },
        { $set: { marketReleased: true, marketReleasedAt: releasedAt, marketReleasedBy: req.user.id } },
        { session }
      );
      return current;
    });

    // Issue the batch QR immediately after the independent market-release write.
    // A rendering/configuration problem must not roll back an already committed release;
    // opening or reprinting the BMR retries the same deterministic QR identity.
    try {
      await createBatchVerificationQr(batch);
    } catch (qrError) {
      logger.error('Batch QR issuance deferred until BMR retrieval:', qrError.message);
    }

    if (req.io) {
      req.io.emit('mfg_batch_released', batch);
    }

    res.json(batch);
  } catch (err) {
    res.status(['BATCH_RELEASE_CONFLICT', 'BATCH_DEVIATION_OPEN', 'EQUIPMENT_CALIBRATION_STALE', 'BATCH_RECALL_HOLD', 'BATCH_RELEASE_EVIDENCE_STALE'].includes(err.code) ? 409 : 500).json({ error: safeMessage(err, 'Unable to complete the batch operation'), code: err.code });
  }
});

module.exports = router;
