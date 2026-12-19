const Invoice = require('../models/Invoice');

// The forecast and its backtest both need one table: how many boxes of each
// product sold in each calendar month. Both used to read every invoice line in
// the window and build that table in Node.

const SALES_MATCH = {
  type: 'sale',
  isFinalized: true,
  status: { $nin: ['Cancelled', 'cancelled'] },
};

const toDouble = path => ({ $convert: { input: path, to: 'double', onError: null, onNull: null } });

// Stock levels and reorder recommendations are in boxes. A persisted box count
// wins; a legacy line derives it from units over packing. A malformed or
// negative explicit value is invalid evidence - it does not fall back to a
// different calculation, it contributes nothing.
function deriveBoxes(item = {}) {
  const explicitBoxes = Number(item.boxes);
  const hasNonZeroExplicitBoxes = item.boxes !== undefined && item.boxes !== null &&
    item.boxes !== '' && explicitBoxes !== 0;
  const quantity = Number(item.qty);
  const packing = Number(item.packing);
  return hasNonZeroExplicitBoxes
    ? (Number.isFinite(explicitBoxes) && explicitBoxes > 0 ? explicitBoxes : 0)
    : (Number.isFinite(quantity) && quantity > 0 && Number.isFinite(packing) && packing > 0
      ? quantity / packing
      : 0);
}

// The specification: what the routes did before the aggregation.
function summariseProductMonthSales(invoices = []) {
  const sales = new Map();
  for (const invoice of invoices) {
    const invoiceDate = invoice.date ? new Date(invoice.date) : null;
    if (!invoiceDate || !Number.isFinite(invoiceDate.getTime())) continue;
    const month = invoiceDate.toISOString().slice(0, 7);
    for (const item of invoice.items || []) {
      if (!item.productId) continue;
      const boxes = deriveBoxes(item);
      if (!Number.isFinite(boxes) || boxes <= 0) continue;
      const key = `${String(item.productId)}:${month}`;
      sales.set(key, (sales.get(key) || 0) + boxes);
    }
  }
  return Array.from(sales.entries()).map(([key, boxes]) => {
    const [productId, month] = key.split(':');
    return { productId, month, boxes };
  });
}

// `$gt` against null is false, so a line whose quantity or packing is malformed
// derives nothing instead of a divide error.
const BOXES = (() => {
  const explicit = toDouble('$items.boxes');
  const quantity = toDouble('$items.qty');
  const packing = toDouble('$items.packing');
  const hasExplicit = {
    $and: [
      { $ne: [{ $ifNull: ['$items.boxes', null] }, null] },
      { $ne: ['$items.boxes', ''] },
      { $ne: [explicit, 0] },
    ],
  };
  return {
    $cond: [
      hasExplicit,
      { $cond: [{ $gt: [explicit, 0] }, explicit, 0] },
      {
        $cond: [
          { $and: [{ $gt: [quantity, 0] }, { $gt: [packing, 0] }] },
          { $divide: [quantity, packing] },
          0,
        ],
      },
    ],
  };
})();

async function loadProductMonthSales({ from, to }) {
  const rows = await Invoice.aggregate([
    { $match: { ...SALES_MATCH, date: { $gte: from, $lt: to } } },
    { $unwind: '$items' },
    { $match: { 'items.productId': { $ne: null } } },
    { $addFields: { boxes: BOXES, month: { $dateToString: { format: '%Y-%m', date: '$date' } } } },
    { $match: { boxes: { $gt: 0 } } },
    {
      $group: {
        _id: { productId: { $toString: '$items.productId' }, month: '$month' },
        boxes: { $sum: '$boxes' },
      },
    },
    { $sort: { '_id.productId': 1, '_id.month': 1 } },
  ]);
  return rows.map(row => ({ productId: row._id.productId, month: row._id.month, boxes: row.boxes }));
}

module.exports = { deriveBoxes, summariseProductMonthSales, loadProductMonthSales };
