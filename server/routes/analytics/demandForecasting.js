const express = require('express');
const Product = require('../../models/Product');
const Invoice = require('../../models/Invoice');
const { authorize } = require('../../middleware/authorize');

const router = express.Router();

async function computeDemandForecast({ now = new Date() } = {}) {
  const products = await Product.find({})
    .select('name sku stockLevel minReorder')
    .lean();

  // Use the three most recently completed UTC calendar months. Excluding the
  // current partial month prevents a moving average from understating demand.
  const windowEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const windowStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
  const invoices = await Invoice.find({
    type: 'sale',
    isFinalized: true,
    status: { $nin: ['Cancelled', 'cancelled'] },
    date: { $gte: windowStart, $lt: windowEnd }
  }).select('items date').lean();

  // Product stockLevel and replenishment recommendations are expressed in boxes.
  // Prefer the persisted box quantity; derive it from units/packing for legacy lines.
  const productSalesBoxes = new Map();
  const productObservedSalesMonths = new Map();
  for (const invoice of invoices) {
    for (const item of invoice.items || []) {
      const productId = item.productId ? String(item.productId) : null;
      if (!productId) continue;

      const explicitBoxes = Number(item.boxes);
      const hasNonZeroExplicitBoxes = item.boxes !== undefined && item.boxes !== null &&
        item.boxes !== '' && explicitBoxes !== 0;
      const quantity = Number(item.qty);
      const packing = Number(item.packing);
      // A zero/absent box field is a legacy signal to derive from units/packing.
      // A malformed or negative explicit box value is invalid evidence; do not
      // silently replace it with a different quantity calculation.
      const boxes = hasNonZeroExplicitBoxes
        ? (Number.isFinite(explicitBoxes) && explicitBoxes > 0 ? explicitBoxes : 0)
        : (Number.isFinite(quantity) && quantity > 0 && Number.isFinite(packing) && packing > 0
          ? quantity / packing
          : 0);

      if (!Number.isFinite(boxes) || boxes <= 0) continue;
      productSalesBoxes.set(productId, (productSalesBoxes.get(productId) || 0) + boxes);
      const invoiceDate = invoice.date ? new Date(invoice.date) : null;
      if (invoiceDate && Number.isFinite(invoiceDate.getTime())) {
        const monthKey = invoiceDate.toISOString().slice(0, 7);
        if (!productObservedSalesMonths.has(productId)) productObservedSalesMonths.set(productId, new Set());
        productObservedSalesMonths.get(productId).add(monthKey);
      }
    }
  }

  return products.map(product => {
    const productId = String(product._id);
    const total3MonthsBoxes = productSalesBoxes.get(productId) || 0;
    const monthsWithObservedSales = productObservedSalesMonths.get(productId)?.size || 0;
    const forecastCoverage = total3MonthsBoxes <= 0
      ? 'no_sales_history'
      : (monthsWithObservedSales < 3 ? 'limited_history' : 'three_month_history');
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
      forecastMethod: 'three_completed_utc_calendar_month_moving_average',
      forecastWindowStart: windowStart,
      forecastWindowEndExclusive: windowEnd,
      monthsWithObservedSales,
      forecastCoverage,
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
