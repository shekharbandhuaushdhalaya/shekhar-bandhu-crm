const { z } = require('zod');
const InventoryEntry = require('../../models/InventoryEntry');
const Decision = require('../../models/Decision');
const DecisionPolicy = require('../../models/DecisionPolicy');
const decisionService = require('../decisionService');
const { baseQtyOf } = require('../stockQuantityService');

const SUBJECT_TYPE = 'stock_disposal';
const MAX_LOTS_PER_RUN = 500;

const DEFAULTS = {
  warningDays: 90,
  includeQcStatus: ['approved'],
  minQty: 1,
};

const configSchema = z.object({
  warningDays: z.number().int().min(1).max(365).optional(),
  includeQcStatus: z.array(z.enum(['approved', 'under_test', 'rejected'])).optional(),
  minQty: z.number().min(0).optional(),
}).strict();

const configFields = [
  { key: 'warningDays', label: 'Warning window in days', kind: 'integer' },
];

function configOf(rule) {
  const config = (rule && rule.config) || {};
  return {
    warningDays: Number(config.warningDays) > 0 ? Number(config.warningDays) : DEFAULTS.warningDays,
    includeQcStatus: Array.isArray(config.includeQcStatus) && config.includeQcStatus.length
      ? config.includeQcStatus
      : DEFAULTS.includeQcStatus,
    minQty: Number.isFinite(Number(config.minQty)) ? Number(config.minQty) : DEFAULTS.minQty,
  };
}

/**
 * The lot's value, only when the entry records the basis of its purchase rate. A rate whose
 * basis is unknown is not a price, and a decision that says ₹40,000 when nobody knows is
 * worse than one that says nothing.
 */
function valueOf(entry) {
  const rate = Number(entry.purchaseRate) || 0;
  if (!rate) return 0;
  if (entry.purchaseRateBasis === 'per_piece') return Number(((baseQtyOf(entry) || 0) * rate).toFixed(2));
  if (entry.purchaseRateBasis === 'per_box') return Number(((Number(entry.qtyBoxes) || 0) * rate).toFixed(2));
  return 0;
}

async function run({ rule, now = new Date() }) {
  const config = configOf(rule);
  const horizon = new Date(now.getTime() + config.warningDays * 24 * 3600 * 1000);

  const lots = await InventoryEntry.find({
    qcStatus: { $in: config.includeQcStatus },
    expiryDate: { $ne: null, $lte: horizon },
    qtyBoxes: { $gt: config.minQty - 1 },
  }).limit(MAX_LOTS_PER_RUN).lean();

  const policy = await DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });
  const summary = { examined: lots.length, raised: 0, skippedOpen: 0, skippedNoStock: 0, decisions: [] };

  for (const lot of lots) {
    if (!(Number(lot.qtyBoxes) > 0)) {
      summary.skippedNoStock += 1;
      continue;
    }
    const open = await Decision.exists({
      type: SUBJECT_TYPE,
      subjectId: lot._id,
      status: { $in: ['pending', 'auto_approved'] },
    });
    if (open) {
      summary.skippedOpen += 1;
      continue;
    }
    const daysLeft = Math.ceil((new Date(lot.expiryDate) - now) / (24 * 3600 * 1000));
    const decision = await decisionService.createRequest({
      type: SUBJECT_TYPE,
      subjectModel: 'InventoryEntry',
      subjectId: lot._id,
      subjectLabel: `${lot.productId} · ${lot.batchNo || 'no batch'}`,
      amount: valueOf(lot),
      evidence: {
        batchNo: lot.batchNo,
        expiryDate: lot.expiryDate,
        daysLeft,
        qtyBoxes: lot.qtyBoxes,
        packing: lot.packing,
        warehouseName: lot.warehouseName,
        vendorName: lot.vendorName,
        purchaseRateBasis: lot.purchaseRateBasis,
        warningDays: config.warningDays,
        options: ['discount and sell first', 'return to supplier', 'destroy with a witness'],
      },
      policy,
    });
    summary.raised += 1;
    summary.decisions.push({ decisionId: decision._id, lotId: lot._id, daysLeft });
  }
  return summary;
}

// What the console prints above the switch. `need` is the requirement, `because` says what
// breaks without it. Declared rather than computed: a check here would be a query per rule
// on every load of the screen, and a green tick that is wrong is worse than a sentence.
const RAISES = 'a stock disposal request';

const WHEN_IT_RUNS = 'Each night it reads every lot inside the warning window and raises one disposal request per lot, so an expiring batch has an owner instead of a notification.';

const PREREQUISITES = [
  { need: 'Lot expiry dates entered on every stock entry', because: 'a lot with no expiry date is invisible to the rule' },
  { need: 'Quantities kept on the stock entries, not only on the item', because: 'the rule sums the lots; an aggregate stock field is not read' },
  { need: 'An active policy for stock disposal', because: 'a request with no policy has nobody to approve it' },
  { need: 'A warning window the firm can act in', because: 'too narrow and the lot is already expired when it appears' },
];

module.exports = { RAISES, WHEN_IT_RUNS, PREREQUISITES, SUBJECT_TYPE, DEFAULTS, configSchema, configFields, configOf, valueOf, run };
