const Invoice = require('../models/Invoice');
const Product = require('../models/Product');
const Order = require('../models/Order');

/**
 * Shared helper to generate the daily executive sales & inventory digest text and numbers
 */
async function generateDailyDigestData() {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const invoices = await Invoice.find({
    type: 'sale',
    isFinalized: true,
    date: { $gte: todayStart }
  }).lean();

  const orders = await Order.find({
    createdAt: { $gte: todayStart }
  }).lean();

  // Never add invoice amounts across currencies or label invoice value as net
  // sales: this digest has not reconciled sales returns and credit notes.
  const invoiceValueByCurrency = invoices.reduce((totals, invoice) => {
    const currency = invoice.currency || 'INR';
    totals[currency] = (totals[currency] || 0) + (invoice.nettTotal || invoice.amount || 0);
    return totals;
  }, {});
  const lowStockCount = await Product.countDocuments({ stockLevel: { $lte: 10 } });
  const currencyLines = Object.entries(invoiceValueByCurrency)
    .sort(([currencyA], [currencyB]) => currencyA.localeCompare(currencyB))
    .map(([currency, amount]) => {
      const formatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amount);
      return `• *Finalized invoice value (${currency}; before returns)*: ${formatted}`;
    });
  const invoiceSummary = currencyLines.length ? currencyLines.join('\\n') : '• *Finalized invoice value*: No finalized sales invoices today';

  const digestText = `📊 *Daily Executive Sales & Inventory Digest — ${new Date().toLocaleDateString('en-IN')}*\\n\\n` +
    `${invoiceSummary}\\n` +
    `• *Finalized Sales Invoices*: ${invoices.length}\\n` +
    `• *New Orders Placed*: ${orders.length}\\n` +
    `• *Low Stock Alerts*: ${lowStockCount} products\\n\\n` +
    '_Invoice values are not net sales; returns and credit notes are not deducted._\\n' +
    '_Generated automatically by Shekhar Bandhu CRM System_';

  return {
    date: todayStart,
    invoiceValueByCurrency,
    invoicesCount: invoices.length,
    ordersCount: orders.length,
    lowStockCount,
    digestText
  };
}

module.exports = {
  generateDailyDigestData
};
