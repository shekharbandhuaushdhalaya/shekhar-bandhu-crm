const MrVisit = require('../models/MrVisit');
const MrExpense = require('../models/MrExpense');
const MrDailyLog = require('../models/MrDailyLog');

// The MR dashboard read every visit, expense and daily log for the selected reps
// over the selected period, then added them up per rep. Each reduction returns
// one row per rep, so each belongs in the database.

function summariseVisitsByMr(visits = []) {
  const map = {};
  for (const visit of visits) {
    if (!map[visit.mrId]) map[visit.mrId] = { total: 0, orders: 0, orderEnquiryValue: 0 };
    map[visit.mrId].total += 1;
    if (visit.orderTaken) {
      map[visit.mrId].orders += 1;
      map[visit.mrId].orderEnquiryValue += Number(visit.orderAmount || 0);
    }
  }
  return map;
}

function summariseExpensesByMr(expenses = []) {
  const map = {};
  for (const expense of expenses) {
    if (!map[expense.mrId]) map[expense.mrId] = 0;
    map[expense.mrId] += expense.amount;
  }
  return map;
}

function summariseAttendanceByMr(logs = []) {
  const map = {};
  for (const log of logs) {
    if (!map[log.mrId]) map[log.mrId] = { days: 0, totalDistance: 0 };
    map[log.mrId].days += 1;
    map[log.mrId].totalDistance += (log.totalDistance || 0);
  }
  return map;
}

const amount = field => ({ $convert: { input: { $ifNull: [field, 0] }, to: 'double', onError: 0, onNull: 0 } });

async function loadVisitSummaryByMr({ mrIds, dateFilter }) {
  const rows = await MrVisit.aggregate([
    { $match: { mrId: { $in: mrIds }, ...dateFilter, status: { $ne: 'cancelled' } } },
    {
      $group: {
        _id: '$mrId',
        total: { $sum: 1 },
        orders: { $sum: { $cond: [{ $ifNull: ['$orderTaken', false] }, 1, 0] } },
        orderEnquiryValue: {
          $sum: { $cond: [{ $ifNull: ['$orderTaken', false] }, amount('$orderAmount'), 0] },
        },
      },
    },
  ]);
  return rows.reduce((map, row) => {
    map[row._id] = { total: row.total, orders: row.orders, orderEnquiryValue: row.orderEnquiryValue };
    return map;
  }, {});
}

async function loadExpenseSummaryByMr({ mrIds, dateFilter }) {
  const rows = await MrExpense.aggregate([
    { $match: { mrId: { $in: mrIds }, ...dateFilter, status: 'approved' } },
    { $group: { _id: '$mrId', amount: { $sum: amount('$amount') } } },
  ]);
  return rows.reduce((map, row) => {
    map[row._id] = row.amount;
    return map;
  }, {});
}

async function loadAttendanceSummaryByMr({ mrIds, dateFilter }) {
  const rows = await MrDailyLog.aggregate([
    { $match: { mrId: { $in: mrIds }, ...dateFilter } },
    { $group: { _id: '$mrId', days: { $sum: 1 }, totalDistance: { $sum: amount('$totalDistance') } } },
  ]);
  return rows.reduce((map, row) => {
    map[row._id] = { days: row.days, totalDistance: row.totalDistance };
    return map;
  }, {});
}

module.exports = {
  summariseVisitsByMr,
  summariseExpensesByMr,
  summariseAttendanceByMr,
  loadVisitSummaryByMr,
  loadExpenseSummaryByMr,
  loadAttendanceSummaryByMr,
};
