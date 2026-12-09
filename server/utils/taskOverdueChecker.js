const Task = require('../models/Task');
const Notification = require('../models/Notification');
const Firm = require('../models/Firm');
const { runWithTenant } = require('./tenantContext');

/**
 * Checks for overdue uncompleted tasks that have an assignee and haven't been notified yet.
 * Creates an alert Notification for assignedTo user and sets overdueNotifiedAt.
 */
async function checkOverdueTasksForCurrentFirm(io, firmId) {
  try {
    const now = new Date();
    const overdueTasks = await Task.find({
      completed: false,
      dueDate: { $lt: now },
      overdueNotifiedAt: null,
      assignedTo: { $ne: null }
    });

    for (const task of overdueTasks) {
      const dateStr = new Date(task.dueDate).toLocaleDateString('en-IN');
      const dedupeKey = `task-overdue:${String(task._id)}`;
      let notif = null;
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
        // A concurrent worker may have inserted the same event first. Treat only
        // the unique-key collision as success; all other errors remain retryable.
        if (createError.code !== 11000) throw createError;
      }

      // Claim the task only after the durable notification exists (or was already
      // created). If the process stops between these writes, the next run safely
      // finds the notification by its unique event key and completes this update.
      await Task.updateOne(
        { _id: task._id, overdueNotifiedAt: null },
        { $set: { overdueNotifiedAt: now } }
      );

      if (io && notif) {
        const room = firmId ? io.to(`firm:${firmId}`) : null;
        if (room) {
          room.emit('notification_updated', notif);
          room.emit('task_updated', { type: 'overdue_alert', id: task._id });
        }
      }
    }
  } catch (err) {
    console.error('❌ Error checking overdue tasks:', err.message);
  }
}

async function checkOverdueTasks(io) {
  const firms = await Firm.find({ active: { $ne: false } }).select('_id').lean();
  for (const firm of firms) {
    await runWithTenant({ firmId: firm._id }, () => checkOverdueTasksForCurrentFirm(io, String(firm._id)));
  }
}

/**
 * Starts the hourly interval checker for overdue tasks.
 */
function startOverdueTaskChecker(io, intervalMs = 60 * 60 * 1000) {
  // Execute initial check on startup
  checkOverdueTasks(io).catch(() => {});

  // Schedule periodic interval
  return setInterval(() => {
    checkOverdueTasks(io).catch(() => {});
  }, intervalMs);
}

module.exports = {
  checkOverdueTasks,
  startOverdueTaskChecker
};
