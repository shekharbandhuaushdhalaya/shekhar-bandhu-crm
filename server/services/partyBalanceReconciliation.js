const MONEY_TOLERANCE = 0.01;

function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Number(number.toFixed(2)) : null;
}

function partyKey(type, id) {
  return type && id != null ? String(type) + ':' + String(id) : '';
}

/**
 * Rebuild current party balances from finalized invoices, active payments and
 * finalized notes. Vendor notes follow the existing posting rule (regular
 * balance); customer notes follow the linked sale invoice's cash/regular mode.
 * This is read-only and returns aggregate discrepancy codes only.
 */
function reconcilePartyBalances({ customers = [], vendors = [], invoices = [], payments = [], notes = [], includeCash = true } = {}) {
  const parties = new Map();
  const expected = new Map();
  for (const [type, rows] of [['Customer', customers], ['Vendor', vendors]]) {
    for (const party of rows) {
      const key = partyKey(type, party._id);
      if (!key) continue;
      parties.set(key, { type, party });
      expected.set(key, { regularBalance: 0, cashBalance: 0 });
    }
  }

  const invoiceById = new Map(invoices.map(invoice => [String(invoice._id), invoice]));
  let orphanReferenceCount = 0;
  let invalidAmountCount = 0;
  const add = (type, id, field, rawAmount) => {
    const key = partyKey(type, id);
    const target = expected.get(key);
    const amount = money(rawAmount);
    if (!target) { orphanReferenceCount += 1; return; }
    if (amount == null) { invalidAmountCount += 1; return; }
    if (field === 'cashBalance' && !includeCash) return;
    target[field] = money(target[field] + amount);
  };

  for (const invoice of invoices) {
    if (invoice.isFinalized !== true) continue;
    if (!includeCash && invoice.mode === 'cash') continue;
    const type = invoice.type === 'sale' ? 'Customer' : invoice.type === 'purchase' ? 'Vendor' : null;
    const id = type === 'Customer' ? invoice.customerId : type === 'Vendor' ? invoice.vendorId : null;
    if (!type || !id) { orphanReferenceCount += 1; continue; }
    if (money(invoice.amount) == null || money(invoice.amount) < 0) { invalidAmountCount += 1; continue; }
    add(type, id, invoice.mode === 'cash' ? 'cashBalance' : 'regularBalance', invoice.amount);
  }

  for (const payment of payments) {
    if (payment.status === 'reversed') continue;
    if (!includeCash && payment.mode === 'cash') continue;
    if (payment.partyType === 'Clearing') continue;
    const type = payment.partyType;
    const direction = type === 'Customer'
      ? (payment.type === 'receive' ? -1 : payment.type === 'make' ? 1 : null)
      : type === 'Vendor'
        ? (payment.type === 'make' ? -1 : payment.type === 'receive' ? 1 : null)
        : null;
    if (direction == null) { orphanReferenceCount += 1; continue; }
    const amount = money(payment.amount);
    if (amount == null || amount < 0) { invalidAmountCount += 1; continue; }
    add(type, payment.partyId, payment.mode === 'cash' ? 'cashBalance' : 'regularBalance', amount * direction);
  }

  for (const note of notes) {
    if (note.status !== 'finalized') continue;
    if (note.partyType !== 'Customer' && note.partyType !== 'Vendor') { orphanReferenceCount += 1; continue; }
    const direction = note.type === 'credit_note' ? -1 : note.type === 'debit_note' ? 1 : null;
    if (direction == null) { orphanReferenceCount += 1; continue; }
    const linkedInvoice = note.invoiceId ? invoiceById.get(String(note.invoiceId)) : null;
    if (!includeCash && note.partyType === 'Customer' && linkedInvoice && linkedInvoice.mode === 'cash') continue;
    const field = note.partyType === 'Customer' && linkedInvoice && linkedInvoice.mode === 'cash' ? 'cashBalance' : 'regularBalance';
    const amount = money(note.totalAmount);
    if (amount == null || amount < 0) { invalidAmountCount += 1; continue; }
    add(note.partyType, note.partyId, field, amount * direction);
  }

  const discrepancies = [];
  for (const [key, entry] of parties) {
    const type = entry.type;
    const party = entry.party;
    const rebuilt = expected.get(key);
    for (const field of (includeCash ? ['regularBalance', 'cashBalance'] : ['regularBalance'])) {
      const stored = money(party[field] == null ? 0 : party[field]);
      if (stored == null) { discrepancies.push({ code: 'INVALID_STORED_PARTY_BALANCE' }); continue; }
      if (Math.abs(stored - rebuilt[field]) > MONEY_TOLERANCE) {
        discrepancies.push({ code: type.toUpperCase() + '_' + (field === 'cashBalance' ? 'CASH' : 'REGULAR') + '_BALANCE_MISMATCH' });
      }
    }
  }
  if (orphanReferenceCount) discrepancies.push({ code: 'ORPHAN_PARTY_REFERENCE' });
  if (invalidAmountCount) discrepancies.push({ code: 'INVALID_FINANCIAL_DOCUMENT_AMOUNT' });
  return { reconciled: discrepancies.length === 0, checkedPartyCount: parties.size, discrepancyCount: discrepancies.length, orphanReferenceCount, invalidAmountCount, cashChecksSkipped: !includeCash, discrepancies };
}

module.exports = { reconcilePartyBalances };