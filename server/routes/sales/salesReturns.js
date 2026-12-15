const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const SalesReturn = require('../../models/SalesReturn');
const {
  createSalesReturn, postSalesReturn, reverseSalesReturn, dispositionSalesReturnItem
} = require('../../services/salesReturnService');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/requiredIdempotency');
const { logAction } = require('../../utils/auditLogger');
const { sendInternalError } = require('../../utils/sendInternalError');
const { LIST_CAP } = require('../../utils/queryLimits');
const { safeMessage } = require('../../utils/httpErrors');

const returnSchemas = {
  create: z.object({
    challanId: z.string().optional(),
    items: z.array(z.unknown()).optional(),
    resolution: z.string().optional(),
  }).passthrough(),
  disposition: z.object({ disposition: z.string().optional(), notes: z.string().optional() }).passthrough().default({}),
  reverse: z.object({ reason: z.string().optional() }).passthrough().default({}),
};

const router = express.Router();

function escapeRegex(value) {
  return value.split('').map(character => '.^$*+?()[]{}|\\'.includes(character) ? '\\' + character : character).join('');
}

function actorFrom(req) {
  return { id: req.user?.id || req.user?._id || null, name: req.user?.name || req.user?.email || '' };
}

function statusFor(error) {
  if (['RETURN_NOT_FOUND', 'PRODUCT_NOT_FOUND', 'WAREHOUSE_NOT_FOUND', 'CUSTOMER_NOT_FOUND'].includes(error.code)) return 404;
  if (['RETURN_NOT_POSTABLE','RETURN_NOT_REVERSIBLE','RETURN_NOT_POSTED','RETURN_QC_MAKER_CHECKER_REQUIRED',
    'RETURN_QC_ALREADY_DISPOSITIONED','RETURN_QC_HOLD_STOCK_MISSING','RETURN_REVERSAL_MAKER_CHECKER_REQUIRED',
    'ORIGINAL_CHALLAN_REQUIRED','FINALIZED_INVOICE_REQUIRED','REFUND_WORKFLOW_REQUIRED','REPLACEMENT_WORKFLOW_REQUIRED'].includes(error.code) ||
    String(error.code || '').includes('EXCEEDS') || String(error.code || '').includes('CONFLICT')) return 409;
  return 400;
}

router.get('/', authorize('salesreturn:view'), async (req, res) => {
  try {
    const filter = {};
    const allowedStatuses = ['draft', 'posted', 'reversed', 'cancelled'];
    if (req.query.search !== undefined) {
      if (typeof req.query.search !== 'string' || !req.query.search.trim() || req.query.search.trim().length > 80) {
        return res.status(400).json({ error: 'Sales return search must be 1–80 characters' });
      }
      filter.returnNo = { $regex: escapeRegex(req.query.search.trim()), $options: 'i' };
    }
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && status !== 'all') {
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ error: 'Invalid sales return status filter' });
      }
      filter.status = status;
    }

    // Convert user-supplied identifiers to validated ObjectIds before they enter
    // the MongoDB filter. This prevents query operators or objects being supplied.
    const identifierFilters = { challanId: 'challanId', customerId: 'customerId', returnId: '_id' };
    for (const [queryField, modelField] of Object.entries(identifierFilters)) {
      const value = req.query[queryField];
      if (value !== undefined && value !== '') {
        if (typeof value !== 'string' || !/^[a-fA-F0-9]{24}$/.test(value) || !mongoose.Types.ObjectId.isValid(value)) {
          return res.status(400).json({ error: `Invalid ${queryField} filter` });
        }
        filter[modelField] = new mongoose.Types.ObjectId(value);
      }
    }
    // Callers that do not ask for a page keep getting the plain array (backwards compatible).
    if (req.query.page === undefined && req.query.limit === undefined) {
      return res.json(await SalesReturn.find(filter).sort({ createdAt: -1 }).limit(LIST_CAP).lean());
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const [items, total] = await Promise.all([
      SalesReturn.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      SalesReturn.countDocuments(filter)
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) { sendInternalError(error, req, res); }
});

