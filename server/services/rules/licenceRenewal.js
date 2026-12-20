const { z } = require('zod');
const DrugLicense = require('../../models/DrugLicense');
const Task = require('../../models/Task');

const SUBJECT_TYPE = 'drug_licence';
const MAX_LICENCES_PER_RUN = 200;

const DEFAULTS = {
  leadDays: 30,
  urgentDays: 7,
};

const configSchema = z.object({
  leadDays: z.number().int().min(1).max(365).optional(),
  urgentDays: z.number().int().min(1).max(90).optional(),
}).strict();

const configFields = [
  { key: 'leadDays', label: 'Raise the reminder this many days before expiry', kind: 'integer' },
  { key: 'urgentDays', label: 'Mark the task urgent inside this many days', kind: 'integer' },
];

function configOf(rule) {
  const config = (rule && rule.config) || {};
  return {
    leadDays: Number(config.leadDays) > 0 ? Number(config.leadDays) : DEFAULTS.leadDays,
    urgentDays: Number(config.urgentDays) > 0 ? Number(config.urgentDays) : DEFAULTS.urgentDays,
  };
}

function daysBetween(from, to) {
  return Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / (24 * 3600 * 1000));
}

/**
 * Raises one task per licence that is inside the reminder window and has no open task yet.
 *
 * A task, not a decision: renewing a licence is not a choice to approve, it is work with a
 * deadline. The task carries the licence id so a second pass does not raise it twice, and
 * carries the expiry date as its due date so it sorts into the same list as everything else
 * that is late.
 *
 * An expired licence is still raised — more urgently. A reminder that stops at the expiry
 * date is a reminder that disappears exactly when it matters.
 */
async function run({ rule, now = new Date() }) {
  const config = configOf(rule);
  const horizon = new Date(now.getTime() + config.leadDays * 24 * 3600 * 1000);

  const licences = await DrugLicense.find({
    expiryDate: { $ne: null, $lte: horizon },
  }).sort({ expiryDate: 1 }).limit(MAX_LICENCES_PER_RUN).lean();

  const summary = { examined: licences.length, raised: 0, skippedOpen: 0, tasks: [] };

  for (const licence of licences) {
    const open = await Task.exists({
      subjectType: SUBJECT_TYPE,
      subjectId: licence._id,
      completed: false,
    });
    if (open) {
      summary.skippedOpen += 1;
      continue;
    }

    const daysLeft = daysBetween(now, licence.expiryDate);
    const expired = daysLeft <= 0;
    const label = `${licence.title || 'Drug licence'} (${licence.licenseNo})`;
    const title = expired
      ? `Renew ${label} — expired ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'} ago`
      : `Renew ${label} — expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;

    const task = await Task.create({
      title: title.slice(0, 200),
      desc: [
        `Issued by ${licence.issuingAuthority || 'unknown authority'} for ${licence.state || 'unknown state'}.`,
        `Expiry date ${new Date(licence.expiryDate).toISOString().slice(0, 10)}.`,
        licence.renewalAppliedDate
          ? `A renewal was recorded as applied on ${new Date(licence.renewalAppliedDate).toISOString().slice(0, 10)}; update the expiry when it is issued.`
          : 'No renewal has been recorded as applied yet.',
      ].join(' '),
      priority: expired || daysLeft <= config.urgentDays ? 'high' : 'medium',
      status: 'pending',
      dueDate: licence.expiryDate,
      subjectType: SUBJECT_TYPE,
      subjectId: licence._id,
      sourceRule: 'licence_renewal',
    });

    summary.raised += 1;
    summary.tasks.push({ taskId: task._id, licenceId: licence._id, daysLeft, expired });
  }

  return summary;
}

module.exports = { SUBJECT_TYPE, DEFAULTS, configSchema, configFields, configOf, run };
