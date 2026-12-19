const express = require('express');
const { authorize } = require('../../middleware/authorize');
const { reconcileInventory } = require('../../utils/inventoryReconciliation');
const { summarizeInventoryPosition } = require('../../utils/inventoryPosition');
const InventoryEntry = require('../../models/InventoryEntry');
const BatchProduction = require('../../models/BatchProduction');
const { sendInternalError } = require('../../utils/sendInternalError');
const ReconciliationRun = require('../../models/ReconciliationRun');
const { runReconciliation } = require('../../services/reconciliationJob');

const POSITION_LOT_LIMIT = 20000;

const router = express.Router();

// Read-only inventory integrity report. Never repairs data automatically.
router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const allowedKeys = new Set(['warehouseId', 'productId', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ success: false, error: `Unsupported reconciliation filter: ${unsupportedKey}`, code: 'INVALID_RECONCILIATION_FILTER' });
    const { warehouseId, productId } = req.query;
    for (const [field, value] of Object.entries({ warehouseId, productId })) {
      if (value !== undefined && (typeof value !== 'string' || !/^[a-fA-F0-9]{24}$/.test(value) || !require('mongoose').Types.ObjectId.isValid(value))) {
        return res.status(400).json({ success: false, error: `Invalid ${field} filter`, code: 'INVALID_RECONCILIATION_REFERENCE' });
      }
    }
    const limitValue = req.query.limit === undefined ? '500' : req.query.limit;
    if (typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue) || !Number.isSafeInteger(Number(limitValue)) || Number(limitValue) > 2000) {
      return res.status(400).json({ success: false, error: 'limit must be a positive integer no greater than 2000', code: 'INVALID_RECONCILIATION_LIMIT' });
    }
    const report = await reconcileInventory({ warehouseId, productId, limit: Number(limitValue) });
    res.json(report);
  } catch (err) {
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
    const error = status === 500 ? 'Inventory reconciliation is temporarily unavailable' : err.message;
    res.status(status).json({ success: false, error, code: 'INVENTORY_RECONCILIATION_FAILED' });
  }
});

// The history of checks, so a drift can be dated. Bounded: this is a "what happened lately"
// list, not an export.
router.get('/runs', authorize('inventory:view'), async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const runs = await ReconciliationRun.find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({ runs, count: runs.length });
  } catch (err) {
    sendInternalError(res, err, 'INVENTORY_RECONCILIATION_RUNS_FAILED');
  }
});

// Runs the same read-only report the GET does, records it, and raises a decision if it found
// drift. Nothing is repaired.
router.post('/run', authorize('inventory:edit'), async (_req, res) => {
  try {
    const result = await runReconciliation({ triggeredBy: 'manual' });
    res.json(result);
  } catch (err) {
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({ success: false, error: err.message, code: 'INVENTORY_RECONCILIATION_RUN_FAILED' });
  }
});

// Read-only finished-goods position by stock status (saleable, awaiting release, QC-held,
// quarantined, recalled, expired) with explicit cost coverage. Never infers cost or currency.
router.get('/position', authorize('inventory:view'), async (req, res) => {
  try {
    const unsupported = Object.keys(req.query).find(key => key !== 'warehouseId');
    if (unsupported) return res.status(400).json({ success: false, error: `Unsupported filter: ${unsupported}`, code: 'INVALID_POSITION_FILTER' });
    const { warehouseId } = req.query;
    if (warehouseId !== undefined && (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId))) {
      return res.status(400).json({ success: false, error: 'Invalid warehouseId filter', code: 'INVALID_POSITION_REFERENCE' });
    }
    const entries = await InventoryEntry.find({ qtyBoxes: { $ne: 0 }, ...(warehouseId ? { warehouseId } : {}) })
      .select('qtyBoxes packing purchaseRate purchaseRateBasis expiryDate qcStatus marketReleased productionBatchId')
      .limit(POSITION_LOT_LIMIT + 1).lean();
    if (entries.length > POSITION_LOT_LIMIT) {
      return res.status(422).json({ success: false, error: `More than ${POSITION_LOT_LIMIT} stock lots match. Filter by warehouse.`, code: 'INVENTORY_POSITION_TOO_LARGE' });
    }
    const batchIds = [...new Set(entries.map(entry => entry.productionBatchId).filter(Boolean).map(String))];
    const recalled = batchIds.length
      ? await BatchProduction.find({ _id: { $in: batchIds }, 'recallHold.active': true }).select('_id').lean()
      : [];
    const position = summarizeInventoryPosition(entries, { now: new Date(), recalledBatchIds: new Set(recalled.map(batch => String(batch._id))) });
    return res.json({ ...position, checkedLots: entries.length, generatedAt: new Date().toISOString() });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Inventory position is temporarily unavailable', code: 'INVENTORY_POSITION_FAILED', success: false });
  }
});

module.exports = router;
