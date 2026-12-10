/**
 * Default, versioned task reminder policy.
 * Firm overrides may enable/disable reminders and set a bounded escalation window.
 * Escalation remains notification-only and always targets the assigning user.
 */
const TASK_OVERDUE_POLICY = Object.freeze({
  id: 'task-overdue-reminder',
  version: '1.0.0',
  enabled: true,
  initialReminder: 'immediate',
  escalationAfterHours: 72,
  escalationRecipient: 'assignedBy',
  escalationRequiresDifferentRecipient: true
});

function resolveTaskOverduePolicy(settings = {}) {
  const configured = settings && settings.taskOverduePolicy;
  if (!configured || typeof configured !== 'object') return TASK_OVERDUE_POLICY;
  const revision = Number.isSafeInteger(configured.revision) && configured.revision > 0
    ? configured.revision : 1;
  return Object.freeze({
    ...TASK_OVERDUE_POLICY,
    enabled: typeof configured.enabled === 'boolean' ? configured.enabled : true,
    escalationAfterHours: Number.isSafeInteger(configured.escalationAfterHours) &&
      configured.escalationAfterHours >= 24 && configured.escalationAfterHours <= 720
      ? configured.escalationAfterHours : TASK_OVERDUE_POLICY.escalationAfterHours,
    version: `1.1.${revision}`
  });
}

module.exports = { TASK_OVERDUE_POLICY, resolveTaskOverduePolicy };
