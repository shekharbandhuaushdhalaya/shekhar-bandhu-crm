const express = require('express');
const DebitNote = require('../../models/DebitNote');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');
const { parsePagination } = require('../../utils/pagination');
const { respondWithError } = require('../../utils/httpErrors');

const router = express.Router();

function escapeRegex(value) {
  return String(value).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}



// Historical read-only endpoint. New credit/debit adjustments use /api/credit-notes,
// whose unified model is the source used by GST returns and customer/vendor balances.
router.get('/', authorize('invoice:view'), async (req, res) => {
  try {
    const { partyId, status, search } = req.query;
    const filter = {};
    if (partyId) filter.partyId = { $eq: partyId };
    if (status) filter.status = { $eq: status };
    if (search && String(search).length > 100) return res.status(400).json({ error: 'Search text must be at most 100 characters' });
    if (search) filter.$or = [
      { debitNoteNo: { $regex: escapeRegex(search), $options: 'i' } },
      { partyName: { $regex: escapeRegex(search), $options: 'i' } },
      { invoiceNo: { $regex: escapeRegex(search), $options: 'i' } },
    ];
    const paginationRequested = req.query.page !== undefined || req.query.limit !== undefined;
    let pagination = null;
    if (paginationRequested) {
      try {
        pagination = parsePagination(req.query, { defaultLimit: 50, maxLimit: 500 });
      } catch (error) {
        if (error && error.code === 'INVALID_PAGINATION') {
          return respondWithError(res, error, req, {
            message: 'Unable to complete the debit note request',
            extra: error.field ? { field: error.field } : undefined,
          });
        }
        throw error;
      }
    }
    const query = DebitNote.find(filter).sort({ date: -1 });
    if (!paginationRequested) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip(pagination.skip).limit(pagination.limit).lean(),
      DebitNote.countDocuments(filter)
    ]);
    res.json({
      items,
      total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages: Math.ceil(total / pagination.limit)
    });
  } catch (err) { sendInternalError(err, req, res); }
});

router.get('/:id', authorize('invoice:view'), async (req, res) => {
  try {
    const note = await DebitNote.findById(req.params.id).lean();
    if (!note) return res.status(404).json({ error: 'Debit note not found' });
    res.json(note);
  } catch (err) { sendInternalError(err, req, res); }
});

function retired(_req, res) {
  return res.status(410).json({
    error: 'The legacy Debit Note workflow is read-only. Create debit adjustments from Credit / Debit Notes.',
    code: 'LEGACY_DEBIT_NOTE_RETIRED',
  });
}
router.post('/', authorize('invoice:create'), retired);
router.put('/:id', authorize('invoice:edit'), retired);
router.patch('/:id/finalize', authorize('invoice:edit'), retired);
router.patch('/:id/cancel', authorize('invoice:delete'), retired);
router.delete('/:id', authorize('invoice:delete'), retired);

module.exports = router;
