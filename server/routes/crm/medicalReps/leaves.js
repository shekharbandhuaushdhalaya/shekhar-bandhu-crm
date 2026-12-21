const express = require('express');
const MrLeave = require('../../../models/MrLeave');
const { authorize } = require('../../../middleware/authorize');
const idempotency = require('../../../middleware/idempotency');
const logger = require('../../../utils/logger');
const mrSchemas = require('../../../validation/mrSchemas');
const { parsePagination } = require('../../../utils/pagination');
const { requireMrBodyScope } = require('../../../middleware/requireMrScope');
const { requireMrOrganizationScope } = require('../../../middleware/requireMrScope');
const { requireMrQueryScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { sendWhatsAppNotification } = require('../../../utils/whatsappService');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// ─── MR Leave Management System ───

// POST /api/medical-reps/leaves — Apply for planned/sick/casual leave
router.post('/leaves', authorize('mr:attendance'), requireMrBodyScope('mrId'), validate(schemas.mrLeaveSchema), idempotency, async (req, res) => {
  try {
    const leave = await MrLeave.create(req.body);
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'leave_applied', id: leave._id });
    }
    res.status(201).json(leave);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// GET /api/medical-reps/leaves — List MR leaves
router.get('/leaves', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {
    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.query.status !== undefined && (typeof req.query.status !== 'string' || !['pending', 'approved', 'rejected'].includes(req.query.status))) return res.status(400).json({ error: 'Invalid leave status' });
    const { mrId, status } = req.query;
    const filter = {};
    if (mrId) filter.mrId = { $eq: mrId };
    if (status && status !== 'all') filter.status = { $eq: status };

    // Leave history grows over time. Keep the legacy array response while
    // bounding every read; callers can opt into pages without a shape change.
    // The 1,000 default preserves existing clients for normal firm-sized data.
    const pagination = parsePagination(req.query, { defaultLimit: 1000, maxLimit: 1000 });
    const [leaves, total] = await Promise.all([
      MrLeave.find(filter)
        .populate('mrId', 'name code territory')
        .sort({ startDate: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      MrLeave.countDocuments(filter)
    ]);
    res.set('X-Total-Count', String(total));
    if (pagination.limit === 1000 && total > pagination.skip + pagination.limit) {
      logger.warn(JSON.stringify({
        level: 'warn',
        event: 'mr_leave_list_ceiling_reached',
        requestId: req.requestId,
        path: req.path,
        total,
        page: pagination.page,
        limit: pagination.limit
      }));
    }
    return res.json(leaves);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    return sendInternalError(err, req, res);
  }
});

// PUT /api/medical-reps/leaves/:id/status — Approve or Reject MR Leave Application
router.put('/leaves/:id/status', authorize('mr:edit'), requireMrOrganizationScope(), idempotency, validate(mrSchemas.decision), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid leave identifier' });
    const { status, rejectionReason } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be approved or rejected' });
    }

    if (rejectionReason !== undefined && (typeof rejectionReason !== 'string' || rejectionReason.length > 1000)) {
      return res.status(400).json({ error: 'Invalid leave rejection reason' });
    }
    const leave = await MrLeave.findOneAndUpdate(
      { _id: { $eq: req.params.id } },
      { $set: {
        status,
        approvedBy: req.user ? req.user.id : null,
        approvedAt: new Date(),
        rejectionReason: rejectionReason || ''
      } },
      { returnDocument: 'after' }
    ).populate('mrId', 'name phone');

    if (!leave) return res.status(404).json({ error: 'Leave record not found' });

    // Send WhatsApp notification to MR
    if (leave.mrId && leave.mrId.phone) {
      const msg = `Your Leave Application (${leave.leaveType.toUpperCase()}) from ${new Date(leave.startDate).toLocaleDateString()} to ${new Date(leave.endDate).toLocaleDateString()} has been ${status.toUpperCase()}.${status === 'rejected' ? ` Reason: ${rejectionReason}` : ''}`;
      sendWhatsAppNotification(leave.mrId.phone, msg, { purpose: 'service', partyType: 'User', source: 'leave_notice' });
    }

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'leave_status', id: leave._id });
    }
    res.json(leave);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

module.exports = router;
