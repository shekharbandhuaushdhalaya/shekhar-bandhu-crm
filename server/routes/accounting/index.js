const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const LedgerAccount = require('../../models/LedgerAccount');
const JournalEntry = require('../../models/JournalEntry');
const LedgerPeriod = require('../../models/LedgerPeriod');
const ledgerService = require('../../services/ledgerService');
const reconciliationService = require('../../services/ledgerReconciliationService');
const openingBalanceService = require('../../services/openingBalanceService');
const cogsService = require('../../services/cogsService');
const productionPosting = require('../../services/productionPostingService');
const stocktakeVariance = require('../../services/stocktakeVarianceService');
const { ledgerSafety } = require('../../utils/featureFlags');
const Challan = require('../../models/Challan');
const SalesReturn = require('../../models/SalesReturn');
const BatchProduction = require('../../models/BatchProduction');
const MaterialDispensing = require('../../models/MaterialDispensing');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();

const journalLineSchema = z.object({
  accountCode: z.string().min(1).max(20),
  debitMinor: z.number().int().min(0).optional(),
  creditMinor: z.number().int().min(0).optional(),
  memo: z.string().max(300).optional(),
});

const journalSchema = z.object({
  date: z.string().min(1).max(40).optional(),
  narration: z.string().max(500).optional(),
  reference: z.string().min(1).max(120).optional(),
  lines: z.array(journalLineSchema).min(2).max(200),
});

const reversalSchema = z.object({ reason: z.string().min(1).max(500) });

const openingSchema = z.object({
  asOf: z.string().min(1).max(40),
  replace: z.boolean().optional(),
  lines: z.array(z.object({
    accountCode: z.string().min(1).max(20),
    debitMinor: z.number().int().min(0).optional(),
    creditMinor: z.number().int().min(0).optional(),
    memo: z.string().max(200).optional(),
  })).min(1).max(300),
});

const closeSchema = z.object({
  through: z.string().min(1).max(40),
  label: z.string().min(1).max(40).optional(),
  note: z.string().max(300).optional(),
});

const reopenSchema = z.object({
  label: z.string().min(1).max(40),
  reason: z.string().min(10).max(500),
});

const handleLedgerError = (error, req, res, fallback) => {
  if (error instanceof ledgerService.LedgerError) {
    return res.status(error.status).json({ error: error.message, code: error.code, ...(error.details || {}) });
  }
  return sendInternalError(error, req, res, { message: fallback });
};

router.get('/accounts', authorize('accounting:view'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.type) filter.type = String(req.query.type);
    if (req.query.active === 'true') filter.isActive = true;
    const accounts = await LedgerAccount.find(filter)
      .select('code name type systemKey isGroup isActive description')
      .sort({ code: 1 })
      .limit(500)
      .lean();
    return res.json({ accounts });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load the chart of accounts' });
  }
});

router.get('/trial-balance', authorize('accounting:view'), async (req, res) => {
  try {
    return res.json(await ledgerService.trialBalance({ from: req.query.from, to: req.query.to }));
  } catch (error) {
    return handleLedgerError(error, req, res, 'Unable to build the trial balance');
  }
});

router.get('/profit-and-loss', authorize('accounting:view'), async (req, res) => {
  try {
    return res.json(await ledgerService.profitAndLoss({ from: req.query.from, to: req.query.to }));
  } catch (error) {
    return handleLedgerError(error, req, res, 'Unable to build the profit and loss statement');
  }
});

router.get('/balance-sheet', authorize('accounting:view'), async (req, res) => {
  try {
    return res.json(await ledgerService.balanceSheet({ asOf: req.query.asOf }));
  } catch (error) {
    return handleLedgerError(error, req, res, 'Unable to build the balance sheet');
  }
});

router.get('/gst-summary', authorize('accounting:view'), async (req, res) => {
  try {
    return res.json(await ledgerService.gstSummary({ from: req.query.from, to: req.query.to }));
  } catch (error) {
    return handleLedgerError(error, req, res, 'Unable to summarise GST');
  }
});

