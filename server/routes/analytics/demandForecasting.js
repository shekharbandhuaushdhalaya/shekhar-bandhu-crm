const express = require('express');
const Product = require('../../models/Product');
const Invoice = require('../../models/Invoice');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();

async function computeDemandForecast({ now = new Date() } = {}) {
  // Product catalogue and invoice history are independent read sets.
  // Start both before awaiting either so forecast latency is bounded by the
  // slower query rather than the sum of the two query durations.
  // Use the three most recently completed UTC calendar months. Excluding the
  // current partial month prevents a moving average from understating demand.
  const windowEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const windowStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
  const [products, invoices] = await Promise.all([
    Product.find({})
      .select('name sku stockLevel minReorder')
      .lean(),
    Invoice.find({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['Cancelled', 'cancelled'] },
      date: { $gte: windowStart, $lt: windowEnd }
    }).select('items date').lean()
  ]);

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


// Backtest the same three-month moving-average method against the three most
// recent completed months. Each evaluation month uses only the preceding
// completed months, so no future or same-month sales leak into its forecast.
async function computeDemandForecastBacktest({ now = new Date() } = {}) {
  const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const evaluationStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
  const historyStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1));
  // Backtest product metadata and historical invoices are independent reads.
  const [products, invoices] = await Promise.all([
    Product.find({}).select('name sku').lean(),
    Invoice.find({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['Cancelled', 'cancelled'] },
      date: { $gte: historyStart, $lt: currentMonthStart }
    }).select('items date').lean()
  ]);

  const monthlySales = new Map();
  for (const invoice of invoices) {
    const date = invoice.date ? new Date(invoice.date) : null;
    if (!date || !Number.isFinite(date.getTime())) continue;
    const month = date.toISOString().slice(0, 7);
    for (const item of invoice.items || []) {
      const productId = item.productId ? String(item.productId) : null;
      if (!productId) continue;
      const explicitBoxes = Number(item.boxes);
      const hasNonZeroExplicitBoxes = item.boxes !== undefined && item.boxes !== null &&
        item.boxes !== '' && explicitBoxes !== 0;
      const quantity = Number(item.qty);
      const packing = Number(item.packing);
      const boxes = hasNonZeroExplicitBoxes
        ? (Number.isFinite(explicitBoxes) && explicitBoxes > 0 ? explicitBoxes : 0)
        : (Number.isFinite(quantity) && quantity > 0 && Number.isFinite(packing) && packing > 0
          ? quantity / packing
          : 0);
      if (!Number.isFinite(boxes) || boxes <= 0) continue;
      const key = `${productId}:${month}`;
      monthlySales.set(key, (monthlySales.get(key) || 0) + boxes);
    }
  }

  const rows = [];
  for (const product of products) {
    const productId = String(product._id);
    for (let offset = 3; offset >= 1; offset -= 1) {
      const evaluationDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
      const evaluationMonth = evaluationDate.toISOString().slice(0, 7);
      let trainingTotal = 0;
      for (let historyOffset = 1; historyOffset <= 3; historyOffset += 1) {
        const historyDate = new Date(Date.UTC(evaluationDate.getUTCFullYear(), evaluationDate.getUTCMonth() - historyOffset, 1));
        const historyMonth = historyDate.toISOString().slice(0, 7);
        trainingTotal += monthlySales.get(`${productId}:${historyMonth}`) || 0;
      }
      const actualBoxes = Number((monthlySales.get(`${productId}:${evaluationMonth}`) || 0).toFixed(2));
      const forecastBoxes = Math.ceil(trainingTotal / 3);
      if (trainingTotal <= 0 && actualBoxes <= 0) continue;
      const absoluteErrorBoxes = Number(Math.abs(forecastBoxes - actualBoxes).toFixed(2));
      rows.push({
        productId: product._id,
        productName: product.name,
        month: evaluationMonth,
        forecastBoxes,
        actualBoxes,
        absoluteErrorBoxes,
        percentageError: actualBoxes > 0
          ? Number((absoluteErrorBoxes / actualBoxes * 100).toFixed(2))
          : null
      });
    }
  }

  const absoluteErrorTotal = rows.reduce((sum, row) => sum + row.absoluteErrorBoxes, 0);
  const actualTotal = rows.reduce((sum, row) => sum + row.actualBoxes, 0);
  const percentageRows = rows.filter(row => row.percentageError !== null);
  const metrics = {
    maeBoxes: rows.length ? Number((absoluteErrorTotal / rows.length).toFixed(2)) : null,
    wapePercent: actualTotal > 0 ? Number((absoluteErrorTotal / actualTotal * 100).toFixed(2)) : null,
    mapePercent: percentageRows.length
      ? Number((percentageRows.reduce((sum, row) => sum + row.percentageError, 0) / percentageRows.length).toFixed(2))
      : null,
    evaluatedProductMonths: rows.length,
    zeroActualProductMonths: rows.length - percentageRows.length,
    actualBoxes: Number(actualTotal.toFixed(2)),
    absoluteErrorBoxes: Number(absoluteErrorTotal.toFixed(2))
  };

  return {
    method: 'three_completed_month_moving_average',
    unit: 'boxes',
    evaluationWindowStart: evaluationStart,
    evaluationWindowEndExclusive: currentMonthStart,
    historyWindowStart: historyStart,
    historyWindowEndExclusive: currentMonthStart,
    evaluationMonths: [0, 1, 2].map(index =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3 + index, 1)).toISOString().slice(0, 7)
    ),
    metrics,
    results: rows
  };
}

// GET /api/analytics/demand-forecasting — transparent moving-average forecast per product
router.get('/backtest', authorize('report:view'), async (req, res) => {
  try {
    const result = await computeDemandForecastBacktest();
    res.json(result);
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Failed to backtest demand forecast' });
  }
});

router.get('/', authorize('report:view'), async (req, res) => {
  try {
    const forecastResults = await computeDemandForecast();
    res.json(forecastResults);
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Failed to calculate demand forecast' });
  }
});

module.exports = router;
module.exports.computeDemandForecast = computeDemandForecast;
module.exports.computeDemandForecastBacktest = computeDemandForecastBacktest;
