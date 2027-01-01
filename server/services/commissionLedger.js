const CommissionRule = require('../models/CommissionRule');
const Order = require('../models/Order');

const ORDER_MATCH = (from, to) => ({
  createdAt: { $gte: from, $lte: to },
  status: { $nin: ['draft', 'cancelled'] },
  sourcePersonId: { $ne: null },
});

const RULE_MATCH = (from, to) => ({
  active: true,
  validFrom: { $lte: to },
  $or: [{ validUntil: null }, { validUntil: { $gte: from } }],
});

const num = value => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
};

/**
 * The rate for one rule, as an aggregation expression over `$totalAmount`.
 *
 * A rule pays `percent` unless the order's amount falls in one of its slabs, and the
 * first slab that holds it wins — the same order-of-array lookup the JS mapper does.
 */
function rateExpression(rule) {
  const base = num(rule.percent);
  const slabs = Array.isArray(rule.slabs) ? rule.slabs : [];
  if (!slabs.length) return base;
  const branches = slabs.map(slab => {
    const conditions = [{ $gte: ['$totalAmount', num(slab.min)] }];
    if (slab.max != null) conditions.push({ $lte: ['$totalAmount', num(slab.max)] });
    return { case: { $and: conditions }, then: num(slab.percent) || base };
  });
  return { $switch: { branches, default: base } };
}

/**
 * The rate for whichever rule an order falls under, as one `$switch`.
 *
 * The JS mapper took the *first* rule in the array that matched the order — a global
 * rule listed before a person's rule therefore beat it. The branches are built in that
 * same array order, with a global rule matching everything, so the two implementations
 * agree by construction rather than by a sort they both have to remember.
 */
function rateSwitch(rules) {
  const branches = rules.map(rule => ({
    case: rule.personId ? { $eq: ['$sourcePersonId', rule.personId] } : { $literal: true },
    then: rateExpression(rule),
  }));
  return branches.length ? { $switch: { branches, default: 0 } } : 0;
}

/**
 * `GET /sales-workflow/commissions`, computed by the database.
 *
 * The report is a ledger of orders: one row per order in the period, plus the period's
 * money total. Both have to cover every order, so neither can be capped — but the rows
 * are a list a screen draws, so the response is windowed and the total is summed by the
 * database over the whole period. A page therefore never changes what `total` means.
 */
async function commissionLedger({ from, to, page = 1, limit = 25 }) {
  const rules = await CommissionRule.find(RULE_MATCH(from, to))
    .select('personId percent slabs basis')
    .lean();
  const applicable = rules.filter(rule => rule.basis === 'net_sales');

  const [facets] = await Order.aggregate([
    { $match: ORDER_MATCH(from, to) },
    { $addFields: { rate: rateSwitch(applicable) } },
    { $addFields: { commission: { $round: [{ $multiply: [{ $divide: ['$totalAmount', 100] }, '$rate'] }, 2] } } },
    {
      $facet: {
        rows: [
          { $sort: { _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              orderId: '$_id',
              orderNo: 1,
              personId: '$sourcePersonId',
              // `sourcePersonName || mrName`: an empty string is absent, as it is in JS.
              personName: {
                $cond: [
                  { $gt: [{ $strLenCP: { $ifNull: ['$sourcePersonName', ''] } }, 0] },
                  '$sourcePersonName',
                  '$mrName',
                ],
              },
              netSales: '$totalAmount',
              rate: 1,
              commission: 1,
            },
          },
        ],
        summary: [{ $group: { _id: null, total: { $sum: '$commission' }, count: { $sum: 1 } } }],
      },
    },
  ]);

  const summary = facets.summary[0] || { total: 0, count: 0 };
  return {
    rows: facets.rows.map(row => ({ ...row, rate: num(row.rate), netSales: num(row.netSales), commission: num(row.commission) })),
    total: Number(num(summary.total).toFixed(2)),
    totalCount: summary.count,
  };
}

module.exports = { commissionLedger, ORDER_MATCH, RULE_MATCH, rateSwitch };
