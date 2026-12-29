const express = require('express');
const { readDateRange } = require('../../utils/queryParams');
const { z } = require('zod');
const CreditNote = require('../../models/CreditNote');
const { escapeRegex } = require('../../utils/escapeRegex');
const Customer = require('../../models/Customer');
const Vendor = require('../../models/Vendor');
const Invoice = require('../../models/Invoice');
const SalesReturn = require('../../models/SalesReturn');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { withTransaction } = require('../../utils/withTransaction');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');
const documentPosting = require('../../services/documentPostingService');

async function generateNoteNo(type, session = null) {
  const prefix = type === 'credit_note' ? 'CN' : 'DN';
  return generateAtomicDocumentNumber(`noteNo_${prefix}`, `${prefix}-`, 6, session);
}

function money(value) { return Number(Number(value || 0).toFixed(2)); }

function validateFinalizableAmounts(note) {
  const fields = ['baseAmount', 'cgst', 'sgst', 'igst', 'totalAmount'];
  for (const field of fields) {
    const value = Number(note[field]);
    if (!Number.isFinite(value) || value < 0) {
      throw Object.assign(new Error(`Credit/debit note ${field} must be a finite non-negative amount`), {
        status: 400, code: 'INVALID_NOTE_AMOUNT_COMPONENT'
      });
    }
  }
  if (Number(note.cgst || 0) > 0 && Number(note.igst || 0) > 0 ||
      Number(note.sgst || 0) > 0 && Number(note.igst || 0) > 0) {
    throw Object.assign(new Error('A note cannot contain both IGST and CGST/SGST'), {
      status: 400, code: 'INVALID_NOTE_TAX_SPLIT'
    });
  }
  if (Number(note.cgst || 0) > 0 || Number(note.sgst || 0) > 0) {
    if (Math.abs(Number(note.cgst || 0) - Number(note.sgst || 0)) > 0.01) {
      throw Object.assign(new Error('CGST and SGST amounts must be equal'), {
        status: 400, code: 'INVALID_NOTE_TAX_SPLIT'
      });
    }
  }
  const expectedTotal = money(Number(note.baseAmount || 0) + Number(note.cgst || 0) +
    Number(note.sgst || 0) + Number(note.igst || 0));
  if (Math.abs(expectedTotal - Number(note.totalAmount || 0)) > 0.01) {
    throw Object.assign(new Error('Note total must equal taxable base plus recorded GST components'), {
      status: 400, code: 'NOTE_TOTAL_MISMATCH'
    });
  }
  if (String(note.reason || '').trim().length < 10) {
    throw Object.assign(new Error('A substantive credit/debit note reason of at least 10 characters is required'), {
      status: 400, code: 'NOTE_REASON_REQUIRED'
    });
  }
}

async function resolvePartyAndInvoice(note, session) {
  const isCustomer = note.partyType === 'Customer';
  const party = isCustomer
    ? await Customer.findById(note.partyId).session(session)
    : await Vendor.findById(note.partyId).session(session);
  if (!party) throw Object.assign(new Error(`${note.partyType} not found`), { status: 404, code: 'PARTY_NOT_FOUND' });

  let invoice = null;
  if (note.invoiceId) {
    invoice = await Invoice.findById(note.invoiceId).session(session);
    if (!invoice || !invoice.isFinalized) throw Object.assign(new Error('Linked finalized invoice not found'), { status: 409, code: 'INVOICE_NOT_FINALIZED' });
    if (isCustomer && (invoice.type !== 'sale' || String(invoice.customerId || '') !== String(party._id))) {
      throw Object.assign(new Error('Credit/debit note customer does not match the linked Sale Invoice'), { status: 409, code: 'PARTY_INVOICE_MISMATCH' });
    }
    if (!isCustomer && (invoice.type !== 'purchase' || String(invoice.vendorId || '') !== String(party._id))) {
      throw Object.assign(new Error('Credit/debit note vendor does not match the linked Purchase Invoice'), { status: 409, code: 'PARTY_INVOICE_MISMATCH' });
    }
    note.invoiceNo = invoice.invoiceNo || note.invoiceNo || '';
  }
  return { party, invoice, isCustomer };
}

function balanceFieldFor(isCustomer, invoice) {
  if (!isCustomer) return 'regularBalance';
  return invoice?.mode === 'cash' ? 'cashBalance' : 'regularBalance';
}

async function applyNoteBalance(note, direction, session) {
  const { party, invoice, isCustomer } = await resolvePartyAndInvoice(note, session);
  const field = balanceFieldFor(isCustomer, invoice);
  const amount = money(note.totalAmount);
  const noteDelta = note.type === 'credit_note' ? -amount : amount;
  party[field] = money(Number(party[field] || 0) + noteDelta * direction);
  await party.save({ session });
}

