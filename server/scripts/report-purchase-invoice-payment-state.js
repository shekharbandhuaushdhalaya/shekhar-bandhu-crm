#!/usr/bin/env node
/**
 * Read-only report: finalized purchase invoices that claim money was paid but
 * have no payment record behind them.
 *
 * Before purchase-invoice creation stripped payment state, a draft could be
 * created with `amountPaid` and finalized, which moved the vendor balance by the
 * full amount and left the invoice marked paid with no Payment document. This
 * script lists any such rows so they can be remediated deliberately.
 *
 * It never writes. Run it with a production MONGODB_URI when you are ready to
 * look at real data:
 *
 *   node scripts/report-purchase-invoice-payment-state.js
 *   node scripts/report-purchase-invoice-payment-state.js --firm <firmId>
 */
require('dotenv').config();

const mongoose = require('mongoose');
const config = require('../src/config');

const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Firm = require('../models/Firm');

function parseArgs(argv) {
  const firmIndex = argv.indexOf('--firm');
  return { firmId: firmIndex >= 0 ? argv[firmIndex + 1] : null };
}

async function report() {
  const { firmId } = parseArgs(process.argv.slice(2));

  const query = { type: 'purchase', isFinalized: true, amountPaid: { $gt: 0 } };
  if (firmId) query.firmId = new mongoose.Types.ObjectId(firmId);

  const invoices = await Invoice.find(query)
    .select('_id firmId invoiceNo supplierName amount amountPaid status finalizedAt date')
    .lean();

  const suspect = [];
  for (const invoice of invoices) {
    const paymentCount = await Payment.countDocuments({ invoiceId: invoice._id });
    if (paymentCount === 0) suspect.push({ ...invoice, paymentCount });
  }

  const firmIds = [...new Set(suspect.map(row => String(row.firmId)))];
  const firms = await Firm.find({ _id: { $in: firmIds } }).select('name').lean();
  const firmNames = new Map(firms.map(firm => [String(firm._id), firm.name]));

  console.log(`Scanned ${invoices.length} finalized purchase invoice(s) with amountPaid > 0.`);
  console.log(`Found ${suspect.length} with no payment record.\n`);

  for (const row of suspect) {
    console.log([
      `firm: ${firmNames.get(String(row.firmId)) || row.firmId}`,
      `invoice: ${row.invoiceNo || row._id}`,
      `supplier: ${row.supplierName || '-'}`,
      `amount: ${row.amount}`,
      `amountPaid: ${row.amountPaid}`,
      `status: ${row.status}`,
      `date: ${row.date ? new Date(row.date).toISOString().slice(0, 10) : '-'}`,
    ].join('  '));
  }

  if (suspect.length > 0) {
    console.log('\nNo data was modified. Decide per row whether to record the missing payment');
    console.log('or to reset amountPaid to 0 before touching the vendor balance.');
  }
}

mongoose
  .connect(config.mongoUri)
  .then(report)
  .then(() => mongoose.disconnect())
  .catch(error => {
    console.error('Report failed:', error.message);
    process.exitCode = 1;
    return mongoose.disconnect();
  });
