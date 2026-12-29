const express = require('express');
const { readSearch } = require('../../../utils/queryParams');
const BatchProduction = require('../../../models/BatchProduction');
const Challan = require('../../../models/Challan');
const DeviationCapa = require('../../../models/DeviationCapa');
const Dispatch = require('../../../models/Dispatch');
const InventoryEntry = require('../../../models/InventoryEntry');
const Invoice = require('../../../models/Invoice');
const LineClearance = require('../../../models/LineClearance');
const MaterialDispensing = require('../../../models/MaterialDispensing');
const Product = require('../../../models/Product');
const RawMaterialEntry = require('../../../models/RawMaterialEntry');
const Recall = require('../../../models/Recall');
const RetentionSample = require('../../../models/RetentionSample');
const { authorize } = require('../../../middleware/authorize');
const { createBatchVerificationQr } = require('../../../services/batchVerificationQr');
const { escapeRegex } = require('../../../utils/escapeRegex');
const { getRolePermissions } = require('../../../middleware/authorize');
const { hasPermission } = require('../../../utils/permissions');
const { loadBmrTraceabilityReadData } = require('../../../services/bmrTraceabilityReadService');
const { loadRawMaterialEntriesById } = require('../../../services/bmrTraceabilityReadService');
const logger = require('../../../utils/logger');
const mongoose = require('mongoose');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { getRetentionSampleIssues, getPackagingReconciliationIssues, getMaterialGenealogyIssues } = require('../../../utils/batchProductionIssues');

const router = express.Router();

