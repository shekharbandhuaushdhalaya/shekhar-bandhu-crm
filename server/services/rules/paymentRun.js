const { z } = require('zod');
const Invoice = require('../../models/Invoice');
const Decision = require('../../models/Decision');
const DecisionPolicy = require('../../models/DecisionPolicy');
const decisionService = require('../decisionService');

const SUBJECT_TYPE = 'payment_run';
const MAX_INVOICES_PER_RUN = 500;
const MAX_INVOICES_ON_DECISION = 20;

const DEFAULTS = { horizonDays: 7, minAmount: 0 };

const configSchema = z.object({
  horizonDays: z.number().int().min(1).max(90).optional(),
  minAmount: z.number().min(0).optional(),
}).strict();

const configFields = [
  { key: 'horizonDays', label: 'Look this many days ahead', kind: 'integer' },
  { key: 'minAmount', label: 'Only runs above', kind: 'number' },
];

function configOf(rule) {
  const config = (rule && rule.config) || {};
  return {
    horizonDays: Number.isFinite(Number(config.horizonDays)) ? Number(config.horizonDays) : DEFAULTS.horizonDays,
    minAmount: Number.isFinite(Number(config.minAmount)) ? Number(config.minAmount) : DEFAULTS.minAmount,
  };
}

const round = (value) => Number(Number(value).toFixed(2));

/**
 * One decision per vendor rather than one per bill: a payment run is a single instruction to
 * the bank, and the owner answers "pay this vendor this much", not twenty separate questions.
 */
async function run({ rule, now = new Date() }) {
  const config = configOf(rule);
  const horizon = new Date(now.getTime() + config.horizonDays * 24 * 3600 * 1000);

  const invoices = await Invoice.find({
    type: 'purchase',
    isFinalized: true,
    status: { $nin: ['paid', 'cancelled', 'draft'] },
    vendorId: { $ne: null },
    dueDate: { $ne: null, $lte: horizon },
  }).limit(MAX_INVOICES_PER_RUN).lean();

  const byVendor = new Map();
  for (const invoice of invoices) {
    const balance = round(Number(invoice.amount || 0) - Number(invoice.amountPaid || 0));
    if (balance <= 0) continue;
    const key = String(invoice.vendorId);
    if (!byVendor.has(key)) {
      byVendor.set(key, { vendorId: invoice.vendorId, vendorName: invoice.supplierName || '', invoices: [], total: 0, overdueTotal: 0 });
    }
    const entry = byVendor.get(key);
    const daysUntilDue = Math.floor((new Date(invoice.dueDate) - now) / (24 * 3600 * 1000));
    entry.invoices.push({
      invoiceId: invoice._id,
      invoiceNo: invoice.invoiceNo,
      dueDate: invoice.dueDate,
      daysUntilDue,
      balance,
    });
    entry.total = round(entry.total + balance);
    if (daysUntilDue < 0) entry.overdueTotal = round(entry.overdueTotal + balance);
  }

  const policy = await DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });
  const summary = { examined: byVendor.size, raised: 0, skippedOpen: 0, skippedSmall: 0, decisions: [] };

  for (const entry of byVendor.values()) {
    if (entry.total < config.minAmount) {
      summary.skippedSmall += 1;
      continue;
    }
    const open = await Decision.exists({
      type: SUBJECT_TYPE,
      subjectId: entry.vendorId,
      status: { $in: ['pending', 'auto_approved'] },
    });
    if (open) {
      summary.skippedOpen += 1;
      continue;
    }
    entry.invoices.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
    const decision = await decisionService.createRequest({
      type: SUBJECT_TYPE,
      subjectModel: 'Vendor',
      subjectId: entry.vendorId,
      subjectLabel: `${entry.vendorName || 'vendor'} · ${entry.invoices.length} bill${entry.invoices.length === 1 ? '' : 's'}`,
      amount: entry.total,
      evidence: {
        vendorName: entry.vendorName,
        invoiceCount: entry.invoices.length,
        total: entry.total,
        overdueTotal: entry.overdueTotal,
        dueBy: horizon,
        horizonDays: config.horizonDays,
        invoices: entry.invoices.slice(0, MAX_INVOICES_ON_DECISION),
        truncated: entry.invoices.length > MAX_INVOICES_ON_DECISION,
        options: ['release the full run', 'release part of it', 'hold and explain why'],
      },
      policy,
    });
    summary.raised += 1;
    summary.decisions.push({ decisionId: decision._id, vendorId: entry.vendorId, total: entry.total });
  }
  return summary;
}

module.exports = { SUBJECT_TYPE, DEFAULTS, configSchema, configFields, configOf, run };
