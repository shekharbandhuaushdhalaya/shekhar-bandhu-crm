const AutomationRule = require('../models/AutomationRule');
const expiryWatch = require('./rules/expiryWatch');

/**
 * The rules a firm can turn on. Each entry names the policy subject it raises under, so the
 * console can show the two together: a rule without a policy has nobody to ask.
 */
const REGISTRY = {
  expiry_watch: {
    label: 'Lots nearing expiry',
    description: 'Raises a disposal decision for every lot inside the warning window, so an expiring batch has an owner instead of a notification.',
    subjectType: expiryWatch.SUBJECT_TYPE,
    defaults: expiryWatch.DEFAULTS,
    run: expiryWatch.run,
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

async function listRules() {
  const rules = await ensureRules();
  return rules.map((rule) => ({ ...rule, ...REGISTRY[rule.type] ? { label: REGISTRY[rule.type].label, description: REGISTRY[rule.type].description, subjectType: REGISTRY[rule.type].subjectType } : {} }));
}

async function updateRule(type, patch) {
  if (!isKnownType(type)) throw Object.assign(new Error('Unknown rule'), { status: 404, code: 'AUTOMATION_RULE_UNKNOWN' });
  await ensureRules();
  const set = {};
  if (patch.enabled !== undefined) set.enabled = Boolean(patch.enabled);
  if (patch.config !== undefined) set.config = { ...REGISTRY[type].defaults, ...patch.config };
  const rule = await AutomationRule.findOneAndUpdate({ type }, { $set: set }, { new: true, runValidators: true });
  return { ...rule.toObject(), label: REGISTRY[type].label, subjectType: REGISTRY[type].subjectType };
}

/**
 * Runs a rule and records what it did. Running a disabled rule by hand is allowed — an owner
 * checking the effect before turning it on is the point of a manual run.
 */
async function runRule(type, { now = new Date() } = {}) {
  if (!isKnownType(type)) throw Object.assign(new Error('Unknown rule'), { status: 404, code: 'AUTOMATION_RULE_UNKNOWN' });
  await ensureRules();
  const rule = await AutomationRule.findOne({ type }).lean();
  const summary = await REGISTRY[type].run({ rule, now });
  await AutomationRule.updateOne({ type }, { $set: { lastRunAt: now, lastRunSummary: summary } });
  return { type, ranAt: now, ...summary };
}

module.exports = { REGISTRY, TYPES, isKnownType, listRules, updateRule, runRule };
