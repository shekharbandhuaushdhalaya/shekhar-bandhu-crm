const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const SmsTemplate = require('../../models/SmsTemplate');
const smsTemplateService = require('../../services/smsTemplateService');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { logAction } = require('../../utils/auditLogger');

const CATEGORIES = ['transactional', 'service', 'promotional', 'otp'];

const createSchema = z.object({
  name: z.string().min(1).max(80),
  body: z.string().min(1).max(1000),
  category: z.enum(CATEGORIES),
  entityId: z.string().max(60).optional(),
  senderId: z.string().max(20).optional(),
  notes: z.string().max(500).optional(),
}).strict();

const statusSchema = z.object({
  status: z.enum(['submitted', 'approved', 'rejected']),
  templateId: z.string().max(60).optional(),
  rejectedReason: z.string().max(500).optional(),
}).strict();

const router = express.Router();

// GET /api/sms-templates — the register, so a screen can show what may be sent.
router.get('/', authorize('sms:view'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.category) filter.category = String(req.query.category);
    const templates = await SmsTemplate.find(filter).sort({ name: 1 }).limit(200).lean();
    res.json(templates);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/sms-templates — register a draft. Nothing can send until the operator approves it.
router.post('/', authorize('sms:manage'), idempotency, validate(createSchema), async (req, res) => {
  try {
    const template = await SmsTemplate.create({
      name: req.body.name.trim(),
      body: req.body.body.trim(),
      category: req.body.category,
      entityId: req.body.entityId || '',
      senderId: req.body.senderId || '',
      notes: req.body.notes || '',
      status: 'draft',
    });
    res.status(201).json(template);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to register the SMS template' });
  }
});

// PATCH /api/sms-templates/:name/status — record what the operator decided.
// Approval is the only status that lets a send through, so it is its own permission.
router.patch('/:name/status', authorize('sms:approve'), idempotency, validate(statusSchema), async (req, res) => {
  try {
    const template = await smsTemplateService.recordOperatorDecision({
      templateName: req.params.name,
      status: req.body.status,
      templateId: req.body.templateId,
      rejectedReason: req.body.rejectedReason,
      actor: req.user?.email || req.user?.name || String(req.user?._id || ''),
    });
    await logAction({
      action: `SMS_TEMPLATE_${req.body.status.toUpperCase()}`,
      description: `${template.name} (${template.category})`,
      details: { templateId: template.templateId, rejectedReason: template.rejectedReason },
      req,
    });
    res.json(template);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to record the template decision' });
  }
});

module.exports = router;
