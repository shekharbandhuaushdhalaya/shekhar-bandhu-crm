const { BusinessError } = require('../utils/httpErrors');

const money = value => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
};

function buildPartyLedger({ partyType, partyId, invoices = [], payments = [], notes = [], from = null, to = null, page = 1, limit = 50, includeCash = true }) {
  if (partyType !== 'Customer' && partyType !== 'Vendor') throw new BusinessError('Invalid party type');
  const customer = partyType === 'Customer';
  const invoiceById = new Map(invoices.map(row => [String(row._id), row]));
  const events = [];
  const push = row => {
    const date = new Date(row.date || row.createdAt || 0);
    const amount = Number(row.amount);
    if (!Number.isFinite(date.getTime()) || !Number.isFinite(amount) || amount < 0) return;
    const signedAmount = row.direction === 'credit' ? -money(amount) : money(amount);
    events.push({ id: String(row._id), date, documentType: row.documentType, documentNo: row.documentNo || '', sourceType: row.sourceType || '', linkedInvoiceNo: row.linkedInvoiceNo || '', signedAmount });
  };

  for (const invoice of invoices) {
    if (!invoice || invoice.isFinalized !== true || invoice.status === 'cancelled' || invoice.status === 'Cancelled') continue;
    if (!includeCash && invoice.mode === 'cash') continue;
    if (invoice.type !== (customer ? 'sale' : 'purchase')) continue;
    push({ ...invoice, documentType: customer ? 'Sales Invoice' : 'Purchase Invoice', sourceType: 'invoice', documentNo: invoice.invoiceNo, amount: customer ? invoice.amount : (invoice.nettTotal ?? invoice.amount), direction: 'debit' });
  }
  for (const payment of payments) {
    if (!payment || payment.status === 'reversed' || (!includeCash && payment.mode === 'cash')) continue;
    const direction = customer
      ? (payment.type === 'receive' ? 'credit' : payment.type === 'make' ? 'debit' : null)
      : (payment.type === 'make' ? 'credit' : payment.type === 'receive' ? 'debit' : null);
    if (!direction) continue;
    push({ ...payment, documentType: 'Payment', sourceType: 'payment', documentNo: payment.referenceNo || String(payment._id), direction });
  }
  for (const note of notes) {
    if (!note || note.status !== 'finalized') continue;
    const linkedInvoice = note.invoiceId ? invoiceById.get(String(note.invoiceId)) : null;
    if (!includeCash && customer && linkedInvoice && linkedInvoice.mode === 'cash') continue;
    const direction = note.type === 'credit_note' ? 'credit' : note.type === 'debit_note' ? 'debit' : null;
    if (!direction) continue;
    push({ ...note, documentType: note.type === 'credit_note' ? 'Credit Note' : 'Debit Note', sourceType: note.type === 'credit_note' ? 'credit-note' : 'debit-note', linkedInvoiceNo: linkedInvoice?.invoiceNo || '', documentNo: note.noteNo, amount: note.totalAmount, direction });
  }

  events.sort((a, b) => a.date - b.date || a.documentType.localeCompare(b.documentType) || a.id.localeCompare(b.id));
  const fromDate = from ? new Date(from) : null;
  const toDate = to ? new Date(to) : null;
  let openingBalance = 0;
  let periodDebit = 0;
  let periodCredit = 0;
  const rows = [];
  for (const event of events) {
    if (fromDate && event.date < fromDate) {
      openingBalance = money(openingBalance + event.signedAmount);
      continue;
    }
    if (toDate && event.date > toDate) continue;
    const debit = event.signedAmount > 0 ? event.signedAmount : 0;
    const credit = event.signedAmount < 0 ? -event.signedAmount : 0;
    periodDebit = money(periodDebit + debit);
    periodCredit = money(periodCredit + credit);
    rows.push({ id: event.id, date: event.date, documentType: event.documentType, documentNo: event.documentNo, sourceType: event.sourceType, linkedInvoiceNo: event.linkedInvoiceNo, debit, credit, signedAmount: event.signedAmount });
  }
  let runningBalance = openingBalance;
  const entries = rows.map(row => {
    runningBalance = money(runningBalance + row.signedAmount);
    return { id: row.id, date: row.date, documentType: row.documentType, documentNo: row.documentNo, sourceType: row.sourceType, linkedInvoiceNo: row.linkedInvoiceNo, debit: row.debit, credit: row.credit, balance: runningBalance };
  });
  const safePage = Math.max(1, Number.isInteger(page) ? page : 1);
  const safeLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
  return {
    partyType, partyId: String(partyId), openingBalance: money(openingBalance),
    periodDebit, periodCredit, closingBalance: money(runningBalance),
    total: entries.length, page: safePage, limit: safeLimit,
    totalPages: Math.ceil(entries.length / safeLimit),
    entries: entries.slice((safePage - 1) * safeLimit, safePage * safeLimit),
  };
}

module.exports = { buildPartyLedger };