router.get('/journal-entries', authorize('accounting:view'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.sourceType) filter.sourceType = String(req.query.sourceType);
    if (req.query.accountCode) filter['lines.accountCode'] = String(req.query.accountCode).toUpperCase();
    if (req.query.sourceId) filter.sourceId = String(req.query.sourceId);
    if (req.query.from || req.query.to) {
      filter.date = {};
      if (req.query.from) filter.date.$gte = new Date(req.query.from);
      if (req.query.to) filter.date.$lte = new Date(req.query.to);
    }
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
    const entries = await JournalEntry.find(filter)
      .select('entryNo date narration sourceType sourceId lines totalMinor status postedBy postedAt reversedBy voidReason')
      .sort({ date: -1, entryNo: -1 })
      .limit(limit)
      .lean();
    return res.json({ entries });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load journal entries' });
  }
});

router.post('/journal-entries', authorize('accounting:post'), validate(journalSchema), async (req, res) => {
  try {
    const body = req.body || {};
    const result = await ledgerService.postJournal({
      date: body.date,
      narration: body.narration,
      sourceType: 'manual',
      sourceId: body.reference ? `manual:${body.reference}` : '',
      lines: Array.isArray(body.lines) ? body.lines : [],
      postedBy: req.user?.id || req.user?._id,
    });
    return res.status(result.replayed ? 200 : 201).json(result.entry);
  } catch (error) {
    return handleLedgerError(error, req, res, 'The journal entry could not be posted');
  }
});

router.post('/journal-entries/:id/reverse', authorize('accounting:post'), validate(reversalSchema), async (req, res) => {
  try {
    const entry = await ledgerService.reverseJournal(req.params.id, {
      reason: req.body?.reason,
      postedBy: req.user?.id || req.user?._id,
    });
    return res.status(201).json(entry);
  } catch (error) {
    return handleLedgerError(error, req, res, 'The journal entry could not be reversed');
  }
});

router.get('/period', authorize('accounting:view'), async (req, res) => {
  try {
    const period = await LedgerPeriod.findOne().select('lockedThrough lockedAt note closes').lean();
    return res.json({
      lockedThrough: period?.lockedThrough || null,
      lockedAt: period?.lockedAt || null,
      note: period?.note || '',
      closes: (period?.closes || []).map(close => ({
        label: close.label,
        through: close.through,
        closedAt: close.closedAt,
        netProfitMinor: close.netProfitMinor,
        reopenedAt: close.reopenedAt || null,
      })),
    });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to read the ledger period' });
  }
});

router.post('/period/lock', authorize('accounting:manage'), validate(closeSchema), async (req, res) => {
  try {
    const period = await ledgerService.lockPeriod({
      through: req.body?.through,
      note: req.body?.note,
      lockedBy: req.user?.id || req.user?._id,
    });
    return res.json({ lockedThrough: period.lockedThrough, lockedAt: period.lockedAt, note: period.note });
  } catch (error) {
    if (error instanceof ledgerService.LedgerError) {
      return handleLedgerError(error, req, res, 'The period could not be locked');
    }
    return sendInternalError(error, req, res, { message: 'The period could not be locked' });
  }
});

router.post('/period/close', authorize('accounting:manage'), validate(closeSchema), async (req, res) => {
  try {
    const result = await ledgerService.closeFiscalYear({
      through: req.body.through,
      label: req.body.label,
      note: req.body.note,
      closedBy: req.user?.id || req.user?._id,
    });
    return res.status(201).json({
      label: result.label,
      through: result.through,
      netProfitMinor: result.netProfitMinor,
      entry: result.entry,
      lockedThrough: result.period?.lockedThrough || result.through,
    });
  } catch (error) {
    return handleLedgerError(error, req, res, 'The year could not be closed');
  }
});

router.post('/period/reopen', authorize('accounting:manage'), validate(reopenSchema), async (req, res) => {
  try {
    const result = await ledgerService.reopenFiscalYear({
      label: req.body.label,
      reason: req.body.reason,
      reopenedBy: req.user?.id || req.user?._id,
    });
    return res.json({ label: result.label, reversal: result.reversal, lockedThrough: result.lockedThrough });
  } catch (error) {
    return handleLedgerError(error, req, res, 'The year could not be reopened');
  }
});

// The ledger and the documents are two records of the same trade. This is where an
// accountant sees them side by side and learns which documents never reached the books.
router.get('/reconciliation', authorize('accounting:view'), async (req, res) => {
  try {
    const result = await reconciliationService.reconciliation({
      from: req.query.from ? String(req.query.from) : undefined,
      to: req.query.to ? String(req.query.to) : undefined,
    });
    return res.json(result);
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to reconcile the books against the documents' });
  }
});

