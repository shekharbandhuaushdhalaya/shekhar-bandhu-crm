function money(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? Number(number.toFixed(2)) : NaN;
}

function reconcileCreditNotes(notes = [], parties = [], invoices = []) {
  const partyMap = new Map(parties.map(party => [String(party.partyType) + ':' + String(party._id), party]));
  const invoiceMap = new Map(invoices.map(invoice => [String(invoice._id), invoice]));
  const discrepancies = [];
  let finalizedCount = 0;
  let cancelledCount = 0;

  for (const note of notes) {
    const id = String(note._id || '');
    const add = (code) => discrepancies.push({ noteId: id, code });
    if (note.status === 'finalized') finalizedCount += 1;
    if (note.status === 'cancelled') cancelledCount += 1;

    if (!['credit_note', 'debit_note'].includes(note.type)) add('INVALID_NOTE_TYPE');
    if (!['Customer', 'Vendor'].includes(note.partyType)) {
      add('INVALID_PARTY_TYPE');
    } else if (!partyMap.has(String(note.partyType) + ':' + String(note.partyId || ''))) {
      add('PARTY_NOT_FOUND');
    }

    const base = money(note.baseAmount);
    const cgst = money(note.cgst);
    const sgst = money(note.sgst);
    const igst = money(note.igst);
    const total = money(note.totalAmount);
    if ([base, cgst, sgst, igst, total].some(value => !Number.isFinite(value) || value < 0)) {
      add('INVALID_NOTE_AMOUNT');
    } else if (Math.abs(money(base + cgst + sgst + igst) - total) > 0.01) {
      add('NOTE_TOTAL_MISMATCH');
    }

    if (note.invoiceId) {
      const invoice = invoiceMap.get(String(note.invoiceId));
      if (!invoice || !invoice.isFinalized) {
        add('LINKED_INVOICE_NOT_FINALIZED_OR_MISSING');
      } else {
        const expectedType = note.partyType === 'Customer' ? 'sale' : 'purchase';
        const expectedPartyId = note.partyType === 'Customer' ? invoice.customerId : invoice.vendorId;
        if (invoice.type !== expectedType || String(expectedPartyId || '') !== String(note.partyId || '')) {
          add('PARTY_INVOICE_MISMATCH');
        }
      }
    }
  }

  return {
    reconciled: discrepancies.length === 0,
    noteCount: notes.length,
    finalizedCount,
    cancelledCount,
    discrepancyCount: discrepancies.length,
    discrepancies: discrepancies.map(({ code }) => ({ code }))
  };
}

module.exports = { reconcileCreditNotes };
