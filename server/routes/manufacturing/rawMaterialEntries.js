// Raw material stock entries: the batch-level records behind a raw material, their expiry
// view, cleaning loss, and void. The routes are registered in rawMaterials.js; the handlers
// live here because an entry is a stock ledger event, not a material definition.
const mongoose = require('mongoose');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../models/RawMaterialLedger');
const { withTransaction } = require('../../utils/withTransaction');
const { logAction } = require('../../utils/auditLogger');
const RawMaterialQuarantine = require('../../models/RawMaterialQuarantine');
const { getFirmId } = require('../../utils/tenantContext');
const { calculateRawMaterialCleaning } = require('../../utils/rawMaterialCleaning');
const { sendInternalError } = require('../../utils/sendInternalError');
const { safeMessage } = require('../../utils/httpErrors');
const { resolveRawMaterialWarehouse } = require('./rawMaterialWarehouse');
const { readListWindow, sendList } = require('../../utils/listWindow');

async function listEntries(req, res) {
  try {
    const filter = {};
    if (req.query.eligibleForQuarantine === 'true') {
      filter.qcStatus = 'under_test';
      filter.qty = { $gt: 0 };
      filter.reservedQty = 0;
      filter.expiryDate = { $ne: null };
      filter.vendorName = { $nin: ['', null] };
      const quarantinedEntries = await RawMaterialQuarantine.find({ rawMaterialEntryId: { $ne: null } })
        .select('rawMaterialEntryId').lean();
      const quarantinedIds = quarantinedEntries.map(item => item.rawMaterialEntryId).filter(Boolean);
      if (quarantinedIds.length) filter._id = { $nin: quarantinedIds };
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const query = RawMaterialEntry.find(filter)
      .populate('rawMaterialId', 'name sku unit category')
      .sort({ createdAt: -1 });
    if (!paginated) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      RawMaterialEntry.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
}

// A buyer acts on the batches nearest their date first, so the window is sorted by expiry and
// carries X-Total-Count: a caller that did not ask for a page still receives an array, but the
// number it was cut from is on the response rather than lost.
async function listExpiryAlerts(req, res) {
  try {
    const ninetyDays = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    const filter = {
      qty: { $gt: 0 },
      expiryDate: { $ne: null, $lte: ninetyDays }
    };
    const window = readListWindow(req, res, { defaultLimit: 500, maxLimit: 1000 });
    if (!window) return;
    const alerts = await RawMaterialEntry.find(filter)
      .populate('rawMaterialId', 'name sku unit category')
      .sort({ expiryDate: 1, _id: 1 })
      .skip(window.skip)
      .limit(window.limit)
      .lean();
    const total = await RawMaterialEntry.countDocuments(filter);
    return sendList(res, { items: alerts, total, window });
  } catch (err) {
    sendInternalError(err, req, res);
  }
}

async function createEntry(req, res) {
  try {
    const { rawMaterialId, batchNo, qty, purchaseRate, vendorId, vendorName, expiryDate, warehouseId, manufacturingUnitId } = req.body;
    if (!rawMaterialId || !batchNo || qty === undefined || purchaseRate === undefined) {
      return res.status(400).json({ error: 'Missing required stock inward fields' });
    }

    const valQty = Number(qty);
    const valRate = Number(purchaseRate);
    if (isNaN(valQty) || valQty <= 0) {
      return res.status(400).json({ error: 'Quantity must be a positive number' });
    }
    if (isNaN(valRate) || valRate < 0) {
      return res.status(400).json({ error: 'Purchase rate must be a non-negative number' });
    }

    if (typeof rawMaterialId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(rawMaterialId) ||
        typeof batchNo !== 'string' || batchNo.trim().length === 0 || batchNo.length > 100) {
      return res.status(400).json({ error: 'Valid raw material and batch identifiers are required' });
    }
    const entry = await withTransaction(async session => {
      const rm = await RawMaterial.findById(new mongoose.Types.ObjectId(rawMaterialId)).session(session);
      if (!rm) throw Object.assign(new Error('Raw material definition not found'), { code: 'RAW_MATERIAL_NOT_FOUND' });
      const warehouse = await resolveRawMaterialWarehouse({ warehouseId, manufacturingUnitId, session });

      // Batch identity is warehouse-specific. Never merge stock from different physical locations.
      let current = await RawMaterialEntry.findOne({
        rawMaterialId: { $eq: rm._id },
        warehouseId: { $eq: warehouse._id },
        batchNo: { $eq: batchNo.trim().toUpperCase() }
      }).session(session);
      if (current) {
        current.initialQty = (current.initialQty || current.qty || 0) + valQty;
        current.qty += valQty;
        current.purchaseRate = valRate;
        if (expiryDate) current.expiryDate = new Date(expiryDate);
        await current.save({ session });
      } else {
        [current] = await RawMaterialEntry.create([{
          rawMaterialId,
          batchNo: batchNo.trim().toUpperCase(),
          initialQty: valQty,
          qty: valQty,
          purchaseRate: valRate,
          vendorId: vendorId || null,
          vendorName: vendorName ? vendorName.trim() : '',
          warehouseId: warehouse._id,
          warehouseName: warehouse.name,
          qcStatus: 'under_test',
          expiryDate: expiryDate ? new Date(expiryDate) : null
        }], { session });
      }
      await RawMaterialLedger.create([{
        rawMaterialId: rm._id,
        warehouseId: warehouse._id,
        warehouseName: warehouse.name,
        type: 'IN',
        qty: valQty,
        balance: Number(current.qty || 0),
        batchNo: current.batchNo,
        reference: req.body.reference || '',
        note: 'Raw-material stock receipt',
        movementKey: req.headers['idempotency-key'] ? `${getFirmId() || 'firm'}:raw-entry:${req.headers['idempotency-key']}` : undefined,
        createdBy: req.user?.name || 'System',
      }], { session });
      return current;
    });

    if (req.io) {
      req.io.emit('raw_material_updated', { type: 'entry_created', id: entry._id });
    }
    await logAction({ action: 'RAW_MATERIAL_ENTRY_CREATED', description: `Received ${valQty} units of raw material batch ${batchNo}`, details: { id: entry._id, rawMaterialId, warehouseId: entry.warehouseId, qty: valQty }, req });
    res.status(201).json(entry);
  } catch (err) {
    const status = ['WAREHOUSE_NOT_FOUND','WAREHOUSE_REQUIRED','MANUFACTURING_WAREHOUSE_NOT_MAPPED','RAW_MATERIAL_NOT_FOUND'].includes(err.code) ? 400 : 500;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the raw material operation'), code: err.code });
  }
}

async function retiredQcStatus(req, res) {
  try {
    const entry = await RawMaterialEntry.findById(req.params.id).select('_id qcStatus');
    if (!entry) return res.status(404).json({ error: 'Raw material entry not found' });
    const quarantineLot = await RawMaterialQuarantine.findOne({ rawMaterialEntryId: entry._id }).select('_id quarantineStatus');
    return res.status(409).json({
      error: 'Direct stock QC decisions are disabled. Register the complete stock entry in quarantine and record the evidence-backed disposition there.',
      code: 'QUARANTINE_WORKFLOW_REQUIRED',
      quarantineLotId: quarantineLot ? quarantineLot._id : null,
      quarantineStatus: quarantineLot ? quarantineLot.quarantineStatus : null
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
}

async function recordCleaning(req, res) {
  try {
    const { cleanedQty, notes } = req.body;
    const result = await withTransaction(async session => {
      const entry = await RawMaterialEntry.findById(req.params.id).session(session);
      if (!entry) return { notFound: true };
      const adjustment = calculateRawMaterialCleaning({
        currentQty: entry.qty,
        reservedQty: entry.reservedQty || 0,
        cleanedQty
      });
      entry.cleanedQty = adjustment.cleanedQty;
      entry.cleaningLoss = adjustment.loss;
      entry.cleaningLossPercent = adjustment.lossPercent;
      entry.cleaningDate = new Date();
      entry.cleaningNotes = notes || '';
      entry.qty = adjustment.cleanedQty;
      await entry.save({ session });

      if (adjustment.loss > 0) {
        await RawMaterialLedger.create([{
          rawMaterialId: entry.rawMaterialId,
          warehouseId: entry.warehouseId,
          warehouseName: entry.warehouseName || '',
          type: 'ADJUSTMENT',
          qty: -adjustment.loss,
          balance: adjustment.cleanedQty,
          batchNo: entry.batchNo || '',
          reference: `CLEAN:${entry._id}`,
          note: `Cleaning/pre-processing loss: ${adjustment.loss}. ${String(notes || '').trim()}`.trim(),
          movementKey: `${getFirmId() || 'firm'}:raw-clean:${req.headers['idempotency-key']}`,
          createdBy: req.user?.name || 'System'
        }], { session });
      }
      return { entry, adjustment };
    });
    if (result.notFound) return res.status(404).json({ error: 'Stock entry not found' });

    await logAction({
      action: 'RAW_MATERIAL_CLEANING_RECORDED',
      description: `Recorded cleaning adjustment for batch ${result.entry.batchNo}`,
      details: { id: result.entry._id, cleanedQty: result.adjustment.cleanedQty, loss: result.adjustment.loss, notes: notes || '' },
      req
    });
    if (req.io) req.io.emit('raw_material_updated', { type: 'entry_cleaned', id: result.entry._id });
    return res.json(result.entry);
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: safeMessage(err, 'Unable to complete the raw material operation'), ...(err.code ? { code: err.code } : {}) });
  }
}

async function voidEntry(req, res) {
  try {
    const reason = String(req.body?.reason || '').trim();
    if (!reason) return res.status(400).json({ error: 'A reason is required when voiding a raw-material stock entry', code: 'ADJUSTMENT_REASON_REQUIRED' });
    const existing = await RawMaterialEntry.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Stock entry not found' });
    if (Number(existing.qty || 0) > 0) return res.status(409).json({ error: 'Stock entries with remaining quantity cannot be deleted; use an approved stock adjustment first.', code: 'RAW_MATERIAL_ENTRY_HAS_STOCK' });
    const deleted = await RawMaterialEntry.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Stock entry not found' });
    await logAction({ action: 'RAW_MATERIAL_ENTRY_VOIDED', description: `Voided raw-material stock entry ${req.params.id}`, details: { id: req.params.id, reason }, req });
    res.json({ message: 'Stock entry removed successfully', id: req.params.id });
  } catch (err) {
    sendInternalError(err, req, res);
  }
}

module.exports = { listEntries, listExpiryAlerts, createEntry, retiredQcStatus, recordCleaning, voidEntry };
