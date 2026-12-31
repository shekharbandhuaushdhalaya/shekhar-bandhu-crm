const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const Campaign = require('../../models/Campaign');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');
const { canSeeCampaignAnalytics, stripCampaignAnalytics } = require('../../utils/campaignAnalytics');
const { getFirmId } = require('../../utils/tenantContext');
const campaignSpendService = require('../../services/campaignSpendService');
const { respondWithError } = require('../../utils/httpErrors');
const { readPagination, hasPagination } = require('../../utils/queryInput');

const spendSchemas = {
  record: z.object({
    amount: z.coerce.number().positive().max(100000000),
    date: z.coerce.date().optional(),
    vendorName: z.string().trim().max(200).optional(),
    paymentMode: z.enum(['cash', 'bank_transfer', 'upi', 'cheque']).optional(),
    reference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(1000).optional(),
  }),
  reverse: z.object({
    reason: z.string().trim().min(10).max(1000),
  }),
};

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
    const paginated = hasPagination(req.query);
    const { page, limit } = readPagination(req.query, { defaultLimit: 50 });
    
    const canSeeAnalytics = await canSeeCampaignAnalytics(req);
    const shape = (rows) => (canSeeAnalytics ? rows : stripCampaignAnalytics(rows));
    const query = Campaign.find(filter).populate('createdBy', 'name email').sort({ createdAt: -1 });
    if (!paginated) return res.json(shape(await query.lean()));
    const [items, total, sums] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Campaign.countDocuments(filter),
      // The dashboard's marketing tab prints budget and spend for every campaign, so the sums
      // travel with the page: a client that adds up its page reports a smaller, wrong total.
      Campaign.aggregate([
        { $match: filter },
        { $group: { _id: null, budget: { $sum: '$budget' }, spent: { $sum: '$spent' } } },
      ]),
    ]);
    res.json({
      items: shape(items),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      totals: { campaigns: total, budget: sums[0]?.budget || 0, spent: sums[0]?.spent || 0 },
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/campaigns/analytics — Performance across every campaign the firm has run
router.get('/analytics', authorize('campaign:analytics'), async (req, res) => {
  try {
    const firmId = req.user?.firmId || getFirmId();
    const match = firmId ? { firmId: new mongoose.Types.ObjectId(String(firmId)) } : {};
    const [totals] = await Campaign.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          campaigns: { $sum: 1 },
          budget: { $sum: '$budget' },
          spent: { $sum: '$spent' },
          impressions: { $sum: '$analytics.impressions' },
          clicks: { $sum: '$analytics.clicks' },
          leads: { $sum: '$analytics.leads' },
          conversions: { $sum: '$analytics.conversions' },
          revenue: { $sum: '$analytics.revenue' },
        },
      },
    ]);
    const byPlatform = await Campaign.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$platform',
          campaigns: { $sum: 1 },
          spent: { $sum: '$spent' },
          leads: { $sum: '$analytics.leads' },
          revenue: { $sum: '$analytics.revenue' },
        },
      },
      { $sort: { revenue: -1, campaigns: -1 } },
      { $limit: 20 },
    ]);
    const base = totals || { campaigns: 0, budget: 0, spent: 0, impressions: 0, clicks: 0, leads: 0, conversions: 0, revenue: 0 };
    const ratio = (numerator, denominator) => (denominator > 0 ? Number(((numerator / denominator) * 100).toFixed(2)) : 0);
    res.json({
      totals: {
        ...base,
        ctr: ratio(base.clicks, base.impressions),
        conversionRate: ratio(base.conversions, base.leads),
        returnOnSpend: base.spent > 0 ? Number((base.revenue / base.spent).toFixed(2)) : 0,
      },
      byPlatform: byPlatform.map(row => ({ platform: row._id || 'other', campaigns: row.campaigns, spent: row.spent, leads: row.leads, revenue: row.revenue })),
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    sendInternalError(err, req, res);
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
    res.json((await canSeeCampaignAnalytics(req)) ? campaign : stripCampaignAnalytics(campaign));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/campaigns — Create campaign
router.post('/', authorize('campaign:create'), validate(schemas.campaignSchema), idempotency, async (req, res) => {
  try {
    const { name, platform, status, startDate, endDate, budget, targetAudience, content, notes, analytics } = req.body;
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
      // A campaign imported with its history keeps the readings it was imported with; the
      // update route already accepts the same block.
      ...(analytics ? { analytics } : {}),
      createdBy: req.user.id,
    });
    const populated = await Campaign.findById(campaign._id)
      .populate('createdBy', 'name email')
      .lean();
    res.status(201).json(populated);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PUT /api/campaigns/:id — Update campaign
router.put('/:id', authorize('campaign:edit'), validate(schemas.campaignSchema.partial()), idempotency, async (req, res) => {
  try {
    // `spent` is not here: it is the sum of the campaign's spend lines, which each carry a
    // date, a vendor and a journal entry. A number typed into this field was the expense
    // nobody could find in the books.
    const allowed = ['name', 'platform', 'status', 'startDate', 'endDate', 'budget', 'targetAudience', 'content', 'notes', 'analytics'];
    const updates = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (updates.name !== undefined) updates.name = updates.name.trim();
    const campaign = await Campaign.findOneAndUpdate({ _id: { $eq: req.params.id } }, { $set: updates }, { returnDocument: 'after', runValidators: true })
      .populate('createdBy', 'name email')
      .lean();
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    res.json(campaign);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// Each transition names the statuses it may leave. A campaign in any other
// state answers 409 instead of being silently rewritten.
const TRANSITIONS = {
  launch: { from: ['draft', 'scheduled', 'paused'], set: () => ({ status: 'running', launchedAt: new Date() }) },
  pause: { from: ['running'], set: () => ({ status: 'paused' }) },
  complete: { from: ['running', 'paused'], set: () => ({ status: 'completed', completedAt: new Date() }) },
};

function transition(name) {
  const { from, set } = TRANSITIONS[name];
  return async (req, res) => {
    try {
      const filter = { _id: { $eq: req.params.id }, status: { $in: from } };
      const campaign = await Campaign.findOneAndUpdate(filter, { $set: set() }, { returnDocument: 'after' })
        .populate('createdBy', 'name email')
        .lean();
      if (campaign) return res.json(campaign);

      const current = await Campaign.findOne({ _id: { $eq: req.params.id } }).select('status').lean();
      if (!current) return res.status(404).json({ error: 'Campaign not found' });
      return res.status(409).json({
        error: `Cannot ${name} a campaign that is ${current.status}`,
        code: 'CAMPAIGN_INVALID_TRANSITION',
        status: current.status,
        allowedFrom: from,
      });
    } catch (err) {
      sendInternalError(err, req, res);
    }
  };
}

// POST /api/campaigns/:id/launch — Launch/publish a campaign
router.post('/:id/launch', authorize('campaign:publish'), idempotency, transition('launch'));

// POST /api/campaigns/:id/pause — Pause a running campaign
router.post('/:id/pause', authorize('campaign:publish'), idempotency, transition('pause'));

// POST /api/campaigns/:id/complete — Mark campaign as completed
router.post('/:id/complete', authorize('campaign:publish'), idempotency, transition('complete'));

// GET /api/campaigns/:id/spend — the payments recorded against this campaign.
router.get('/:id/spend', authorize('campaign:view'), async (req, res) => {
  try {
    res.json(await campaignSpendService.listSpend({ campaignId: req.params.id }));
  } catch (err) { sendInternalError(err, req, res); }
});

// POST /api/campaigns/:id/spend — record a payment; it posts to marketing expense.
router.post('/:id/spend', authorize('campaign:edit'), validate(spendSchemas.record), idempotency, async (req, res) => {
  try {
    const { amount, date, vendorName, paymentMode, reference, notes } = req.body;
    const spend = await campaignSpendService.recordSpend({
      campaignId: req.params.id,
      amount, date, vendorName, paymentMode, reference, notes,
      actor: { id: req.user?.id || req.user?._id, name: req.user?.name || '' },
    });
    const { totalSpent } = await campaignSpendService.listSpend({ campaignId: req.params.id });
    res.status(201).json({ spend, totalSpent });
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to record the campaign spend' }); }
});

// POST /api/campaigns/:id/spend/:spendId/reverse — reverse a line and its journal entry.
router.post('/:id/spend/:spendId/reverse', authorize('campaign:edit'), validate(spendSchemas.reverse), idempotency, async (req, res) => {
  try {
    const spend = await campaignSpendService.reverseSpend({
      campaignId: req.params.id,
      spendId: req.params.spendId,
      reason: req.body.reason,
      actor: { id: req.user?.id || req.user?._id, name: req.user?.name || '' },
    });
    const { totalSpent } = await campaignSpendService.listSpend({ campaignId: req.params.id });
    res.json({ spend, totalSpent });
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to reverse the campaign spend' }); }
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
    sendInternalError(err, req, res);
  }
});

module.exports = router;
