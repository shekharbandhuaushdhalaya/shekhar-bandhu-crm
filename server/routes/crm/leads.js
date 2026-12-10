const express = require('express');
const mongoose = require('mongoose');
const Lead = require('../../models/Lead');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();
const LEAD_STAGES = ['lead', 'qualification', 'proposal', 'negotiation', 'won', 'lost'];
const PROBABILITY_BY_STAGE = { lead: 20, qualification: 40, proposal: 60, negotiation: 80, won: 100, lost: 0 };
const MAX_PAGE_SIZE = 100;

// GET /api/leads — List lead opportunities
router.get('/', authorize('contact:view'), async (req, res) => {
  try {
    const allowedQueryKeys = new Set(['stage', 'search', 'page', 'limit']);
    if (Object.keys(req.query || {}).some(key => !allowedQueryKeys.has(key))) {
      return res.status(400).json({ error: 'Unsupported lead list query parameter' });
    }
    const { stage, search, page, limit } = req.query;
    const filter = {};
    if (stage !== undefined && stage !== 'all') {
      if (typeof stage !== 'string' || !LEAD_STAGES.includes(stage)) {
        return res.status(400).json({ error: 'Invalid lead stage filter' });
      }
      filter.stage = stage;
    }
    if (search !== undefined) {
      if (typeof search !== 'string') return res.status(400).json({ error: 'Invalid lead search filter' });
      const safeSearch = search.trim().slice(0, 100);
      if (safeSearch) {
        const pattern = escapeRegex(safeSearch);
        filter.$or = [
          { title: { $regex: pattern, $options: 'i' } },
          { customerName: { $regex: pattern, $options: 'i' } }
        ];
      }
    }

    const isPaginated = page !== undefined || limit !== undefined;
    let pageNum = 1;
    let limitNum = 50;
    if (isPaginated) {
      pageNum = page === undefined ? 1 : Number(page);
      limitNum = limit === undefined ? 50 : Number(limit);
      if (!Number.isInteger(pageNum) || pageNum < 1 ||
          !Number.isInteger(limitNum) || limitNum < 1 || limitNum > MAX_PAGE_SIZE) {
        return res.status(400).json({ error: 'page must be a positive integer and limit must be between 1 and 100' });
      }
    }

    let query = Lead.find(filter)
      .select('title customerName dealValue stage winProbability expectedCloseDate notes lostReason createdAt updatedAt')
      .sort({ updatedAt: -1 });

    if (isPaginated) {
      query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    }

    const leads = await query.lean();

    if (isPaginated) {
      const total = await Lead.countDocuments(filter);
      return res.json({
        data: leads,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      });
    }

    res.json(leads);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/leads — Create new lead opportunity
router.post('/', authorize('contact:create'), idempotency, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    if (!title || !customerName) {
      return res.status(400).json({ error: 'title and customerName are required' });
    }
    if (title.length > 200 || customerName.length > 160) {
      return res.status(400).json({ error: 'title must be at most 200 characters and customerName at most 160 characters' });
    }

    const stage = body.stage === undefined ? 'lead' : body.stage;
    if (typeof stage !== 'string' || !LEAD_STAGES.includes(stage)) {
      return res.status(400).json({ error: 'Invalid lead stage' });
    }
    const dealValue = body.dealValue === undefined || body.dealValue === '' ? 0 : Number(body.dealValue);
    if (!Number.isFinite(dealValue) || dealValue < 0) {
      return res.status(400).json({ error: 'dealValue must be a finite non-negative number' });
    }
    const winProbability = body.winProbability === undefined
      ? PROBABILITY_BY_STAGE[stage] : Number(body.winProbability);
    if (!Number.isFinite(winProbability) || winProbability < 0 || winProbability > 100) {
      return res.status(400).json({ error: 'winProbability must be between 0 and 100' });
    }
    let expectedCloseDate = null;
    if (body.expectedCloseDate !== undefined && body.expectedCloseDate !== null && body.expectedCloseDate !== '') {
      expectedCloseDate = new Date(body.expectedCloseDate);
      if (Number.isNaN(expectedCloseDate.getTime())) {
        return res.status(400).json({ error: 'expectedCloseDate must be a valid date' });
      }
    }
    for (const field of ['notes', 'source', 'contactPhone', 'contactEmail']) {
      if (body[field] !== undefined && typeof body[field] !== 'string') {
        return res.status(400).json({ error: field + ' must be a string' });
      }
      if (typeof body[field] === 'string' && body[field].length > (field === 'notes' ? 5000 : 200)) {
        return res.status(400).json({ error: field + ' is too long' });
      }
    }

    // Explicitly map accepted fields so clients cannot set internal or tenant metadata.
    const lead = await Lead.create({
      title,
      customerName,
      dealValue,
      stage,
      winProbability,
      expectedCloseDate,
      notes: body.notes || '',
      source: body.source || 'Direct',
      contactPhone: body.contactPhone || '',
      contactEmail: body.contactEmail || ''
    });

    if (req.io) req.io.emit('lead_updated', { type: 'created', lead });
    res.status(201).json(lead);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/leads/:id/stage — Move lead to new stage
router.patch('/:id/stage', authorize('contact:edit'), idempotency, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid lead identifier' });
    }
    const { stage, lostReason } = req.body || {};
    if (typeof stage !== 'string' || !LEAD_STAGES.includes(stage)) {
      return res.status(400).json({ error: 'Invalid lead stage' });
    }
    if (lostReason !== undefined && (typeof lostReason !== 'string' || lostReason.length > 1000)) {
      return res.status(400).json({ error: 'lostReason must be a string of at most 1000 characters' });
    }
    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead opportunity not found' });

    lead.stage = stage;
    lead.winProbability = PROBABILITY_BY_STAGE[stage];
    if (stage === 'lost') lead.lostReason = (lostReason || '').trim();
    else if (lead.lostReason) lead.lostReason = '';

    await lead.save();
    if (req.io) req.io.emit('lead_updated', { type: 'stage_changed', lead });
    res.json(lead);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
