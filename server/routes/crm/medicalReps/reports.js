const express = require('express');
const MedicalRepresentative = require('../../../models/MedicalRepresentative');
const MrDailyLog = require('../../../models/MrDailyLog');
const MrExpense = require('../../../models/MrExpense');
const MrVisit = require('../../../models/MrVisit');
const { authorize } = require('../../../middleware/authorize');
const { calculateMRLeaderboard } = require('../../../services/medicalRepService');
const { compileMRDailyCallReport } = require('../../../services/medicalRepService');
const { getMRInvoicedSalesSummary } = require('../../../services/medicalRepService');
const logger = require('../../../utils/logger');
const { parsePagination } = require('../../../utils/pagination');
const { requireMrOrganizationScope } = require('../../../middleware/requireMrScope');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { requireMrQueryScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const { sendInternalError } = require('../../../utils/sendInternalError');

const router = express.Router();

// ─── DCR & Performance Leaderboard ───

router.get('/:mrId/dcr', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    const dcr = await compileMRDailyCallReport(req.params.mrId, req.query.date);
    if (!dcr) return res.status(404).json({ error: 'MR not found' });
    res.json(dcr);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/leaderboard', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const result = await calculateMRLeaderboard(req.query.month, req.query.year);
    res.json(result);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// ─── Dashboard / Reports ───

router.get('/dashboard/summary', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {

    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const { from, to, mrId } = req.query;
    const dateFilter = {};
    if (from || to) {
      dateFilter.date = {};
      if (from) dateFilter.date.$gte = new Date(from);
      if (to) dateFilter.date.$lte = new Date(to);
    }

    const mrFilter = {};
    if (mrId) mrFilter._id = { $eq: mrId };

    const mrs = await MedicalRepresentative.find(mrFilter).lean();
    const mrIds = mrs.map(m => m._id);

    if (mrIds.length === 0) {
      return res.json({ mrs: [], totals: { visits: 0, orders: 0, orderValue: 0, expenses: 0, distance: 0 } });
    }

    const visitFilter = { mrId: { $in: mrIds }, ...dateFilter };
    const expenseFilter = { mrId: { $in: mrIds }, ...dateFilter };

    const [visits, expenses, attendance, salesByMr] = await Promise.all([
      MrVisit.find({ ...visitFilter, status: { $ne: 'cancelled' } }).lean(),
      MrExpense.find({ ...expenseFilter, status: 'approved' }).lean(),
      MrDailyLog.find({ mrId: { $in: mrIds }, ...dateFilter }).lean(),
      getMRInvoicedSalesSummary({
        mrIds,
        startDate: dateFilter.date?.$gte,
        endDate: dateFilter.date?.$lte
      })
    ]);

    const visitMap = {};
    visits.forEach(v => {
      if (!visitMap[v.mrId]) visitMap[v.mrId] = { total: 0, orders: 0, orderEnquiryValue: 0 };
      visitMap[v.mrId].total++;
      if (v.orderTaken) {
        visitMap[v.mrId].orders++;
        visitMap[v.mrId].orderEnquiryValue += Number(v.orderAmount || 0);
      }
    });

    const expenseMap = {};
    expenses.forEach(e => {
      if (!expenseMap[e.mrId]) expenseMap[e.mrId] = 0;
      expenseMap[e.mrId] += e.amount;
    });

    const attendanceMap = {};
    attendance.forEach(a => {
      if (!attendanceMap[a.mrId]) attendanceMap[a.mrId] = { days: 0, totalDistance: 0 };
      attendanceMap[a.mrId].days++;
      attendanceMap[a.mrId].totalDistance += (a.totalDistance || 0);
    });

    const summary = mrs.map(m => {
      const sales = salesByMr.get(String(m._id)) || { grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0 };
      return {
        _id: m._id,
        name: m.name,
        code: m.code,
        phone: m.phone,
        photo: m.photo,
        territory: m.territory,
        monthlyTarget: Number(m.targetConfig?.sales || m.monthlyTarget || 0),
        visits: visitMap[m._id]?.total || 0,
        orders: visitMap[m._id]?.orders || 0,
        orderEnquiryValue: visitMap[m._id]?.orderEnquiryValue || 0,
        orderValue: sales.netInvoicedSales,
        invoicedSales: sales.netInvoicedSales,
        grossInvoicedSales: sales.grossInvoicedSales,
        creditNoteValue: sales.creditNoteValue,
        invoiceCount: sales.invoiceCount,
        creditNoteCount: sales.creditNoteCount,
        expenses: expenseMap[m._id] || 0,
        daysWorked: attendanceMap[m._id]?.days || 0,
        totalDistance: attendanceMap[m._id]?.totalDistance || 0,
      };
    });

    const totals = summary.reduce((acc, m) => ({
      visits: acc.visits + m.visits,
      orders: acc.orders + m.orders,
      orderEnquiryValue: acc.orderEnquiryValue + m.orderEnquiryValue,
      orderValue: acc.orderValue + m.orderValue,
      invoicedSales: acc.invoicedSales + m.invoicedSales,
      creditNoteValue: acc.creditNoteValue + m.creditNoteValue,
      expenses: acc.expenses + m.expenses,
      distance: acc.distance + m.totalDistance,
    }), { visits: 0, orders: 0, orderEnquiryValue: 0, orderValue: 0, invoicedSales: 0, creditNoteValue: 0, expenses: 0, distance: 0 });

    res.json({ mrs: summary, totals });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/expenses/all', authorize('mr:approveExpenses'), requireMrOrganizationScope(), async (req, res) => {
  try {

    if (req.query.status !== undefined && (typeof req.query.status !== 'string' || !['pending', 'approved', 'rejected', 'cancelled', 'reversed'].includes(req.query.status))) return res.status(400).json({ error: 'Invalid expense status' });
    if (req.query.from !== undefined && (typeof req.query.from !== 'string' || Number.isNaN(Date.parse(req.query.from)))) return res.status(400).json({ error: 'Invalid expense start date' });
    if (req.query.to !== undefined && (typeof req.query.to !== 'string' || Number.isNaN(Date.parse(req.query.to)))) return res.status(400).json({ error: 'Invalid expense end date' });
    if (req.query.limit !== undefined && (typeof req.query.limit !== 'string' || !/^[1-9]\d{0,2}$/.test(req.query.limit) || Number(req.query.limit) > 500)) return res.status(400).json({ error: 'Invalid expense limit' });
    const { from, to, status, limit = 200 } = req.query;
    const filter = {};
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    if (status) filter.status = { $eq: status };
    const expenses = await MrExpense.find(filter)
      .sort({ date: -1 })
      .limit(parseInt(limit))
      .populate('mrId', 'name code phone')
      .populate('approvedBy', 'name')
      .populate('reversedBy', 'name')
      .lean();
    res.json(expenses);
  } catch (err) {
    if (['VISIT_ALREADY_CANCELLED', 'SAMPLE_RETURN_REQUIRED'].includes(err.code)) {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

router.get('/visits/all', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {

    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.query.from !== undefined && (typeof req.query.from !== 'string' || Number.isNaN(Date.parse(req.query.from)))) return res.status(400).json({ error: 'Invalid visit start date' });
    if (req.query.to !== undefined && (typeof req.query.to !== 'string' || Number.isNaN(Date.parse(req.query.to)))) return res.status(400).json({ error: 'Invalid visit end date' });
    if (req.query.limit !== undefined && (typeof req.query.limit !== 'string' || !/^[1-9]\d{0,2}$/.test(req.query.limit) || Number(req.query.limit) > 500)) return res.status(400).json({ error: 'Invalid visit limit' });
    const { from, to, mrId, limit = 200 } = req.query;
    const filter = {};
    if (mrId) filter.mrId = { $eq: mrId };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    const visits = await MrVisit.find(filter)
      .sort({ date: -1 })
      .limit(parseInt(limit))
      .populate('mrId', 'name code phone')
      .populate('sampleDetails.productId', 'name')
      .lean();
    res.json(visits);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/samples/distribution', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const filter = { 'sampleDetails.0': { $exists: true } };
    // This historical distribution list grows with each field visit. Keep its
    // legacy array payload, but bound reads and expose the total for paging.
    const pagination = parsePagination(req.query, { defaultLimit: 1000, maxLimit: 1000 });
    const [visits, total] = await Promise.all([
      MrVisit.find(filter)
        .sort({ date: -1 })
        .populate('mrId', 'name code territory')
        .populate('sampleDetails.productId', 'name sku')
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      MrVisit.countDocuments(filter)
    ]);
    res.set('X-Total-Count', String(total));
    if (pagination.limit === 1000 && total > pagination.skip + pagination.limit) {
      logger.warn(JSON.stringify({
        level: 'warn',
        event: 'mr_sample_distribution_ceiling_reached',
        requestId: req.requestId,
        path: req.path,
        total,
        page: pagination.page,
        limit: pagination.limit
      }));
    }
    return res.json(visits);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    return sendInternalError(err, req, res);
  }
});

router.get('/commission/calculate', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const { month, year } = req.query;
    const now = new Date();
    const queryMonth = month || (now.getMonth() + 1).toString().padStart(2, '0');
    const queryYear = parseInt(year, 10) || now.getFullYear();
    if (!/^(0[1-9]|1[0-2])$/.test(queryMonth) || !Number.isInteger(queryYear) || queryYear < 2000 || queryYear > 2199) {
      return res.status(400).json({ error: 'Invalid commission report month or year' });
    }

    const startDate = new Date(queryYear, parseInt(queryMonth, 10) - 1, 1);
    const endDate = new Date(queryYear, parseInt(queryMonth, 10), 0, 23, 59, 59, 999);
    const mrs = await MedicalRepresentative.find({ isActive: true }).lean();
    const mrIds = mrs.map(mr => mr._id);
    const salesByMr = await getMRInvoicedSalesSummary({ mrIds, startDate, endDate });

    const report = mrs.map(mr => {
      const sales = salesByMr.get(String(mr._id)) || {
        grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0
      };
      const target = Number(mr.targetConfig?.sales || mr.monthlyTarget || 0);
      const achievementPct = target > 0
        ? Number(((sales.netInvoicedSales / target) * 100).toFixed(1))
        : null;
      return {
        mrId: mr._id,
        name: mr.name,
        code: mr.code,
        territory: mr.territory,
        monthlyTarget: target > 0 ? target : null,
        actualSales: sales.netInvoicedSales,
        grossInvoicedSales: sales.grossInvoicedSales,
        creditNoteValue: sales.creditNoteValue,
        invoiceCount: sales.invoiceCount,
        creditNoteCount: sales.creditNoteCount,
        achievementPct,
        commissionRatePct: null,
        calculatedCommission: null,
        commissionStatus: 'policy_not_configured'
      };
    });

    res.json({
      month: queryMonth,
      year: queryYear,
      salesMetric: 'net_invoiced_sales',
      commissionPolicyConfigured: false,
      report
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
