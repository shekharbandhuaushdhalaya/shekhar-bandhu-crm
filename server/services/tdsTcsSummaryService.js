const Invoice = require('../models/Invoice');

// /finance/tds-tcs-summary read every invoice that ever carried TCS into Node to
// add it up by month and by customer. The response is two small tables, so the
// tables belong in the database: a $group per axis, both inside one $facet.

const MATCH = {
  type: 'sale',
  isFinalized: true,
  $or: [{ tcsApplicable: true }, { tcsAmount: { $gt: 0 } }],
};

function money(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
}

// `amount || nettTotal || 0` - zero is falsy, so a zero amount falls through.
function grossOf(invoice) {
  return invoice.amount || invoice.nettTotal || 0;
}

function monthKeyOf(date, now) {
  const d = date ? new Date(date) : now;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// The specification: what the route did before the aggregation.
function summariseTdsTcs(invoices = [], now = new Date()) {
  let totalTcsCollected = 0;
  const monthMap = {};
  const customerMap = {};

  for (const invoice of invoices) {
    const tcs = invoice.tcsAmount || 0;
    const salesAmount = grossOf(invoice);
    totalTcsCollected += tcs;

    const monthKey = monthKeyOf(invoice.date, now);
    if (!monthMap[monthKey]) {
      monthMap[monthKey] = { month: monthKey, totalTcs: 0, invoiceCount: 0, totalSalesAmount: 0 };
    }
    monthMap[monthKey].totalTcs += tcs;
    monthMap[monthKey].invoiceCount += 1;
    monthMap[monthKey].totalSalesAmount += salesAmount;

    const customerKey = invoice.customerId ? invoice.customerId.toString() : (invoice.customerName || 'Unknown Customer');
    if (!customerMap[customerKey]) {
      customerMap[customerKey] = {
        customerId: invoice.customerId || null,
        customerName: invoice.customerName || 'Unknown Customer',
        totalTcs: 0,
        invoiceCount: 0,
        totalSalesAmount: 0,
      };
    }
    customerMap[customerKey].totalTcs += tcs;
    customerMap[customerKey].invoiceCount += 1;
    customerMap[customerKey].totalSalesAmount += salesAmount;
  }

  return {
    totalTcsCollected,
    totalInvoicesWithTcs: invoices.length,
    byMonth: Object.values(monthMap).sort((a, b) => b.month.localeCompare(a.month)),
    byCustomer: Object.values(customerMap).sort((a, b) => b.totalTcs - a.totalTcs),
  };
}

// The month key was built from the process time zone, so the aggregation uses the
// same one; a UTC grouping would move invoices across a month boundary.
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function buildTdsTcsPipeline({ now, dateFilter = {} }) {
  const gross = {
    $cond: [
      { $or: [{ $eq: [{ $ifNull: ['$amount', null] }, null] }, { $eq: ['$amount', 0] }] },
      { $ifNull: ['$nettTotal', 0] },
      '$amount',
    ],
  };
  const tcs = { $ifNull: ['$tcsAmount', 0] };
  const customerKey = {
    $cond: [
      { $ifNull: ['$customerId', false] },
      { $toString: '$customerId' },
      { $ifNull: ['$customerName', 'Unknown Customer'] },
    ],
  };
  const customerName = { $ifNull: ['$customerName', 'Unknown Customer'] };

  return [
    { $match: { ...MATCH, ...dateFilter } },
    { $addFields: { gross, tcs } },
    {
      $facet: {
        totals: [{ $group: { _id: null, totalTcsCollected: { $sum: '$tcs' }, invoiceCount: { $sum: 1 } } }],
        byMonth: [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: { $ifNull: ['$date', now] }, timezone: timeZone() } },
              totalTcs: { $sum: '$tcs' },
              invoiceCount: { $sum: 1 },
              totalSalesAmount: { $sum: '$gross' },
            },
          },
          { $sort: { _id: -1 } },
        ],
        byCustomer: [
          {
            $group: {
              _id: customerKey,
              customerId: { $first: { $ifNull: ['$customerId', null] } },
              customerName: { $first: customerName },
              totalTcs: { $sum: '$tcs' },
              invoiceCount: { $sum: 1 },
              totalSalesAmount: { $sum: '$gross' },
            },
          },
          { $sort: { totalTcs: -1, _id: 1 } },
        ],
      },
    },
  ];
}

async function loadTdsTcsSummary({ now = new Date(), dateFilter = {} } = {}) {
  const [facet] = await Invoice.aggregate(buildTdsTcsPipeline({ now, dateFilter }));
  const totals = (facet.totals && facet.totals[0]) || { totalTcsCollected: 0, invoiceCount: 0 };
  return {
    totalTcsCollected: money(totals.totalTcsCollected),
    totalInvoicesWithTcs: totals.invoiceCount,
    byMonth: (facet.byMonth || []).map(row => ({
      month: row._id,
      totalTcs: money(row.totalTcs),
      invoiceCount: row.invoiceCount,
      totalSalesAmount: money(row.totalSalesAmount),
    })),
    byCustomer: (facet.byCustomer || []).map(row => ({
      customerId: row.customerId,
      customerName: row.customerName,
      totalTcs: money(row.totalTcs),
      invoiceCount: row.invoiceCount,
      totalSalesAmount: money(row.totalSalesAmount),
    })),
  };
}

module.exports = { summariseTdsTcs, loadTdsTcsSummary };
