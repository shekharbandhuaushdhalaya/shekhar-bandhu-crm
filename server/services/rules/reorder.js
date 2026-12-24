const { z } = require('zod');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const Decision = require('../../models/Decision');
const DecisionPolicy = require('../../models/DecisionPolicy');
const decisionService = require('../decisionService');
const { baseQtyOf } = require('../stockQuantityService');

const SUBJECT_TYPE = 'reorder';
const MAX_ITEMS_PER_RUN = 500;

const DEFAULTS = { targetMultiple: 2 };

const configSchema = z.object({
  targetMultiple: z.number().min(1).max(10).optional(),
}).strict();

const configFields = [
  { key: 'targetMultiple', label: 'Order up to this multiple of the minimum', kind: 'number' },
];

/**
 * Stock as the lots say it is, not as an aggregate field says it was. `RawMaterial` has no
 * stockLevel and `Product.stockLevel` is a legacy figure that only some writers maintain, so a
 * reorder rule reading either would be answering with a number nobody keeps up to date.
 */
async function rawMaterialStock(ids) {
  const rows = await RawMaterialEntry.aggregate([
    { $match: { rawMaterialId: { $in: ids }, qty: { $gt: 0 }, qcStatus: 'approved' } },
    { $group: { _id: '$rawMaterialId', qty: { $sum: '$qty' } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), Number(row.qty) || 0]));
}

async function productStock(ids) {
  const rows = await InventoryEntry.find({
    productId: { $in: ids },
    qcStatus: 'approved',
    marketReleased: true,
  }).limit(MAX_ITEMS_PER_RUN * 20).lean();
  const totals = new Map();
  for (const row of rows) {
    const key = String(row.productId);
    totals.set(key, (totals.get(key) || 0) + (baseQtyOf(row) || 0));
  }
  return totals;
}

function suggestedOrder(stock, minimum, multiple) {
  const target = minimum * multiple;
  return Number(Math.max(target - stock, minimum - stock, 0).toFixed(2));
}

function configOf(rule) {
  const config = (rule && rule.config) || {};
  return {
    targetMultiple: Number.isFinite(Number(config.targetMultiple))
      ? Number(config.targetMultiple)
      : DEFAULTS.targetMultiple,
  };
}

async function run({ rule }) {
  const config = configOf(rule);
  const summary = { examined: 0, raised: 0, skippedOpen: 0, decisions: [] };

  const [materials, products] = await Promise.all([
    RawMaterial.find({ minReorder: { $gt: 0 } }).limit(MAX_ITEMS_PER_RUN).lean(),
    Product.find({ minReorder: { $gt: 0 } }).limit(MAX_ITEMS_PER_RUN).lean(),
  ]);
  summary.examined = materials.length + products.length;
  if (!summary.examined) return summary;

  const [materialStock, finishedStock] = await Promise.all([
    rawMaterialStock(materials.map((row) => row._id)),
    productStock(products.map((row) => row._id)),
  ]);
  const policy = await DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });

  const candidates = [
    ...materials.map((row) => ({
      kind: 'raw_material',
      model: 'RawMaterial',
      id: row._id,
      name: row.name,
      unit: row.unit || '',
      minimum: Number(row.minReorder) || 0,
      stock: materialStock.get(String(row._id)) || 0,
    })),
    ...products.map((row) => ({
      kind: 'product',
      model: 'Product',
      id: row._id,
      name: row.name,
      unit: row.unit || 'pcs',
      minimum: Number(row.minReorder) || 0,
      stock: finishedStock.get(String(row._id)) || 0,
    })),
  ];

  for (const item of candidates) {
    if (item.stock > item.minimum) continue;
    const open = await Decision.exists({
      type: SUBJECT_TYPE,
      subjectId: item.id,
      status: { $in: ['pending', 'auto_approved'] },
    });
    if (open) {
      summary.skippedOpen += 1;
      continue;
    }
    const shortfall = Number((item.minimum - item.stock).toFixed(2));
    const decision = await decisionService.createRequest({
      type: SUBJECT_TYPE,
      subjectModel: item.model,
      subjectId: item.id,
      subjectLabel: `${item.name} · ${item.stock} of ${item.minimum} ${item.unit}`.trim(),
      amount: 0,
      evidence: {
        itemKind: item.kind,
        itemName: item.name,
        unit: item.unit,
        currentStock: item.stock,
        minimum: item.minimum,
        shortfall,
        suggestedOrderQty: suggestedOrder(item.stock, item.minimum, config.targetMultiple),
        targetMultiple: config.targetMultiple,
        options: ['raise a purchase requisition', 'order less and accept the risk', 'leave it, demand has fallen'],
      },
      policy,
    });
    summary.raised += 1;
    summary.decisions.push({ decisionId: decision._id, itemId: item.id, kind: item.kind, shortfall });
  }
  return summary;
}

// What the console prints above the switch. `need` is the requirement, `because` says what
// breaks without it. Declared rather than computed: a check here would be a query per rule
// on every load of the screen, and a green tick that is wrong is worse than a sentence.
const RAISES = 'a purchase request';

const WHEN_IT_RUNS = "Each night it compares approved stock against each item's own reorder point and raises one purchase request per item at or below it, with the shortfall and a suggested order quantity.";

const PREREQUISITES = [
  { need: 'A reorder point set on every material and product', because: 'an item with no reorder point is never at or below it' },
  { need: 'Stock entered as lots with a quality status', because: 'the rule adds up approved lots; an aggregate stock field is not read' },
  { need: 'An active policy for purchase requests', because: 'a request with no policy has nobody to approve it' },
];

module.exports = {
  RAISES, WHEN_IT_RUNS, PREREQUISITES,
  SUBJECT_TYPE, DEFAULTS, configSchema, configFields,
  rawMaterialStock, productStock, suggestedOrder, configOf, run,
};
