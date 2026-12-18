const Order = require('../models/Order');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');

// The sales dashboard and its analytics read every order, invoice and payment in
// the period and folded them into maps in Node. Every fold is a group, so the
// database does it.

const num = field => ({ $convert: { input: { $ifNull: [field, 0] }, to: 'double', onError: 0, onNull: 0 } });
const text = field => ({ $ifNull: [field, ''] });
const nonEmpty = field => ({ $gt: [{ $strLenCP: text(field) }, 0] });

// An order is credited to the first of these that is set, else "Direct".
const SOURCE_KEY = {
  $cond: [
    nonEmpty('$sourcePersonName'), '$sourcePersonName',
    {
      $cond: [
        nonEmpty('$mrName'), '$mrName',
        { $cond: [nonEmpty('$sourceType'), '$sourceType', 'Direct'] },
      ],
    },
  ],
};

async function loadDashboardSummary({ start, end }) {
  const [bySource, invoiceTotals, paymentTotals] = await Promise.all([
    Order.aggregate([
      { $match: { createdAt: { $gte: start, $lte: end } } },
      { $group: { _id: SOURCE_KEY, amount: { $sum: num('$totalAmount') }, orders: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      { $match: { type: 'sale', date: { $gte: start, $lte: end }, isFinalized: true } },
      { $group: { _id: null, amount: { $sum: num('$amount') }, invoices: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { type: 'receive', date: { $gte: start, $lte: end } } },
      { $group: { _id: null, amount: { $sum: num('$amount') } } },
    ]),
  ]);

  return {
    sourceAmounts: bySource.reduce((map, row) => {
      map[row._id] = row.amount;
      return map;
    }, {}),
    orderCount: bySource.reduce((sum, row) => sum + row.orders, 0),
    sales: invoiceTotals[0]?.amount || 0,
    invoiceCount: invoiceTotals[0]?.invoices || 0,
    collections: paymentTotals[0]?.amount || 0,
  };
}

// The spec for the by-customer table, kept next to the aggregation that must
// agree with it.
function summariseCustomers(invoices = []) {
  const byCustomer = {};
  for (const invoice of invoices) {
    const key = invoice.customerName || 'Unknown';
    if (!byCustomer[key]) byCustomer[key] = { customer: key, revenue: 0, invoices: 0 };
    byCustomer[key].revenue += Number(invoice.amount || 0);
    byCustomer[key].invoices += 1;
  }
  return Object.values(byCustomer);
}

function summariseProducts(invoices = []) {
  const byProduct = {};
  for (const invoice of invoices) {
    for (const item of invoice.items || []) {
      const key = item.name || String(item.productId || 'Unknown');
      if (!byProduct[key]) byProduct[key] = { product: key, revenue: 0, qty: 0, freeQty: 0 };
      byProduct[key].revenue += Number(item.rate || 0) * Number(item.qty || item.boxes || 0);
      byProduct[key].qty += Number(item.qty || item.boxes || 0);
      byProduct[key].freeQty += Number(item.freeQty || 0);
    }
  }
  return Object.values(byProduct);
}

// Units fall back to boxes, and a stored zero is a fallback too - the JS read
// `qty || boxes`, so a zeroed qty must not win over a real box count.
const ITEM_QTY = {
  $cond: [{ $ne: [num('$items.qty'), 0] }, num('$items.qty'), num('$items.boxes')],
};

async function loadSalesAnalytics({ from, to }) {
  const [customers, products] = await Promise.all([
    Invoice.aggregate([
      { $match: { type: 'sale', isFinalized: true, date: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: { $cond: [nonEmpty('$customerName'), '$customerName', 'Unknown'] },
          revenue: { $sum: num('$amount') },
          invoices: { $sum: 1 },
        },
      },
    ]),
    Invoice.aggregate([
      { $match: { type: 'sale', isFinalized: true, date: { $gte: from, $lte: to } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: {
            $cond: [
              nonEmpty('$items.name'),
              '$items.name',
              { $cond: [{ $ne: [{ $ifNull: ['$items.productId', null] }, null] }, { $toString: '$items.productId' }, 'Unknown'] },
            ],
          },
          revenue: {
            $sum: {
              $multiply: [
                num('$items.rate'),
                ITEM_QTY,
              ],
            },
          },
          qty: { $sum: ITEM_QTY },
          freeQty: { $sum: num('$items.freeQty') },
        },
      },
    ]),
  ]);

  return {
    customers: customers
      .map(row => ({ customer: row._id, revenue: row.revenue, invoices: row.invoices }))
      .sort((a, b) => b.revenue - a.revenue),
    products: products
      .map(row => ({ product: row._id, revenue: row.revenue, qty: row.qty, freeQty: row.freeQty }))
      .sort((a, b) => b.revenue - a.revenue),
  };
}

// Commission report: invoice value per agent. The key is the agent id when the
// invoice carries one, otherwise the typed name - the same fallback the report
// used when it built the map by hand.
const AGENT_KEY = {
  $cond: [
    { $ne: [{ $ifNull: ['$agentId', null] }, null] },
    { $toString: '$agentId' },
    { $concat: ['name:', { $toLower: { $trim: { input: text('$agentName') } } }] },
  ],
};

function summariseAgentSales(invoices = []) {
  const agents = new Map();
  for (const invoice of invoices) {
    const agentId = invoice.agentId ? String(invoice.agentId) : null;
    const agentName = String(invoice.agentName || '').trim() || 'Unassigned';
    const key = agentId || `name:${agentName.toLocaleLowerCase('en-IN')}`;
    if (!agents.has(key)) {
      agents.set(key, { agentId, agentName, totalSales: 0, grossInvoicedSales: 0, invoiceCount: 0 });
    }
    const row = agents.get(key);
    const amount = Number(invoice.amount || 0);
    if (Number.isFinite(amount) && amount >= 0) {
      row.totalSales += amount;
      row.grossInvoicedSales += amount;
    }
    row.invoiceCount += 1;
  }
  return Array.from(agents.values()).sort((a, b) => b.grossInvoicedSales - a.grossInvoicedSales);
}

async function loadAgentInvoiceTotals(match) {
  const rows = await Invoice.aggregate([
    { $match: match },
    {
      $group: {
        _id: AGENT_KEY,
        agentId: { $first: { $ifNull: ['$agentId', null] } },
        agentName: { $first: '$agentName' },
        totalSales: { $sum: { $cond: [{ $gte: [num('$amount'), 0] }, num('$amount'), 0] } },
        invoiceCount: { $sum: 1 },
      },
    },
  ]);
  return rows
    .map(row => ({
      agentId: row.agentId ? String(row.agentId) : null,
      agentName: String(row.agentName || '').trim() || 'Unassigned',
      totalSales: row.totalSales,
      grossInvoicedSales: row.totalSales,
      invoiceCount: row.invoiceCount,
      commission: null,
      commissionStatus: 'policy_not_configured',
    }))
    .sort((a, b) => b.grossInvoicedSales - a.grossInvoicedSales);
}

module.exports = {
  loadDashboardSummary,
  loadSalesAnalytics,
  loadAgentInvoiceTotals,
  summariseCustomers,
  summariseProducts,
  summariseAgentSales,
};
