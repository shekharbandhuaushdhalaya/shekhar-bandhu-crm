const express = require('express');
const { authorize } = require('../../middleware/authorize');
const { reconcileInventory } = require('../../utils/inventoryReconciliation');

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

module.exports = router;
