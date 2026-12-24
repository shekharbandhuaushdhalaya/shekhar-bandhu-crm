const { z } = require('zod');
const DrugLicense = require('../../models/DrugLicense');
const Task = require('../../models/Task');

const SUBJECT_TYPE = 'drug_licence';
const MAX_LICENCES_PER_RUN = 200;

// A licence is worth chasing at three distances: three months out (start the paperwork), two
// months out (the paperwork should be moving), one month out (it is late if it is not filed).
// Overdue is its own window: 0, raised once, never closed by a later run.
const DEFAULTS = {
  windows: [90, 60, 30],
  urgentDays: 7,
};

const configSchema = z.object({
  windows: z.array(z.number().int().min(1).max(365)).min(1).max(6).optional(),
  urgentDays: z.number().int().min(1).max(90).optional(),
}).strict();

const configFields = [
  { key: 'windows', label: 'Raise a reminder this many days before expiry (list)', kind: 'integer-list' },
  { key: 'urgentDays', label: 'Mark the task urgent inside this many days', kind: 'integer' },
];

function configOf(rule) {
  const config = (rule && rule.config) || {};
  const windows = Array.isArray(config.windows) && config.windows.length
    ? config.windows.map(Number).filter((value) => Number.isInteger(value) && value > 0)
    : DEFAULTS.windows;
  return {
    windows: [...new Set(windows)].sort((a, b) => b - a),
    urgentDays: Number(config.urgentDays) > 0 ? Number(config.urgentDays) : DEFAULTS.urgentDays,
  };
}

function daysBetween(from, to) {
  return Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / (24 * 3600 * 1000));
}

/**
 * Which reminder this licence is inside: the smallest configured window it has entered, or 0
 * once it has expired. Returns null when it is further out than every window.
 */
function windowFor(daysLeft, windows) {
  if (daysLeft <= 0) return 0;
  const entered = windows.filter((window) => daysLeft <= window).sort((a, b) => a - b);
  return entered.length ? entered[0] : null;
}

function describe(daysLeft, window) {
  if (window === 0) {
    const late = Math.abs(daysLeft);
    return `expired ${late} day${late === 1 ? '' : 's'} ago`;
  }
  return `expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
}

/**
 * Raises one task per licence per window it has entered, due on the expiry date.
 *
 * Idempotent by (licence, window): the daily pass looks for a task carrying both, so a second
 * run the same day, or the next, raises nothing. A new window is a new task even when the
 * earlier one is still open, because the point of the 30-day reminder is that the 60-day one
 * was not enough.
 *
 * An expired licence gets one task, ever, and that task stays open until somebody renews the
 * licence. A reminder that stops at the expiry date disappears exactly when it matters.
 *
 * `dryRun` decides everything and writes nothing, so an owner can see how many tasks a rule
 * would raise before enabling it.
 */
async function run({ rule, now = new Date(), dryRun = false }) {
  const config = configOf(rule);
  const widest = Math.max(...config.windows);
  const horizon = new Date(now.getTime() + widest * 24 * 3600 * 1000);

  const licences = await DrugLicense.find({
    expiryDate: { $ne: null, $lte: horizon },
  }).sort({ expiryDate: 1 }).limit(MAX_LICENCES_PER_RUN).lean();

  const summary = {
    dryRun: Boolean(dryRun),
    examined: licences.length,
    raised: 0,
    wouldRaise: 0,
    skippedExisting: 0,
    tasks: [],
  };

  for (const licence of licences) {
    const daysLeft = daysBetween(now, licence.expiryDate);
    const window = windowFor(daysLeft, config.windows);
    if (window === null) continue;

    const existing = await Task.exists({
      subjectType: SUBJECT_TYPE,
      subjectId: licence._id,
      subjectWindow: window,
    });
    if (existing) {
      summary.skippedExisting += 1;
      continue;
    }

    const label = `${licence.title || 'Drug licence'} (${licence.licenseNo})`;
    const title = `Renew ${label} — ${describe(daysLeft, window)}`;
    const doc = {
      title: title.slice(0, 200),
      desc: [
        `Issued by ${licence.issuingAuthority || 'unknown authority'} for ${licence.state || 'unknown state'}.`,
        `Expiry date ${new Date(licence.expiryDate).toISOString().slice(0, 10)}.`,
        licence.renewalAppliedDate
          ? `A renewal was recorded as applied on ${new Date(licence.renewalAppliedDate).toISOString().slice(0, 10)}; update the expiry when it is issued.`
          : 'No renewal has been recorded as applied yet.',
      ].join(' '),
      priority: window === 0 || daysLeft <= config.urgentDays ? 'high' : 'medium',
      status: 'pending',
      dueDate: licence.expiryDate,
      subjectType: SUBJECT_TYPE,
      subjectId: licence._id,
      subjectWindow: window,
      sourceRule: 'licence_renewal',
    };

    if (dryRun) {
      summary.wouldRaise += 1;
      summary.tasks.push({ licenceId: licence._id, daysLeft, window, dryRun: true });
      continue;
    }

    const task = await Task.create(doc);
    summary.raised += 1;
    summary.tasks.push({ taskId: task._id, licenceId: licence._id, daysLeft, window });
  }

  return summary;
}

/**
 * Closes every open reminder for a licence, because a renewed licence has nothing left to
 * chase. Called when the expiry date moves forward.
 *
 * The task keeps its history and gains a line saying why it closed, so a reader of the task
 * later can tell "somebody renewed it" from "somebody ticked it off". Each task is saved
 * rather than bulk-updated so the model's own completion rule runs.
 */
async function closeOpenTasks({ licenceId, reason = 'licence renewed', now = new Date() }) {
  // A licence has at most one task per window, so the cap is a guard against a bad row, not
  // a page size.
  const open = await Task.find({ subjectType: SUBJECT_TYPE, subjectId: licenceId, completed: false }).limit(50);
  for (const task of open) {
    task.status = 'completed';
    task.completedAt = now;
    task.desc = `${task.desc ? `${task.desc} ` : ''}Closed: ${reason}.`.slice(0, 5000);
    await task.save();
  }
  return open.length;
}

// What the console prints above the switch. `need` is the requirement, `because` says what
// breaks without it. Declared rather than computed: a check here would be a query per rule
// on every load of the screen, and a green tick that is wrong is worse than a sentence.
const RAISES = 'a licence renewal task';

const WHEN_IT_RUNS = 'Each night it reads drug licences inside the reminder windows and raises one task per licence per window, due on the expiry date.';

const PREREQUISITES = [
  { need: 'Every drug licence recorded with its expiry date', because: 'a licence that was never entered cannot lapse loudly' },
  { need: 'Someone who owns renewal tasks', because: 'the task is created unassigned, so it lands in the general list' },
  { need: 'Reminder windows the paperwork can meet', because: 'three months out is enough time to file; two weeks is not' },
];

module.exports = { RAISES, WHEN_IT_RUNS, PREREQUISITES,
  SUBJECT_TYPE,
  DEFAULTS,
  configSchema,
  configFields,
  configOf,
  windowFor,
  closeOpenTasks,
  run,
};
