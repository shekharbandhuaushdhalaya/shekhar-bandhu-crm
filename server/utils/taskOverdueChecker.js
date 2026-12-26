const Task = require('../models/Task');
const Notification = require('../models/Notification');
const Firm = require('../models/Firm');
const UserFirm = require('../models/UserFirm');
const RolePermission = require('../models/RolePermission');
const { hasPermission } = require('./permissions');
const { runWithTenant } = require('./tenantContext');
const { resolveTaskOverduePolicy } = require('../services/taskOverduePolicy');
const { withSchedulerLock } = require('./schedulerLock');
const logger = require('./logger');
const { emitUser, isConfigured } = require('./realtime');

/**
 * Checks for overdue uncompleted tasks that have an assignee and haven't been notified yet.
 * Creates an alert Notification for assignedTo user and sets overdueNotifiedAt.
 */
// One query for every recipient in the batch. Reading the role policy directly
// (rather than the HTTP authorization cache) keeps a revoked task:view
// permission effective on the next scheduled delivery attempt.
async function loadTaskViewRecipients(userIds, firmId) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (!ids.length || !firmId) return new Set();
  const memberships = await UserFirm.find({ userId: { $in: ids }, firmId, active: true })
    .select('userId role')
    .lean();

  const permittedRoles = new Map();
  for (const role of new Set(memberships.map(m => m.role).filter(Boolean))) {
    const effective = await runWithTenant({ firmId }, () => RolePermission.getEffectivePermissions(role));
    permittedRoles.set(role, hasPermission(effective.permissions || [], 'task:view'));
  }

  return new Set(
    memberships
      .filter(m => permittedRoles.get(m.role))
      .map(m => String(m.userId))
  );
}

function emitToRecipient(io, userId, event, payload) {
  if (!userId) return;
  if (isConfigured()) return emitUser(userId, event, payload);
  // Called with its own `io` (the scheduler passes one, tests pass a fake); the global emitter is
  // only authoritative once the HTTP server has attached the socket server.
  if (io && typeof io.to === 'function') io.to(`user:${String(userId)}`).emit(event, payload);
  return undefined;
}