router.post('/', authorize('salesreturn:create'), idempotency, validate(returnSchemas.create), async (req, res) => {
  try {
    const actor = actorFrom(req);
    if (!actor.id || !actor.name) return res.status(403).json({ error: 'Authenticated return requester identity is required' });
    if (!req.body.challanId || !Array.isArray(req.body.items) || !req.body.items.length) {
      return res.status(400).json({ error: 'Original posted Challan and at least one returned line are required', code: 'RETURN_SOURCE_AND_ITEMS_REQUIRED' });
    }
    const result = await createSalesReturn(req.body, actor);
    await logAction({ action: 'CREATE_SALES_RETURN', description: `Created Sales Return draft ${result.returnNo}`, details: { id: result._id, challanId: result.challanId }, req });
    res.status(201).json(result);
  } catch (error) { res.status(statusFor(error)).json({ error: safeMessage(error, 'Unable to complete the sales return'), code: error.code || 'SALES_RETURN_CREATE_FAILED' }); }
});

router.patch('/:id/post', authorize('salesreturn:post'), idempotency, async (req, res) => {
  try {
    const actor = actorFrom(req);
    if (!actor.id || !actor.name) return res.status(403).json({ error: 'Authenticated posting identity is required' });
    const result = await postSalesReturn(req.params.id, actor);
    const postedReturn = result.return || result;
    await logAction({ action: 'POST_SALES_RETURN', description: `Posted Sales Return ${postedReturn.returnNo}`, details: { id: postedReturn._id, creditNoteId: result.creditNote?._id || postedReturn.creditNoteId }, req });
    res.json(result);
  } catch (error) { res.status(statusFor(error)).json({ error: safeMessage(error, 'Unable to complete the sales return'), code: error.code || 'SALES_RETURN_POST_FAILED' }); }
});

router.patch('/:id/items/:itemIndex/disposition', authorize('quality:approve'), idempotency, validate(returnSchemas.disposition), async (req, res) => {
  try {
    const actor = actorFrom(req);
    if (!actor.id || !actor.name) return res.status(403).json({ error: 'Authenticated QA reviewer identity is required' });
    const result = await dispositionSalesReturnItem(req.params.id, req.params.itemIndex, {
      disposition: req.body.disposition, notes: req.body.notes, actor
    });
    await logAction({ action: 'DISPOSITION_SALES_RETURN_QC',
      description: `Recorded ${req.body.disposition} QA disposition for Sales Return ${result.returnNo}, line ${req.params.itemIndex}`,
      details: { id: result._id, itemIndex: Number(req.params.itemIndex), disposition: req.body.disposition }, req });
    res.json(result);
  } catch (error) { res.status(statusFor(error)).json({ error: safeMessage(error, 'Unable to complete the sales return'), code: error.code || 'SALES_RETURN_QC_FAILED' }); }
});

router.patch('/:id/reverse', authorize('salesreturn:reverse'), idempotency, validate(returnSchemas.reverse), async (req, res) => {
  try {
    const actor = actorFrom(req);
    const reason = String(req.body.reason || '').trim();
    if (!actor.id || !actor.name) return res.status(403).json({ error: 'Authenticated reversal identity is required' });
    if (reason.length < 10) return res.status(400).json({ error: 'A substantive reversal reason of at least 10 characters is required', code: 'RETURN_REVERSAL_REASON_REQUIRED' });
    const result = await reverseSalesReturn(req.params.id, actor, reason);
    await logAction({ action: 'REVERSE_SALES_RETURN', description: `Reversed Sales Return ${result.returnNo}: ${reason}`, details: { id: result._id }, req });
    res.json(result);
  } catch (error) { res.status(statusFor(error)).json({ error: safeMessage(error, 'Unable to complete the sales return'), code: error.code || 'SALES_RETURN_REVERSAL_FAILED' }); }
});

module.exports = router;
