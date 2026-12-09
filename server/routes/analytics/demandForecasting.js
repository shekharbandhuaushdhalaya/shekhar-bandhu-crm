const express = require('express');
const Product = require('../../models/Product');
const Invoice = require('../../models/Invoice');
const { authorize } = require('../../middleware/authorize');

const router = express.Router();

async function computeDemandForecast({ now = new Date() } = {}) {
  const products = await Product.find({})
    .select('name sku stockLevel minReorder')
    .lean();

  // Use the three most recently completed calendar months as a transparent baseline.
  const windowStart = new Date(now.getFullYear(), now.getMonth() - 3, 1);
  const invoices = await Invoice.find({
    type: 'sale',
    isFinalized: true,
    status: { $ne: 'Cancelled' },
    date: { $gte: windowStart }
  }).select('items date').lean();

  // Product stockLevel and replenishment recommendations are expressed in boxes.
  // Prefer the persisted box quantity; derive it from units/packing for legacy lines.
  const productSalesBoxes = new Map();
  for (const invoice of invoices) {
    for (const item of invoice.items || []) {
      const productId = item.productId ? String(item.productId) : null;
      if (!productId) continue;

      const explicitBoxes = Number(item.boxes);
      const quantity = Number(item.qty);
      const packing = Number(item.packing);
      const boxes = Number.isFinite(explicitBoxes) && explicitBoxes > 0
        ? explicitBoxes
        : (Number.isFinite(quantity) && quantity > 0 && Number.isFinite(packing) && packing > 0
          ? quantity / packing
          : 0);

      if (!Number.isFinite(boxes) || boxes <= 0) continue;
      productSalesBoxes.set(productId, (productSalesBoxes.get(productId) || 0) + boxes);
    }
  }

  return products.map(product => {
    const total3MonthsBoxes = productSalesBoxes.get(String(product._id)) || 0;
    const averageMonthlyBoxes = Number((total3MonthsBoxes / 3).toFixed(1));
    // No undocumented seasonal uplift: forecast is the observed moving average.
    const projectedNextMonthBoxes = Math.ceil(averageMonthlyBoxes);
    const currentStockBoxes = Math.max(0, Number(product.stockLevel) || 0);
    const reorderRecommended = currentStockBoxes < projectedNextMonthBoxes;

    return {
      productId: product._id,
      productName: product.name,
      sku: product.sku || 'N/A',
      unit: 'boxes',
      forecastMethod: 'three_calendar_month_moving_average',
      currentStockBoxes,
      past3MonthsTotalSalesBoxes: Number(total3MonthsBoxes.toFixed(2)),
      monthlyMovingAverageDemandBoxes: averageMonthlyBoxes,
      projectedNextMonthDemandBoxes: projectedNextMonthBoxes,
      reorderRecommended,
      recommendedReorderQtyBoxes: reorderRecommended
        ? Math.max(0, projectedNextMonthBoxes - currentStockBoxes)
        : 0
    };
  });
}

// GET /api/analytics/demand-forecasting — transparent moving-average forecast per product
router.get('/', authorize('report:view'), async (req, res) => {
  try {
    const forecastResults = await computeDemandForecast();
    res.json(forecastResults);
  } catch (err) {
    res.status(500).json({ error: 'Failed to calculate demand forecast' });
  }
});

module.exports = router;
module.exports.computeDemandForecast = computeDemandForecast;