async function checkOverdueTasksForCurrentFirm(io, firmId, firmSettings = {}) {
    const policy = resolveTaskOverduePolicy(firmSettings);
    if (!policy.enabled) return;
    const now = new Date();
    const overdueTasks = await Task.find({
      completed: false,
      dueDate: { $lt: now },
      overdueNotifiedAt: null,
      assignedTo: { $ne: null }
    });

    // Re-check membership at delivery time so removed/deactivated users do not
    // continue receiving firm notifications after their access is revoked.
    const overdueRecipients = await loadTaskViewRecipients(overdueTasks.map(task => task.assignedTo), firmId);

    for (const task of overdueTasks) {
      if (!overdueRecipients.has(String(task.assignedTo))) continue;
      const dateStr = new Date(task.dueDate).toLocaleDateString('en-IN');
      const dueDateKey = new Date(task.dueDate).getTime();
      const dedupeKey = `task-overdue:${String(task._id)}:${String(task.assignedTo)}:${dueDateKey}`;
      let notif;
      try {
        notif = await Notification.create({
          title: 'Task overdue',
          message: `Task "${task.title}" was due on ${dateStr}`,
          type: 'alert',
          userId: task.assignedTo,
          link: '/tasks',
          dedupeKey
        });
      } catch (createError) {
        // Recover the durable event after a worker restart or a duplicate race.
        // Re-emitting is safe: clients treat this as a refresh hint and load the
        // authoritative notification list from the API.
        if (createError.code !== 11000) throw createError;
        notif = await Notification.findOne({ dedupeKey }).lean();
        if (!notif) throw createError;
      }

      // Emit before consuming the task marker. If the process stops after the
      // notification write but before this point, the next run recovers the
      // existing event by dedupeKey and attempts delivery again.
      if (io && notif) {
        emitToRecipient(io, task.assignedTo, 'notification_updated', notif);
        emitToRecipient(io, task.assignedTo, 'task_updated', { type: 'overdue_alert', id: task._id });
      }

      await Task.updateOne(
        { _id: task._id, overdueNotifiedAt: null },
        { $set: {
          overdueNotifiedAt: now,
          overdueReminderPolicyVersion: policy.version
        } }
      );

    }

    // Escalate long-overdue tasks to the user who assigned them. This is a
    // notification-only escalation; it never reassigns or changes task status.
    const escalationCutoff = new Date(now.getTime() - policy.escalationAfterHours * 60 * 60 * 1000);
    const escalationCandidates = await Task.find({
      completed: false,
      dueDate: { $lt: escalationCutoff },
      overdueNotifiedAt: { $ne: null },
      overdueEscalatedAt: null,
      assignedTo: { $ne: null },
      assignedBy: { $ne: null }
    });

    const escalationRecipients = await loadTaskViewRecipients(escalationCandidates.map(task => task.assignedBy), firmId);

    for (const task of escalationCandidates) {
      if (!escalationRecipients.has(String(task.assignedBy))) continue;
      if (policy.escalationRequiresDifferentRecipient &&
          String(task.assignedBy) === String(task.assignedTo)) continue;

      const dueDateKey = new Date(task.dueDate).getTime();
      const dedupeKey = `task-overdue-escalation:${String(task._id)}:${String(task.assignedBy)}:${dueDateKey}`;
      let notif;
      try {
        notif = await Notification.create({
          title: 'Overdue task escalation',
          message: `Task "${task.title}" has remained overdue for at least ${policy.escalationAfterHours} hours.`,
          type: 'alert',
          userId: task.assignedBy,
          link: '/tasks',
          dedupeKey
        });
      } catch (createError) {
        if (createError.code !== 11000) throw createError;
        notif = await Notification.findOne({ dedupeKey }).lean();
        if (!notif) throw createError;
      }

      // Keep escalation delivery retryable until the event has at least been
      // emitted to the authenticated assigning-user room.
      if (io && notif) {
        emitToRecipient(io, task.assignedBy, 'notification_updated', notif);
        emitToRecipient(io, task.assignedBy, 'task_updated', { type: 'overdue_escalated', id: task._id });
      }

      await Task.updateOne(
        { _id: task._id, overdueEscalatedAt: null },
        { $set: {
          overdueEscalatedAt: now,
          overdueEscalationPolicyVersion: policy.version
        } }
      );

    }
}

async function checkOverdueTasks(io) {
  const firms = await Firm.find({ active: { $ne: false } }).select('_id settings').lean();
  const summary = { checkedFirms: 0, failedFirms: [] };
  for (const firm of firms) {
    summary.checkedFirms += 1;
    try {
      await runWithTenant({ firmId: firm._id }, () => checkOverdueTasksForCurrentFirm(io, String(firm._id), firm.settings || {}));
    } catch (err) {
      // Isolate failures by firm: a transient issue in one tenant must not
      // prevent reminders for the remaining active firms from being checked.
      summary.failedFirms.push(String(firm._id));
      logger.error('Error checking overdue tasks for firm:', String(firm._id), err.message);
    }
  }
  return summary;
}

/**
 * Starts the hourly interval checker for overdue tasks.
 */
function startOverdueTaskChecker(io, intervalMs = 60 * 60 * 1000) {
  // Surface scheduler-level failures (for example, an unavailable Firm collection)
  // instead of silently losing the initial or recurring check.
  const runCheck = () => withSchedulerLock('task-overdue-check', 15 * 60 * 1000, () => checkOverdueTasks(io))
    .catch(err => {
      logger.error('Overdue task reminder scheduler failed:', err.message);
    });

  // Execute initial check on startup
  runCheck();

  // Schedule periodic interval
  return setInterval(runCheck, intervalMs);
}

module.exports = {
  checkOverdueTasks,
  startOverdueTaskChecker
};
