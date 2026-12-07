const express = require('express');
const Campaign = require('../../models/Campaign');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { escapeRegex } = require('../../utils/escapeRegex');

const router = express.Router();

// GET /api/campaigns — List campaigns
router.get('/', authorize('campaign:view'), async (req, res) => {
  try {
    const { search, status, platform } = req.query;
    const filter = {};
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) filter.name = { $regex: escapeRegex(safeSearch), $options: 'i' };
    if (typeof status === 'string' && status) filter.status = status;
    if (typeof platform === 'string' && platform) filter.platform = platform;
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const query = Campaign.find(filter).populate('createdBy', 'name email').sort({ createdAt: -1 });
    if (!paginated) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Campaign.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/campaigns/:id — Get single campaign
router.get('/:id', authorize('campaign:view'), async (req, res) => {
  try {
    const campaign = await Campaign.findById(req.params.id)
      .populate('createdBy', 'name email')
      .lean();
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.io) {
      req.io.emit('campaign_updated', { type: 'updated', id: campaign._id });
    }
    res.json(campaign);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns — Create campaign
router.post('/', authorize('campaign:create'), validate(schemas.campaignSchema), idempotency, async (req, res) => {
  try {
    const { name, platform, status, startDate, endDate, budget, targetAudience, content, notes } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Campaign name is required' });
    }
    const campaign = await Campaign.create({
      name: name.trim(),
      platform: platform || 'social_media',
      status: status || 'draft',
      startDate: startDate || null,
      endDate: endDate || null,
      budget: budget || 0,
      targetAudience: targetAudience || '',
      content: content || '',
      notes: notes || '',
      createdBy: req.user.id,
    });
    const populated = await Campaign.findById(campaign._id)
      .populate('createdBy', 'name email')
      .lean();
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/campaigns/:id — Update campaign
router.put('/:id', authorize('campaign:edit'), validate(schemas.campaignSchema.partial()), idempotency, async (req, res) => {
  try {
    const allowed = ['name', 'platform', 'status', 'startDate', 'endDate', 'budget', 'spent', 'targetAudience', 'content', 'notes', 'analytics'];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (updates.name !== undefined) updates.name = updates.name.trim();
    const campaign = await Campaign.findOneAndUpdate({ _id: { $eq: req.params.id } }, { $set: updates }, { new: true, runValidators: true })
      .populate('createdBy', 'name email')
      .lean();
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    res.json(campaign);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/:id/launch — Launch/publish a campaign
router.post('/:id/launch', authorize('campaign:publish'), idempotency, async (req, res) => {
  try {
    const campaign = await Campaign.findOneAndUpdate(
      { _id: { $eq: req.params.id } }, 
      { status: 'running', launchedAt: new Date() },
      { new: true }
    ).populate('createdBy', 'name email').lean();
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    res.json(campaign);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/:id/pause — Pause a running campaign
router.post('/:id/pause', authorize('campaign:publish'), idempotency, async (req, res) => {
  try {
    const campaign = await Campaign.findOneAndUpdate(
      { _id: { $eq: req.params.id } }, 
      { status: 'paused' },
      { new: true }
    ).populate('createdBy', 'name email').lean();
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    res.json(campaign);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/:id/complete — Mark campaign as completed
router.post('/:id/complete', authorize('campaign:publish'), idempotency, async (req, res) => {
  try {
    const campaign = await Campaign.findOneAndUpdate(
      { _id: { $eq: req.params.id } }, 
      { status: 'completed', completedAt: new Date() },
      { new: true }
    ).populate('createdBy', 'name email').lean();
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    res.json(campaign);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/campaigns/:id — Delete campaign
router.delete('/:id', authorize('campaign:delete'), idempotency, async (req, res) => {
  try {
    const campaign = await Campaign.findOneAndDelete({ _id: { $eq: req.params.id } });
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    if (req.io) {
      req.io.emit('campaign_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Campaign deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
