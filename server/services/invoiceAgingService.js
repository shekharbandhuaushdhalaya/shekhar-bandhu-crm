const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(value, fallback) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    const safe = new Date(fallback);
    safe.setHours(0, 0, 0, 0);
    return safe;
  }
  date.setHours(0, 0, 0, 0);
  return date;
}

function getInvoiceAgeMetrics(invoice, now = new Date()) {
  const today = startOfDay(now, new Date());
  const invoiceDate = startOfDay(invoice.date || invoice.createdAt || today, today);
  const dueDate = startOfDay(invoice.dueDate || invoice.date || invoice.createdAt || today, today);
  const daysOld = Math.max(0, Math.floor((today.getTime() - invoiceDate.getTime()) / DAY_MS));
  if (dueDate.getTime() >= today.getTime()) {
    return { daysOld, daysOverdue: 0, bucket: 'notDue', label: 'Not due' };
  }
  const daysOverdue = Math.max(0, Math.floor((today.getTime() - dueDate.getTime()) / DAY_MS));
  if (daysOverdue <= 30) return { daysOld, daysOverdue, bucket: 'b0_30', label: '0-30' };
  if (daysOverdue <= 60) return { daysOld, daysOverdue, bucket: 'b31_60', label: '31-60' };
  if (daysOverdue <= 90) return { daysOld, daysOverdue, bucket: 'b61_90', label: '61-90' };
  return { daysOld, daysOverdue, bucket: 'b90_plus', label: '90+' };
}


function money(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
}

function buildInvoiceAgingReport(invoices = [], {
  partyType = 'Customer',
  now = new Date(),
  includeCash = true,
  page,
  limit = 50,
  bucket = null,
  sort = 'totalOutstanding',
} = {}) {
  const buckets = ['notDue', 'b0_30', 'b31_60', 'b61_90', 'b90_plus'];
  const summary = Object.fromEntries([...buckets.map(key => [key, 0]), ['totalOutstanding', 0]]);
  const parties = new Map();

  for (const invoice of invoices) {
    if (!invoice || invoice.isFinalized !== true || invoice.status === 'paid' ||
        invoice.status === 'cancelled' || invoice.status === 'Cancelled') continue;
    if (!includeCash && invoice.mode === 'cash') continue;

    const gross = partyType === 'Vendor'
      ? (invoice.nettTotal != null ? invoice.nettTotal : invoice.amount)
      : invoice.amount;
    const total = money(gross);
    const paid = money(invoice.amountPaid);
    if (total < 0 || paid < 0) continue;
    const outstanding = money(Math.max(0, total - paid));
    if (outstanding <= 0) continue;

    const age = getInvoiceAgeMetrics(invoice, now);
    // The summary always covers every invoice so a bracket drill-down narrows the
    // list without changing the totals the operator is reading.
    summary[age.bucket] = money(summary[age.bucket] + outstanding);
    summary.totalOutstanding = money(summary.totalOutstanding + outstanding);
    if (bucket && age.bucket !== bucket) continue;

    const partyId = partyType === 'Vendor' ? invoice.vendorId : invoice.customerId;
    const partyName = partyType === 'Vendor'
      ? (invoice.partyName || invoice.vendorName || invoice.supplierName || 'Vendor')
      : (invoice.customerName || 'Walk-in Customer');
    const key = partyId ? String(partyId) : 'name:' + partyName.trim().toLowerCase();
    if (!parties.has(key)) {
      parties.set(key, {
        partyId: partyId || null,
        [partyType === 'Vendor' ? 'vendorName' : 'customerName']: partyName,
        totalOutstanding: 0,
        ...Object.fromEntries(buckets.map(bucket => [bucket, 0])),
        invoices: [],
      });
    }
    const party = parties.get(key);
    party.totalOutstanding = money(party.totalOutstanding + outstanding);
    party[age.bucket] = money(party[age.bucket] + outstanding);
    party.invoices.push({
      _id: invoice._id,
      invoiceNo: invoice.invoiceNo,
      date: invoice.date,
      dueDate: invoice.dueDate || invoice.date,
      amount: total,
      amountPaid: paid,
      balanceDue: outstanding,
      daysOld: age.daysOld,
      daysOverdue: age.daysOverdue,
      bracket: age.label,
    });
  }

  const sortKey = buckets.includes(sort) || sort === 'totalOutstanding' ? sort : 'totalOutstanding';
  const rows = [...parties.values()].sort((a, b) => (b[sortKey] - a[sortKey]) || (b.totalOutstanding - a.totalOutstanding));
  const safeLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
  const safePage = Math.max(1, Number.isInteger(page) ? page : 1);
  const result = { summary, [partyType === 'Vendor' ? 'vendors' : 'customers']: page == null ? rows : rows.slice((safePage - 1) * safeLimit, safePage * safeLimit) };
  if (page != null) Object.assign(result, { total: rows.length, page: safePage, limit: safeLimit, totalPages: Math.ceil(rows.length / safeLimit) });
  if (bucket) result.bucket = bucket;
  return result;
}

module.exports = { getInvoiceAgeMetrics, buildInvoiceAgingReport };