// GET /api/batch-productions/genealogy/search — Search genealogy by Finished Goods Batch No or Raw Material Batch No
router.get('/genealogy/search', authorize('manufacturing:view'), async (req, res) => {
  try {
    const term = readSearch(req.query);
    const q = typeof term === 'string' ? term.trim().slice(0, 100) : '';
    if (!q) return res.status(400).json({ error: 'A valid search query is required' });
    const batchNoPattern = new RegExp('^' + escapeRegex(q) + '$', 'i');
    const fb = await BatchProduction.findOne({ batchNo: { $regex: batchNoPattern } })
      .populate('productId', 'name sku')
      .populate('ingredientsConsumed.rawMaterialId', 'name sku unit')
      .lean();

    if (fb) {
      const genealogyEntriesById = await loadRawMaterialEntriesById(
        fb.ingredientsConsumed || [],
        RawMaterialEntry
      );
      const enrichedIngredients = (fb.ingredientsConsumed || []).map(ing => {
        const entry = genealogyEntriesById.get(String(ing.rawMaterialEntryId?._id || ing.rawMaterialEntryId || '')) || null;
        return {
          rawMaterialId: ing.rawMaterialId,
          rawMaterialEntryId: ing.rawMaterialEntryId,
          qtyConsumed: ing.qtyConsumed,
          batchNo: ing.batchNo,
          sourceBatch: entry ? {
            vendorName: entry.vendorName || 'Direct',
            purchaseRate: entry.purchaseRate || 0,
            originalQty: (entry.qty || 0) + ing.qtyConsumed,
            expiryDate: entry.expiryDate
          } : null
        };
      });
      return res.json({
        type: 'batch',
        data: {
          batchNo: fb.batchNo,
          productName: fb.productId ? fb.productId.name : 'Unknown',
          productSku: fb.productId ? fb.productId.sku : '',
          status: fb.status,
          startDate: fb.startDate,
          endDate: fb.endDate,
          plannedQty: fb.plannedQty,
          actualYieldQty: fb.actualYieldQty || 0,
          wasteQty: fb.wasteQty || 0,
          wasteReason: fb.wasteReason || '',
          variancePercent: fb.variancePercent || 0,
          qcStatus: fb.qcStatus || 'pending',
          qcParameters: fb.qcParameters || null,
          ingredients: enrichedIngredients
        }
      });
    }

    // 2. Otherwise, check if it matches a Consumed Raw Material Batch No
    const matchingBatches = await BatchProduction.find({
      'ingredientsConsumed.batchNo': { $regex: batchNoPattern }
    })
      .populate('productId', 'name sku')
      .populate('ingredientsConsumed.rawMaterialId', 'name sku unit')
      .lean();

    if (matchingBatches.length > 0) {
      const firstMatch = matchingBatches[0];
      const matchedIng = firstMatch.ingredientsConsumed.find(i => i.batchNo.toLowerCase() === q.toLowerCase());
      const rmName = matchedIng && matchedIng.rawMaterialId ? matchedIng.rawMaterialId.name : 'Raw Material';
      const rmSku = matchedIng && matchedIng.rawMaterialId ? matchedIng.rawMaterialId.sku : '';
      const rmUnit = matchedIng && matchedIng.rawMaterialId ? matchedIng.rawMaterialId.unit : '';

      return res.json({
        type: 'material_batch',
        data: {
          rawMaterialBatchNo: q,
          rawMaterialName: rmName,
          rawMaterialSku: rmSku,
          totalBatchesUsedIn: matchingBatches.length,
          batches: matchingBatches.map(b => {
            const ingUsed = b.ingredientsConsumed.find(i => i.batchNo.toLowerCase() === q.toLowerCase());
            return {
              batchProductionId: b._id,
              batchNo: b.batchNo,
              productName: b.productId ? b.productId.name : 'Unknown',
              productSku: b.productId ? b.productId.sku : '',
              status: b.status,
              totalConsumed: ingUsed ? ingUsed.qtyConsumed : 0,
              unit: rmUnit
            };
          })
        }
      });
    }

    return res.status(404).json({ error: `No genealogy record found matching batch number "${q}"` });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/batch-productions/:id/cockpit — read-only connected lifecycle and release-evidence view.
router.get('/:id/cockpit', authorize('manufacturing:view'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid batch ID', code: 'INVALID_BATCH_ID' });
    }
    const batch = await BatchProduction.findById(req.params.id)
      .populate('productId', 'name sku')
      .lean();
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });

    // Manufacturing visibility must not implicitly grant access to customer, dispatch,
    // challan or invoice records. Resolve each additional permission in the active firm.
    const rolePermissions = await getRolePermissions(req.user.firmRole || req.user.role, req.user.firmId);
    const canViewChallans = hasPermission(rolePermissions, 'challan:view');
    const canViewDispatches = hasPermission(rolePermissions, 'dispatch:view');
    const canViewInvoices = hasPermission(rolePermissions, 'invoice:view');

    const [spec, clearances, dispensing, retentionSamples, deviations, recalls, stockRows, challans, dispatches, invoices] = await Promise.all([
      batch.qcSpecificationId ? require('../../../models/ProductQualitySpecification').findById(batch.qcSpecificationId).lean() : Promise.resolve(null),
      LineClearance.find({ batchId: batch._id }).limit(10).lean(),
      MaterialDispensing.find({ batchId: batch._id }).sort({ stageIndex: 1, dispensedAt: 1 }).limit(100).lean(),
      RetentionSample.find({ batchId: batch._id }).sort({ retainedAt: -1 }).limit(25).lean(),
      DeviationCapa.find({ batchId: batch._id, status: { $ne: 'closed' } }).sort({ createdAt: -1 }).limit(50).lean(),
      Recall.find({ $or: [{ batchId: batch._id }, { batchNo: batch.batchNo }] }).sort({ createdAt: -1 }).limit(10).lean(),
      InventoryEntry.find({ productionBatchId: batch._id }).select('warehouseId warehouseName qtyBoxes qcStatus marketReleased marketReleasedAt expiryDate batchNo').limit(100).lean(),
      canViewChallans
        ? Challan.find({ $or: [{ productionBatchId: batch._id }, { 'items.batchNo': batch.batchNo }] })
          .select('challanNo challanType status inventoryPostingStatus date partyName destinationWarehouseName')
          .sort({ date: -1 }).limit(100).lean()
        : Promise.resolve([]),
      canViewDispatches
        ? Dispatch.find({ 'items.batchNo': batch.batchNo })
          .select('dispatchNo invoiceNo challanNo customerName dispatchDate status deliveredAt totalBoxes')
          .sort({ dispatchDate: -1 }).limit(100).lean()
        : Promise.resolve([]),
      canViewInvoices
        ? Invoice.find({ type: 'sale', isFinalized: true, 'items.batchNo': batch.batchNo })
          .select('invoiceNo date customerName amount status')
          .sort({ date: -1 }).limit(100).lean()
        : Promise.resolve([])
    ]);

    const allStages = Array.isArray(batch.stages) ? batch.stages : [];
    const qcStage = allStages.find(stage => String(stage.name || '').trim().toLowerCase() === 'qc testing') || null;
    const stages = allStages.filter(stage => String(stage.name || '').trim().toLowerCase() !== 'qc testing');
    const completedStages = stages.filter(stage => stage.status === 'completed').length;
    const skippedStages = stages.filter(stage => stage.status === 'skipped').length;
    const failedStages = stages.filter(stage => stage.status === 'failed').length;
    const pendingStages = stages.filter(stage => ['pending', 'in_progress'].includes(stage.status)).length;
    const batchProductId = batch.productId && batch.productId._id ? batch.productId._id : batch.productId;
    const specificationIsEffective = Boolean(spec && spec.status === 'approved' && spec.approvedBy && spec.approvedAt &&
      String(spec.productId) === String(batchProductId) &&
      String(spec.specificationVersion || '') === String(batch.qcSpecificationVersion || '') &&
      (!spec.effectiveDate || new Date(spec.effectiveDate) <= new Date()));
    const mandatoryTests = (spec?.tests || []).filter(test => test.mandatory !== false);
    const latestTests = new Map();
    for (const test of (batch.qcTests || [])) latestTests.set(String(test.code || '').trim().toLowerCase(), test);
    const missingTests = mandatoryTests.filter(test => {
      const result = latestTests.get(String(test.code || '').trim().toLowerCase());
      return !result || result.status !== 'pass' || !result.testedBy || !result.testedByName || !result.testedAt ||
        (!String(result.result || '').trim() && (result.numericResult === undefined || result.numericResult === null));
    }).map(test => ({ code: test.code, name: test.name }));
    const failedTests = Array.from(latestTests.values()).filter(test => test.status === 'fail').length;
    const clearancePhases = ['manufacturing', 'filling', 'packing'];
    const clearanceEvidence = clearancePhases.map(phase => {
      const row = (clearances || []).find(item => item.phase === phase);
      const passed = Boolean(row && row.cleared && row.submittedBy && row.verifiedBy &&
        String(row.submittedBy) !== String(row.verifiedBy) && row.verifiedAt &&
        row.clearedBy && row.clearedAt &&
        row.checklist?.equipmentCleaned && row.checklist?.previousMaterialsRemoved &&
        row.checklist?.previousLabelsDocumentsRemoved && row.checklist?.areaVisuallyInspected);
      return { phase, complete: passed, submittedAt: row?.submittedAt || null, verifiedAt: row?.verifiedAt || null, clearedAt: row?.clearedAt || null };
    });
    const validRetentionSamples = (retentionSamples || []).filter(sample =>
      String(sample.batchNo || '') === String(batch.batchNo || '') &&
      String(sample.productId || '') === String(batchProductId || '') &&
      sample.status === 'stored' && Number(sample.qtyRetained) > 0 &&
      sample.retainedBy && sample.retainedAt && String(sample.storageLocation || '').trim() &&
      sample.retentionUntil && new Date(sample.retentionUntil) > new Date()
    );
    const retentionSampleIssues = getRetentionSampleIssues(batch, retentionSamples || []);
    const openDeviations = (deviations || []).map(item => ({
      id: item._id, deviationNo: item.deviationNo, deviationType: item.deviationType,
      status: item.status, description: item.description || ''
    }));
    const activeRecallRecords = (recalls || []).map(item => ({
      id: item._id, recallNo: item.recallNo, status: item.status,
      severity: item.severity, initiatedAt: item.createdAt || null
    }));
    const blockers = [];
    if (!batch.bmrApprovedBy || !batch.bmrApprovedByName || !batch.bmrApprovedAt) blockers.push('PRE_EXECUTION_BMR_APPROVAL_MISSING');
    if (batch.status !== 'completed') blockers.push('PRODUCTION_NOT_COMPLETED');
    if (!specificationIsEffective) blockers.push('APPROVED_PRODUCT_SPECIFICATION_MISSING');
    if (mandatoryTests.length === 0) blockers.push('MANDATORY_QC_SPECIFICATION_TESTS_MISSING');
    if (missingTests.length) blockers.push('MANDATORY_QC_TESTS_INCOMPLETE');
    if (failedTests) blockers.push('FAILED_QC_TEST_PRESENT');
    if (batch.qcStatus !== 'approved' || !batch.qcApprovedByUser || !batch.qcApprovedAt || !batch.qcPassedByUser || String(batch.qcApprovedByUser) === String(batch.qcPassedByUser)) blockers.push('INDEPENDENT_QA_DISPOSITION_MISSING');
    if (stages.some(stage => !['completed', 'skipped'].includes(stage.status))) blockers.push('MANUFACTURING_STAGES_INCOMPLETE');
    if (stages.some(stage => ['completed', 'skipped'].includes(stage.status) && (!stage.performedBy || !stage.verifiedBy || !stage.verifiedAt || String(stage.performedBy) === String(stage.verifiedBy)))) blockers.push('STAGE_OPERATOR_VERIFICATION_INCOMPLETE');
    if (stages.some(stage => stage.status === 'skipped' && !String(stage.notes || '').trim())) blockers.push('STAGE_SKIP_REASON_MISSING');
    if (stages.some(stage => stage.status === 'completed' && (!stage.isDualSigned || !stage.operatorTrainingRecordId || !stage.equipmentId || stage.equipmentCalibrationStatus !== 'valid'))) blockers.push('STAGE_DUAL_SIGNATURE_TRAINING_OR_CALIBRATION_EVIDENCE_MISSING');
    if (clearanceEvidence.some(item => !item.complete)) blockers.push('LINE_CLEARANCE_INCOMPLETE');
    if (!validRetentionSamples.length || retentionSampleIssues.length) blockers.push('RETENTION_SAMPLE_EVIDENCE_MISSING');
    if ((dispensing || []).some(item => item.status !== 'verified') || !(dispensing || []).length) blockers.push('MATERIAL_DISPENSING_VERIFICATION_INCOMPLETE');
    const materialGenealogyIssues = getMaterialGenealogyIssues(batch, dispensing || []);
    if (materialGenealogyIssues.length) blockers.push('MATERIAL_GENEALOGY_RECONCILIATION_INCOMPLETE');
    const packagingReconciliationIssues = getPackagingReconciliationIssues(batch, dispensing || []);
    if (packagingReconciliationIssues.length) blockers.push('PACKAGING_RECONCILIATION_INCOMPLETE');
    if (!batch.expiryDate || !Number.isFinite(new Date(batch.expiryDate).getTime()) || new Date(batch.expiryDate) <= new Date()) blockers.push('BATCH_EXPIRY_MISSING_OR_EXPIRED');
    if (openDeviations.length) blockers.push('OPEN_DEVIATION_OR_CAPA');
    if (activeRecallRecords.length) blockers.push('RECALL_RECORD_EXISTS');
    if (!batch.releasedBy || !batch.releasedAt) blockers.push('MARKET_RELEASE_NOT_RECORDED');

    const stock = (stockRows || []).reduce((summary, row) => {
      summary.entryCount += 1;
      summary.quantityBoxes += Math.max(0, Number(row.qtyBoxes || 0));
      if (row.marketReleased !== true || row.qcStatus !== 'approved') summary.blockedEntryCount += 1;
      return summary;
    }, { entryCount: 0, quantityBoxes: 0, blockedEntryCount: 0 });

    return res.json({
      batch: {
        id: batch._id, batchNo: batch.batchNo, product: batch.productId || null,
        status: batch.status, plannedQty: batch.plannedQty, actualYieldQty: batch.actualYieldQty,
        mfgDate: batch.mfgDate || null, expiryDate: batch.expiryDate || null
      },
      lifecycle: {
        bmr: { approved: Boolean(batch.bmrApprovedBy && batch.bmrApprovedByName && batch.bmrApprovedAt), approvedBy: batch.bmrApprovedBy || null, approvedAt: batch.bmrApprovedAt || null },
        production: { totalStages: stages.length, completedStages, skippedStages, pendingStages, failedStages, qcStageStatus: qcStage?.status || 'not_recorded' },
        qc: { status: batch.qcStatus || 'pending', specificationVersion: batch.qcSpecificationVersion || '', mandatoryTestCount: mandatoryTests.length, missingTests, failedTestCount: failedTests },
        qa: { approved: Boolean(batch.qcApprovedByUser && batch.qcApprovedAt && batch.qcPassedByUser && String(batch.qcApprovedByUser) !== String(batch.qcPassedByUser)), approvedBy: batch.qcApprovedByName || '', approvedAt: batch.qcApprovedAt || null },
        marketRelease: { released: Boolean(batch.releasedBy && batch.releasedAt), releasedBy: batch.releasedByName || '', releasedAt: batch.releasedAt || null },
        qr: { issued: Boolean(batch.batchVerification?.issuedAt), issuedAt: batch.batchVerification?.issuedAt || null, revoked: Boolean(batch.batchVerification?.revokedAt), revokedAt: batch.batchVerification?.revokedAt || null }
      },
      qualityEvidence: {
        lineClearances: clearanceEvidence,
        dispensing: { total: (dispensing || []).length, verified: (dispensing || []).filter(item => item.status === 'verified').length, pending: (dispensing || []).filter(item => item.status === 'pending_verification').length, rejected: (dispensing || []).filter(item => item.status === 'rejected').length },
        retentionSamples: { total: (retentionSamples || []).length, currentlyValid: validRetentionSamples.length, issues: retentionSampleIssues },
        openDeviations,
        recalls: activeRecallRecords
      },
      traceability: {
        consumedMaterialLots: (batch.ingredientsConsumed || []).length,
        reservedMaterialLots: (batch.ingredientsReserved || []).length,
        finishedStock: stock,
        dispatchDocuments: (challans || []).map(item => ({ id: item._id, challanNo: item.challanNo, type: item.challanType, status: item.status, inventoryPostingStatus: item.inventoryPostingStatus, date: item.date || null, destination: item.destinationWarehouseName || '', partyName: item.partyName || '' })),
        physicalDispatches: (dispatches || []).map(item => ({ id: item._id, dispatchNo: item.dispatchNo, challanNo: item.challanNo || '', invoiceNo: item.invoiceNo || '', customerName: item.customerName || '', status: item.status, dispatchDate: item.dispatchDate || null, deliveredAt: item.deliveredAt || null, totalBoxes: item.totalBoxes || 0 })),
        saleInvoices: (invoices || []).map(item => ({ id: item._id, invoiceNo: item.invoiceNo, date: item.date || null, customerName: item.customerName || '', amount: item.amount || 0, status: item.status || '' }))
      },
      releaseReadiness: { assessment: 'EVIDENCE_SNAPSHOT_ONLY', blockers, authoritativeDecision: 'This read-only snapshot does not authorise release. The controlled market-release endpoint revalidates all evidence transactionally.' }
    });
  } catch (err) {
    return sendInternalError(err, req, res, { message: 'Unable to load batch lifecycle cockpit', code: 'BATCH_COCKPIT_FAILED' });
  }
});

