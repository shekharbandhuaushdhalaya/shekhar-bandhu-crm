const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: permission => (req, res, next) => {
    req.requiredPermission = permission;
    next();
  }
}));

const analyticsRoutes = require('../routes/analytics/analytics');
const { METRIC_DICTIONARY_VERSION, METRIC_DEFINITIONS } = require('../services/metricDictionary');

describe('governed analytics metric dictionary', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use('/api/analytics', analyticsRoutes);
  });

  test('exposes versioned definitions only behind analytics query authorization', async () => {
    const response = await request(app).get('/api/analytics/metric-definitions');

    expect(response.status).toBe(200);
    expect(response.body.version).toBe(METRIC_DICTIONARY_VERSION);
    expect(response.body.metrics.map(metric => metric.id)).toEqual([
      'finalized_sales_invoice_amount',
      'demand_forecast_boxes'
    ]);
    expect(response.body.metrics.every(metric =>
      metric.source.length > 0 &&
      metric.filters.length > 0 &&
      metric.calculation &&
      metric.unit &&
      metric.requiredPermission &&
      Array.isArray(metric.limitations)
    )).toBe(true);
    expect(METRIC_DEFINITIONS.find(metric => metric.id === 'finalized_sales_invoice_amount').limitations)
      .toContain('Foreign-currency values are not converted into INR.');
    expect(METRIC_DEFINITIONS.find(metric => metric.id === 'demand_forecast_boxes').limitations)
      .toContain('Recommendation is advisory and does not create a purchase order or stock reservation.');
  });
});