router.get('/unposted', authorize('accounting:view'), async (req, res) => {
  try {
    const result = await reconciliationService.unpostedDocuments({
      from: req.query.from ? String(req.query.from) : undefined,
      to: req.query.to ? String(req.query.to) : undefined,
      limit: Math.min(Number(req.query.limit) || 100, 500),
    });
    return res.json(result);
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to list the documents that never reached the books' });
  }
});

// A firm that adopts the ledger mid-year brings a balance sheet with it.
router.get('/opening-balances', authorize('accounting:view'), async (req, res) => {
  try {
    return res.json(await openingBalanceService.listOpeningLines());
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load the opening balances' });
  }
});

router.put('/opening-balances', authorize('accounting:manage'), validate(openingSchema), async (req, res) => {
  try {
    const result = await openingBalanceService.setOpeningBalances({
      asOf: req.body.asOf,
      lines: req.body.lines,
      replace: Boolean(req.body.replace),
      postedBy: req.user?.id || req.user?._id,
    });
    return res.status(201).json({
      entry: result.entry,
      equityMinor: result.equityMinor,
      balanced: result.balanced,
    });
  } catch (error) {
    if (error instanceof openingBalanceService.OpeningBalanceError) {
      return res.status(error.status).json({ error: error.message, code: error.code, ...(error.details || {}) });
    }
    return handleLedgerError(error, req, res, 'The opening balances could not be recorded');
  }
});

// What cost of goods sold would have posted for a window, read from the documents
// themselves. Nothing is written, so the accountant can review before the flag is on.
const SHADOW_DEFAULT_DAYS = 30;
const SHADOW_MAX_DOCUMENTS = 500;

router.get('/cogs/status', authorize('accounting:view'), (req, res) => {
  const safety = ledgerSafety();
  res.json({
    enabled: cogsService.isEnabled(),
    flag: 'LEDGER_COGS_ENABLED',
    productionPostingEnabled: productionPosting.isEnabled(),
    productionFlag: 'LEDGER_PRODUCTION_POSTING_ENABLED',
    stocktakePostingEnabled: stocktakeVariance.isEnabled(),
    stocktakeFlag: 'LEDGER_STOCKTAKE_POSTING_ENABLED',
    safety: safety.verdict,
    safe: safety.safe,
    ...(safety.reason ? { safetyReason: safety.reason } : {}),
  });
});

// The one place to read the cost of sales for a window: the ledger when the flag is on,
// the projection when it is off. Callers do not have to know which.
router.get('/cogs/summary', authorize('accounting:view'), async (req, res) => {
  try {
    const to = req.query.to ? new Date(String(req.query.to)) : new Date();
    const from = req.query.from
      ? new Date(String(req.query.from))
      : new Date(to.getTime() - SHADOW_DEFAULT_DAYS * 86400000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return res.status(400).json({ error: 'from and to must be dates', code: 'DATE_INVALID' });
    }
    if (from > to) return res.status(400).json({ error: 'from must not be after to', code: 'DATE_INVALID' });

    const enabled = cogsService.isEnabled();
    if (enabled) {
      const rows = await ledgerService.balances({ from, to });
      // balances() rolls a child account up into its parent, so the cost of sales row is
      // either the account itself or the parent that names it as a child.
      const cogsCode = await cogsService.codeFor(cogsService.COGS_KEY);
      const account = rows.find(row => row.code === cogsCode || (row.children || []).includes(cogsCode));
      return res.json({
        enabled,
        basis: 'ledger',
        from,
        to,
        costOfSalesMinor: account ? account.signedMinor : 0,
        account: account ? { code: account.code, name: account.name } : null,
      });
    }
    const [challans, salesReturns] = await Promise.all([
      Challan.find({ challanType: 'sale', inventoryPostingStatus: 'posted', date: { $gte: from, $lte: to } })
        .select('challanNo date challanType items')
        .limit(SHADOW_MAX_DOCUMENTS)
        .lean(),
      SalesReturn.find({ status: 'posted', postedAt: { $gte: from, $lte: to } })
        .select('returnNo postedAt items')
        .limit(SHADOW_MAX_DOCUMENTS)
        .lean(),
    ]);
    const report = cogsService.shadowReport({ challans, salesReturns });
    return res.json({
      enabled,
      basis: 'projection',
      from,
      to,
      costOfSalesMinor: report.totals.wouldPostMinor,
      uncostedLines: report.totals.uncostedLines,
      truncated: challans.length >= SHADOW_MAX_DOCUMENTS || salesReturns.length >= SHADOW_MAX_DOCUMENTS,
    });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'The cost of sales summary could not be built' });
  }
});

