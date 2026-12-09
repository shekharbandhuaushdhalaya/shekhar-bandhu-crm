/**
 * Versioned definitions for metrics exposed by the analytics workspace.
 * Keep these definitions aligned with the query implementation and do not
 * describe unavailable accounting measures as if they were calculated.
 */
const METRIC_DICTIONARY_VERSION = '1.0.0';

const METRIC_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: 'finalized_sales_invoice_amount',
    label: 'Finalized sales invoice amount',
    category: 'sales',
    source: ['Invoice.amount', 'Invoice.currency'],
    filters: ['type = sale', 'isFinalized = true', 'status not in (Cancelled, cancelled)'],
    calculation: 'Sum Invoice.amount; group by currency and never add different currencies together.',
    unit: 'invoice currency (separate total per currency)',
    dateField: 'Invoice.date',
    requiredPermission: 'report:view',
    drilldownPath: '/invoices/sale',
    limitations: [
      'Includes finalized invoice amount only; it is not profit or gross margin.',
      'Sales returns and credit notes are not netted from this measure.',
      'Foreign-currency values are not converted into INR.'
    ]
  }),
  Object.freeze({
    id: 'demand_forecast_boxes',
    label: 'Next-month demand forecast',
    category: 'inventory',
    source: ['Invoice.items.boxes', 'Invoice.items.qty', 'Invoice.items.packing', 'Product.stockLevel'],
    filters: [
      'Sale invoices only',
      'Finalized invoices only',
      'Cancelled invoices excluded',
      'Three most recently completed UTC calendar months'
    ],
    calculation: 'For each product, sum positive item.boxes (or qty / packing for legacy lines with positive packing), divide by three, then round up to whole boxes.',
    unit: 'boxes',
    dateField: 'Invoice.date',
    requiredPermission: 'report:view',
    drilldownPath: '/reports',
    limitations: [
      'Current partial month is excluded.',
      'No-sales and sparse-history coverage is returned separately; a zero forecast is not evidence of guaranteed zero future demand.',
      'Product.stockLevel is compared as boxes; physical stock-ledger unit validation remains a staging gate.',
      'Recommendation is advisory and does not create a purchase order or stock reservation.'
    ]
  })
]);

module.exports = { METRIC_DICTIONARY_VERSION, METRIC_DEFINITIONS };
