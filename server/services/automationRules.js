const AutomationRule = require('../models/AutomationRule');
const expiryWatch = require('./rules/expiryWatch');
const dunning = require('./rules/dunning');
const reorder = require('./rules/reorder');
const paymentRun = require('./rules/paymentRun');
const licenceRenewal = require('./rules/licenceRenewal');

/**
 * The rules a firm can turn on. Each entry names the policy subject it raises under, so the
 * console can show the two together: a rule without a policy has nobody to ask.
 */
const REGISTRY = {
  expiry_watch: {
    label: 'Lots nearing expiry',
    description: 'Raises a disposal decision for every lot inside the warning window, so an expiring batch has an owner instead of a notification.',
    subjectType: expiryWatch.SUBJECT_TYPE,
    raises: expiryWatch.RAISES,
    whenItRuns: expiryWatch.WHEN_IT_RUNS,
    prerequisites: expiryWatch.PREREQUISITES,
    defaults: expiryWatch.DEFAULTS,
    configSchema: expiryWatch.configSchema,
    configFields: expiryWatch.configFields,
    run: expiryWatch.run,
  },
  dunning: {
    label: 'Overdue customer invoices',
    description: 'Raises a collection decision for each overdue invoice past the grace period, in the same ageing buckets as the report.',
    subjectType: dunning.SUBJECT_TYPE,
    raises: dunning.RAISES,
    whenItRuns: dunning.WHEN_IT_RUNS,
    prerequisites: dunning.PREREQUISITES,
    defaults: dunning.DEFAULTS,
    configSchema: dunning.configSchema,
    configFields: dunning.configFields,
    run: dunning.run,
  },
  reorder: {
    label: 'Stock below its reorder point',
    description: 'Raises a decision for every material or product sitting at or under its own reorder point, with the shortfall and a suggested order quantity.',
    subjectType: reorder.SUBJECT_TYPE,
    raises: reorder.RAISES,
    whenItRuns: reorder.WHEN_IT_RUNS,
    prerequisites: reorder.PREREQUISITES,
    defaults: reorder.DEFAULTS,
    configSchema: reorder.configSchema,
    configFields: reorder.configFields,
    run: reorder.run,
  },
  licence_renewal: {
    label: 'Drug licences nearing expiry',
    description: 'Raises one task per licence per reminder window (60, 30 and 7 days), due on the expiry date, so a renewal has an owner before the licence lapses and a second nudge when the first was not enough.',
    subjectType: licenceRenewal.SUBJECT_TYPE,
    raises: licenceRenewal.RAISES,
    whenItRuns: licenceRenewal.WHEN_IT_RUNS,
    prerequisites: licenceRenewal.PREREQUISITES,
    defaults: licenceRenewal.DEFAULTS,
    configSchema: licenceRenewal.configSchema,
    configFields: licenceRenewal.configFields,
    run: licenceRenewal.run,
  },
  payment_run: {
    label: 'Vendor bills coming due',
    description: 'Batches the bills falling due within the horizon by vendor and raises one payment decision per vendor, so the run is approved before it is late.',
    subjectType: paymentRun.SUBJECT_TYPE,
    raises: paymentRun.RAISES,
    whenItRuns: paymentRun.WHEN_IT_RUNS,
    prerequisites: paymentRun.PREREQUISITES,
    defaults: paymentRun.DEFAULTS,
    configSchema: paymentRun.configSchema,
    configFields: paymentRun.configFields,
    run: paymentRun.run,
  },
};

const TYPES = Object.keys(REGISTRY);

function isKnownType(type) {
  return Object.prototype.hasOwnProperty.call(REGISTRY, type);
}

/** Rules are created on first read so a new rule reaches existing firms without a migration. */
async function ensureRules() {
  await Promise.all(TYPES.map((type) => AutomationRule.updateOne(
    { type },
    { $setOnInsert: { type, enabled: false, config: REGISTRY[type].defaults } },
    { upsert: true },
  )));
  return AutomationRule.find({ type: { $in: TYPES } }).limit(TYPES.length).sort({ type: 1 }).lean();
}

/** A stored rule plus the console copy the registry owns, so the two never disagree. */
function viewOf(type, rule) {
  const entry = REGISTRY[type];
  return {
    ...rule,
    label: entry.label,
    description: entry.description,
    subjectType: entry.subjectType,
    raises: entry.raises,
    whenItRuns: entry.whenItRuns,
    prerequisites: entry.prerequisites,
    configFields: entry.configFields,
  };
}

async function listRules() {
  const rules = await ensureRules();
  return rules.map((rule) => viewOf(rule.type, rule));
}

async function updateRule(type, patch) {
  if (!isKnownType(type)) throw Object.assign(new Error('Unknown rule'), { status: 404, code: 'AUTOMATION_RULE_UNKNOWN' });
  await ensureRules();
  const set = {};
  if (patch.enabled !== undefined) set.enabled = Boolean(patch.enabled);
  if (patch.config !== undefined) {
    // Validated here as well as in the route: a job or a script can call this directly.
    const parsed = REGISTRY[type].configSchema.safeParse(patch.config);
    if (!parsed.success) {
      throw Object.assign(new Error('Invalid rule config'), {
        status: 400,
        code: 'VALIDATION_ERROR',
        fields: parsed.error.flatten().fieldErrors,
      });
    }
    set.config = { ...REGISTRY[type].defaults, ...parsed.data };
  }
  const rule = await AutomationRule.findOneAndUpdate({ type }, { $set: set }, { returnDocument: 'after', runValidators: true });
  return viewOf(type, rule.toObject());
}

/**
 * Runs a rule and records what it did. Running a disabled rule by hand is allowed — an owner
 * checking the effect before turning it on is the point of a manual run.
 */
async function runRule(type, { now = new Date(), dryRun = false } = {}) {
  if (!isKnownType(type)) throw Object.assign(new Error('Unknown rule'), { status: 404, code: 'AUTOMATION_RULE_UNKNOWN' });
  await ensureRules();
  const rule = await AutomationRule.findOne({ type }).lean();
  const summary = await REGISTRY[type].run({ rule, now, dryRun });
  // A dry run is a question, not a run: it must not move lastRunAt, or the console would
  // report the rule as having run when nothing happened.
  if (!dryRun) await AutomationRule.updateOne({ type }, { $set: { lastRunAt: now, lastRunSummary: summary } });
  return { type, ranAt: now, ...summary };
}

module.exports = { REGISTRY, TYPES, isKnownType, listRules, updateRule, runRule };