router.get('/cogs/shadow-report', authorize('accounting:view'), async (req, res) => {
  try {
    const to = req.query.to ? new Date(String(req.query.to)) : new Date();
    const from = req.query.from
      ? new Date(String(req.query.from))
      : new Date(to.getTime() - SHADOW_DEFAULT_DAYS * 86400000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return res.status(400).json({ error: 'from and to must be dates', code: 'DATE_INVALID' });
    }
    if (from > to) return res.status(400).json({ error: 'from must not be after to', code: 'DATE_INVALID' });

    const [challans, salesReturns] = await Promise.all([
      Challan.find({ challanType: 'sale', inventoryPostingStatus: 'posted', date: { $gte: from, $lte: to } })
        .select('challanNo date challanType items')
        .limit(SHADOW_MAX_DOCUMENTS)
        .lean(),
      SalesReturn.find({ status: 'posted', postedAt: { $gte: from, $lte: to } })
        .select('returnNo postedAt items')
        .limit(SHADOW_MAX_DOCUMENTS)
        .lean(),
    ]);
    const report = await cogsService.shadowReport({ challans, salesReturns });
    res.json({
      ...report,
      enabled: cogsService.isEnabled(),
      from,
      to,
      truncated: challans.length >= SHADOW_MAX_DOCUMENTS || salesReturns.length >= SHADOW_MAX_DOCUMENTS,
      maxDocuments: SHADOW_MAX_DOCUMENTS,
    });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'The shadow report could not be built' });
  }
});

router.get('/production/status', authorize('accounting:view'), (req, res) => {
  const safety = ledgerSafety();
  res.json({
    enabled: productionPosting.isEnabled(),
    flag: 'LEDGER_PRODUCTION_POSTING_ENABLED',
    cogsEnabled: cogsService.isEnabled(),
    safety: safety.verdict,
    safe: safety.safe,
    ...(safety.reason ? { safetyReason: safety.reason } : {}),
  });
});

// What the production flag would post for a window, read from the batches and their
// dispensing records so the report cannot disagree with a stored projection. No writes.
router.get('/production/shadow-report', authorize('accounting:view'), async (req, res) => {
  try {
    const to = req.query.to ? new Date(String(req.query.to)) : new Date();
    const from = req.query.from
      ? new Date(String(req.query.from))
      : new Date(to.getTime() - SHADOW_DEFAULT_DAYS * 86400000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return res.status(400).json({ error: 'from and to must be dates', code: 'DATE_INVALID' });
    }
    if (from > to) return res.status(400).json({ error: 'from must not be after to', code: 'DATE_INVALID' });

    const batches = await BatchProduction.find({
      $or: [
        { startDate: { $gte: from, $lte: to } },
        { endDate: { $gte: from, $lte: to } },
      ],
    })
      .select('batchNo status startDate endDate rawMaterialCost ingredientsConsumed')
      .sort({ endDate: -1 })
      .limit(SHADOW_MAX_DOCUMENTS)
      .lean();
    const dispensings = batches.length
      ? await MaterialDispensing.find({ batchId: { $in: batches.map(batch => batch._id) } })
        .select('batchId items')
        .limit(SHADOW_MAX_DOCUMENTS * 10)
        .lean()
      : [];
    const dispensingsByBatch = new Map();
    for (const record of dispensings) {
      const key = String(record.batchId);
      if (!dispensingsByBatch.has(key)) dispensingsByBatch.set(key, []);
      dispensingsByBatch.get(key).push(record);
    }
    const report = productionPosting.shadowReport({ batches, dispensingsByBatch });
    res.json({
      ...report,
      enabled: productionPosting.isEnabled(),
      from,
      to,
      truncated: batches.length >= SHADOW_MAX_DOCUMENTS,
      maxDocuments: SHADOW_MAX_DOCUMENTS,
    });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'The production shadow report could not be built' });
  }
});

module.exports = router;
