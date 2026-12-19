const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const numeric = z.union([z.number(), z.string()]);
const quarantineSchemas = {
  create: z.object({
    batchNo: z.string().optional(),
    supplierName: z.string().optional(),
    qty: numeric.optional(),
    unit: z.string().optional(),
    expiryDate: z.union([z.string(), z.number()]).optional(),
    rawMaterialId: z.string().optional(),
    rawMaterialEntryId: z.string().optional(),
  }).passthrough(),
  inspection: z.object({ inspectionResults: z.array(z.unknown()).optional() }).passthrough(),
  release: z.object({
    quarantineStatus: z.string().optional(),
    testReportNo: z.string().optional(),
    remarks: z.string().optional(),
  }).passthrough(),
  disposition: z.object({
    witnessId: z.string().optional(),
    outcome: z.string().optional(),
    method: z.string().optional(),
    reason: z.string().optional(),
    evidenceRef: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const RawMaterialQuarantine = require('../../models/RawMaterialQuarantine');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialQualitySpecification = require('../../models/RawMaterialQualitySpecification');
const GoodsReceivedNote = require('../../models/GoodsReceivedNote');
const MrSampleReturn = require('../../models/MrSampleReturn');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { logAction } = require('../../utils/auditLogger');
const { escapeRegex } = require('../../utils/escapeRegex');
const { disposeMrSampleReturn } = require('../../services/mrSampleInventoryService');
const { withTransaction } = require('../../utils/withTransaction');
const { sendInternalError } = require('../../utils/sendInternalError');
const { safeMessage } = require('../../utils/httpErrors');

// GET /api/manufacturing/quarantine — List raw material quarantine lots
router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const { status, herbName, search } = req.query;
    const filter = {};
    const allowedStatuses = RawMaterialQuarantine.schema.path('quarantineStatus').enumValues;
    if (typeof status === 'string' && status !== 'all' && allowedStatuses.includes(status)) filter.quarantineStatus = status;
    const safeHerbName = typeof herbName === 'string' ? herbName.trim().slice(0, 100) : '';
    if (safeHerbName) filter.herbName = { $regex: escapeRegex(safeHerbName), $options: 'i' };
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = escapeRegex(safeSearch);
      filter.$or = [
        { herbName: { $regex: searchPattern, $options: 'i' } },
        { batchNo: { $regex: searchPattern, $options: 'i' } },
        { botanicalName: { $regex: searchPattern, $options: 'i' } },
      ];
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const query = RawMaterialQuarantine.find(filter).sort({ createdAt: -1 });
    if (!paginated) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      RawMaterialQuarantine.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/manufacturing/quarantine/near-expiry — Get raw materials nearing expiration date (within <= 60 days)
router.get('/near-expiry', authorize('inventory:view'), async (req, res) => {
  try {
    const days = parseInt(req.query.days) || 60;
    const now = new Date();
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + days);

    const items = await RawMaterialQuarantine.find({
      quarantineStatus: 'released',
      expiryDate: { $gte: now, $lte: cutoff }
    }).sort({ expiryDate: 1 }).lean();

    const result = items.map(item => {
      const msLeft = new Date(item.expiryDate).getTime() - now.getTime();
      const daysToExpiry = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
      return {
        ...item,
        daysToExpiry,
        isNearExpiry: daysToExpiry <= 60,
      };
    });

    res.json(result);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/manufacturing/quarantine — register a specific received stock lot for QC.
router.post('/', authorize('inventory:create'), idempotency, validate(quarantineSchemas.create), async (req, res) => {
  try {
    const RawMaterialEntry = require('../../models/RawMaterialEntry');
    const { batchNo, supplierName, qty, unit, expiryDate, rawMaterialId, rawMaterialEntryId } = req.body;
    const quantity = Number(qty);
    const expiry = new Date(expiryDate);
    if (!batchNo?.trim() || !supplierName?.trim() || !rawMaterialEntryId || !Number.isFinite(quantity) || quantity <= 0 || !expiryDate || Number.isNaN(expiry.getTime())) {
      return res.status(400).json({ error: 'batchNo, supplierName, positive qty, expiryDate, and rawMaterialEntryId are required' });
    }

    // Never associate a quarantine record with a guessed batch or a different material.
    const entry = await RawMaterialEntry.findOne({ _id: { $eq: rawMaterialEntryId } });
    if (!entry) return res.status(404).json({ error: 'Linked raw-material stock entry not found' });
    const material = await RawMaterial.findById(entry.rawMaterialId).lean();
    if (!material) return res.status(404).json({ error: 'Linked raw-material definition not found' });
    if (String(entry.batchNo).trim().toUpperCase() !== batchNo.trim().toUpperCase()) {
      return res.status(400).json({ error: 'Batch number does not match the linked stock entry' });
    }
    if (rawMaterialId && String(entry.rawMaterialId) !== String(rawMaterialId)) {
      return res.status(400).json({ error: 'Raw material does not match the linked stock entry' });
    }
    if (entry.qcStatus !== 'under_test') {
      return res.status(409).json({ error: 'Only stock entries under test can be registered in quarantine' });
    }
    const availableQty = Number(entry.qty || 0) - Number(entry.reservedQty || 0);
    if (Number(entry.reservedQty || 0) > 0) return res.status(409).json({ error: 'Stock with active production reservations cannot be quarantined' });
    if (Math.abs(availableQty - quantity) > 1e-9) return res.status(400).json({ error: 'Quarantine quantity must equal the complete unreserved stock-entry quantity; partial-lot disposition is not supported' });
    const existingLot = await RawMaterialQuarantine.findOne({ rawMaterialEntryId: entry._id });
    if (existingLot) return res.status(409).json({ error: 'A quarantine record already exists for this stock entry' });
    if (!entry.expiryDate || new Date(entry.expiryDate).getTime() !== expiry.getTime()) {
      return res.status(400).json({ error: 'Expiry date must match an expiry date recorded on the linked stock entry' });
    }
    if (!String(entry.vendorName || '').trim() || entry.vendorName.trim().toLowerCase() !== supplierName.trim().toLowerCase()) {
      return res.status(400).json({ error: 'Supplier must match the supplier recorded on the linked stock entry' });
    }
    if (unit && String(unit).trim().toLowerCase() !== String(material.unit || '').trim().toLowerCase()) {
      return res.status(400).json({ error: 'Unit does not match the linked raw-material definition' });
    }

    const approvedSpecification = await RawMaterialQualitySpecification.findOne({ rawMaterialId: entry.rawMaterialId, status: 'approved', effectiveDate: { $lte: new Date() } }).sort({ effectiveDate: -1, approvedAt: -1 }).lean();
    if (!approvedSpecification || !approvedSpecification.approvedByUserId || !approvedSpecification.approvedAt) {
      return res.status(409).json({ error: 'An independently approved, effective incoming QC specification is required before quarantine registration' });
    }
    const quarantineLotNo = await generateAtomicDocumentNumber('quarantineLotNo_QRM', 'QRM-', 6);
    const [lot] = await RawMaterialQuarantine.create([{
      quarantineLotNo,
      herbName: material.name,
      botanicalName: material.botanicalName || '',
      batchNo: entry.batchNo,
      supplierName: entry.vendorName.trim(),
      qty: quantity,
      unit: material.unit || 'kg',
      expiryDate: new Date(entry.expiryDate),
      quarantineStatus: 'under_testing',
      receivedDate: new Date(),
      rawMaterialId: entry.rawMaterialId,
      rawMaterialEntryId: entry._id,
      qcSpecificationId: approvedSpecification._id,
      qcSpecificationVersion: approvedSpecification.specificationVersion,
      qcSpecificationTests: approvedSpecification.tests.map(test => ({ code: test.code, name: test.name, specification: test.specification, unit: test.unit || '', methodReference: test.methodReference, mandatory: test.mandatory !== false }))
    }]);
    res.status(201).json(lot);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({
      error: 'A quarantine record already exists for this stock entry',
      code: 'QUARANTINE_ALREADY_EXISTS'
    });
    sendInternalError(err, req, res);
  }
});

// PATCH /api/manufacturing/quarantine/:id/inspection — record actual incoming QC observations.
router.patch('/:id/inspection', authorize('quality:approve'), idempotency, validate(quarantineSchemas.inspection), async (req, res) => {
  try {
    const { inspectionResults } = req.body;
    const actorId = req.user && (req.user.id || req.user._id);
    const actorName = req.user && (req.user.name || req.user.email);
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated QC analyst identity is required' });
    if (!Array.isArray(inspectionResults) || inspectionResults.length === 0) {
      return res.status(400).json({ error: 'At least one actual incoming inspection result is required' });
    }
    const seen = new Set();
    for (const result of inspectionResults) {
      if (!result || !String(result.testCode || '').trim() || !String(result.testName || '').trim() ||
          !String(result.methodReference || '').trim() || !String(result.specification || '').trim() ||
          !String(result.result || '').trim() || !['pass', 'fail'].includes(result.outcome) ||
          (result.evidenceRef !== undefined && String(result.evidenceRef).length > 500)) {
        return res.status(400).json({ error: 'Each inspection result requires test code, name, method, specification, actual result and pass/fail outcome' });
      }
      const code = String(result.testCode).trim().toUpperCase();
      if (seen.has(code)) return res.status(400).json({ error: 'Duplicate incoming inspection test code: ' + code });
      seen.add(code);
    }
    const lot = await RawMaterialQuarantine.findById(req.params.id);
    if (!lot) return res.status(404).json({ error: 'Quarantine lot not found' });
    if (lot.quarantineStatus !== 'under_testing') return res.status(409).json({ error: 'Inspection results can only be recorded while the lot is under testing' });
    if (lot.inspectionRecordedAt || (Array.isArray(lot.inspectionResults) && lot.inspectionResults.length)) {
      return res.status(409).json({
        error: 'Incoming inspection results are already recorded and cannot be overwritten; use the controlled QC correction/deviation workflow',
        code: 'INCOMING_QC_RESULTS_IMMUTABLE'
      });
    }
    const specificationTests = Array.isArray(lot.qcSpecificationTests) ? lot.qcSpecificationTests : [];
    if (!lot.qcSpecificationId || !lot.qcSpecificationVersion || !specificationTests.length) {
      return res.status(409).json({ error: 'Quarantine lot has no pinned approved incoming QC specification; re-register it against an approved specification' });
    }
    const specificationByCode = new Map(specificationTests.map(test => [String(test.code).trim().toUpperCase(), test]));
    for (const result of inspectionResults) {
      const code = String(result.testCode).trim().toUpperCase();
      const expected = specificationByCode.get(code);
      if (!expected || String(result.testName).trim() !== expected.name ||
          String(result.methodReference).trim() !== expected.methodReference ||
          String(result.specification).trim() !== expected.specification ||
          String(result.unit || '').trim() !== String(expected.unit || '').trim()) {
        return res.status(400).json({ error: 'Inspection test ' + code + ' does not match the lot\'s pinned approved specification' });
      }
    }
    const mandatoryCodes = specificationTests.filter(test => test.mandatory).map(test => String(test.code).trim().toUpperCase());
    const submittedCodes = new Set(inspectionResults.map(result => String(result.testCode).trim().toUpperCase()));
    const missingMandatory = mandatoryCodes.filter(code => !submittedCodes.has(code));
    if (missingMandatory.length) return res.status(400).json({ error: 'All mandatory specification tests must be recorded: ' + missingMandatory.join(', ') });
    const recordedAt = new Date();
    const recordedResults = inspectionResults.map(result => ({
      testCode: String(result.testCode).trim().toUpperCase(), testName: String(result.testName).trim(),
      methodReference: String(result.methodReference).trim(), specification: String(result.specification).trim(),
      result: String(result.result).trim(), unit: String(result.unit || '').trim(), outcome: result.outcome,
      evidenceRef: String(result.evidenceRef || '').trim()
    }));
    const filter = { _id: lot._id, quarantineStatus: 'under_testing', inspectionRecordedAt: null };
    // Timestamps are always present on persisted quarantine records. Including the
    // observed version prevents a competing analyst from overwriting a newer edit.
    if (lot.updatedAt) filter.updatedAt = lot.updatedAt;
    const recordedLot = await RawMaterialQuarantine.findOneAndUpdate(filter, {
      $set: {
        inspectionResults: recordedResults,
        inspectionRecordedByUserId: actorId,
        inspectionRecordedByName: actorName,
        inspectionRecordedAt: recordedAt
      }
    }, { returnDocument: 'after', runValidators: true });
    if (!recordedLot) return res.status(409).json({
      error: 'Quarantine lot changed or inspection results were recorded by another analyst; reload the lot before retrying',
      code: 'INCOMING_QC_CONCURRENT_UPDATE'
    });
    await logAction({ action: 'RAW_MATERIAL_INCOMING_INSPECTION_RECORDED', description: 'Recorded incoming inspection results for ' + recordedLot.quarantineLotNo, details: { quarantineLotId: recordedLot._id, rawMaterialEntryId: recordedLot.rawMaterialEntryId, testCodes: [...seen] }, req });
    res.json(recordedLot);
  } catch (err) { sendInternalError(err, req, res); }
});

// PATCH /api/manufacturing/quarantine/:id/release — evidence-backed QC disposition.
router.patch('/:id/release', authorize('quality:approve'), idempotency, validate(quarantineSchemas.release), async (req, res) => {
  try {
    const RawMaterialEntry = require('../../models/RawMaterialEntry');
    const { withTransaction } = require('../../utils/withTransaction');
    const { quarantineStatus, testReportNo, remarks } = req.body;
    if (!['released', 'rejected'].includes(quarantineStatus)) {
      return res.status(400).json({ error: 'quarantineStatus must be "released" or "rejected"' });
    }
    if (!testReportNo?.trim() || !remarks?.trim()) {
      return res.status(400).json({ error: 'A real testReportNo and QC remarks are required for disposition' });
    }
    const actor = req.user && (req.user.name || req.user.email);
    if (!actor) return res.status(403).json({ error: 'Authenticated QC tester identity is required' });

    const lot = await withTransaction(async session => {
      const currentLot = await RawMaterialQuarantine.findById(req.params.id).session(session);
      if (!currentLot) {
        const error = new Error('Quarantine lot not found');
        error.code = 'QUARANTINE_NOT_FOUND';
        throw error;
      }
      if (currentLot.quarantineStatus !== 'under_testing') {
        const error = new Error('Only a lot under testing can receive a QC disposition');
        error.code = 'QUARANTINE_ALREADY_DISPOSED';
        throw error;
      }
      if (!currentLot.rawMaterialEntryId || !currentLot.rawMaterialId) {
        const error = new Error('Quarantine lot has no verified stock-entry link');
        error.code = 'QUARANTINE_STOCK_LINK_REQUIRED';
        throw error;
      }
      const entry = await RawMaterialEntry.findById(currentLot.rawMaterialEntryId).session(session);
      if (!entry || String(entry.rawMaterialId) !== String(currentLot.rawMaterialId) ||
          String(entry.batchNo).trim().toUpperCase() !== String(currentLot.batchNo).trim().toUpperCase()) {
        const error = new Error('Linked stock entry does not match the quarantined material batch');
        error.code = 'QUARANTINE_STOCK_LINK_INVALID';
        throw error;
      }
      if (entry.qcStatus !== 'under_test') {
        const error = new Error('Linked stock entry is no longer under QC testing');
        error.code = 'QUARANTINE_STOCK_ALREADY_DISPOSED';
        throw error;
      }
      // Both release and rejection are controlled QC dispositions. Rejection needs
      // at least one recorded failure; release requires every recorded test to pass.
      const inspectionResults = Array.isArray(currentLot.inspectionResults) ? currentLot.inspectionResults : [];
      const specificationTests = Array.isArray(currentLot.qcSpecificationTests) ? currentLot.qcSpecificationTests : [];
      if (!currentLot.qcSpecificationId || !currentLot.qcSpecificationVersion || !specificationTests.length) {
        const error = new Error('Incoming QC disposition requires a pinned approved material specification');
        error.code = 'QUARANTINE_SPECIFICATION_REQUIRED';
        throw error;
      }
      const mandatoryCodes = specificationTests.filter(test => test.mandatory).map(test => String(test.code).trim().toUpperCase());
      const recordedCodes = new Set(inspectionResults.map(result => String(result.testCode).trim().toUpperCase()));
      if (mandatoryCodes.some(code => !recordedCodes.has(code))) {
        const error = new Error('Incoming QC disposition requires results for every mandatory test in the pinned specification');
        error.code = 'QUARANTINE_SPECIFICATION_TESTS_INCOMPLETE';
        throw error;
      }
      if (!inspectionResults.length ||
          (quarantineStatus === 'released' && inspectionResults.some(result => result.outcome !== 'pass')) ||
          (quarantineStatus === 'rejected' && !inspectionResults.some(result => result.outcome === 'fail'))) {
        const error = new Error(quarantineStatus === 'released'
          ? 'Incoming QC release requires recorded actual inspection results and every recorded test must pass'
          : 'Incoming QC rejection requires recorded actual inspection results with at least one failed test');
        error.code = 'QUARANTINE_INSPECTION_INCOMPLETE';
        throw error;
      }
      if (!currentLot.inspectionRecordedByUserId || String(currentLot.inspectionRecordedByUserId) === String(req.user?.id || req.user?._id)) {
        const error = new Error('Incoming QC analyst cannot independently approve their own inspection results or rejection');
        error.code = 'QUARANTINE_INSPECTION_MAKER_CHECKER_REQUIRED';
        throw error;
      }
      if (quarantineStatus === 'released') {
        const grnRefs = Array.isArray(entry.grnReferences) ? entry.grnReferences : [];
        const legacyGrnNo = !grnRefs.length && /^GRN-/i.test(String(entry.purchaseRef || '')) ? String(entry.purchaseRef) : '';
        const requiredGrnNos = grnRefs.map(ref => ref.grnNo).filter(Boolean);
        if (legacyGrnNo) requiredGrnNos.push(legacyGrnNo);
        for (const grnNo of [...new Set(requiredGrnNos)]) {
          const verifiedGrn = await GoodsReceivedNote.findOne({ grnNo, status: 'verified' }).session(session);
          if (!verifiedGrn) {
            const error = new Error('Incoming QC release is blocked until the linked GRN ' + grnNo + ' is independently verified');
            error.code = 'QUARANTINE_GRN_VERIFICATION_REQUIRED';
            throw error;
          }
        }
      }
      if (Number(entry.reservedQty || 0) > 0 || Math.abs(Number(entry.qty || 0) - Number(currentLot.qty || 0)) > 1e-9) {
        const error = new Error('Quarantined stock quantity changed or is reserved; QC disposition is blocked pending reconciliation');
        error.code = 'QUARANTINE_STOCK_QUANTITY_CONFLICT';
        throw error;
      }
      entry.qcStatus = quarantineStatus === 'released' ? 'approved' : 'rejected';
      await entry.save({ session });

      currentLot.quarantineStatus = quarantineStatus;
      currentLot.testReportNo = testReportNo.trim();
      currentLot.testingDate = new Date();
      currentLot.testedBy = actor;
      currentLot.releasedBy = actor;
      currentLot.remarks = remarks.trim();
      await currentLot.save({ session });
      return currentLot;
    });
    await logAction({
      action: 'RAW_MATERIAL_QUARANTINE_DISPOSITION',
      description: 'QC ' + quarantineStatus + ' quarantine lot ' + lot.quarantineLotNo,
      details: { quarantineLotId: lot._id, rawMaterialEntryId: lot.rawMaterialEntryId, batchNo: lot.batchNo, testReportNo: lot.testReportNo, remarks: lot.remarks },
      req
    });
    res.json(lot);
  } catch (err) {
    const status = err.code === 'QUARANTINE_NOT_FOUND' ? 404 :
      ['QUARANTINE_ALREADY_DISPOSED','QUARANTINE_STOCK_ALREADY_DISPOSED','QUARANTINE_STOCK_QUANTITY_CONFLICT'].includes(err.code) ? 409 :
      ['QUARANTINE_STOCK_LINK_REQUIRED','QUARANTINE_STOCK_LINK_INVALID'].includes(err.code) ? 422 :
      ['QUARANTINE_GRN_VERIFICATION_REQUIRED','QUARANTINE_INSPECTION_INCOMPLETE','QUARANTINE_INSPECTION_MAKER_CHECKER_REQUIRED','QUARANTINE_SPECIFICATION_REQUIRED','QUARANTINE_SPECIFICATION_TESTS_INCOMPLETE'].includes(err.code) ? 409 : 500;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the quarantine operation') });
  }
});


 

 
// GET /api/manufacturing/quarantine/mr-sample-returns — quality team's firm-scoped quarantine queue.
router.get('/mr-sample-returns', authorize('quality:approve'), async (req, res) => {
  try {
    const pageRaw = req.query.page;
    const limitRaw = req.query.limit;
    if ((pageRaw !== undefined && (typeof pageRaw !== 'string' || !/^[1-9]\d*$/.test(pageRaw))) ||
        (limitRaw !== undefined && (typeof limitRaw !== 'string' || !/^[1-9]\d*$/.test(limitRaw)))) {
      return res.status(400).json({ error: 'page and limit must be positive whole numbers' });
    }
    const page = pageRaw === undefined ? 1 : Number(pageRaw);
    const limit = limitRaw === undefined ? 25 : Number(limitRaw);
    if (limit > 100) return res.status(400).json({ error: 'limit cannot exceed 100' });
    const status = req.query.status === undefined ? 'quarantined' : req.query.status;
    if (!['quarantined', 'disposed', 'all'].includes(status)) {
      return res.status(400).json({ error: 'status must be quarantined, disposed or all' });
    }
    // Map request values to fixed query fragments. Never pass a request-derived
    // object or operator into a Mongo query; search is a literal escaped RegExp.
    const statusFilter = status === 'all'
      ? {}
      : { status: status === 'quarantined' ? 'quarantined' : 'disposed' };
    const search = typeof req.query.search === 'string'
      ? req.query.search.trim().slice(0, 100)
      : '';
    const searchPattern = search ? new RegExp(escapeRegex(search), 'i') : null;
    const queryFilter = searchPattern
      ? {
          ...statusFilter,
          $or: [
            { returnNo: searchPattern },
            { 'items.batchNo': searchPattern }
          ]
        }
      : statusFilter;
    const [items, total] = await Promise.all([
      MrSampleReturn.find(queryFilter).sort({ returnedAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate('mrId', 'name code').populate('items.productId', 'name sku').lean(),
      MrSampleReturn.countDocuments(queryFilter)
    ]);
    return res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    return sendInternalError(err, req, res, { message: 'Unable to load MR sample return quarantine queue' });
  }
});

// PATCH /api/manufacturing/quarantine/mr-sample-returns/:id/disposition
// Returned promotional medicines remain quarantined until independently witnessed destruction.
router.patch('/mr-sample-returns/:id/disposition', authorize('quality:approve'), idempotency, validate(quarantineSchemas.disposition), async (req, res) => {
  try {
    const actorId = String(req.user?.id || req.user?._id || '');
    const actorName = req.user?.name || req.user?.email || '';
    const { witnessId, outcome = 'destroyed', method, reason, evidenceRef } = req.body || {};
    const record = await withTransaction(session => disposeMrSampleReturn({
      returnId: req.params.id,
      actorId,
      actorName,
      witnessId,
      outcome,
      firmId: String(req.user?.firmId || ''),
      method,
      reason,
      evidenceRef,
      session
    }));
    await logAction({
      action: outcome === 'returned_to_warehouse' ? 'MR_SAMPLE_RETURN_REENTERED' : 'MR_SAMPLE_RETURN_DESTROYED',
      description: (outcome === 'returned_to_warehouse' ? 'Quality-approved warehouse re-entry of quarantined MR sample return ' : 'Quality-approved destruction of quarantined MR sample return ') + record.returnNo,
      details: { returnId: record._id, returnNo: record.returnNo, method, evidenceRef: String(evidenceRef).trim() },
      req
    });
    res.json(record);
  } catch (err) {
    const status = err.code === 'SAMPLE_RETURN_NOT_FOUND' ? 404 :
      ['SAMPLE_RETURN_ALREADY_DISPOSED', 'SAMPLE_RETURN_DISPOSITION_CONFLICT'].includes(err.code) ? 409 :
      ['SAMPLE_RETURN_MAKER_CHECKER_REQUIRED', 'SAMPLE_RETURN_WITNESS_REQUIRED', 'SAMPLE_RETURN_WITNESS_NOT_FOUND'].includes(err.code) ? 403 :
      ['SAMPLE_RETURN_SOURCE_LINEAGE_REQUIRED', 'SAMPLE_RETURN_REENTRY_CONDITION_BLOCKED', 'SAMPLE_RETURN_SOURCE_LOT_NOT_ELIGIBLE', 'SAMPLE_RETURN_RECALLED_LOT_BLOCKED', 'SAMPLE_RETURN_SOURCE_BATCH_NOT_RELEASED'].includes(err.code) ? 409 :
      err.code === 'INVALID_SAMPLE_RETURN_DISPOSITION' ? 400 : 500;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the quarantine operation'), code: err.code || 'SAMPLE_RETURN_DISPOSITION_FAILED' });
  }
});

module.exports = router;
