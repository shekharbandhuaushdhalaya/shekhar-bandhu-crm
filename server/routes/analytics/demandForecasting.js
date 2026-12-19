const express = require('express');
const Product = require('../../models/Product');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');
const { loadProductMonthSales } = require('../../services/demandForecastService');

const router = express.Router();

async function computeDemandForecast({ now = new Date() } = {}) {
  // Product catalogue and invoice history are independent read sets.
  // Start both before awaiting either so forecast latency is bounded by the
  // slower query rather than the sum of the two query durations.
  // Use the three most recently completed UTC calendar months. Excluding the
  // current partial month prevents a moving average from understating demand.
  const windowEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const windowStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
  const [products, salesRows] = await Promise.all([
    Product.find({})
      .select('name sku stockLevel minReorder')
      .lean(),
    loadProductMonthSales({ from: windowStart, to: windowEnd })
  ]);

  const productSalesBoxes = new Map();
  const productObservedSalesMonths = new Map();
  for (const row of salesRows) {
    productSalesBoxes.set(row.productId, (productSalesBoxes.get(row.productId) || 0) + row.boxes);
    if (!productObservedSalesMonths.has(row.productId)) productObservedSalesMonths.set(row.productId, new Set());
    productObservedSalesMonths.get(row.productId).add(row.month);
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
  const [products, salesRows] = await Promise.all([
    Product.find({}).select('name sku').lean(),
    loadProductMonthSales({ from: historyStart, to: currentMonthStart })
  ]);

  const monthlySales = new Map();
  for (const row of salesRows) monthlySales.set(`${row.productId}:${row.month}`, row.boxes);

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
