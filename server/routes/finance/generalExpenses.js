const express = require('express');
const { readDateRange } = require('../../utils/queryParams');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const GeneralExpense = require('../../models/GeneralExpense');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { withTransaction } = require('../../utils/withTransaction');
const documentPosting = require('../../services/documentPostingService');

const numeric = z.union([z.number(), z.string()]);
const EXPENSE_CATEGORIES = ['rent', 'utilities', 'office_supplies', 'logistics', 'salaries', 'maintenance', 'marketing', 'other'];
const expenseSchemas = {
  create: z.object({
    title: z.string().optional(),
    category: z.enum(EXPENSE_CATEGORIES).optional(),
    amount: numeric.optional(),
    date: z.union([z.string(), z.number()]).optional(),
    vendorName: z.string().optional(),
    paymentMode: z.string().optional(),
    receiptUrl: z.string().optional(),
    notes: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();

function escapeRegex(value) {
  return String(value).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/general-expenses — List general office expenses
router.get('/', authorize('report:view'), async (req, res) => {
  try {
    const { category, search } = req.query;
    const { from: dateFrom, to: dateTo } = readDateRange(req.query);
    const filter = {};
    if (category && category !== 'all') filter.category = { $eq: category };
    if (search && String(search).length > 100) return res.status(400).json({ error: 'Search text must be at most 100 characters' });
    if (search) {
      filter.$or = [
        { expenseNo: { $regex: escapeRegex(search), $options: 'i' } },
        { title: { $regex: escapeRegex(search), $options: 'i' } },
        { vendorName: { $regex: escapeRegex(search), $options: 'i' } }
      ];
    }
    if (dateFrom || dateTo) {
      filter.date = {};
      if (dateFrom) filter.date.$gte = new Date(dateFrom);
      if (dateTo) filter.date.$lte = new Date(dateTo);
    }

    const expenses = await GeneralExpense.find(filter).sort({ date: -1 }).lean();

    const categorySummary = expenses.reduce((acc, exp) => {
      acc[exp.category] = (acc[exp.category] || 0) + exp.amount;
      return acc;
    }, {});

    const totalAmount = expenses.reduce((sum, exp) => sum + exp.amount, 0);

    res.json({ expenses, totalAmount, categorySummary });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/general-expenses — Record new office expense
router.post('/', authorize('payment:create'), idempotency, validate(expenseSchemas.create), async (req, res) => {
  try {
    const { title, category = 'other', amount, date, vendorName, paymentMode = 'bank_transfer', receiptUrl, notes } = req.body;
    if (!title || amount === undefined) {
      return res.status(400).json({ error: 'title and amount are required' });
    }

    const fy = new Date().getFullYear() % 100 + '-' + (new Date().getFullYear() + 1) % 100;
    const expenseNo = await generateAtomicDocumentNumber(`expenseNo_${fy}`, `EXP/${fy}/`, 5);

    const exp = await withTransaction(async session => {
      const [created] = await GeneralExpense.create([{
        expenseNo,
        title,
        category,
        amount: Number(amount),
        date: date ? new Date(date) : new Date(),
        vendorName: vendorName || '',
        paymentMode,
        receiptUrl: receiptUrl || '',
        notes: notes || '',
        createdBy: req.user ? req.user.name : 'System'
      }], { session });
      // The expense and its posting land together or not at all.
      await documentPosting.postGeneralExpense({ expense: created, session, postedBy: req.user?.id || null });
      return created;
    });

    res.status(201).json(exp);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the expense request' });
  }
});

module.exports = router;
