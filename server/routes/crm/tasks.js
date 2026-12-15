const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const Task = require('../../models/Task');
const Contact = require('../../models/Contact');
const Lead = require('../../models/Lead');
const Notification = require('../../models/Notification');
const Firm = require('../../models/Firm');
const { resolveTaskOverduePolicy } = require('../../services/taskOverduePolicy');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');

const taskSchemas = {
  reminderPolicy: z.object({ enabled: z.boolean().optional(), escalationAfterHours: z.number().optional() }).passthrough(),
  assign: z.object({ assignedTo: z.string().nullable().optional() }).passthrough().default({}),
  status: z.object({ status: z.string().optional() }).passthrough().default({}),
};

const router = express.Router();
const TASK_STATUSES = ['pending', 'in_progress', 'completed'];
const MAX_PAGE_SIZE = 100;

function resetOverdueReminderState(task) {
  task.overdueNotifiedAt = null;
  task.overdueReminderPolicyVersion = null;
  task.overdueEscalatedAt = null;
  task.overdueEscalationPolicyVersion = null;
}

function validOptionalObjectId(value) {
  return value === null || value === undefined || value === '' || mongoose.Types.ObjectId.isValid(value);
}

async function validateTaskLinks({ contactId, leadId }) {
  if (contactId && !(await Contact.exists({ _id: new mongoose.Types.ObjectId(contactId) }))) {
    const error = new Error('Linked contact was not found in the current firm');
    error.status = 404;
    throw error;
  }
  if (leadId && !(await Lead.exists({ _id: new mongoose.Types.ObjectId(leadId) }))) {
    const error = new Error('Linked lead was not found in the current firm');
    error.status = 404;
    throw error;
  }
}

function taskPayload(body, currentUserId, isCreate = false) {
  const payload = {};
  for (const key of ['title', 'dueDate', 'priority', 'contactId', 'leadId', 'assignedTo']) {
    if (body[key] !== undefined) payload[key] = body[key] === '' ? null : body[key];
  }
  if (body.description !== undefined) payload.desc = body.description;
  if (body.status !== undefined) {
    payload.status = body.status;
    payload.completed = body.status === 'completed';
    payload.completedAt = body.status === 'completed' ? new Date() : null;
  }
  if (isCreate) {
    payload.status = body.status || 'pending';
    payload.completed = payload.status === 'completed';
    payload.assignedBy = payload.assignedTo && currentUserId ? currentUserId : null;
  }
  return payload;
}

// Firm-owned reminder policy. Only RBAC managers can change the policy for their active firm.
router.get('/reminder-policy', authorize('task:view'), async (req, res) => {
  try {
    if (!req.user?.firmId) return res.status(403).json({ error: 'Firm context is required' });
    const firm = await Firm.findById(req.user.firmId).select('settings').lean();
    if (!firm) return res.status(404).json({ error: 'Firm not found' });
    const policy = resolveTaskOverduePolicy(firm.settings || {});
    res.json({
      enabled: policy.enabled,
      escalationAfterHours: policy.escalationAfterHours,
      escalationRecipient: policy.escalationRecipient,
      version: policy.version
    });
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to retrieve reminder policy' });
  }
});

router.put('/reminder-policy', authorize('rbac:manage'), idempotency, validate(taskSchemas.reminderPolicy), async (req, res) => {
  try {
    if (!req.user?.firmId) return res.status(403).json({ error: 'Firm context is required' });
    const body = req.body || {};
    if (Object.keys(body).some(key => !['enabled', 'escalationAfterHours'].includes(key)) ||
        typeof body.enabled !== 'boolean' ||
        !Number.isSafeInteger(body.escalationAfterHours) ||
        body.escalationAfterHours < 24 || body.escalationAfterHours > 720) {
      return res.status(400).json({
        error: 'enabled must be boolean and escalationAfterHours must be an integer from 24 to 720'
      });
    }
    const firm = await Firm.findById(req.user.firmId);
    if (!firm) return res.status(404).json({ error: 'Firm not found' });
    const settings = firm.settings && typeof firm.settings === 'object' ? { ...firm.settings } : {};
    const current = settings.taskOverduePolicy && typeof settings.taskOverduePolicy === 'object'
      ? settings.taskOverduePolicy : {};
    settings.taskOverduePolicy = {
      enabled: body.enabled,
      escalationAfterHours: body.escalationAfterHours,
      revision: (Number.isSafeInteger(current.revision) && current.revision > 0 ? current.revision : 0) + 1
    };
    firm.settings = settings;
    firm.markModified('settings');
    await firm.save();
    const policy = resolveTaskOverduePolicy(settings);
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'UPDATE_TASK_REMINDER_POLICY',
      description: `Updated task reminder policy (enabled: ${policy.enabled}, escalation: ${policy.escalationAfterHours} hours)`,
      req
    });
    res.json({
      enabled: policy.enabled,
      escalationAfterHours: policy.escalationAfterHours,
      escalationRecipient: policy.escalationRecipient,
      version: policy.version
    });
  } catch (err) {
    sendInternalError(err, req, res, { message: 'Unable to update reminder policy' });
  }
});

