/**
 * How long each collection keeps personal data, and what happens when the window closes.
 *
 * The policy is code so the purge job, the report and the tests cannot disagree about it.
 * Financial records are deliberately absent: an invoice, a payment or a credit note is kept
 * for the statutory period and is never purged by this module.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const Models = {
  Otp: require('../models/Otp'),
  IdempotencyKey: require('../models/IdempotencyKey'),
  EmailLog: require('../models/EmailLog'),
  AuditLog: require('../models/AuditLog'),
  Lead: require('../models/Lead'),
};

function daysFromEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a whole number of days, got "${raw}"`);
  }
  return value;
}

function cutoffFor(days, now = new Date()) {
  return new Date(now.getTime() - days * DAY_MS);
}

/**
 * `delete` erases the row; `anonymise` keeps the row and its numbers but drops the identity,
 * because a closed lead still appears in last year's conversion count.
 */
const RETENTION = [
  {
    id: 'otp',
    model: 'Otp',
    action: 'delete',
    days: () => 0,
    filter: now => ({ expiresAt: { $lt: now } }),
    holds: 'The phone number an OTP was sent to, and the code or its hash',
    reason: 'A one-time code is worthless the moment it expires; Mongo drops these on a TTL index as well, and the purge is the belt to that brace.',
  },
  {
    id: 'idempotencyKey',
    model: 'IdempotencyKey',
    action: 'delete',
    days: () => 30,
    filter: now => ({ createdAt: { $lt: cutoffFor(30, now) } }),
    holds: 'The request fingerprint and the stored response body of a write',
    reason: 'A retried write is reconciled within minutes; a month is generous. The stored response can contain a customer name, so it cannot stay forever.',
  },
  {
    id: 'emailLog',
    model: 'EmailLog',
    action: 'delete',
    days: () => daysFromEnv('RETENTION_EMAIL_LOG_DAYS', 180),
    filter: now => ({ createdAt: { $lt: cutoffFor(daysFromEnv('RETENTION_EMAIL_LOG_DAYS', 180), now) } }),
    holds: 'The recipient address, subject and delivery status of every email sent',
    reason: 'The window answers "did this invoice reach the customer"; past it the address is a liability rather than a record.',
  },
  {
    id: 'auditLog',
    model: 'AuditLog',
    action: 'delete',
    days: () => daysFromEnv('RETENTION_AUDIT_LOG_DAYS', 365),
    filter: now => ({ createdAt: { $lt: cutoffFor(daysFromEnv('RETENTION_AUDIT_LOG_DAYS', 365), now) } }),
    holds: 'User name, email, IP address and device string for every action',
    reason: 'A year covers a dispute and an investigation; stale access logs are a liability beyond that.',
  },
  {
    id: 'closedLeadContact',
    model: 'Lead',
    action: 'anonymise',
    days: () => daysFromEnv('RETENTION_LEAD_DAYS', 730),
    filter: now => ({
      stage: { $in: ['won', 'lost'] },
      updatedAt: { $lt: cutoffFor(daysFromEnv('RETENTION_LEAD_DAYS', 730), now) },
    }),
    set: () => ({ customerName: 'Erased lead', contactPhone: '', contactEmail: '', notes: '' }),
    holds: 'A prospect name, phone, email and free-text notes',
    reason: 'Two years after a lead is won or lost, the deal value still explains the year; the person behind it no longer has to.',
  },
];

function policyTable() {
  return RETENTION.map(rule => ({
    id: rule.id,
    collection: Models[rule.model].collection.name,
    action: rule.action,
    days: rule.days(),
    holds: rule.holds,
    reason: rule.reason,
  }));
}

/**
 * Counts what each rule would touch, and changes it only when `apply` is true. Returns one
 * row per rule so a log line or a dry run says exactly what happened.
 */
async function purge({ apply = false, now = new Date() } = {}) {
  const results = [];
  for (const rule of RETENTION) {
    const model = Models[rule.model];
    const filter = rule.filter(now);
    const matched = await model.countDocuments(filter);
    let changed = 0;
    if (apply && matched > 0) {
      if (rule.action === 'delete') {
        const outcome = await model.deleteMany(filter);
        changed = outcome.deletedCount || 0;
      } else {
        const outcome = await model.updateMany(filter, { $set: rule.set() });
        changed = outcome.modifiedCount || 0;
      }
    }
    results.push({
      id: rule.id,
      collection: model.collection.name,
      action: rule.action,
      windowDays: rule.days(),
      matched,
      changed,
    });
  }
  return results;
}

module.exports = { RETENTION, DAY_MS, cutoffFor, daysFromEnv, policyTable, purge };
