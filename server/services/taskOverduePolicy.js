/**
 * Default, versioned task reminder policy.
 * Escalation is a notification to the assigning user, not an approval or task reassignment.
 */
const TASK_OVERDUE_POLICY = Object.freeze({
  id: 'task-overdue-reminder',
  version: '1.0.0',
  initialReminder: 'immediate',
  escalationAfterHours: 72,
  escalationRecipient: 'assignedBy',
  escalationRequiresDifferentRecipient: true
});

module.exports = { TASK_OVERDUE_POLICY };
