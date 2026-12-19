const Invoice = require('../models/Invoice');

// The ageing report used to read every open invoice into Node to add up five
// brackets and sort the parties. The brackets are a $group, the sort is a $sort,
// and the page is a $skip/$limit - none of it needs the rows here.
//
// Two aggregations, not one: the second fetches invoice detail only for the
// parties on the requested page, so the result document cannot grow past the
// 16 MB limit however many invoices the firm has open.

const BUCKETS = ['notDue', 'b0_30', 'b31_60', 'b61_90', 'b90_plus'];
const BUCKET_LABELS = { notDue: 'Not due', b0_30: '0-30', b31_60: '31-60', b61_90: '61-90', b90_plus: '90+' };
const SORTABLE = ['totalOutstanding', ...BUCKETS];

// The JS report truncates to local midnight, so the database has to truncate to
// the same zone or a report run just after midnight would disagree with itself.
function serverTimeZone() {
  return process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

// The specification treats an empty string as missing (`a || b`), which $ifNull
// does not, so the fallback chain is built explicitly.
function firstNonEmpty(fields, fallback) {
  return fields.reduceRight((rest, field) => ({
    $cond: [{ $eq: [{ $ifNull: [field, ''] }, ''] }, rest, field],
  }), fallback);
}

function partyExpressions(partyType) {
  const idField = partyType === 'Vendor' ? '$vendorId' : '$customerId';
  const nameExpr = partyType === 'Vendor'
    ? firstNonEmpty(['$partyName', '$vendorName', '$supplierName'], 'Vendor')
    : firstNonEmpty(['$customerName'], 'Walk-in Customer');
  const keyExpr = {
    $cond: [
      { $ne: [{ $ifNull: [idField, null] }, null] },
      { $toString: idField },
      { $concat: ['name:', { $toLower: { $trim: { input: nameExpr } } }] },
    ],
  };
  return { idField, nameExpr, keyExpr };
}

function agingStages({ partyType, now, includeCash, dateFilter, type }) {
  const timezone = serverTimeZone();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const { idField, nameExpr, keyExpr } = partyExpressions(partyType);

  const match = {
    type: type || (partyType === 'Vendor' ? 'purchase' : 'sale'),
    isFinalized: true,
    status: { $nin: ['paid', 'cancelled', 'Cancelled'] },
    ...(includeCash ? {} : { mode: { $ne: 'cash' } }),
    ...dateFilter,
  };

  return [
    { $match: match },
    {
      $addFields: {
        gross: partyType === 'Vendor' ? { $ifNull: ['$nettTotal', '$amount'] } : '$amount',
        partyKey: keyExpr,
        partyId: { $ifNull: [idField, null] },
        partyName: nameExpr,
      },
    },
    {
      $addFields: {
        total: { $round: [{ $ifNull: ['$gross', 0] }, 2] },
        paid: { $round: [{ $ifNull: ['$amountPaid', 0] }, 2] },
      },
    },
    { $addFields: { outstanding: { $round: [{ $max: [0, { $subtract: ['$total', '$paid'] }] }, 2] } } },
    { $match: { total: { $gte: 0 }, paid: { $gte: 0 }, outstanding: { $gt: 0 } } },
    {
      $addFields: {
        invoiceDay: { $dateTrunc: { date: { $ifNull: ['$date', '$createdAt'] }, unit: 'day', timezone } },
        dueDay: {
          $dateTrunc: {
            date: { $ifNull: ['$dueDate', { $ifNull: ['$date', '$createdAt'] }] },
            unit: 'day',
            timezone,
          },
        },
        todayDay: { $dateTrunc: { date: today, unit: 'day', timezone } },
      },
    },
    {
      $addFields: {
        daysOld: { $max: [0, { $dateDiff: { startDate: '$invoiceDay', endDate: '$todayDay', unit: 'day' } }] },
        daysOverdue: { $max: [0, { $dateDiff: { startDate: '$dueDay', endDate: '$todayDay', unit: 'day' } }] },
      },
    },
    {
      $addFields: {
        bucketKey: {
          $switch: {
            branches: [
              { case: { $gte: ['$dueDay', '$todayDay'] }, then: 'notDue' },
              { case: { $lte: ['$daysOverdue', 30] }, then: 'b0_30' },
              { case: { $lte: ['$daysOverdue', 60] }, then: 'b31_60' },
              { case: { $lte: ['$daysOverdue', 90] }, then: 'b61_90' },
            ],
            default: 'b90_plus',
          },
        },
      },
    },
  ];
}

const bucketSum = key => ({ $sum: { $cond: [{ $eq: ['$bucketKey', key] }, '$outstanding', 0] } });

function buildInvoiceAgingPipeline({
  partyType = 'Customer', now = new Date(), includeCash = true, dateFilter = {},
  bucket = null, sort = 'totalOutstanding', skip = 0, limit = 50, type = null,
} = {}) {
  const sortKey = SORTABLE.includes(sort) ? sort : 'totalOutstanding';
  const stages = agingStages({ partyType, now, includeCash, dateFilter, type });

  return [
    ...stages,
    {
      $facet: {
        // The summary always covers every invoice, so drilling into one bracket
        // narrows the list without moving the totals the operator is reading.
        summary: [{ $group: { _id: '$bucketKey', amount: { $sum: '$outstanding' } } }],
        total: [
          ...(bucket ? [{ $match: { bucketKey: bucket } }] : []),
          { $group: { _id: '$partyKey' } },
          { $count: 'parties' },
        ],
        parties: [
          ...(bucket ? [{ $match: { bucketKey: bucket } }] : []),
          { $sort: { date: -1 } },
          {
            $group: {
              _id: '$partyKey',
              partyId: { $first: '$partyId' },
              partyName: { $first: '$partyName' },
              totalOutstanding: { $sum: '$outstanding' },
              ...Object.fromEntries(BUCKETS.map(key => [key, bucketSum(key)])),
            },
          },
          { $addFields: Object.fromEntries([['totalOutstanding', { $round: ['$totalOutstanding', 2] }], ...BUCKETS.map(key => [key, { $round: [`$${key}`, 2] }])]) },
          { $sort: { [sortKey]: -1, totalOutstanding: -1, _id: 1 } },
          { $skip: skip },
          { $limit: limit },
        ],
      },
    },
  ];
}

function buildInvoiceDetailPipeline({ partyType, now, includeCash, dateFilter, bucket, keys, type = null }) {
  return [
    ...agingStages({ partyType, now, includeCash, dateFilter, type }),
    ...(bucket ? [{ $match: { bucketKey: bucket } }] : []),
    { $match: { partyKey: { $in: keys } } },
    { $sort: { date: -1 } },
    {
      $group: {
        _id: '$partyKey',
        invoices: {
          $push: {
            _id: '$_id',
            invoiceNo: '$invoiceNo',
            date: '$date',
            dueDate: { $ifNull: ['$dueDate', '$date'] },
            amount: '$total',
            amountPaid: '$paid',
            balanceDue: '$outstanding',
            daysOld: '$daysOld',
            daysOverdue: '$daysOverdue',
            bracket: { $switch: { branches: BUCKETS.map(key => ({ case: { $eq: ['$bucketKey', key] }, then: BUCKET_LABELS[key] })), default: BUCKET_LABELS.b90_plus } },
          },
        },
      },
    },
  ];
}

async function runInvoiceAgingReport(options = {}) {
  const {
    partyType = 'Customer', now = new Date(), includeCash = true, dateFilter = {},
    bucket = null, sort = 'totalOutstanding', page = null, limit = 50, type = null,
  } = options;

  const safeLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
  const safePage = page == null ? null : Math.max(1, Number.isInteger(page) ? page : 1);
  const skip = safePage == null ? 0 : (safePage - 1) * safeLimit;

  const [facet] = await Invoice.aggregate(buildInvoiceAgingPipeline({
    partyType, now, includeCash, dateFilter, bucket, sort, skip, limit: safeLimit, type,
  }));

  const summary = Object.fromEntries([...BUCKETS.map(key => [key, 0]), ['totalOutstanding', 0]]);
  for (const row of facet.summary || []) {
    if (!BUCKETS.includes(row._id)) continue;
    summary[row._id] = Math.round(Number(row.amount || 0) * 100) / 100;
    summary.totalOutstanding = Math.round((summary.totalOutstanding + summary[row._id]) * 100) / 100;
  }

  const parties = facet.parties || [];
  const keys = parties.map(party => party._id);
  const details = keys.length
    ? await Invoice.aggregate(buildInvoiceDetailPipeline({ partyType, now, includeCash, dateFilter, bucket, keys, type }))
    : [];
  const invoicesByKey = new Map(details.map(row => [row._id, row.invoices || []]));

  const rows = parties.map(party => ({
    partyId: party.partyId || null,
    [partyType === 'Vendor' ? 'vendorName' : 'customerName']: party.partyName,
    totalOutstanding: party.totalOutstanding,
    ...Object.fromEntries(BUCKETS.map(key => [key, party[key]])),
    invoices: invoicesByKey.get(party._id) || [],
  }));

  const result = {
    summary,
    [partyType === 'Vendor' ? 'vendors' : 'customers']: rows,
  };
  const totalParties = (facet.total && facet.total[0] && facet.total[0].parties) || 0;
  Object.assign(result, {
    total: totalParties,
    page: safePage ?? 1,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(totalParties / safeLimit)),
  });
  if (bucket) result.bucket = bucket;
  return result;
}

module.exports = { runInvoiceAgingReport, buildInvoiceAgingPipeline, BUCKETS, SORTABLE };