// GET /api/batch-productions/:id/genealogy — Full genealogy with raw material entry details
router.get('/:id/genealogy', authorize('manufacturing:view'), async (req, res) => {
  try {
    const batch = await BatchProduction.findById(req.params.id)
      .populate('productId', 'name sku')
      .populate('ingredientsConsumed.rawMaterialId', 'name sku unit')
      .lean();

    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });

    const genealogyEntriesById = await loadRawMaterialEntriesById(
      batch.ingredientsConsumed || [],
      RawMaterialEntry
    );
    const enrichedIngredients = (batch.ingredientsConsumed || []).map(ing => {
      const entry = genealogyEntriesById.get(String(ing.rawMaterialEntryId?._id || ing.rawMaterialEntryId || '')) || null;
      return {
        rawMaterialId: ing.rawMaterialId,
        rawMaterialEntryId: ing.rawMaterialEntryId,
        qtyConsumed: ing.qtyConsumed,
        batchNo: ing.batchNo,
        sourceBatch: entry ? {
          vendorName: entry.vendorName || 'Direct',
          purchaseRate: entry.purchaseRate || 0,
          originalQty: (entry.qty || 0) + ing.qtyConsumed,
          expiryDate: entry.expiryDate
        } : null
      };
    });

    res.json({
      batchNo: batch.batchNo,
      productName: batch.productId ? batch.productId.name : 'Unknown',
      productSku: batch.productId ? batch.productId.sku : '',
      status: batch.status,
      startDate: batch.startDate,
      endDate: batch.endDate,
      plannedQty: batch.plannedQty,
      actualYieldQty: batch.actualYieldQty || 0,
      wasteQty: batch.wasteQty || 0,
      wasteReason: batch.wasteReason || '',
      variancePercent: batch.variancePercent || 0,
      qcStatus: batch.qcStatus || 'pending',
      qcParameters: batch.qcParameters || null,
      ingredients: enrichedIngredients
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/batch-productions/:id/bmr-report — System-generated internal batch manufacturing record.
router.get('/:id/bmr-report', authorize('manufacturing:view'), async (req, res) => {
  try {
    const batch = await BatchProduction.findById(req.params.id)
      .populate('productId')
      .populate('ingredientsConsumed.rawMaterialId')
      .lean();
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    let batchVerificationQr = null;
    try {
      batchVerificationQr = await createBatchVerificationQr(batch);
    } catch (qrError) {
      // QR rendering is a retryable label concern; it must never make the signed BMR unavailable.
      logger.error('Batch QR issuance deferred until the next BMR retrieval:', qrError.code || qrError.name || 'QR_ISSUANCE_FAILED');
    }

    const RawMaterialEntry = require('../../../models/RawMaterialEntry');
    const SystemSettings = require('../../../models/SystemSettings');



    const ProductQualitySpecification = require('../../../models/ProductQualitySpecification');
    const PharmacopoeiaEntry = require('../../../models/PharmacopoeiaEntry');

    const settings = await SystemSettings.findOne().lean() || {};
    const [lineClearance, retentionSamples, dispensingRecords, qualitySpecification, openQcDeviations, traceabilityReadData] = await Promise.all([
      LineClearance.find({ batchId: batch._id }).lean(),
      RetentionSample.find({ batchId: batch._id }).lean(),
      MaterialDispensing.find({ batchId: batch._id }).sort({ stageIndex: 1, dispensedAt: 1 }).lean(),
      batch.qcSpecificationId ? ProductQualitySpecification.findById(batch.qcSpecificationId).lean() : Promise.resolve(null),
      DeviationCapa.find({ batchId: batch._id, deviationType: 'qc_failure', status: { $ne: 'closed' } }).lean(),
      loadBmrTraceabilityReadData({
        ingredients: batch.ingredientsConsumed || [],
        RawMaterialEntry,
        PharmacopoeiaEntry
      })
    ]);

    const enrichedIngredients = [];
    const unverifiedIngredients = [];
    const missingPharmacopoeiaReferences = [];
    for (const ing of (batch.ingredientsConsumed || [])) {
      const entry = traceabilityReadData.entriesById.get(String(ing.rawMaterialEntryId?._id || ing.rawMaterialEntryId || '')) || null;
      const rm = ing.rawMaterialId || {};
      const pharmacopoeiaEntry = traceabilityReadData.pharmacopoeiaByMaterialId.get(String(rm._id || rm.name || ing.rawMaterialId || '')) || null;
      const referenceVerified = Boolean(pharmacopoeiaEntry && pharmacopoeiaEntry.verified === true);

      if (!pharmacopoeiaEntry) {
        missingPharmacopoeiaReferences.push({ rawMaterialId: rm._id || ing.rawMaterialId || null, name: rm.name || null });
      } else if (!referenceVerified) {
        unverifiedIngredients.push({
          rawMaterialId: rm._id || ing.rawMaterialId || null,
          name: rm.name || null,
          botanicalName: pharmacopoeiaEntry.botanicalName || rm.botanicalName || null,
          monographRef: pharmacopoeiaEntry.monographRef || rm.monographRef || null,
          source: pharmacopoeiaEntry.source || null
        });
      }
      const purchaseRate = entry && Number.isFinite(Number(entry.purchaseRate)) ? Number(entry.purchaseRate) : null;
      enrichedIngredients.push({
        name: rm.name || null,
        botanicalName: rm.botanicalName || (referenceVerified ? pharmacopoeiaEntry.botanicalName : null),
        partUsed: rm.partUsed || (referenceVerified ? pharmacopoeiaEntry.partUsed || null : null),
        pharmacopoeialStandard: rm.pharmacopoeialStandard || (referenceVerified ? pharmacopoeiaEntry.pharmacopoeialStandard || null : null),
        monographRef: rm.monographRef || (referenceVerified ? pharmacopoeiaEntry.monographRef || null : null),
        pharmacopoeiaReference: pharmacopoeiaEntry ? {
          source: pharmacopoeiaEntry.source || null,
          verified: referenceVerified,
          standard: referenceVerified ? pharmacopoeiaEntry.pharmacopoeialStandard || null : null,
          monographRef: pharmacopoeiaEntry.monographRef || null
        } : null,
        isScheduleE1: rm.isScheduleE1 === true,
        code: rm.sku || rm.code || null,
        rawMaterialId: rm._id || ing.rawMaterialId || null,
        rawMaterialEntryId: ing.rawMaterialEntryId || null,
        stockLotNo: entry ? entry.batchNo || null : ing.batchNo || null,
        batchNo: ing.batchNo || (entry ? entry.batchNo || null : null),
        qtyConsumed: Number.isFinite(Number(ing.qtyConsumed)) ? Number(ing.qtyConsumed) : null,
        qtyWasted: Number.isFinite(Number(ing.qtyWasted)) ? Number(ing.qtyWasted) : 0,
        wastageReason: ing.wastageReason || null,
        unit: rm.unit || null,
        purchaseRate,
        itemCost: purchaseRate === null ? null : Number((Number(ing.qtyConsumed || 0) * purchaseRate).toFixed(2)),
        stageIndex: ing.stageIndex ?? null,
        dispensingNo: ing.dispensingNo || null
      });
    }

    const product = batch.productId || null;
    const yieldProdIds = new Set();
    (batch.plannedYields || []).forEach(y => { if (y.productId) yieldProdIds.add(y.productId.toString()); });
    (batch.yields || []).forEach(y => { if (y.productId) yieldProdIds.add(y.productId.toString()); });
    const yieldProducts = yieldProdIds.size > 0
      ? await Product.find({ _id: { $in: [...yieldProdIds] } }).select('name size sku category').lean()
      : [];
    const yieldProdMap = {};
    yieldProducts.forEach(p => { yieldProdMap[p._id.toString()] = p; });

    const mandatoryQcTests = qualitySpecification && qualitySpecification.status === 'approved'
      ? (qualitySpecification.tests || []).filter(test => test.mandatory !== false)
      : [];
    const qcTests = batch.qcTests || [];
    const qcTestsByCode = new Map(qcTests.map(test => [String(test.code || '').trim().toLowerCase(), test]));
    const missingEvidence = [];
    if (!batch.bomSnapshot || !Array.isArray(batch.bomSnapshot.ingredients) || batch.bomSnapshot.ingredients.length === 0) {
      missingEvidence.push('Pinned batch formula snapshot is missing');
    }
    if (!batch.bmrApprovedBy || !batch.bmrApprovedByName || !batch.bmrApprovedAt) missingEvidence.push('Pre-execution BMR approval identity or timestamp is missing');
    missingEvidence.push(...getMaterialGenealogyIssues(batch, dispensingRecords));
    if (missingPharmacopoeiaReferences.length) missingEvidence.push('One or more consumed materials lack a pharmacopoeia reference record');
    if (unverifiedIngredients.length) missingEvidence.push('One or more pharmacopoeia references are not verified');
    if (!batch.stages || batch.stages.length === 0) missingEvidence.push('Manufacturing stage execution records are missing');
    else {
      for (const stage of batch.stages) {
        if (!['completed', 'skipped'].includes(stage.status)) missingEvidence.push('Stage is not completed or formally skipped: ' + stage.name);
        if (stage.status === 'completed' && (!stage.performedBy || !stage.performedByName)) missingEvidence.push('Stage operator identity is missing: ' + stage.name);
        if (stage.status === 'completed' && (!stage.equipmentId || stage.equipmentCalibrationStatus !== 'valid')) missingEvidence.push('Verified equipment calibration evidence is missing: ' + stage.name);
        if (['completed', 'skipped'].includes(stage.status) &&
          (!stage.performedBy || !stage.verifiedBy || !stage.verifiedAt ||
            String(stage.performedBy) === String(stage.verifiedBy))) {
          missingEvidence.push('Independent four-eye stage verification is missing: ' + stage.name);
        }
        if (stage.status === 'skipped' && !String(stage.notes || '').trim()) missingEvidence.push('Documented reason for skipped stage is missing: ' + stage.name);
        if (stage.status === 'completed' && !stage.operatorTrainingRecordId) missingEvidence.push('Operator training evidence is missing: ' + stage.name);
      }
    }
    for (const phase of ['manufacturing', 'filling', 'packing']) {
      const verifiedClearance = lineClearance.some(record => record.phase === phase && record.cleared === true &&
        record.submittedBy && record.verifiedBy && String(record.submittedBy) !== String(record.verifiedBy) &&
        record.verifiedAt && record.clearedBy && record.clearedAt && record.checklist &&
        record.checklist.equipmentCleaned && record.checklist.previousMaterialsRemoved &&
        record.checklist.previousLabelsDocumentsRemoved && record.checklist.areaVisuallyInspected);
      if (!verifiedClearance) missingEvidence.push('Verified ' + phase + ' line-clearance record is missing or incomplete');
    }
    if (!qualitySpecification || qualitySpecification.status !== 'approved' ||
      String(qualitySpecification.productId) !== String(product ? product._id : batch.productId) ||
      !qualitySpecification.approvedBy || !qualitySpecification.approvedAt ||
      (qualitySpecification.effectiveDate && new Date(qualitySpecification.effectiveDate) > new Date())) {
      missingEvidence.push('Effective, approved product-specific quality specification is missing');
    }
    if (!mandatoryQcTests.length) missingEvidence.push('Approved quality specification has no mandatory test requirements');
    for (const specTest of mandatoryQcTests) {
      const recorded = qcTestsByCode.get(String(specTest.code || '').trim().toLowerCase());
      if (!recorded) missingEvidence.push('Mandatory finished-product QC test is not recorded: ' + specTest.code);
      else if (!['pass', 'fail'].includes(String(recorded.status || '').toLowerCase()) ||
        !recorded.testedBy || !recorded.testedByName || !recorded.testedAt ||
        ((recorded.result === undefined || recorded.result === null || String(recorded.result).trim() === '') &&
          (recorded.numericResult === undefined || recorded.numericResult === null))) {
        missingEvidence.push('Finished-product QC test evidence is incomplete: ' + specTest.code);
      }
    }
    if (batch.qcStatus !== 'approved') missingEvidence.push('Finished-product QC approval is not recorded');
    if ((batch.qcTests || []).some(test => String(test.status || '').toLowerCase() === 'fail')) missingEvidence.push('One or more finished-product QC tests have failed');
    if (!batch.releasedBy || !batch.releasedByName || !batch.releasedAt) missingEvidence.push('Independent finished-batch QA release is missing');
    if (batch.actualYieldQty === undefined || batch.actualYieldQty === null) missingEvidence.push('Actual batch yield is not recorded');
    if (Number(batch.wasteQty || 0) > 0 && !batch.wasteReason) missingEvidence.push('Recorded production wastage has no reason');
    missingEvidence.push(...getRetentionSampleIssues(batch, retentionSamples));
    missingEvidence.push(...getPackagingReconciliationIssues(batch, dispensingRecords));
    for (const deviation of openQcDeviations) {
      missingEvidence.push('Open QC failure Deviation/CAPA must be independently verified and closed before release: ' + deviation.deviationNo);
    }
    const hasUnverifiedReferences = unverifiedIngredients.length > 0;
    const bmrComplete = missingEvidence.length === 0;
    res.json({
      documentType: 'system_generated_batch_manufacturing_record',
      title: 'BATCH MANUFACTURING RECORD — INTERNAL SYSTEM-GENERATED RECORD',
      notice: 'This is an internal system-generated batch record, not an official statutory form, government certificate, GMP certificate, or regulatory approval. Completeness reflects only evidence currently recorded in this system.',
      officialStatutoryForm: false,
      documentStatus: bmrComplete ? 'READY_FOR_QA_REVIEW' : 'DRAFT_INCOMPLETE',
      bmrComplete,
      missingEvidence,
      generatedAt: new Date().toISOString(),
      batchNo: batch.batchNo || null,
      batchVerificationQr,
      hasUnverifiedReferences,
      unverifiedIngredients,
      missingPharmacopoeiaReferences,
      organizationDetails: {
        firmName: settings.firmName || null,
        firmAddress: settings.firmAddress || null,
        manufacturingLicenseNo: settings.manufacturingLicenseNo || null,
        gmpCertificateNo: settings.gmpCertificateNo || null,
        stateUtCode: settings.stateUtCode || null
      },
      productDetails: {
        name: product ? product.name || null : null,
        sku: product ? product.sku || null : null,
        price: product && product.price !== undefined ? product.price : null,
        size: product ? product.size || null : null,
        category: product ? product.category || null : null
      },
      plannedQty: batch.plannedQty ?? null,
      actualYieldQty: batch.actualYieldQty ?? null,
      mfgDate: batch.mfgDate || null,
      expiryDate: batch.expiryDate || null,
      shelfLifeMonths: batch.shelfLifeMonths ?? null,
      bmrApproval: {
        userId: batch.bmrApprovedBy || null,
        name: batch.bmrApprovedByName || null,
        approvedAt: batch.bmrApprovedAt || null
      },
      independentQaRelease: batch.releasedBy && batch.releasedByName && batch.releasedAt
        ? { userId: batch.releasedBy, name: batch.releasedByName, releasedAt: batch.releasedAt }
        : null,
      plannedYields: (batch.plannedYields || []).map(y => ({
        productId: y.productId ? y.productId.toString() : null,
        plannedQty: y.plannedQty ?? null,
        size: y.size || (y.productId ? (yieldProdMap[y.productId.toString()]?.size || null) : null),
        productName: y.productId ? (yieldProdMap[y.productId.toString()]?.name || null) : null
      })),
      yields: (batch.yields || []).map(y => ({
        productId: y.productId ? y.productId.toString() : null,
        actualYieldQty: y.actualYieldQty ?? null,
        packing: y.packing ?? null,
        size: y.size || (y.productId ? (yieldProdMap[y.productId.toString()]?.size || null) : null),
        productName: y.productId ? (yieldProdMap[y.productId.toString()]?.name || null) : null
      })),
      wasteQty: batch.wasteQty ?? null,
      wasteReason: batch.wasteReason || null,
      variancePercent: batch.variancePercent ?? null,
      batchStatus: batch.status || null,
      startDate: batch.startDate || null,
      endDate: batch.endDate || null,
      qcNotes: batch.qcNotes || null,
      qcPassedBy: batch.qcPassedBy || null,
      qcStatus: batch.qcStatus || null,
      qcParameters: batch.qcParameters || null,
      qcSpecification: qualitySpecification ? {
        id: qualitySpecification._id,
        version: qualitySpecification.specificationVersion || null,
        status: qualitySpecification.status || null,
        approvedBy: qualitySpecification.approvedBy || null,
        approvedAt: qualitySpecification.approvedAt || null
      } : null,
      qcTests,
      rawMaterialCost: batch.rawMaterialCost ?? null,
      overheadCost: batch.overheadCost ?? null,
      unitProductionCost: batch.unitProductionCost ?? null,
      stages: batch.stages || [],
      ingredients: enrichedIngredients,
      bomSnapshot: batch.bomSnapshot || null,
      materialDispensingRecords: dispensingRecords || [],
      lineClearance: lineClearance || [],
      labelReconciliation: batch.labelReconciliation || [],
      retentionSamples: retentionSamples || []
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/batch-productions/:id/coa — evidence-based internal QC summary, never an official certificate.
router.get('/:id/coa', authorize('manufacturing:view'), async (req, res) => {
  try {
    const batch = await BatchProduction.findById(req.params.id).populate('productId').lean();
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    const ProductQualitySpecification = require('../../../models/ProductQualitySpecification');
    const product = batch.productId || {};
    const approvedSpec = batch.qcSpecificationId
      ? await ProductQualitySpecification.findById(batch.qcSpecificationId).lean()
      : null;
    const now = new Date();
    const specMatchesProduct = Boolean(approvedSpec &&
      String(approvedSpec.productId) === String(product._id || batch.productId));
    const specApproved = Boolean(specMatchesProduct && approvedSpec.status === 'approved' &&
      approvedSpec.approvedBy && approvedSpec.approvedAt &&
      (!approvedSpec.effectiveDate || new Date(approvedSpec.effectiveDate) <= now));
    const requiredTests = specApproved && Array.isArray(approvedSpec.tests)
      ? approvedSpec.tests.filter(test => test.mandatory !== false)
      : [];
    const recordedTests = Array.isArray(batch.qcTests) ? batch.qcTests : [];
    const recordedByCode = new Map(recordedTests.map(test => [String(test.code || '').trim().toLowerCase(), test]));
    const requiredResults = requiredTests.map(specTest => {
      const recorded = recordedByCode.get(String(specTest.code || '').trim().toLowerCase());
      if (!recorded) return {
        code: specTest.code, parameter: specTest.name, category: specTest.category || '',
        specification: specTest.specification || '', methodReference: specTest.methodReference || '',
        unit: specTest.unit || '', result: null, numericResult: null, status: 'NOT_RECORDED',
        testedBy: null, testedByUser: null, testedAt: null, remarks: ''
      };
      return {
        code: recorded.code, parameter: recorded.name, category: recorded.category || specTest.category || '',
        specification: specTest.specification || '', methodReference: specTest.methodReference || recorded.methodReference || '',
        result: recorded.result === undefined ? null : recorded.result,
        numericResult: recorded.numericResult === undefined ? null : recorded.numericResult,
        unit: recorded.unit || specTest.unit || '',
        status: String(recorded.status || 'not_tested').toLowerCase(),
        testedBy: recorded.testedByName || null, testedByUser: recorded.testedBy || null,
        testedAt: recorded.testedAt || null, remarks: recorded.remarks || ''
      };
    });
    const requiredCodes = new Set(requiredTests.map(test => String(test.code || '').trim().toLowerCase()));
    const additionalResults = Array.from(recordedByCode.values())
      .filter(test => !requiredCodes.has(String(test.code || '').trim().toLowerCase()))
      .map(test => ({
        code: test.code, parameter: test.name, category: test.category || '',
        specification: test.specification || '', methodReference: test.methodReference || '',
        result: test.result === undefined ? null : test.result,
        numericResult: test.numericResult === undefined ? null : test.numericResult,
        unit: test.unit || '', status: String(test.status || 'not_tested').toLowerCase(),
        testedBy: test.testedByName || null, testedByUser: test.testedBy || null,
        testedAt: test.testedAt || null, remarks: test.remarks || ''
      }));
    const testResults = requiredResults.concat(additionalResults);
    const missingEvidence = [];
    if (!approvedSpec || !specMatchesProduct || !specApproved) {
      missingEvidence.push('An effective, approved product-specific quality specification with approval identity and timestamp is required');
    }
    if (specApproved && requiredTests.length === 0) {
      missingEvidence.push('The approved quality specification contains no mandatory test requirements');
    }
    if (!testResults.length) missingEvidence.push('No specification-linked batch QC test results are recorded');
    for (const test of requiredResults) {
      const hasResult = test.result !== null && test.result !== undefined && String(test.result).trim() !== '';
      if (test.status === 'NOT_RECORDED') missingEvidence.push('Required QC test not recorded: ' + test.code);
      else if (!hasResult && (test.numericResult === null || test.numericResult === undefined)) missingEvidence.push('QC result value is missing: ' + test.code);
      if (!['pass', 'fail'].includes(test.status)) missingEvidence.push('QC disposition is incomplete: ' + test.code);
      if (!test.testedBy || !test.testedByUser || !test.testedAt) missingEvidence.push('QC tester identity or timestamp is missing: ' + test.code);
    }
    if (!batch.qcPassedBy || !batch.qcPassedByUser) missingEvidence.push('Identified QC analyst disposition is missing');
    if (batch.qcStatus !== 'approved') missingEvidence.push('Batch QC disposition is not recorded as approved');
    if (!batch.releasedBy || !batch.releasedByName || !batch.releasedAt) missingEvidence.push('Independent finished-batch QA release evidence is missing');
    const hasFailedTest = testResults.some(test => test.status === 'fail') || batch.qcStatus === 'rejected';
    const mandatoryTestsPassed = requiredResults.length > 0 && requiredResults.every(test => test.status === 'pass');
    const qcEvidenceReady = specApproved && requiredTests.length > 0 && mandatoryTestsPassed &&
      Boolean(batch.qcPassedBy && batch.qcPassedByUser) && batch.qcStatus === 'approved';
    const qaReleaseRecorded = Boolean(batch.releasedBy && batch.releasedByName && batch.releasedAt);
    const overallResult = hasFailedTest ? 'REJECTED' : (qcEvidenceReady && qaReleaseRecorded ? 'PASS' : 'PENDING');
    res.json({
      documentType: 'system_generated_qc_summary',
      title: 'BATCH QC TEST SUMMARY — NOT A CERTIFICATE OF ANALYSIS',
      notice: 'System-generated internal QC summary only. It is not a statutory Certificate of Analysis, laboratory certificate, government-issued certificate, or market-release authorisation.',
      officialCertificate: false,
      requiresAuthorisedQASignature: true,
      documentStatus: hasFailedTest ? 'REJECTED' : (qcEvidenceReady ? (qaReleaseRecorded ? 'RELEASE_RECORDED' : 'READY_FOR_QA_REVIEW') : 'INCOMPLETE'),
      overallResult,
      qcEvidenceReady,
      qaReleaseRecorded,
      missingEvidence,
      batchDetails: {
        batchNo: batch.batchNo || null,
        productName: product.name || null,
        productSku: product.sku || null,
        plannedQuantity: batch.plannedQty ?? null,
        actualYieldQuantity: batch.actualYieldQty ?? null,
        manufacturingDate: batch.mfgDate || null,
        expiryDate: batch.expiryDate || null,
        specificationId: batch.qcSpecificationId || null,
        specificationVersion: specApproved ? approvedSpec.specificationVersion : null,
        pharmacopoeialStandard: specApproved ? approvedSpec.pharmacopoeialStandard : null,
        monographReference: specApproved ? approvedSpec.monographReference || null : null
      },
      testResults,
      recordedQcDisposition: batch.qcStatus || null,
      qcAnalyst: batch.qcPassedBy ? { name: batch.qcPassedBy, userId: batch.qcPassedByUser || null } : null,
      independentQaRelease: qaReleaseRecorded
        ? { userId: batch.releasedBy, name: batch.releasedByName, releasedAt: batch.releasedAt }
        : null,
      generatedAt: new Date().toISOString()
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
