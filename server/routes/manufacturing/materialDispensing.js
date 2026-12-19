const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const BatchProduction = require('../../models/BatchProduction');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../models/RawMaterialLedger');
const MaterialDispensing = require('../../models/MaterialDispensing');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { withTransaction } = require('../../utils/withTransaction');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const productionPosting = require('../../services/productionPostingService');
const { sendInternalError } = require('../../utils/sendInternalError');
const { safeMessage } = require('../../utils/httpErrors');
const numeric = z.union([z.number(), z.string()]);
const dispensingSchemas = {
  create: z.object({
    stageIndex: numeric.optional(),
    items: z.array(z.unknown()).optional(),
  }).passthrough(),
  verify: z.object({
    notes: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

router.get('/:id/dispensings', authorize('manufacturing:view'), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid batch identifier' });
    const batch = await BatchProduction.findById(new mongoose.Types.ObjectId(req.params.id)).select('_id');
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    const records = await MaterialDispensing.find({ batchId: batch._id })
      .sort({ stageIndex: 1, dispensedAt: 1 }).lean();
    res.json(records);
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/:id/dispensings', authorize('manufacturing:edit'), idempotency, validate(dispensingSchemas.create), async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated dispensing operator identity is required' });
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid batch identifier' });
    const { stageIndex, items } = req.body;
    if (!Number.isInteger(stageIndex) || stageIndex < 0 || !Array.isArray(items) || items.length === 0 ||
        items.some(line => !line || typeof line.rawMaterialId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(line.rawMaterialId) ||
          typeof line.rawMaterialEntryId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(line.rawMaterialEntryId))) {
      return res.status(400).json({ error: 'A valid stage index and valid weighed material lot identifiers are required' });
    }
    const result = await withTransaction(async session => {
      const batch = await BatchProduction.findById(new mongoose.Types.ObjectId(req.params.id)).session(session);
      if (!batch) throw Object.assign(new Error('Batch production run not found'), { statusCode: 404 });
      if (batch.status !== 'in_progress') throw Object.assign(new Error('Materials can only be dispensed to an in-progress batch'), { statusCode: 409 });
      if (stageIndex >= batch.stages.length) throw Object.assign(new Error('Invalid manufacturing stage index'), { statusCode: 400 });
      const stage = batch.stages[stageIndex];
      if (!stage || !['pending', 'in_progress'].includes(stage.status)) throw Object.assign(new Error('Material dispensing is only allowed before the stage is completed'), { statusCode: 409 });
      const pending = await MaterialDispensing.find({ batchId: { $eq: batch._id }, stageIndex: { $eq: stageIndex }, status: { $eq: 'pending_verification' } }).session(session).lean();
      const pendingByEntry = new Map();
      for (const record of pending) for (const line of record.items || []) {
        const key = String(line.rawMaterialEntryId);
        pendingByEntry.set(key, (pendingByEntry.get(key) || 0) + Number(line.qtyDispensed || 0));
      }
      const normalized = [], submittedEntryIds = new Set();
      for (const line of items) {
        const qty = Number(line.qtyDispensed), qtyWasted = Number(line.qtyWasted || 0), entryKey = String(line.rawMaterialEntryId || '');
        if (!line.rawMaterialId || !line.rawMaterialEntryId || !Number.isFinite(qty) || qty <= 0 ||
            !Number.isFinite(qtyWasted) || qtyWasted < 0 || qtyWasted > qty ||
            (qtyWasted > 0 && !String(line.wastageReason || '').trim())) {
          throw Object.assign(new Error('Each dispensing line needs a material, reserved stock lot, positive weighed quantity and a reason for any recorded wastage'), { statusCode: 400 });
        }
        if (submittedEntryIds.has(entryKey)) throw Object.assign(new Error('Use one dispensing line per stock lot; combine duplicate lot quantities'), { statusCode: 400 });
        submittedEntryIds.add(entryKey);
        const reservation = (batch.ingredientsReserved || []).find(r => String(r.rawMaterialId) === String(line.rawMaterialId) && String(r.rawMaterialEntryId) === entryKey);
        if (!reservation || (reservation.stageName && reservation.stageName !== stage.name)) throw Object.assign(new Error('The selected stock lot is not reserved for this production batch and stage'), { statusCode: 409 });
        const alreadyPending = pendingByEntry.get(entryKey) || 0;
        if (alreadyPending + qty > Number(reservation.qtyReserved || 0) + 0.0001) throw Object.assign(new Error('Dispensing quantity exceeds the remaining batch reservation for this lot'), { statusCode: 409 });
        const entry = await RawMaterialEntry.findById(new mongoose.Types.ObjectId(line.rawMaterialEntryId)).session(session);
        if (!entry || String(entry.rawMaterialId) !== String(line.rawMaterialId) || entry.qcStatus !== 'approved' ||
            Number(entry.qty || 0) < alreadyPending + qty || Number(entry.reservedQty || 0) < alreadyPending + qty ||
            (!entry.expiryDate || new Date(entry.expiryDate) <= new Date())) {
          throw Object.assign(new Error('Selected raw-material lot is missing, expired, not QC-approved, or has insufficient reserved balance'), { statusCode: 409 });
        }
        const material = await RawMaterial.findById(new mongoose.Types.ObjectId(line.rawMaterialId)).session(session);
        normalized.push({ rawMaterialId: line.rawMaterialId, rawMaterialEntryId: entry._id, materialName: material ? material.name : '', lotNo: entry.batchNo, qtyDispensed: Number(qty.toFixed(2)), qtyWasted: Number(qtyWasted.toFixed(2)), wastageReason: String(line.wastageReason || '').trim(), unit: line.unit || (material && material.unit) || '' });
        pendingByEntry.set(entryKey, alreadyPending + qty);
      }
      const [record] = await MaterialDispensing.create([{
        dispensingNo: await generateAtomicDocumentNumber('dispensingNo', 'DSP-', 6, session),
        batchId: batch._id, batchNo: batch.batchNo, stageIndex, stageName: stage.name, items: normalized,
        status: 'pending_verification', dispensedBy: req.user.id, dispensedByName: req.user.name, dispensedAt: new Date()
      }], { session });
      return record;
    });
    res.status(201).json(result);
  } catch (err) { res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to record the dispensing') }); }
});