// GET /api/tasks — bounded task list with legacy filters and lead/contact context.
router.get('/', authorize('task:view'), async (req, res) => {
  try {
    const allowed = new Set(['filter', 'assignedTo', 'leadId', 'contactId', 'page', 'limit']);
    if (Object.keys(req.query || {}).some(key => !allowed.has(key))) {
      return res.status(400).json({ error: 'Unsupported task list query parameter', code: 'INVALID_TASK_FILTER' });
    }
    const { filter, assignedTo, leadId, contactId, page, limit } = req.query;
    const query = {};
    if (filter !== undefined) {
      if (typeof filter !== 'string' || !['pending', 'in_progress', 'completed', 'overdue'].includes(filter)) {
        return res.status(400).json({ error: 'Invalid task status filter', code: 'INVALID_TASK_FILTER' });
      }
      if (filter === 'overdue') {
        query.completed = false;
        query.dueDate = { $lt: new Date() };
      } else if (filter === 'completed') {
        query.$or = [{ status: 'completed' }, { status: { $exists: false }, completed: true }];
      } else if (filter === 'pending') {
        query.$or = [{ status: 'pending' }, { status: { $exists: false }, completed: false }];
      } else {
        query.status = 'in_progress';
      }
    }
    if (assignedTo !== undefined) {
      if (typeof assignedTo !== 'string') return res.status(400).json({ error: 'Invalid assignee filter' });
      if (assignedTo === 'me') {
        if (!req.user?.id && !req.user?._id) return res.status(401).json({ error: 'Authenticated user is required' });
        query.assignedTo = req.user.id || req.user._id;
      } else {
        if (!mongoose.Types.ObjectId.isValid(assignedTo)) return res.status(400).json({ error: 'Invalid assignee identifier' });
        query.assignedTo = assignedTo;
      }
    }
    for (const [key, value] of [['leadId', leadId], ['contactId', contactId]]) {
      if (value !== undefined) {
        if (typeof value !== 'string' || !mongoose.Types.ObjectId.isValid(value)) return res.status(400).json({ error: 'Invalid ' + key });
        query[key] = value;
      }
    }
    const paginated = page !== undefined || limit !== undefined;
    let pageNum = 1, limitNum = 50;
    if (paginated) {
      pageNum = page === undefined ? 1 : Number(page);
      limitNum = limit === undefined ? 50 : Number(limit);
      if (!Number.isSafeInteger(pageNum) || pageNum < 1 || !Number.isSafeInteger(limitNum) || limitNum < 1 || limitNum > MAX_PAGE_SIZE) {
        return res.status(400).json({ error: 'page must be positive and limit must be between 1 and 100', code: 'INVALID_TASK_PAGINATION' });
      }
    }
    let find = Task.find(query)
      .populate('assignedTo', 'name email role')
      .populate('assignedBy', 'name email role')
      .populate('contactId', 'name company')
      .populate('leadId', 'title customerName stage')
      .sort({ dueDate: 1 });
    if (paginated) find = find.skip((pageNum - 1) * limitNum).limit(limitNum);
    const tasks = await find.lean();
    const now = new Date();
    const data = tasks.map(task => ({
      ...task,
      status: task.status || (task.completed ? 'completed' : 'pending'),
      description: task.desc || '',
      isOverdue: !task.completed && Boolean(task.dueDate) && new Date(task.dueDate) < now
    }));
    if (paginated) {
      const total = await Task.countDocuments(query);
      return res.json({ data, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
    }
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ error: safeMessage(err, 'Unable to complete the task operation') });
  }
});

// POST /api/tasks — create a follow-up task linked to a contact and/or lead.
router.post('/', authorize('task:create'), validate(schemas.taskSchema), idempotency, async (req, res) => {
  try {
    const body = req.body;
    if (!validOptionalObjectId(body.contactId) || !validOptionalObjectId(body.leadId)) {
      return res.status(400).json({ error: 'Linked contact and lead identifiers must be valid' });
    }
    await validateTaskLinks(body);
    const currentUserId = req.user?.id || req.user?._id || null;
    const task = await Task.create(taskPayload(body, currentUserId, true));
    if (task.assignedTo && currentUserId && String(task.assignedTo) !== String(currentUserId)) {
      const notif = await Notification.create({
        title: 'New task assigned to you', message: task.title, type: 'info',
        userId: task.assignedTo, link: '/tasks'
      });
      if (req.io?.toUser) req.io.toUser(task.assignedTo, 'notification_updated', notif);
    }
    if (req.io) req.io.emit('task_updated', { type: 'created', id: task._id, leadId: task.leadId || null });
    res.status(201).json({ ...task.toObject(), status: task.status || 'pending', description: task.desc || '' });
  } catch (err) {
    res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the task operation') });
  }
});

