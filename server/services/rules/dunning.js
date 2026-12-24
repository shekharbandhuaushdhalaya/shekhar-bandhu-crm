const { z } = require('zod');
const Invoice = require('../../models/Invoice');
const Decision = require('../../models/Decision');
const DecisionPolicy = require('../../models/DecisionPolicy');
const decisionService = require('../decisionService');

const SUBJECT_TYPE = 'dunning';
const MAX_INVOICES_PER_RUN = 500;

const DEFAULTS = { graceDays: 15, minAmount: 1000 };

const configSchema = z.object({
  graceDays: z.number().int().min(0).max(365).optional(),
  minAmount: z.number().min(0).optional(),
}).strict();

const configFields = [
  { key: 'graceDays', label: 'Days past due before asking', kind: 'integer' },
  { key: 'minAmount', label: 'Only balances above', kind: 'number' },
];

/**
 * The same buckets the ageing report uses, so a conversation about a customer and a report
 * about a customer describe the same thing.
 */
function bandOf(daysOverdue) {
  if (daysOverdue <= 30) return 'b0_30';
  if (daysOverdue <= 60) return 'b31_60';
  if (daysOverdue <= 90) return 'b61_90';
  return 'b90_plus';
}

const ACTION_BY_BAND = {
  b0_30: 'reminder call, no change to credit',
  b31_60: 'written reminder with a promised payment date',
  b61_90: 'hold new orders until the balance is paid',
  b90_plus: 'hold credit and start recovery',
};

function configOf(rule) {
  const config = (rule && rule.config) || {};
  return {
    graceDays: Number.isFinite(Number(config.graceDays)) ? Number(config.graceDays) : DEFAULTS.graceDays,
    minAmount: Number.isFinite(Number(config.minAmount)) ? Number(config.minAmount) : DEFAULTS.minAmount,
  };
}

async function run({ rule, now = new Date() }) {
  const config = configOf(rule);
  const cutoff = new Date(now.getTime() - config.graceDays * 24 * 3600 * 1000);

  const invoices = await Invoice.find({
    type: 'sale',
    isFinalized: true,
    status: { $nin: ['paid', 'cancelled', 'draft'] },
    dueDate: { $ne: null, $lte: cutoff },
  }).limit(MAX_INVOICES_PER_RUN).lean();

  const policy = await DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });
  const summary = { examined: invoices.length, raised: 0, skippedOpen: 0, skippedSettled: 0, skippedSmall: 0, decisions: [] };

  for (const invoice of invoices) {
    const balance = Number((Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)).toFixed(2));
    if (balance <= 0) {
      summary.skippedSettled += 1;
      continue;
    }
    if (balance < config.minAmount) {
      summary.skippedSmall += 1;
      continue;
    }
    const daysOverdue = Math.floor((now - new Date(invoice.dueDate)) / (24 * 3600 * 1000));
    const band = bandOf(daysOverdue);
    const open = await Decision.exists({
      type: SUBJECT_TYPE,
      subjectId: invoice._id,
      status: { $in: ['pending', 'auto_approved'] },
      'evidence.band': band,
    });
    if (open) {
      summary.skippedOpen += 1;
      continue;
    }
    const decision = await decisionService.createRequest({
      type: SUBJECT_TYPE,
      subjectModel: 'Invoice',
      subjectId: invoice._id,
      subjectLabel: `${invoice.invoiceNo || 'invoice'} · ${invoice.customerName || 'customer'}`,
      amount: balance,
      evidence: {
        invoiceNo: invoice.invoiceNo,
        customerName: invoice.customerName,
        dueDate: invoice.dueDate,
        daysOverdue,
        band,
        balance,
        invoiced: invoice.amount,
        paid: invoice.amountPaid,
        suggestedAction: ACTION_BY_BAND[band],
        graceDays: config.graceDays,
      },
      policy,
    });
    summary.raised += 1;
    summary.decisions.push({ decisionId: decision._id, invoiceId: invoice._id, band, balance });
  }
  return summary;
}

// What the console prints above the switch. `need` is the requirement, `because` says what
// breaks without it. Declared rather than computed: a check here would be a query per rule
// on every load of the screen, and a green tick that is wrong is worse than a sentence.
const RAISES = 'a collection request';

const WHEN_IT_RUNS = 'Each night it reads finalized sale invoices past the grace period and raises one collection request per invoice, in the same ageing bands as the report.';

const PREREQUISITES = [
  { need: 'Due dates on finalized sale invoices', because: 'the due date is what the rule measures lateness from' },
  { need: 'Customer credit terms that set those due dates', because: 'a term nobody recorded produces an invoice the rule cannot read' },
  { need: 'An active policy for collection requests', because: 'a request with no policy has nobody to approve it' },
  { need: 'A grace period that matches how the firm collects', because: 'a short grace period asks for a call before anyone would have chased' },
];

module.exports = { RAISES, WHEN_IT_RUNS, PREREQUISITES, SUBJECT_TYPE, DEFAULTS, configSchema, configFields, bandOf, ACTION_BY_BAND, configOf, run };
