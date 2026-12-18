const Order = require('../models/Order');

// "Which customers ordered less this month than they used to" is a count per
// customer. The AI insights panel read every order of the last four months to
// build that count by hand.
const CUSTOMER_KEY = {
  $cond: [
    { $ne: [{ $ifNull: ['$customerId', null] }, null] },
    { $toString: '$customerId' },
    {
      $let: {
        vars: {
          email: { $trim: { input: { $ifNull: ['$email', ''] } } },
          phone: { $trim: { input: { $ifNull: ['$phone', ''] } } },
          name: { $trim: { input: { $ifNull: ['$name', ''] } } },
        },
        // The first identifier that is actually set: an empty email is not one.
        in: {
          $toLower: {
            $cond: [
              { $gt: [{ $strLenCP: '$$email' }, 0] }, '$$email',
              { $cond: [{ $gt: [{ $strLenCP: '$$phone' }, 0] }, '$$phone', '$$name'] },
            ],
          },
        },
      },
    },
  ],
};

async function loadCustomerOrderFrequency({ since, until, currentMonthStart }) {
  const rows = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: since, $lt: until },
        status: { $nin: ['cancelled', 'Cancelled'] },
      },
    },
    { $addFields: { customerKey: CUSTOMER_KEY } },
    { $match: { customerKey: { $ne: '' } } },
    {
      $group: {
        _id: '$customerKey',
        name: { $first: '$name' },
        currentMonth: { $sum: { $cond: [{ $gte: ['$createdAt', currentMonthStart] }, 1, 0] } },
        pastTotal: { $sum: { $cond: [{ $lt: ['$createdAt', currentMonthStart] }, 1, 0] } },
      },
    },
  ]);

  return rows.map(row => ({
    key: row._id,
    name: row.name || '',
    currentMonth: row.currentMonth,
    pastTotal: row.pastTotal,
  }));
}

module.exports = { loadCustomerOrderFrequency };