router.patch('/:id/dispensings/:dispensingId/verify', authorize('manufacturing:edit'), idempotency, validate(dispensingSchemas.verify), async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated dispensing reviewer identity is required' });
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id) ||
        typeof req.params.dispensingId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.dispensingId)) return res.status(400).json({ error: 'Invalid batch or dispensing identifier' });
    if (req.body.notes !== undefined && (typeof req.body.notes !== 'string' || req.body.notes.length > 1000)) return res.status(400).json({ error: 'Invalid verification notes' });
    const result = await withTransaction(async session => {
      const batch = await BatchProduction.findById(req.params.id).session(session);
      if (!batch) throw Object.assign(new Error('Batch production run not found'), { statusCode: 404 });
      const record = await MaterialDispensing.findOne({ _id: { $eq: new mongoose.Types.ObjectId(req.params.dispensingId) }, batchId: { $eq: batch._id } }).session(session);
      if (!record) throw Object.assign(new Error('Material dispensing record not found'), { statusCode: 404 });
      if (record.status !== 'pending_verification') throw Object.assign(new Error('Only pending dispensing records can be verified'), { statusCode: 409 });
      if (String(record.dispensedBy) === String(req.user.id)) throw Object.assign(new Error('Independent dispensing verification is required'), { statusCode: 400 });
      const stage = batch.stages[record.stageIndex];
      if (!stage || stage.name !== record.stageName || stage.status === 'completed') throw Object.assign(new Error('The referenced manufacturing stage is no longer available for dispensing verification'), { statusCode: 409 });
      const issueLines = [];
      for (const line of record.items) {
        const reservation = (batch.ingredientsReserved || []).find(r => String(r.rawMaterialId) === String(line.rawMaterialId) && String(r.rawMaterialEntryId) === String(line.rawMaterialEntryId));
        if (!reservation || (reservation.stageName && reservation.stageName !== stage.name) || Number(reservation.qtyReserved || 0) + 0.0001 < line.qtyDispensed) throw Object.assign(new Error('Batch reservation changed; dispensing cannot be verified'), { statusCode: 409 });
        const entry = await RawMaterialEntry.findById(new mongoose.Types.ObjectId(String(line.rawMaterialEntryId))).session(session);
        if (!entry || entry.qcStatus !== 'approved' || !entry.warehouseId || Number(entry.qty || 0) < line.qtyDispensed ||
            Number(entry.reservedQty || 0) < line.qtyDispensed || (!entry.expiryDate || new Date(entry.expiryDate) <= new Date())) {
          throw Object.assign(new Error('Stock lot eligibility, warehouse assignment or reserved balance changed; dispensing cannot be verified'), { statusCode: 409 });
        }
        entry.qty = Number((entry.qty - line.qtyDispensed).toFixed(2));
        entry.reservedQty = Number((entry.reservedQty - line.qtyDispensed).toFixed(2));
        entry.issuedQty = Number(((entry.issuedQty || 0) + line.qtyDispensed).toFixed(2));
        await entry.save({ session });
        reservation.qtyReserved = Number((reservation.qtyReserved - line.qtyDispensed).toFixed(2));
        const consumed = (batch.ingredientsConsumed || []).find(c =>
          String(c.rawMaterialEntryId) === String(entry._id) &&
          Number(c.stageIndex) === record.stageIndex &&
          String(c.dispensingNo || '') === String(record.dispensingNo)
        );
        if (consumed) {
          consumed.qtyConsumed = Number((consumed.qtyConsumed + line.qtyDispensed).toFixed(2));
          consumed.qtyWasted = Number(((consumed.qtyWasted || 0) + Number(line.qtyWasted || 0)).toFixed(2));
          if (line.wastageReason) consumed.wastageReason = line.wastageReason;
        } else batch.ingredientsConsumed.push({
          rawMaterialId: entry.rawMaterialId, rawMaterialEntryId: entry._id, qtyConsumed: line.qtyDispensed,
          qtyWasted: Number(line.qtyWasted || 0), wastageReason: line.wastageReason || '',
          batchNo: entry.batchNo, stageIndex: record.stageIndex, dispensingNo: record.dispensingNo
        });
        batch.rawMaterialCost = Number(((batch.rawMaterialCost || 0) + line.qtyDispensed * (entry.purchaseRate || 0)).toFixed(2));
        issueLines.push({
          rawMaterialId: entry.rawMaterialId, rawMaterialEntryId: entry._id, batchNo: entry.batchNo,
          qtyConsumed: Number(line.qtyDispensed), purchaseRate: Number(entry.purchaseRate || 0)
        });
        await RawMaterialLedger.create([{
          rawMaterialId: entry.rawMaterialId, warehouseId: entry.warehouseId, warehouseName: entry.warehouseName || '',
          type: 'OUT', qty: line.qtyDispensed, balance: entry.qty, reference: record.dispensingNo,
          note: 'Verified production dispensing for batch ' + batch.batchNo, batchNo: entry.batchNo,
          movementKey: record.dispensingNo + ':' + String(entry._id), createdBy: req.user.name
        }], { session });
        stage.inputQty = Number(((stage.inputQty || 0) + line.qtyDispensed).toFixed(2));
        stage.lossQty = Number(((stage.lossQty || 0) + Number(line.qtyWasted || 0)).toFixed(2));
        stage.lossPercent = stage.inputQty > 0 ? Number((stage.lossQty / stage.inputQty * 100).toFixed(2)) : 0;
        if (Number(line.qtyWasted || 0) > 0) {
          const lossItem = (stage.lossItems || []).find(item => String(item.rawMaterialId) === String(line.rawMaterialId));
          if (lossItem) {
            lossItem.qty = Number((lossItem.qty + Number(line.qtyWasted)).toFixed(2));
            lossItem.reason = line.wastageReason || lossItem.reason;
          } else stage.lossItems.push({ rawMaterialId: line.rawMaterialId, qty: Number(line.qtyWasted), reason: line.wastageReason });
          stage.lossReason = line.wastageReason || stage.lossReason;
        }
      }
      batch.ingredientsReserved = (batch.ingredientsReserved || []).filter(r => Number(r.qtyReserved || 0) > 0.0001);
      record.status = 'verified';
      record.verifiedBy = req.user.id;
      record.verifiedByName = req.user.name;
      record.verifiedAt = new Date();
      record.verificationNotes = req.body.notes || '';
      await batch.save({ session });
      await record.save({ session });
      // Work in progress takes the material out of raw and packing stock. Same
      // transaction as the consumption, so a failed journal rolls the issue back.
      const materialIds = [...new Set(issueLines.map(line => String(line.rawMaterialId)))];
      if (materialIds.length) {
        const materials = await RawMaterial.find({ _id: { $in: materialIds } }).select('materialType').limit(200).session(session).lean();
        const typeById = new Map(materials.map(material => [String(material._id), material.materialType]));
        for (const line of issueLines) line.materialType = typeById.get(String(line.rawMaterialId)) || '';
      }
      await productionPosting.postMaterialIssue({
        batch,
        dispensing: record,
        lines: issueLines,
        date: record.verifiedAt,
        postedBy: req.user.id,
        session
      });
      return record;
    });
    res.json(result);
  } catch (err) { res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to record the dispensing') }); }
});

module.exports = router;