const creditNoteSchemas = {
  // The handler strips protected fields before Object.assign; the schema guards the shape.
  update: z.object({}).passthrough(),
  cancel: z.object({ reason: z.string().optional() }).passthrough().default({}),
};

const router = express.Router();

const { reconcileCreditNotes } = require('../../services/creditNoteReconciliation');
const { sendInternalError } = require('../../utils/sendInternalError');



router.get('/', authorize('invoice:view'), async (req, res) => {
  try {
    const { search, type, partyType, status } = req.query;
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
    const filter = {};
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = escapeRegex(safeSearch);
      filter.$or = [
        { noteNo: { $regex: searchPattern, $options: 'i' } },
        { partyName: { $regex: searchPattern, $options: 'i' } },
        { invoiceNo: { $regex: searchPattern, $options: 'i' } },
      ];
    }
    if (typeof type === 'string' && type !== 'all' && type.length <= 40) filter.type = type;
    if (typeof partyType === 'string' && partyType !== 'all' && partyType.length <= 40) filter.partyType = partyType;
    if (typeof status === 'string' && status !== 'all' && status.length <= 40) filter.status = status;
    const query = CreditNote.find(filter).sort({ date: -1, createdAt: -1 });
    if (paginated) {
      const [items, total] = await Promise.all([
        query.skip((page - 1) * limit).limit(limit).lean(),
        CreditNote.countDocuments(filter),
      ]);
      return res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
    }
    res.json(await query.lean());
  } catch (err) { sendInternalError(err, req, res); }
});

// GET /api/credit-notes/reconciliation — read-only integrity check for finalized/cancelled notes.
router.get('/reconciliation', authorize('invoice:view'), async (req, res) => {
  try {
    const { from: startDate, to: endDate } = readDateRange(req.query);
    if (typeof startDate !== 'string' || typeof endDate !== 'string') {
      return res.status(400).json({ error: 'A valid startDate and endDate are required' });
    }
    const from = new Date(startDate);
    const to = new Date(endDate);
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
      return res.status(400).json({ error: 'Invalid reconciliation date range' });
    }

    const notes = await CreditNote.find({
      status: { $in: ['finalized', 'cancelled'] },
      date: { $gte: from, $lte: to }
    }).select('_id type partyType partyId invoiceId baseAmount cgst sgst igst totalAmount status')
      .lean();

    const customerIds = [...new Set(notes.filter(note => note.partyType === 'Customer').map(note => String(note.partyId)))];
    const vendorIds = [...new Set(notes.filter(note => note.partyType === 'Vendor').map(note => String(note.partyId)))];
    const invoiceIds = [...new Set(notes.map(note => String(note.invoiceId || '')).filter(Boolean))];
    const [customers, vendors, invoices] = await Promise.all([
      customerIds.length ? Customer.find({ _id: { $in: customerIds } }).select('_id').lean() : [],
      vendorIds.length ? Vendor.find({ _id: { $in: vendorIds } }).select('_id').lean() : [],
      // unbounded-ok: $in over the invoice ids of the credit notes on this page.
      invoiceIds.length ? Invoice.find({ _id: { $in: invoiceIds } })
        .select('_id isFinalized type customerId vendorId').lean() : []
    ]);

    const result = reconcileCreditNotes(notes, [
      ...customers.map(party => ({ ...party, partyType: 'Customer' })),
      ...vendors.map(party => ({ ...party, partyType: 'Vendor' }))
    ], invoices);
    return res.json(result);
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to reconcile credit/debit note integrity' });
  }
});

