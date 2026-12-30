/**
 * The dashboard's money answers.
 *
 * Every one of these used to be computed in the browser over the firm's whole invoice
 * book: `/invoices/sales` and `/invoices/purchases` answered with every row, and the
 * screen reduced the array. The payload and the reduction both grew with history.
 *
 * Revenue and the monthly series are aggregates. The cost estimate cannot be one: it
 * prices every sale line at the most recent purchase rate on or before that sale, which
 * is an as-of join on (date, createdAt) per product. That reduction stays in JS over
 * cursor pages, so peak memory is one page rather than the whole book, and the rule
 * keeps the exact shape the client tests pinned before it moved here.
 */
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const { startOfDayIST, endOfDayIST, istDateKey } = require('../utils/istDate');

const PAGE = 500;
const IST_TZ = 'Asia/Kolkata';
const RANGES = ['thisMonth', 'lastMonth', 'thisQuarter'];

const round2 = value => Math.round(value * 100) / 100;

function istYearMonth(value) {
  const [year, month] = istDateKey(value).split('-').map(Number);
  return { year, month };
}

/** First and last millisecond of an IST calendar month; `month` is 1-12. */
function monthStartIST(year, month) {
  return startOfDayIST(new Date(Date.UTC(year, month - 1, 1)));
}

function monthEndIST(year, month) {
  return endOfDayIST(new Date(Date.UTC(year, month, 0)));
}

/** The three dashboard periods, on Indian calendar months. */
function rangeBounds(range, now = new Date()) {
  const { year, month } = istYearMonth(now);
  if (range === 'lastMonth') {
    const yearOfMonth = month === 1 ? year - 1 : year;
    const monthOfYear = month === 1 ? 12 : month - 1;
    return { from: monthStartIST(yearOfMonth, monthOfYear), to: monthEndIST(yearOfMonth, monthOfYear) };
  }
  if (range === 'thisQuarter') {
    const quarterStart = Math.floor((month - 1) / 3) * 3 + 1;
    return { from: monthStartIST(year, quarterStart), to: now };
  }
  return { from: monthStartIST(year, month), to: now };
}

/**
 * A document's business date with the same fallback the client used: `date`, else
 * `createdAt`. Kept as one clause so the range match stays indexable (an `$expr`
 * comparison would stop Mongo using `{ type: 1, date: -1 }`).
 */
function datedBetween(from, to) {
  return {
    $or: [
      { date: { $gte: from, $lte: to } },
      { date: null, createdAt: { $gte: from, $lte: to } },
    ],
  };
}

/** Sum finalized sale invoices on the taxable base, net of customer credit and debit notes. */
async function revenueFor(range, now = new Date()) {
  const { from, to } = rangeBounds(range, now);
  const [sales, credits, debits] = await Promise.all([
    Invoice.aggregate([
      { $match: { type: 'sale', isFinalized: true, ...datedBetween(from, to) } },
      { $group: { _id: null, total: { $sum: { $ifNull: ['$baseAmount', '$amount'] } } } },
    ]),
    CreditNote.aggregate([
      { $match: { status: 'finalized', partyType: 'Customer', type: 'credit_note', ...datedBetween(from, to) } },
      { $group: { _id: null, total: { $sum: { $ifNull: ['$baseAmount', '$totalAmount'] } } } },
    ]),
    CreditNote.aggregate([
      { $match: { status: 'finalized', partyType: 'Customer', type: 'debit_note', ...datedBetween(from, to) } },
      { $group: { _id: null, total: { $sum: { $ifNull: ['$baseAmount', '$totalAmount'] } } } },
    ]),
  ]);

  const total = (sales[0]?.total ?? 0) - (credits[0]?.total ?? 0) + (debits[0]?.total ?? 0);
  return { revenue: round2(total), from, to };
}

/**
 * Finalized sale invoices grouped into the twelve months of an Indian financial year,
 * April first. Notes are not netted here: the chart has always shown invoice revenue.
 */
async function monthlySeries(startYear) {
  const from = monthStartIST(startYear, 4);
  const to = monthEndIST(startYear + 1, 3);
  const rows = await Invoice.aggregate([
    { $match: { type: 'sale', isFinalized: true, date: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: { $dateToString: { format: '%m', date: '$date', timezone: IST_TZ } },
        total: { $sum: { $ifNull: ['$baseAmount', '$amount'] } },
      },
    },
  ]);
  const values = Array(12).fill(0);
  rows.forEach(row => {
    const month = Number(row._id);
    if (!Number.isFinite(month)) return;
    values[month >= 4 ? month - 4 : month + 8] = round2(row.total ?? 0);
  });
  return { fy: startYear, values, from, to };
}

