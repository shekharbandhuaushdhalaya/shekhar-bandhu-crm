const express = require('express');
const { readDateRange } = require('../../utils/queryParams');
const router = express.Router();
const Invoice = require('../../models/Invoice');
const Payment = require('../../models/Payment');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');

function parseDateBoundary(value, endOfDay = false) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) date.setUTCHours(23, 59, 59, 999);
  return date;
}

// Quote every text field and neutralise spreadsheet formula prefixes. This keeps
// exports safe to inspect in spreadsheet software as well as valid CSV.
function csvText(value) {
  let text = String(value ?? '');
  let firstMeaningfulCharacter = 0;
  while (firstMeaningfulCharacter < text.length && text.charCodeAt(firstMeaningfulCharacter) <= 32) {
    firstMeaningfulCharacter += 1;
  }
  if ('=+@-'.includes(text[firstMeaningfulCharacter] || '\\0')) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

function csvNumber(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number.toFixed(2) : '0.00';
}

function csvDate(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '';
}

// GET /api/finance/export/tally — Export finalized invoices and active payments.
router.get('/', authorize('report:view'), async (req, res) => {
  try {
    const { from: startDate, to: endDate } = readDateRange(req.query);
    let dateFilter = null;
    if (startDate !== undefined || endDate !== undefined) {
      if (typeof startDate !== 'string' || typeof endDate !== 'string') {
        return res.status(400).json({ error: 'Both startDate and endDate are required', code: 'INVALID_DATE_RANGE' });
      }
      const start = parseDateBoundary(startDate);
      const end = parseDateBoundary(endDate, true);
      if (!start || !end || start > end) {
        return res.status(400).json({ error: 'A valid startDate and endDate range is required', code: 'INVALID_DATE_RANGE' });
      }
      dateFilter = { $gte: start, $lte: end };
    }

    const invoiceQuery = { isFinalized: true };
    const paymentQuery = { status: 'active' };
    if (!req.user || !req.user.canAccessCash) invoiceQuery.mode = { $ne: 'cash' };
    if (dateFilter) {
      invoiceQuery.date = dateFilter;
      paymentQuery.date = dateFilter;
    }
    // Cash transactions are not exposed to users without explicit cash access.
    if (!req.user || !req.user.canAccessCash) paymentQuery.mode = 'regular';

    const [invoices, payments] = await Promise.all([
      // unbounded-ok: the Tally export must contain every document in the period.
      Invoice.find(invoiceQuery).sort({ date: 1, invoiceNo: 1 }).lean(),
      // unbounded-ok: the Tally export must contain every document in the period.
      Payment.find(paymentQuery).sort({ date: 1, createdAt: 1 }).lean()
    ]);

    const rows = ['Date,VoucherType,VoucherNo,PartyName,BaseAmount,CGST,SGST,IGST,RoundOff,TotalAmount,PaymentMethod/Notes'];
    for (const invoice of invoices) {
      const voucherType = invoice.type === 'sale' ? 'Sales' : 'Purchase';
      const partyName = (invoice.type === 'sale' ? invoice.customerName : invoice.supplierName) || '';
      rows.push([
        csvText(csvDate(invoice.date)),
        csvText(voucherType),
        csvText(invoice.invoiceNo),
        csvText(partyName),
        csvNumber(invoice.baseAmount),
        csvNumber(invoice.cgst),
        csvNumber(invoice.sgst),
        csvNumber(invoice.igst),
        csvNumber(invoice.roundOff),
        csvNumber(invoice.amount),
        csvText('')
      ].join(','));
    }

    for (const payment of payments) {
      const voucherType = payment.type === 'receive' ? 'Receipt' : 'Payment';
      const notes = [payment.paymentMethod || 'Cash', payment.notes || ''].filter(Boolean).join(' - ');
      rows.push([
        csvText(csvDate(payment.date)),
        csvText(voucherType),
        csvText(payment.referenceNo),
        csvText(payment.partyName),
        csvNumber(0),
        csvNumber(0),
        csvNumber(0),
        csvNumber(0),
        csvNumber(0),
        csvNumber(payment.amount),
        csvText(notes)
      ].join(','));
    }

    const csvContent = rows.join('\r\n') + '\r\n';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=tally_export_' + Date.now() + '.csv');
    return res.send(csvContent);
  } catch (err) {
    return sendInternalError(err, req, res, { message: 'Unable to generate accounting export' });
  }
});

module.exports = router;
module.exports.csvText = csvText;
module.exports.csvNumber = csvNumber;
module.exports.parseDateBoundary = parseDateBoundary;