router.get('/:id', authorize('invoice:view'), async (req, res) => {
  try {
    const note = await CreditNote.findById(req.params.id).lean();
    if (!note) return res.status(404).json({ error: 'Note not found' });
    res.json(note);
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/', authorize('invoice:create'), validate(schemas.creditNoteSchema), idempotency, async (req, res) => {
  try {
    const type = req.body.type || 'credit_note';
    const data = { ...req.body, noteNo: req.body.noteNo || await generateNoteNo(type), type, status: 'draft', createdBy: req.user?.id || req.user?._id || null };
    const note = await CreditNote.create(data);
    if (req.io) req.io.emit('credit_note_updated', { type: 'created', id: note._id });
    res.status(201).json(note);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the credit note request' }); }
});

router.put('/:id', authorize('invoice:edit'), idempotency, validate(creditNoteSchemas.update), async (req, res) => {
  try {
    const note = await CreditNote.findById(req.params.id);
    if (!note) return res.status(404).json({ error: 'Note not found' });
    if (note.status !== 'draft') return res.status(409).json({ error: 'Only draft notes can be edited' });
    const protectedFields = ['noteNo', 'status', 'createdBy', 'finalizedBy', 'finalizedAt'];
    for (const field of protectedFields) delete req.body[field];
    Object.assign(note, req.body);
    await note.save();
    if (req.io) req.io.emit('credit_note_updated', { type: 'updated', id: note._id });
    res.json(note);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the credit note request' }); }
});

router.patch('/:id/finalize', authorize('invoice:finalize'), idempotency, async (req, res) => {
  try {
    const note = await withTransaction(async session => {
      const locked = await CreditNote.findById(req.params.id).session(session);
      if (!locked) throw Object.assign(new Error('Note not found'), { status: 404, code: 'NOTE_NOT_FOUND' });
      if (locked.status !== 'draft') throw Object.assign(new Error('Only draft notes can be finalized'), { status: 409, code: 'NOTE_NOT_DRAFT' });
      const actorId = req.user?.id || req.user?._id;
      if (locked.createdBy && actorId && String(locked.createdBy) === String(actorId)) {
        throw Object.assign(new Error('The person who created the credit/debit note cannot independently finalize it'), { status: 403, code: 'NOTE_FINALIZATION_MAKER_CHECKER_REQUIRED' });
      }
      if (!(Number(locked.totalAmount || 0) > 0)) throw Object.assign(new Error('Note amount must be greater than zero'), { status: 400, code: 'INVALID_NOTE_AMOUNT' });
      validateFinalizableAmounts(locked);
      await applyNoteBalance(locked, 1, session);
      locked.status = 'finalized';
      locked.finalizedBy = actorId || null;
      locked.finalizedAt = new Date();
      await locked.save({ session });
      // A note that never reaches the ledger leaves the books disagreeing with the paperwork.
      await documentPosting.postNote({ note: locked, session, postedBy: actorId || null });
      return locked;
    });
    if (req.io) req.io.emit('credit_note_updated', { type: 'finalized', id: note._id });
    res.json(note);
  } catch (err) { res.status(err.status || 500).json({ error: safeMessage(err, 'Unable to complete the credit note operation'), code: err.code }); }
});

router.patch('/:id/cancel', authorize('invoice:delete'), idempotency, validate(creditNoteSchemas.cancel), async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = String(req.user?.name || req.user?.email || '').trim();
    const reason = String(req.body?.reason || '').trim();
    if (!actorId || !actorName || reason.length < 10) {
      return res.status(400).json({ error: 'Authenticated cancellation identity and a substantive reason of at least 10 characters are required', code: 'NOTE_CANCELLATION_EVIDENCE_REQUIRED' });
    }
    const note = await withTransaction(async session => {
      const locked = await CreditNote.findById(req.params.id).session(session);
      if (!locked) throw Object.assign(new Error('Note not found'), { status: 404, code: 'NOTE_NOT_FOUND' });
      if (locked.status !== 'finalized') throw Object.assign(new Error('Only finalized notes can be cancelled'), { status: 409, code: 'NOTE_NOT_FINALIZED' });
      if ([locked.createdBy, locked.finalizedBy].some(userId => userId && String(userId) === String(actorId))) {
        throw Object.assign(new Error('The note creator or finalizer cannot independently cancel the same credit/debit note'), { status: 403, code: 'NOTE_CANCELLATION_MAKER_CHECKER_REQUIRED' });
      }
      const linkedReturn = await SalesReturn.exists({ creditNoteId: locked._id, status: { $in: ['posted', 'reversed'] } }).session(session);
      if (linkedReturn) throw Object.assign(new Error('This credit note is controlled by a Sales Return. Reverse the Sales Return instead.'), { status: 409, code: 'SALES_RETURN_CONTROLS_NOTE' });
      await applyNoteBalance(locked, -1, session);
      locked.status = 'cancelled';
      locked.cancelledBy = actorId;
      locked.cancelledByName = actorName;
      locked.cancelledAt = new Date();
      locked.cancellationReason = reason.slice(0, 1000);
      await locked.save({ session });
      await documentPosting.reverseDocument({
        sourceType: locked.type === 'debit_note' ? 'debit_note' : 'credit_note',
        sourceId: locked._id,
        reason,
        postedBy: actorId,
        session,
      });
      return locked;
    });
    if (req.io) req.io.emit('credit_note_updated', { type: 'cancelled', id: note._id });
    res.json(note);
  } catch (err) { res.status(err.status || 500).json({ error: safeMessage(err, 'Unable to complete the credit note operation'), code: err.code }); }
});

module.exports = router;
