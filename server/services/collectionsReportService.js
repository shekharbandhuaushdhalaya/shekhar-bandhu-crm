const Invoice = require('../models/Invoice');

// /sales-intelligence/collections used to read every open sale invoice into Node
// to add up four buckets and hand back the whole list. The buckets are a $group
// and the list is a page; the rows only need to arrive one page at a time.
//
// The bucket rule is carried over exactly as it was: `days === 0` is due today,
// then `days <= 30`, `days <= 60`, everything else. That means an invoice that is
// not yet due (negative days) is counted in days1to30. Preserved on purpose - it
// is a number on a screen, and changing it is the owner's call, not a refactor.

const BUCKETS = ['dueToday', 'days1to30', 'days31to60', 'days60plus'];

function money(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
}

// `amount || nettTotal || 0` - zero is falsy, so a zero amount falls through.
function grossOf(invoice) {
  return invoice.amount || invoice.nettTotal || 0;
}

function ageOf(invoice, now) {
  const due = new Date(invoice.dueDate || invoice.date || now);
  return Math.floor((now - due) / 86400000);
}

function bucketOf(days) {
  if (Math.abs(days) <= 0) return 'dueToday';
  if (days <= 30) return 'days1to30';
  if (days <= 60) return 'days31to60';
  return 'days60plus';
}

// The specification: what the route did before the aggregation, kept so the two
// can be compared over the same documents.
function summariseCollections(invoices = [], now = new Date()) {
  const buckets = Object.fromEntries(BUCKETS.map(key => [key, 0]));
  const rows = invoices.map(invoice => {
    const balance = money(Number(grossOf(invoice)) - Number(invoice.amountPaid || 0));
    const days = ageOf(invoice, now);
    buckets[bucketOf(days)] += balance;
    return { ...invoice, balance, daysOverdue: Math.max(0, days) };
  });
  return {
    buckets: Object.fromEntries(BUCKETS.map(key => [key, money(buckets[key])])),
    rows,
  };
}

const MATCH = { type: 'sale', isFinalized: true, status: { $nin: ['paid', 'cancelled', 'draft'] } };

function buildCollectionsPipeline({ now, skip, limit }) {
  return [
    { $match: MATCH },
    {
      $addFields: {
        gross: {
          $cond: [
            { $or: [{ $eq: [{ $ifNull: ['$amount', null] }, null] }, { $eq: ['$amount', 0] }] },
            { $ifNull: ['$nettTotal', 0] },
            '$amount',
          ],
        },
      },
    },
    {
      $addFields: {
        balance: { $round: [{ $subtract: [{ $ifNull: ['$gross', 0] }, { $ifNull: ['$amountPaid', 0] }] }, 2] },
        days: {
          $floor: {
            $divide: [
              { $subtract: [now, { $ifNull: ['$dueDate', { $ifNull: ['$date', now] }] }] },
              86400000,
            ],
          },
        },
      },
    },
    {
      $addFields: {
        daysOverdue: { $max: [0, '$days'] },
        bucketKey: {
          $switch: {
            branches: [
              { case: { $eq: ['$days', 0] }, then: 'dueToday' },
              { case: { $lte: ['$days', 30] }, then: 'days1to30' },
              { case: { $lte: ['$days', 60] }, then: 'days31to60' },
            ],
            default: 'days60plus',
          },
        },
      },
    },
    {
      $facet: {
        buckets: [{ $group: { _id: '$bucketKey', amount: { $sum: '$balance' } } }],
        total: [{ $count: 'rows' }],
        rows: [
          { $unset: ['days', 'bucketKey', 'gross'] },
          // _id breaks ties so a row cannot appear on two pages or on none.
          { $sort: { dueDate: 1, date: 1, _id: 1 } },
          { $skip: skip },
          { $limit: limit },
        ],
      },
    },
  ];
}

async function loadCollectionsReport({ now = new Date(), skip = 0, limit = 50 } = {}) {
  const [facet] = await Invoice.aggregate(buildCollectionsPipeline({ now, skip, limit }));
  const buckets = Object.fromEntries(BUCKETS.map(key => [key, 0]));
  for (const row of facet.buckets || []) {
    if (BUCKETS.includes(row._id)) buckets[row._id] = money(row.amount);
  }
  const total = (facet.total && facet.total[0] && facet.total[0].rows) || 0;
  return {
    buckets,
    rows: facet.rows || [],
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

module.exports = { summariseCollections, loadCollectionsReport, BUCKETS };
