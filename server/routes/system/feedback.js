const express = require('express');
const router = express.Router();
const Feedback = require('../../models/Feedback');
const { feedbackCreateSchema, feedbackUpdateSchema } = require('../../validation/schemas');
const { logAction } = require('../../utils/auditLogger');
const { sendInternalError } = require('../../utils/sendInternalError');

const isAdmin = (req) => Boolean(req.user && req.user.role === 'admin');

const reject = (res, parsed) => res.status(400).json({
  error: parsed.error.issues[0].message,
  code: 'VALIDATION_ERROR',
  fields: parsed.error.flatten().fieldErrors,
});

// POST /api/feedback — anyone signed in can say what went wrong, from the screen they were on.
router.post('/', async (req, res) => {
  try {
    const parsed = feedbackCreateSchema.safeParse(req.body);
    if (!parsed.success) return reject(res, parsed);
    const { screen, category, severity, message } = parsed.data;

    const feedback = await Feedback.create({
      userId: req.user.id,
      userName: req.user.name || '',
      role: req.user.role || '',
      screen,
      category,
      severity,
      message,
    });
    res.status(201).json(feedback);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/feedback — your own reports; an admin asking for scope=all reads everyone's.
router.get('/', async (req, res) => {
  try {
    const wantsAll = req.query.scope === 'all';
    if (wantsAll && !isAdmin(req)) return res.status(403).json({ error: 'Only an admin can read every report.' });
    const items = await Feedback.find(wantsAll ? {} : { userId: req.user.id })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    res.json({ items, total: items.length });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/feedback/:id — an admin triages: a status and one reply.
router.patch('/:id', async (req, res) => {
  try {
    if (!isAdmin(req)) return res.status(403).json({ error: 'Only an admin can change a report.' });
    const parsed = feedbackUpdateSchema.safeParse(req.body);
    if (!parsed.success) return reject(res, parsed);

    const feedback = await Feedback.findById(req.params.id);
    if (!feedback) return res.status(404).json({ error: 'Feedback not found.' });

    if (parsed.data.status) feedback.status = parsed.data.status;
    if (typeof parsed.data.reply === 'string') feedback.reply = parsed.data.reply;
    feedback.handledBy = req.user.name || req.user.email || String(req.user.id);
    feedback.handledAt = new Date();
    await feedback.save();

    await logAction({
      action: 'FEEDBACK_UPDATED',
      description: `Feedback ${feedback._id} set to ${feedback.status}`,
      req,
    });
    res.json(feedback);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