// PUT /api/tasks/:id/assign — assign or unassign a task.
router.put('/:id/assign', authorize('task:edit'), idempotency, validate(taskSchemas.assign), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid task identifier' });
    const { assignedTo } = req.body || {};
    if (!validOptionalObjectId(assignedTo)) return res.status(400).json({ error: 'Invalid assignee identifier' });
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    const oldAssignee = task.assignedTo ? String(task.assignedTo) : null;
    const newAssignee = assignedTo ? String(assignedTo) : null;
    if (oldAssignee !== newAssignee) {
      const currentUserId = req.user?.id || req.user?._id || null;
      task.assignedTo = newAssignee;
      task.assignedBy = newAssignee ? currentUserId : null;
      resetOverdueReminderState(task);
      await task.save();
      if (newAssignee && String(newAssignee) !== String(currentUserId)) {
        const notif = await Notification.create({
          title: 'Task assigned to you', message: task.title, type: 'info',
          userId: task.assignedTo, link: '/tasks'
        });
        if (req.io?.toUser) req.io.toUser(newAssignee, 'notification_updated', notif);
      }
      if (req.io) req.io.emit('task_updated', { type: 'assigned', id: task._id, assignedTo: task.assignedTo });
    }
    res.json(task);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the task request' });
  }
});

// PATCH /api/tasks/:id/status — explicit, retry-safe lifecycle transition.
router.patch('/:id/status', authorize('task:edit'), idempotency, validate(taskSchemas.status), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid task identifier' });
    const { status } = req.body || {};
    if (typeof status !== 'string' || !TASK_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid task status', code: 'INVALID_TASK_STATUS' });
    }
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (task.completed && status !== 'completed') resetOverdueReminderState(task);
    task.status = status;
    task.completed = status === 'completed';
    task.completedAt = task.completed ? (task.completedAt || new Date()) : null;
    await task.save();
    if (req.io) req.io.emit('task_updated', { type: 'status_changed', id: task._id, status });
    res.json(task);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the task request' });
  }
});

// PUT /api/tasks/:id/toggle — legacy compatibility; clients should use explicit status.
router.put('/:id/toggle', authorize('task:edit'), idempotency, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid task identifier' });
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (task.completed) resetOverdueReminderState(task);
    task.status = task.completed ? 'pending' : 'completed';
    task.completed = task.status === 'completed';
    task.completedAt = task.completed ? (task.completedAt || new Date()) : null;
    await task.save();
    if (req.io) req.io.emit('task_updated', { type: 'toggled', id: task._id, completed: task.completed });
    res.json(task);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the task request' });
  }
});

// PUT /api/tasks/:id — update only supported task fields.
router.put('/:id', authorize('task:edit'), validate(schemas.taskSchema.partial()), idempotency, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid task identifier' });
    const body = req.body || {};
    if (!validOptionalObjectId(body.contactId) || !validOptionalObjectId(body.leadId)) {
      return res.status(400).json({ error: 'Linked contact and lead identifiers must be valid' });
    }
    await validateTaskLinks(body);
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    const previousDueDate = task.dueDate ? new Date(task.dueDate).getTime() : null;
    const previousAssignee = task.assignedTo ? String(task.assignedTo) : null;
    const currentUserId = req.user?.id || req.user?._id || null;
    const payload = taskPayload(body, currentUserId);
    Object.assign(task, payload);
    const nextDueDate = task.dueDate ? new Date(task.dueDate).getTime() : null;
    const nextAssignee = task.assignedTo ? String(task.assignedTo) : null;
    if (previousAssignee !== nextAssignee) task.assignedBy = nextAssignee ? currentUserId : null;
    if (previousDueDate !== nextDueDate || previousAssignee !== nextAssignee) {
      resetOverdueReminderState(task);
    }
    await task.save();
    if (req.io) req.io.emit('task_updated', { type: 'updated', id: task._id, leadId: task.leadId || null });
    res.json({ ...task.toObject(), status: task.status || 'pending', description: task.desc || '' });
  } catch (err) {
    res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the task operation') });
  }
});

// DELETE /api/tasks/:id
router.delete('/:id', authorize('task:delete'), idempotency, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid task identifier' });
    const task = await Task.findByIdAndDelete(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (req.io) req.io.emit('task_updated', { type: 'deleted', id: req.params.id, leadId: task.leadId || null });
    res.json({ message: 'Task deleted' });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
