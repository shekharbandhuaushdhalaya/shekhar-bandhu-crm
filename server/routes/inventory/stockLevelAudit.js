const express = require('express');
const { z } = require('zod');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');
const { validate } = require('../../middleware/validate');
const { stockLevelAudit, repairStockLevels } = require('../../services/productStockService');

const router = express.Router();

const repairSchema = z.object({ apply: z.boolean().optional() }).strict();

// Which unit is Product.stockLevel actually in? Read-only, per product, with the evidence.
router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const limit = req.query.limit === undefined ? undefined : Number(req.query.limit);
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1 || limit > 500)) {
      return res.status(400).json({ error: 'limit must be an integer between 1 and 500', code: 'INVALID_AUDIT_LIMIT' });
    }
    res.json(await stockLevelAudit({ limit }));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// Rewrites the cache from the lots, in pieces. Dry run unless `apply` is true.
router.post('/repair', authorize('inventory:edit'), validate(repairSchema), async (req, res) => {
  try {
    const apply = req.body?.apply === true;
    res.json(await repairStockLevels({ apply }));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
