const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const Invoice = require('../../models/Invoice');
const Product = require('../../models/Product');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');
const { LIST_CAP } = require('../../utils/queryLimits');
const logger = require('../../utils/logger');

const reportSchemas = {
  query: z.object({
    collection: z.string().optional(),
    groupBy: z.string().optional(),
    dateFrom: z.union([z.string(), z.number()]).optional(),
    dateTo: z.union([z.string(), z.number()]).optional(),
  }).passthrough().default({}),
};

const router = express.Router();

// POST /api/analytics/custom-reports/query — Dynamic custom report builder query engine
router.post('/query', authorize('report:view'), validate(reportSchemas.query), async (req, res) => {
  try {
    const { collection = 'invoices', groupBy = 'customerName', dateFrom, dateTo } = req.body;

    if (collection === 'invoices') {
      const filter = { type: 'sale', isFinalized: true };
      if (dateFrom || dateTo) {
        filter.date = {};
        if (dateFrom) filter.date.$gte = new Date(dateFrom);
        if (dateTo) filter.date.$lte = new Date(dateTo);
      }

      // The rows are folded into groups before they are returned, so a row cap would
      // silently drop a group's amount instead of shortening a page; queryBounds
      // still backstops a pathological collection.
      // unbounded-ok: aggregate rows, not a list.
      const raw = await Invoice.find(filter).lean();
      const groupedMap = new Map();

      raw.forEach(inv => {
        const key = inv[groupBy] || 'Unassigned';
        const amt = inv.nettTotal || inv.amount || 0;
        if (!groupedMap.has(key)) {
          groupedMap.set(key, { groupKey: key, count: 0, totalAmount: 0 });
        }
        const item = groupedMap.get(key);
        item.count++;
        item.totalAmount += amt;
      });

      const results = Array.from(groupedMap.values()).map(r => ({
        ...r,
        totalAmount: Number(r.totalAmount.toFixed(2))
      })).sort((a, b) => b.totalAmount - a.totalAmount);

      return res.json({ collection, groupBy, totalRecords: results.length, data: results });
    }

    if (collection === 'products') {
      // One row per product, so this is a list endpoint and takes the list cap.
      // The invoice branch above is not capped: it folds rows into groups, and a
      // silent truncation there would be a wrong total rather than a short page.
      const prods = await Product.find({}).limit(LIST_CAP).lean();
      if (prods.length === LIST_CAP) {
        logger.warn(`[custom-reports] products report reached the ${LIST_CAP} row cap; the result is truncated`);
      }
      const results = prods.map(p => ({
        groupKey: p.category || 'General',
        name: p.name,
        stockLevel: p.stockLevel,
        price: p.price
      }));
      return res.json({ collection, totalRecords: results.length, data: results });
    }

    res.status(400).json({ error: `Unsupported report collection: ${collection}` });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
