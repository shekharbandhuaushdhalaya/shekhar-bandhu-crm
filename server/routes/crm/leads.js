const express = require('express');
const mongoose = require('mongoose');
const Lead = require('../../models/Lead');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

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
router.post('/', authorize('contact:create'), validate(schemas.leadSchema), idempotency, async (req, res) => {
  try {
    const { title, customerName, stage, dealValue, expectedCloseDate, notes, source, contactPhone, contactEmail } = req.body;
    const winProbability = req.body.winProbability === undefined ? PROBABILITY_BY_STAGE[stage] : req.body.winProbability;

    // Explicitly map accepted fields so clients cannot set internal or tenant metadata.
    const lead = await Lead.create({
      title,
      customerName,
      dealValue,
      stage,
      winProbability,
      expectedCloseDate: expectedCloseDate || null,
      notes,
      source,
      contactPhone,
      contactEmail
    });

    if (req.io) req.io.emit('lead_updated', { type: 'created', lead });
    res.status(201).json(lead);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the lead request' });
  }
});

// PATCH /api/leads/:id/stage — Move lead to new stage
router.patch('/:id/stage', authorize('contact:edit'), validate(schemas.leadStageSchema), idempotency, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid lead identifier' });
    }
    const { stage, lostReason } = req.body;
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
    respondWithError(res, err, req, { message: 'Unable to complete the lead request' });
  }
});

module.exports = router;
