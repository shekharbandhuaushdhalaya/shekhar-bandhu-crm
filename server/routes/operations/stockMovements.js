const express = require('express');
const StockMovement = require('../../models/StockMovement');
const { escapeRegex } = require('../../utils/escapeRegex');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();

// StockMovement is a historical compatibility collection. New physical movements are
// handled by dedicated authoritative workflows: Sale/Transfer Challans, Production,
// MR Samples, Inventory Compliance write-offs, GRNs and Sales Returns.
router.get('/', authorize('stockmovement:view'), async (req, res) => {
  try {
    const { direction, type, status, search, startDate, endDate } = req.query;
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
    const filter = {};
    if (typeof direction === 'string' && direction.length <= 40) filter.direction = direction;
    if (typeof type === 'string' && type.length <= 40) filter.type = type;
    if (typeof status === 'string' && status.length <= 40) filter.status = status;
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = escapeRegex(safeSearch);
      filter.$or = [{ docNo: { $regex: searchPattern, $options: 'i' } }, { partyName: { $regex: searchPattern, $options: 'i' } }];
    }
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate);
      if (endDate) { const d = new Date(endDate); d.setHours(23, 59, 59, 999); filter.date.$lte = d; }
    }
    const query = StockMovement.find(filter).sort({ createdAt: -1 });
    if (paginated) {
      const [items, total] = await Promise.all([
        query.skip((page - 1) * limit).limit(limit).lean(),
        StockMovement.countDocuments(filter),
      ]);
      return res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
    }
    res.json(await query.lean());
  } catch (err) { sendInternalError(err, req, res); }
});

router.get('/:id', authorize('stockmovement:view'), async (req, res) => {
  try {
    const movement = await StockMovement.findById(req.params.id).lean();
    if (!movement) return res.status(404).json({ error: 'Stock movement not found' });
    res.json(movement);
  } catch (err) { sendInternalError(err, req, res); }
});

const retired = (_req, res) => res.status(410).json({
  error: 'Legacy StockMovement writes are retired. Use the dedicated inventory, Challan, sample, transfer, production, return, or compliance workflow.',
  code: 'LEGACY_STOCK_MOVEMENT_RETIRED'
});
router.post('/', authorize('stockmovement:create'), retired);
router.put('/:id', authorize('stockmovement:edit'), retired);
router.patch('/:id/dispatch', authorize('stockmovement:edit'), retired);
router.patch('/:id/receive', authorize('stockmovement:edit'), retired);
router.patch('/:id/cancel', authorize('stockmovement:delete'), retired);
router.delete('/:id', authorize('stockmovement:delete'), retired);
router.post('/:id/convert-to-invoice', authorize('stockmovement:edit'), retired);

module.exports = router;
