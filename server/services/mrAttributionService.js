const MrVisit = require('../models/MrVisit');
const Order = require('../models/Order');
const MrExpense = require('../models/MrExpense');

// The attribution panel answers four questions about one rep over a period the
// caller picks: how many calls, how many product mentions, how many orders and
// their value, and what the field cost. Every answer is a count or a sum, and
// the period has no default bound, so the rows should not travel to Node.
async function loadMrAttributionSummary({ mrId, from, to }) {
  const [visitCounts, orderTotals, expenseTotals] = await Promise.all([
    MrVisit.aggregate([
      { $match: { mrId: { $eq: mrId }, date: { $gte: from, $lte: to } } },
      {
        $facet: {
          calls: [{ $count: 'count' }],
          promotions: [{ $unwind: '$promotedProducts' }, { $count: 'count' }],
        },
      },
    ]).then(rows => rows[0] || {}),
    Order.aggregate([
      {
        $match: {
          $or: [{ sourcePersonId: { $eq: mrId } }, { mrId: { $eq: mrId } }],
          createdAt: { $gte: from, $lte: to },
          status: { $nin: ['draft', 'cancelled'] },
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          sales: { $sum: { $convert: { input: { $ifNull: ['$totalAmount', 0] }, to: 'double', onError: 0, onNull: 0 } } },
        },
      },
    ]).then(rows => rows[0] || { count: 0, sales: 0 }),
    MrExpense.aggregate([
      { $match: { mrId: { $eq: mrId }, date: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: null,
          cost: { $sum: { $convert: { input: { $ifNull: ['$amount', 0] }, to: 'double', onError: 0, onNull: 0 } } },
        },
      },
    ]).then(rows => rows[0] || { cost: 0 }),
  ]);

  return {
    calls: visitCounts.calls?.[0]?.count || 0,
    promotions: visitCounts.promotions?.[0]?.count || 0,
    orders: orderTotals.count || 0,
    sales: orderTotals.sales || 0,
    cost: expenseTotals.cost || 0,
  };
}

module.exports = { loadMrAttributionSummary };
