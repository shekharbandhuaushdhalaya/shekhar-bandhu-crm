const Invoice = require('../models/Invoice');

// Two analytics endpoints read every invoice in a window to build a table of a
// handful of rows: monthly revenue by currency, and revenue by currency for a
// period. Both reductions belong in the database.
//
// Currencies are never summed together - a rupee and a dollar in one total is a
// wrong number that looks right.

const SALES_MATCH = {
  type: 'sale',
  isFinalized: true,
  status: { $nin: ['Cancelled', 'cancelled'] },
};

// `Number(amount) || 0` - absent and NaN both count as nothing.
const AMOUNT = {
  $convert: { input: { $ifNull: ['$amount', 0] }, to: 'double', onError: 0, onNull: 0 },
};

function money(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
}

function summariseMonthlyRevenue(invoices = []) {
  const monthly = new Map();
  for (const invoice of invoices) {
    const invoiceDate = invoice.date ? new Date(invoice.date) : null;
    if (!invoiceDate || !Number.isFinite(invoiceDate.getTime())) continue;
    const currency = invoice.currency || 'UNSPECIFIED';
    const month = invoiceDate.toISOString().slice(0, 7);
    const key = `${month}:${currency}`;
    const row = monthly.get(key) || { month, currency, amount: 0, invoiceCount: 0 };
    row.amount += Number(invoice.amount) || 0;
    row.invoiceCount += 1;
    monthly.set(key, row);
  }
  return Array.from(monthly.values())
    .sort((a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency))
    .map(row => ({ ...row, amount: money(row.amount) }));
}

function summariseRevenueByCurrency(invoices = []) {
  return invoices.reduce((totals, invoice) => {
    const currency = invoice.currency || 'UNSPECIFIED';
    totals[currency] = (totals[currency] || 0) + (Number(invoice.amount) || 0);
    return totals;
  }, {});
}

async function loadMonthlyRevenue({ from, to }) {
  const rows = await Invoice.aggregate([
    { $match: { ...SALES_MATCH, date: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: {
          month: { $dateToString: { format: '%Y-%m', date: '$date' } },
          currency: { $ifNull: ['$currency', 'UNSPECIFIED'] },
        },
        amount: { $sum: AMOUNT },
        invoiceCount: { $sum: 1 },
      },
    },
    { $sort: { '_id.month': 1, '_id.currency': 1 } },
  ]);
  return rows.map(row => ({
    month: row._id.month,
    currency: row._id.currency,
    amount: money(row.amount),
    invoiceCount: row.invoiceCount,
  }));
}

async function loadRevenueByCurrency({ from, to }) {
  const rows = await Invoice.aggregate([
    { $match: { ...SALES_MATCH, date: { $gte: from, $lt: to } } },
    { $group: { _id: { $ifNull: ['$currency', 'UNSPECIFIED'] }, amount: { $sum: AMOUNT } } },
  ]);
  return rows.reduce((totals, row) => {
    totals[row._id] = row.amount;
    return totals;
  }, {});
}

module.exports = {
  summariseMonthlyRevenue,
  summariseRevenueByCurrency,
  loadMonthlyRevenue,
  loadRevenueByCurrency,
};
