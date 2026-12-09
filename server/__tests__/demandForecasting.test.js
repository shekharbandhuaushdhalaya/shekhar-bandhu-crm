jest.mock('../models/Product');
jest.mock('../models/Invoice');

const Product = require('../models/Product');
const Invoice = require('../models/Invoice');
const { computeDemandForecast } = require('../routes/analytics/demandForecasting');

function queryResult(rows) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(rows)
  };
}

describe('demand forecasting', () => {
  beforeEach(() => jest.clearAllMocks());

  test('uses finalized non-cancelled sales and forecasts in boxes without an arbitrary growth uplift', async () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'Herbal A', sku: 'HA-1', stockLevel: 2 },
      { _id: 'product-2', name: 'Herbal B', sku: 'HB-1', stockLevel: 20 }
    ]));
    Invoice.find.mockReturnValue(queryResult([
      { date: new Date('2026-11-12T00:00:00.000Z'), items: [
        { productId: 'product-1', boxes: 4, qty: 400, packing: 100 },
        { productId: 'product-1', boxes: 0, qty: 300, packing: 100 },
        { productId: 'product-2', boxes: 6, qty: 600, packing: 100 }
      ] }
    ]));

    const result = await computeDemandForecast({ now });

    expect(Invoice.find).toHaveBeenCalledWith({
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
    expect(result[0].forecastCoverage).toBe('limited_history');
  });

  test('does not create demand from incomplete legacy invoice lines', async () => {
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'Herbal A', sku: 'HA-1', stockLevel: 0 }
    ]));
    Invoice.find.mockReturnValue(queryResult([
      { items: [
        { productId: 'product-1', boxes: 0, qty: 10, packing: 0 },
        { productId: 'product-1', boxes: -2, qty: 10, packing: 10 },
        { productId: null, boxes: 5, qty: 50, packing: 10 }
      ] }
    ]));

    const result = await computeDemandForecast({ now: new Date('2026-12-09T12:00:00.000Z') });

    expect(result[0]).toMatchObject({
      past3MonthsTotalSalesBoxes: 0,
      projectedNextMonthDemandBoxes: 0,
      reorderRecommended: false,
      recommendedReorderQtyBoxes: 0
    });
  });

  test('uses only the three completed calendar months and flags products without sales history', async () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    Product.find.mockReturnValue(queryResult([
      { _id: 'product-1', name: 'New Herbal Product', sku: 'NEW-1', stockLevel: 0 }
    ]));
    // The database applies the date predicate, so current-month and future
    // invoices are not returned to the forecast calculation.
    Invoice.find.mockReturnValue(queryResult([]));

    const result = await computeDemandForecast({ now });

    expect(Invoice.find).toHaveBeenCalledWith(expect.objectContaining({
      date: { $gte: new Date('2026-09-01T00:00:00.000Z'), $lt: new Date('2026-12-01T00:00:00.000Z') }
    }));
    expect(result[0]).toMatchObject({
      past3MonthsTotalSalesBoxes: 0,
      projectedNextMonthDemandBoxes: 0,
      monthsWithObservedSales: 0,
      forecastCoverage: 'no_sales_history',
      reorderRecommended: false
    });
  });

});
