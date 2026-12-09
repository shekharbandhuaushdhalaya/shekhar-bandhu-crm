/**
 * Versioned definitions for metrics exposed by the analytics workspace.
 * Keep these definitions aligned with the query implementation and do not
 * describe unavailable accounting measures as if they were calculated.
 */
const METRIC_DICTIONARY_VERSION = '1.1.0';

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
  }),
  Object.freeze({
    id: 'inr_sales_month_to_date_change_pct',
    label: 'INR finalized sales amount change',
    category: 'sales',
    source: ['Invoice.amount', 'Invoice.currency', 'Invoice.date'],
    filters: ['type = sale', 'isFinalized = true', 'status not in (Cancelled, cancelled)', 'currency = INR'],
    calculation: 'Compare current UTC month-to-date finalized invoice amount with the same elapsed calendar days of the previous UTC month; percentage change is (current - previous) / previous × 100.',
    unit: 'percent; supporting amounts are INR',
    dateField: 'Invoice.date',
    requiredPermission: 'report:view or invoice:view',
    drilldownPath: '/invoices/sale',
    limitations: [
      'This is invoice amount, not profit or gross margin.',
      'Returns and credit notes are not netted from the comparison.',
      'Other currencies are returned as separate totals and never included in the INR percentage.'
    ]
  }),
  Object.freeze({
    id: 'low_stock_product_count',
    label: 'Products at or below minimum reorder level',
    category: 'inventory',
    source: ['Product.stockLevel', 'Product.minReorder'],
    filters: ['Product stockLevel <= Product minReorder; missing minReorder defaults to 5'],
    calculation: 'Count products whose stored stockLevel is less than or equal to the configured minReorder threshold.',
    unit: 'products',
    dateField: 'current snapshot',
    requiredPermission: 'inventory:view or product:view or report:view',
    drilldownPath: '/inventories',
    limitations: [
      'This is a count, not a stock valuation or quantity sum.',
      'Product schema does not define a common stock unit; compare with physical stock ledger semantics before automated replenishment.'
    ]
  }),
  Object.freeze({
    id: 'manufacturing_yield_anomaly_count',
    label: 'Completed batches below product yield baseline',
    category: 'manufacturing',
    source: ['BatchProduction.actualYieldQty', 'BatchProduction.plannedQty', 'BatchProduction.productId'],
    filters: ['status = completed', 'createdAt within trailing 90 days', 'comparison batches must share productId'],
    calculation: 'For each batch, compare actualYieldQty / plannedQty with the weighted yield of the other completed batches for the same product in the same 90-day window; flag a drop greater than 15 percentage points.',
    unit: 'batches; yield comparison in percentage points',
    dateField: 'BatchProduction.createdAt',
    requiredPermission: 'manufacturing:view or report:view',
    drilldownPath: '/manufacturing',
    limitations: [
      'A batch is not flagged when no other valid planned-quantity baseline exists.',
      'This is an operational signal, not a batch release or quality disposition.'
    ]
  }),
  Object.freeze({
    id: 'customer_order_frequency_drop_count',
    label: 'Customers with material order-frequency decline',
    category: 'sales',
    source: ['Order.customerId', 'Order.createdAt', 'Order.status'],
    filters: ['exclude cancelled orders', 'compare current UTC month-to-date with the previous three completed UTC calendar months'],
    calculation: 'Count customers with an average of at least 1.5 orders per prior month whose current month-to-date order count is less than 50% of that prior monthly average; group by customerId where available.',
    unit: 'customers',
    dateField: 'Order.createdAt',
    requiredPermission: 'customer:view or report:view',
    drilldownPath: '/orders',
    limitations: [
      'This is an activity signal, not a churn prediction.',
      'Legacy orders without customerId use normalized email, phone or name as a fallback identity.'
    ]
  }),,
  Object.freeze({
    id: 'demand_forecast_backtest_error',
    label: 'Demand forecast backtest error',
    category: 'inventory',
    source: ['Invoice.items.boxes', 'Invoice.items.qty', 'Invoice.items.packing', 'Invoice.date'],
    filters: ['Sale invoices only', 'Finalized invoices only', 'Cancelled invoices excluded', 'Three rolling held-out completed UTC months; each forecast uses only its prior three completed months'],
    calculation: 'MAE is mean absolute error in boxes; WAPE is total absolute error divided by total actual boxes; MAPE is mean absolute percentage error for product-months with positive actual demand. Zero-actual months are excluded from MAPE and counted separately.',
    unit: 'boxes (MAE); percent (WAPE and MAPE)',
    dateField: 'Invoice.date',
    requiredPermission: 'report:view',
    drilldownPath: '/reports',
    limitations: [
      'This is a rolling-origin historical evaluation, not a guarantee of future accuracy.',
      'MAPE is undefined when actual demand is zero; WAPE is undefined when aggregate actual demand is zero.',
      'Only product-months with historical demand or an actual sale are evaluated.',
      'Forecasts are measured in boxes and do not independently validate physical stock unit semantics.'
    ]
  })
]);

module.exports = { METRIC_DICTIONARY_VERSION, METRIC_DEFINITIONS };