/** Every financial year that has a finalized sale, newest first, so the picker can offer them. */
async function availableFinancialYears(now = new Date()) {
  const rows = await Invoice.aggregate([
    { $match: { type: 'sale', isFinalized: true, date: { $ne: null } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date', timezone: IST_TZ } } } },
  ]);
  const years = new Set();
  rows.forEach(row => {
    const [year, month] = String(row._id || '').split('-').map(Number);
    if (!Number.isFinite(year) || !Number.isFinite(month)) return;
    years.add(month >= 4 ? year : year - 1);
  });
  years.add(istYearMonth(now).month >= 4 ? istYearMonth(now).year : istYearMonth(now).year - 1);
  return [...years].sort((a, b) => b - a);
}

/** Walk a filtered collection in `_id` order without ever holding more than one page. */
async function eachPage(Model, filter, selection, onPage) {
  let after = null;
  for (;;) {
    // unbounded-ok: cursor page — every query carries a limit and resumes past the last _id
    const rows = await Model.find(after ? { ...filter, _id: { $gt: after } } : filter)
      .select(selection)
      .sort({ _id: 1 })
      .limit(PAGE)
      .lean();
    if (!rows.length) return;
    onPage(rows);
    if (rows.length < PAGE) return;
    after = rows[rows.length - 1]._id;
  }
}

function orderOf(invoice) {
  const created = invoice.createdAt instanceof Date ? invoice.createdAt.getTime() : Number.NaN;
  const date = invoice.date instanceof Date ? invoice.date.getTime() : Number.NaN;
  const effective = Number.isFinite(date) ? date : created;
  return { date: effective, createdAt: Number.isFinite(created) ? created : effective };
}

const compareOrder = (a, b) => a.date - b.date || a.createdAt - b.createdAt;

function itemPieces(item) {
  const qty = Number(item.qty ?? 0);
  const boxes = Number(item.boxes ?? 0);
  const packing = Number(item.packing ?? 1);
  if (![qty, boxes, packing].every(Number.isFinite)) return 0;
  return qty === boxes * packing ? qty : qty * packing;
}

function productIdOf(item) {
  const value = item?.productId;
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value._id ? String(value._id) : '';
}

/**
 * The stock-value figure the dashboard shows: all-time finalized purchase invoices at
 * their own rates, less the estimated cost of what was sold.
 *
 * The purchase total and the rate history come from the same pass. A product with no
 * purchase on or before a sale contributes nothing — a disclosed limitation of an
 * invoice-derived estimate, not a bug to paper over with a later price.
 */
async function stockValueFigures() {
  const ratesByProduct = new Map();
  let purchaseInvoicesValue = 0;

  await eachPage(Invoice, { type: 'purchase', isFinalized: true }, 'date createdAt items', invoices => {
    invoices.forEach(invoice => {
      const order = orderOf(invoice);
      if (!Number.isFinite(order.date)) return;
      (invoice.items || []).forEach(item => {
        const rate = Number(item.rate ?? 0);
        purchaseInvoicesValue += itemPieces(item) * (Number.isFinite(rate) ? rate : 0);

        const productId = productIdOf(item);
        if (!productId || !Number.isFinite(rate) || rate < 0) return;
        const entries = ratesByProduct.get(productId) ?? [];
        entries.push({ ...order, rate });
        ratesByProduct.set(productId, entries);
      });
    });
  });

  ratesByProduct.forEach(entries => entries.sort(compareOrder));

  let salesCostEstimate = 0;
  await eachPage(Invoice, { type: 'sale', isFinalized: true }, 'date createdAt items', invoices => {
    invoices.forEach(invoice => {
      const saleOrder = orderOf(invoice);
      if (!Number.isFinite(saleOrder.date)) return;
      (invoice.items || []).forEach(item => {
        const productId = productIdOf(item);
        const entries = productId ? ratesByProduct.get(productId) : null;
        if (!entries?.length) return;

        let low = 0;
        let high = entries.length - 1;
        let match = -1;
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          if (compareOrder(entries[mid], saleOrder) <= 0) {
            match = mid;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }
        if (match >= 0) salesCostEstimate += itemPieces(item) * entries[match].rate;
      });
    });
  });

  purchaseInvoicesValue = round2(purchaseInvoicesValue);
  salesCostEstimate = round2(salesCostEstimate);
  return {
    purchaseInvoicesValue,
    salesCostEstimate,
    netPurchaseCostEstimate: round2(Math.max(0, purchaseInvoicesValue - salesCostEstimate)),
  };
}

async function dashboardFinancials({ range, fy, now = new Date() } = {}) {
  const period = RANGES.includes(range) ? range : 'thisMonth';
  const currentFy = istYearMonth(now).month >= 4 ? istYearMonth(now).year : istYearMonth(now).year - 1;
  const startYear = Number.isInteger(fy) && fy > 1900 && fy < 2200 ? fy : currentFy;

  const [{ revenue, from, to }, monthly, availableFys, figures, hasSales] = await Promise.all([
    revenueFor(period, now),
    monthlySeries(startYear),
    availableFinancialYears(now),
    stockValueFigures(),
    Invoice.exists({ type: 'sale' }),
  ]);

  return {
    range: { id: period, from: from.toISOString(), to: to.toISOString() },
    revenue,
    monthly: { fy: startYear, values: monthly.values, availableFys },
    ...figures,
    hasSales: Boolean(hasSales),
  };
}

module.exports = {
  dashboardFinancials,
  revenueFor,
  monthlySeries,
  availableFinancialYears,
  stockValueFigures,
  rangeBounds,
  RANGES,
};
