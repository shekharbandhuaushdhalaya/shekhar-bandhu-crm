jest.mock('../models/Product');
jest.mock('../models/Invoice');

const Product = require('../models/Product');
const Invoice = require('../models/Invoice');
const { computeDemandForecast, computeDemandForecastBacktest } = require('../routes/analytics/demandForecasting');

function queryResult(rows) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(rows)
  };
}

const grouped = rows => rows.map(([productId, month, boxes]) => ({ _id: { productId, month }, boxes }));
const matchOf = call => call[0][0].$match;

describe('demand forecasting', () => {
  beforeEach(() => jest.clearAllMocks());

  test('starts product and invoice reads concurrently for forecast and backtest', async () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    let resolveProducts;
    Product.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn(() => new Promise(resolve => { resolveProducts = resolve; }))
    });
    Invoice.aggregate.mockResolvedValue([]);

    const forecastPromise = computeDemandForecast({ now });
    expect(Invoice.aggregate).toHaveBeenCalledTimes(1);
    resolveProducts([]);
    await forecastPromise;

    jest.clearAllMocks();
    Product.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn(() => new Promise(resolve => { resolveProducts = resolve; }))
    });
    Invoice.aggregate.mockResolvedValue([]);

    const backtestPromise = computeDemandForecastBacktest({ now });
    expect(Invoice.aggregate).toHaveBeenCalledTimes(1);
    resolveProducts([]);
    await backtestPromise;
  });

  test('forecasts in boxes without an arbitrary growth uplift', async () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'Herbal A', sku: 'HA-1', stockLevel: 2 },
      { _id: 'product-2', name: 'Herbal B', sku: 'HB-1', stockLevel: 20 }
    ]));
    Invoice.aggregate.mockResolvedValue(grouped([
      ['product-1', '2026-11', 7],
      ['product-2', '2026-11', 6]
    ]));

    const result = await computeDemandForecast({ now });

    expect(matchOf(Invoice.aggregate.mock.calls[0])).toEqual({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['Cancelled', 'cancelled'] },
      date: { $gte: new Date('2026-09-01T00:00:00.000Z'), $lt: new Date('2026-12-01T00:00:00.000Z') }
    });
    expect(result[0]).toMatchObject({
      unit: 'boxes',
      forecastMethod: 'three_completed_utc_calendar_month_moving_average',
      forecastWindowStart: new Date('2026-09-01T00:00:00.000Z'),
      forecastWindowEndExclusive: new Date('2026-12-01T00:00:00.000Z'),
      monthsWithObservedSales: 1,
      forecastCoverage: 'limited_history',
      currentStockBoxes: 2,
      past3MonthsTotalSalesBoxes: 7,
      monthlyMovingAverageDemandBoxes: 2.3,
      projectedNextMonthDemandBoxes: 3,
      reorderRecommended: true,
      recommendedReorderQtyBoxes: 1
    });
    expect(result[1]).toMatchObject({
      past3MonthsTotalSalesBoxes: 6,
      projectedNextMonthDemandBoxes: 2,
      reorderRecommended: false,
      recommendedReorderQtyBoxes: 0
    });
    expect(result[0]).not.toHaveProperty('projectedNextMonthDemandUnits');
  });

  test('counts a month once even when a product sells in it twice', async () => {
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'Herbal A', sku: 'HA-1', stockLevel: 0 }
    ]));
    Invoice.aggregate.mockResolvedValue(grouped([
      ['product-1', '2026-09', 10],
      ['product-1', '2026-10', 10],
      ['product-1', '2026-11', 10]
    ]));

    const result = await computeDemandForecast({ now: new Date('2026-12-09T12:00:00.000Z') });

    expect(result[0]).toMatchObject({
      monthsWithObservedSales: 3,
      forecastCoverage: 'three_month_history',
      past3MonthsTotalSalesBoxes: 30,
      monthlyMovingAverageDemandBoxes: 10,
      projectedNextMonthDemandBoxes: 10
    });
  });

  test('uses only the three completed calendar months and flags products without sales history', async () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'New Herbal Product', sku: 'NEW-1', stockLevel: 0 }
    ]));
    // The database applies the date predicate, so current-month and future
    // invoices are not returned to the forecast calculation.
    Invoice.aggregate.mockResolvedValue([]);

    const result = await computeDemandForecast({ now });

    expect(matchOf(Invoice.aggregate.mock.calls[0]).date).toEqual({
      $gte: new Date('2026-09-01T00:00:00.000Z'),
      $lt: new Date('2026-12-01T00:00:00.000Z')
    });
    expect(result[0]).toMatchObject({
      past3MonthsTotalSalesBoxes: 0,
      projectedNextMonthDemandBoxes: 0,
      monthsWithObservedSales: 0,
      forecastCoverage: 'no_sales_history',
      reorderRecommended: false
    });
  });

  test('backtests three held-out completed months without look-ahead leakage', async () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'Herbal A', sku: 'HA-1' }
    ]));
    Invoice.aggregate.mockResolvedValue(grouped([
      ['product-1', '2026-06', 30],
      ['product-1', '2026-07', 60],
      ['product-1', '2026-08', 90],
      ['product-1', '2026-09', 50],
      ['product-1', '2026-10', 70],
      ['product-1', '2026-11', 80]
    ]));

    const result = await computeDemandForecastBacktest({ now });

    expect(matchOf(Invoice.aggregate.mock.calls[0])).toEqual({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['Cancelled', 'cancelled'] },
      date: { $gte: new Date('2026-06-01T00:00:00.000Z'), $lt: new Date('2026-12-01T00:00:00.000Z') }
    });
    expect(result).toMatchObject({
      method: 'three_completed_month_moving_average',
      unit: 'boxes',
      evaluationMonths: ['2026-09', '2026-10', '2026-11'],
      metrics: {
        evaluatedProductMonths: 3,
        zeroActualProductMonths: 0,
        actualBoxes: 200,
        absoluteErrorBoxes: 23,
        maeBoxes: 7.67,
        wapePercent: 11.5
      }
    });
    expect(result.results.map(row => [row.month, row.forecastBoxes, row.actualBoxes])).toEqual([
      ['2026-09', 60, 50],
      ['2026-10', 67, 70],
      ['2026-11', 70, 80]
    ]);
  });

  test('backtest reports undefined percentage metrics when actual demand is zero', async () => {
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'New Product', sku: 'NEW-1' }
    ]));
    Invoice.aggregate.mockResolvedValue(grouped([['product-1', '2026-06', 30]]));

    const result = await computeDemandForecastBacktest({ now: new Date('2026-12-09T12:00:00.000Z') });

    expect(result.metrics.evaluatedProductMonths).toBe(1);
    expect(result.metrics.zeroActualProductMonths).toBe(1);
    expect(result.metrics.wapePercent).toBeNull();
    expect(result.metrics.mapePercent).toBeNull();
    expect(result.results[0].percentageError).toBeNull();
  });
});
