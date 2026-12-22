// Closing a batch: QC outcome, finished-goods inward and the packaging materials it consumed.
// The route is registered in lifecycle.js.
const BatchProduction = require('../../../models/BatchProduction');
const Challan = require('../../../models/Challan');
const Warehouse = require('../../../models/Warehouse');
const { deductPackagingMaterials } = require('../../../services/batchProductionService');
const { safeMessage } = require('../../../utils/httpErrors');

async function completeBatch(req, res) {
  try {
    const {
      actualYieldQty,
      wasteQty,
      wasteReason,
      qcNotes,
      packing,
      yields,
      qcStatus,
      warehouseId,
      jobWorkerCertificateRef,
      coaDocumentRef,
      jobWorkCharges
    } = req.body;

    if (actualYieldQty === undefined) {
      return res.status(400).json({ error: 'Actual yield quantity is required' });
    }

    const valYield = Number(actualYieldQty);
    if (!Number.isFinite(valYield) || valYield <= 0) {
      return res.status(400).json({ error: 'Actual yield must be a finite positive number' });
    }

    let batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });

    // A client may retry after the completion transaction committed but the
    // response was lost. Return the authoritative existing transfer instead of
    // treating a successful completion as a failed retry.
    if (batch.status === 'completed') {
      if (!batch.productionTransferChallanId) {
        return res.status(409).json({
          error: 'Batch is completed but has no linked production-transfer Challan',
          code: 'COMPLETED_BATCH_TRANSFER_MISSING'
        });
      }

      const existingChallan = await Challan.findById(batch.productionTransferChallanId).lean();
      if (!existingChallan) {
        return res.status(409).json({
          error: 'The completed batch transfer Challan could not be found; reconcile the batch before retrying',
          code: 'COMPLETED_BATCH_TRANSFER_MISSING'
        });
      }
      return res.json({
        batch,
        challan: {
          _id: existingChallan._id,
          challanNo: existingChallan.challanNo,
          status: existingChallan.status,
          challanType: existingChallan.challanType,
          sourceWarehouseId: existingChallan.warehouseId,
          sourceWarehouseName: existingChallan.warehouseName,
          destinationWarehouseId: existingChallan.destinationWarehouseId,
          destinationWarehouseName: existingChallan.destinationWarehouseName
        }
      });
    }
    if (batch.status === 'rejected') {
      return res.status(400).json({ error: 'Rejected batch cannot be completed' });
    }
    if (batch.status === 'cancelled') {
      return res.status(400).json({ error: 'Cannot complete a cancelled batch' });
    }

    // Build the yields list: body yields > stage-saved yields > default fallback
    const yieldsList = yields && Array.isArray(yields) && yields.length > 0 ? yields :
      (batch.yields && batch.yields.length > 0 ? batch.yields.map(y => ({
        productId: y.productId.toString(),
        actualYieldQty: y.actualYieldQty,
        packing: y.packing || 1,
        size: y.size || ''
      })) : [{
        productId: batch.productId.toString(),
        actualYieldQty: valYield,
        packing: packing || 1
      }]);

    const splitYieldTotal = yieldsList.reduce((sum, item) => sum + Number(item.actualYieldQty || 0), 0);
    if (!Number.isFinite(splitYieldTotal) || Math.abs(splitYieldTotal - valYield) > 0.0001) {
      return res.status(400).json({
        error: 'The sum of size-wise actual yields must equal the batch actual yield',
        code: 'YIELD_SPLIT_MISMATCH',
        actualYieldQty: valYield,
        splitYieldTotal
      });
    }
    // Yield variance is a performance measure, not proof that material was
    // physically discarded. Use only explicitly recorded wastage (from this
    // request or an earlier batch-stage record) for the waste register.
    const enteredWaste = wasteQty !== undefined ? Number(wasteQty) : Number(batch.wasteQty || 0);
    const enteredWasteReason = wasteReason !== undefined
      ? String(wasteReason || '').trim()
      : String(batch.wasteReason || '').trim();
    if (!Number.isFinite(enteredWaste) || enteredWaste < 0) {
      return res.status(400).json({ error: 'Waste quantity must be a finite, non-negative number', code: 'INVALID_WASTE_QUANTITY' });
    }
    if (enteredWaste > 0 && !enteredWasteReason) {
      return res.status(400).json({ error: 'A documented reason is required when waste quantity is recorded', code: 'WASTE_REASON_REQUIRED' });
    }

    // Validate products exist
    const Product = require('../../../models/Product');
    const productIds = yieldsList.map(y => y.productId);
    const products = await Product.find({ _id: { $in: productIds } });
    const productMap = {};
    products.forEach(p => { productMap[p._id.toString()] = p; });

    for (const y of yieldsList) {
      if (!productMap[y.productId]) {
        return res.status(404).json({ error: `Yield product not found: ${y.productId}` });
      }
      const yQty = Number(y.actualYieldQty);
      if (isNaN(yQty) || yQty < 0) {
        return res.status(400).json({ error: 'Yield quantity must be a non-negative number' });
      }
    }

    // Finished-product QC is a separate post-completion workflow.
    const manufacturingStages = (batch.stages || []).filter(stage => String(stage.name || '').trim().toLowerCase() !== 'qc testing');
    const allDone = manufacturingStages.every(s => s.status === 'completed' || s.status === 'skipped');
    if (!allDone) {
      const pending = manufacturingStages.filter(s => s.status === 'pending' || s.status === 'in_progress').map(s => s.name);
      return res.status(400).json({ error: `Cannot complete batch. Pending stages: ${pending.join(', ')}` });
    }

    // A batch may enter completion only when every critical stage has a complete,
    // independently reviewed execution record. This mirrors the evidence required
    // for eventual market release, so completion cannot create an unreleasable batch.
    const criticalStages = manufacturingStages;
    const stageEvidenceIssues = [];
    for (const stage of criticalStages) {
      const label = String(stage.name || 'Unnamed stage');
      if (!['completed', 'skipped'].includes(stage.status)) {
        stageEvidenceIssues.push('Stage is not completed or formally skipped: ' + label);
        continue;
      }
      const independentlyVerified = Boolean(stage.performedBy && stage.verifiedBy && stage.verifiedAt &&
        String(stage.performedBy) !== String(stage.verifiedBy));
      if (!independentlyVerified) {
        stageEvidenceIssues.push('Independent operator and verifier evidence is missing: ' + label);
      }
      if (stage.status === 'skipped') {
        if (!String(stage.notes || '').trim()) stageEvidenceIssues.push('Documented skip reason is missing: ' + label);
        continue;
      }
      if (!stage.performedByName) stageEvidenceIssues.push('Operator identity is missing: ' + label);
      if (!stage.isDualSigned) stageEvidenceIssues.push('Independent Chemist and QA signatures are missing: ' + label);
      if (!stage.operatorTrainingRecordId) stageEvidenceIssues.push('Verified operator training evidence is missing: ' + label);
      if (!stage.equipmentId || stage.equipmentCalibrationStatus !== 'valid') {
        stageEvidenceIssues.push('Verified equipment calibration evidence is missing: ' + label);
      }
    }
    if (stageEvidenceIssues.length) {
      return res.status(400).json({
        error: 'Critical manufacturing stage evidence must be complete before batch completion',
        code: 'STAGE_EXECUTION_EVIDENCE_INCOMPLETE',
        missingEvidence: stageEvidenceIssues
      });
    }

    // QC approval is a separate, specification-driven workflow. Completion may
    // record a pending disposition or a rejection, but cannot self-approve QC
    // using legacy summary fields supplied in this request.
    const qcDisposition = qcStatus || 'pending';
    if (!['pending', 'approved', 'rejected'].includes(qcDisposition)) {
      return res.status(400).json({ error: 'QC disposition must be pending, approved, or rejected' });
    }
    if (qcDisposition !== 'pending') {
      return res.status(409).json({
        error: 'Batch completion cannot approve or reject QC using legacy disposition fields; record actual specification-linked test results through the QC workflow',
        code: 'SPECIFICATION_QC_DISPOSITION_REQUIRED',
        nextStep: 'Record actual results through qc-tests; failed results place the batch on QC hold, while passing mandatory results require independent QA review'
      });
    }

    // Never compensate for missing stage dispensing by silently deducting
    // unverified raw-material stock during finished-goods receipt. Every
    // formula line must already be linked to stage-level dispensing evidence.
    const formulaIngredients = Array.isArray(batch.bomSnapshot?.ingredients) ? batch.bomSnapshot.ingredients : [];
    const consumedLines = Array.isArray(batch.ingredientsConsumed) ? batch.ingredientsConsumed : [];
    const missingDispensing = formulaIngredients.filter(ingredient => {
      // Vendor-packed packaging is not issued from this facility's stores.
      if (ingredient.itemType === 'packaging' && batch.packagingMode !== 'self_packed') return false;
      const rawMaterialId = ingredient.rawMaterialId && ingredient.rawMaterialId._id
        ? String(ingredient.rawMaterialId._id) : String(ingredient.rawMaterialId || '');
      if (!rawMaterialId) return true;
      const stageName = String(ingredient.stageName || '').trim().toLowerCase();
      const expectedStageIndex = stageName
        ? (batch.stages || []).findIndex(stage => String(stage.name || '').trim().toLowerCase() === stageName)
        : 0;
      if (expectedStageIndex < 0) return true;
      return !consumedLines.some(consumed => {
        const consumedMaterialId = consumed.rawMaterialId && consumed.rawMaterialId._id
          ? String(consumed.rawMaterialId._id) : String(consumed.rawMaterialId || '');
        return consumedMaterialId === rawMaterialId &&
          Number(consumed.stageIndex) === expectedStageIndex &&
          Boolean(String(consumed.dispensingNo || '').trim());
      });
    });
    if (missingDispensing.length > 0) {
      return res.status(409).json({
        error: 'Every formula material must be issued through the independently verified dispensing workflow before batch completion',
        code: 'MATERIAL_DISPENSING_REQUIRED',
        missingMaterials: missingDispensing.map(item => ({
          rawMaterialId: item.rawMaterialId && item.rawMaterialId._id ? item.rawMaterialId._id : item.rawMaterialId,
          stageName: item.stageName || ''
        }))
      });
    }

    if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId)) {
      return res.status(400).json({ error: 'A valid finished-goods warehouse is required' });
    }
    const warehouse = await Warehouse.findById(warehouseId);
    if (!warehouse) {
      return res.status(404).json({ error: 'Finished-goods storage warehouse was not found.' });
    }

    // Do not consume packaging stock until all preconditions above have passed.
    // A rejected completion attempt must leave packaging inventory untouched.
    if (!batch.packagingDeducted) {
      if (batch.packagingMode === 'self_packed') {
        await deductPackagingMaterials(batch, yieldsList);
      } else {
        batch.packagingDeducted = true;
      }
    }

    // Persist only the pending or rejected disposition validated above.
    batch.qcStatus = qcDisposition;
    batch.qcPassedByUser = qcDisposition === 'pending' ? null : req.user.id;
    batch.qcPassedBy = qcDisposition === 'pending' ? '' : req.user.name;
    batch.jobWorkerCertificateRef = jobWorkerCertificateRef || '';
    batch.coaDocumentRef = coaDocumentRef || '';
    batch.jobWorkCharges = Number(jobWorkCharges) || 0;
    // Completion is not a QC test event. Actual results are recorded only through
    // the specification-linked QC workflow with analyst identity and timestamp.
    batch.qcParameters = {};

    const totalCost = batch.rawMaterialCost + (batch.overheadCost || 0) + batch.jobWorkCharges;

    // Persist actual yields on batch document
    batch.yields = yieldsList.map(y => ({
      productId: y.productId,
      actualYieldQty: Number(y.actualYieldQty),
      packing: y.packing || 1,
      size: productMap[y.productId] ? (productMap[y.productId].size || '') : ''
    }));

    // Compute cost allocation weight for each yield item
    let totalAllocWeight = 0;
    const yieldItemsWithWeight = yieldsList.map(y => {
      const p = productMap[y.productId];
      const val = p.mrp || p.price || 1;
      const allocWeight = Number(y.actualYieldQty) * val;
      totalAllocWeight += allocWeight;
      return {
        ...y,
        allocWeight,
        product: p
      };
    });

    const createdEntries = [];

    for (const item of yieldItemsWithWeight) {
      const pct = totalAllocWeight > 0 ? (item.allocWeight / totalAllocWeight) : (1 / yieldItemsWithWeight.length);
      const allocatedCost = totalCost * pct;
      const unitCost = item.actualYieldQty > 0 ? (allocatedCost / Number(item.actualYieldQty)) : 0;

      createdEntries.push({
        name: item.product.name,
        size: item.product.size || 'Std',
        qty: Number(item.actualYieldQty),
        boxes: Number(item.actualYieldQty),
        unitCost: Number(unitCost.toFixed(2))
      });
    }

    // Production is completed at the manufacturing house first. The finished goods are
    // therefore received into the manufacturing warehouse, and a SALE CHALLAN-style
    // transfer document is created for the user-selected destination. The Challan is the
    // authoritative document for the subsequent physical transfer.
    const now = new Date();
    const ManufacturingUnit = require('../../../models/ManufacturingUnit');
    const { completeProductionReceiptAndCreateTransfer } = require('../../../services/challanInventoryService');
    let productionWarehouse = await Warehouse.findOne({ manufacturingUnitId: batch.manufacturingUnitId, type: 'manufacturing' });
    if (!productionWarehouse) {
      productionWarehouse = await Warehouse.findOne({ type: 'manufacturing', name: batch.manufacturingUnitName });
      if (productionWarehouse && !productionWarehouse.manufacturingUnitId) {
        productionWarehouse.manufacturingUnitId = batch.manufacturingUnitId;
        await productionWarehouse.save();
      }
    }
    if (!productionWarehouse) {
      const unit = await ManufacturingUnit.findById(batch.manufacturingUnitId).lean();
      if (!unit) return res.status(404).json({ error: 'Manufacturing unit not found for production stock location.' });
      productionWarehouse = await Warehouse.create({
        name: `${unit.name} — Production House`,
        type: 'manufacturing',
        manufacturingUnitId: unit._id,
        addressLine1: unit.addressLine1 || '',
        city: unit.city || '',
        state: unit.state || '',
        pincode: unit.pincode || '',
        contactPerson: unit.contactPerson || '',
        phone: unit.phone || ''
      });
    }
    if (String(productionWarehouse._id) === String(warehouse._id)) {
      return res.status(400).json({ error: 'Finished-goods destination must be different from the production house.' });
    }
    if (batch.shelfLifeMonths) {
      const exp = new Date(now);
      exp.setMonth(exp.getMonth() + batch.shelfLifeMonths);
      batch.expiryDate = exp;
    }

    const challanItems = yieldItemsWithWeight.map(item => {
      const pct = totalAllocWeight > 0 ? (item.allocWeight / totalAllocWeight) : (1 / yieldItemsWithWeight.length);
      const allocatedCost = totalCost * pct;
      const unitCost = item.actualYieldQty > 0 ? (allocatedCost / Number(item.actualYieldQty)) : 0;
      return {
        productId: item.productId,
        name: item.product.name,
        qty: Number(item.actualYieldQty),
        rate: Number(unitCost.toFixed(2)),
        packing: Number(item.packing) || 1,
        hsnCode: item.product.hsnCode || '',
        gstRate: item.product.gstRate || 0,
        batchNo: batch.batchNo,
        vendorName: 'In-House Production',
        manufacturingUnitId: batch.manufacturingUnitId,
        manufacturingUnitName: batch.manufacturingUnitName
      };
    });

    // The actual finished-goods receipt + transfer Challan creation is performed
    // atomically after all batch validation/cost/backfill work is complete.
    let challan = null;

    const valWaste = enteredWaste;
    const variancePct = batch.plannedQty > 0 ? Number((((valYield - batch.plannedQty) / batch.plannedQty) * 100).toFixed(2)) : 0;

    batch.actualYieldQty = valYield;
    batch.wasteQty = valWaste;
    batch.wasteReason = valWaste > 0 ? enteredWasteReason : '';
    batch.variancePercent = variancePct;
    batch.unitProductionCost = valYield > 0 ? Number((totalCost / valYield).toFixed(2)) : 0;

    const splitSummary = createdEntries.map(e => `${e.name} (${e.size}): ${e.qty} units (${e.boxes} boxes @ ₹${e.unitCost}/unit)`).join('\n');
    batch.qcNotes = `${qcNotes ? qcNotes.trim() + '\n\n' : ''}Packaging Split Inward:\n${splitSummary}`;
    batch.status = 'completed';
    batch.endDate = now;
    batch.mfgDate = now;

    // Preserve manufacturing stage evidence exactly as recorded. QC tests and
    // review occur after completion; skipped stages retain their formal disposition.

    const { generateAtomicDocumentNumber } = require('../../../utils/documentCounter');
    const challanNo = await generateAtomicDocumentNumber('productionTransferChallanNo', 'CH', 5);
    const completed = await completeProductionReceiptAndCreateTransfer({
      batch,
      challanItems,
      productionWarehouse,
      destinationWarehouse: warehouse,
      challanNo,
      now,
      expectedUpdatedAt: batch.updatedAt || null,
      userId: req.user ? req.user.id : null,
      createdBy: req.user && req.user.name ? req.user.name : 'System'
    });
    batch = completed.batch;
    challan = completed.challan;
    if (req.io) {
      req.io.emit('mfg_batch_completed', batch);
      req.io.emit('challan_created', challan);
    }
    res.json({ batch, challan: { _id: challan._id, challanNo: challan.challanNo, status: challan.status, challanType: challan.challanType, sourceWarehouseId: challan.warehouseId, sourceWarehouseName: challan.warehouseName, destinationWarehouseId: challan.destinationWarehouseId, destinationWarehouseName: challan.destinationWarehouseName } });
  } catch (err) {
    const statusCode = err.statusCode || (err.code === 'BATCH_CHANGED_DURING_COMPLETION' ? 409 : 500);
    res.status(statusCode).json({
      error: safeMessage(err, 'Unable to complete the batch operation'),
      ...(err.code ? { code: err.code } : {})
    });
  }
}

module.exports = { completeBatch };
