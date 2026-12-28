/**
 * Currency-aware net invoiced sales reconciliation.
 *
 * Pure function: callers load tenant-scoped records and pass them in.
 *
 * Safeguards:
 * - Amounts are never combined across currencies. A credit note has no currency of its
 *   own, so it is attributed only through its linked, finalized sale invoice.
 * - A posted sales return that issued a credit note is counted once, through the credit
 *   note. The return itself is never subtracted again.
 * - Anything that cannot be attributed or verified withholds the affected net figure
 *   (`netInvoiced: null`) instead of publishing a number built on an incomplete ledger.
 * - No profit, COGS, refund or receivable is inferred here.
 */

const BASIS = 'document_total_as_recorded';
const TOLERANCE_PAISE = 1;

const money = require('../utils/money');

const toPaise = value => {
  const number = Number(value);
  return Number.isFinite(number) ? money.toMinor(number) : null;
};
const fromPaise = paise => Number((paise / 100).toFixed(2));
const idOf = value => (value === undefined || value === null ? '' : String(value));
const isCancelled = status => String(status || '').toLowerCase() === 'cancelled';

function reconcileNetSales({
  invoices = [],
  creditNotes = [],
  returns = [],
  linkedInvoices = [],
  returnCreditNotes = [],
  cumulativeCreditsByInvoice = {}
} = {}) {
  const linkedById = new Map(linkedInvoices.map(invoice => [idOf(invoice._id), invoice]));
  const returnNoteById = new Map(returnCreditNotes.map(note => [idOf(note._id), note]));
  const buckets = new Map();
  const globalIssues = [];

  const bucket = currency => {
    if (!buckets.has(currency)) {
      buckets.set(currency, {
        currency,
        grossPaise: 0,
        creditPaise: 0,
        invoiceCount: 0,
        creditNoteCount: 0,
        returnsCoveredByCreditNote: 0,
        returnsNotNetted: { count: 0, paise: 0 },
        creditsAgainstPriorPeriodInvoices: 0,
        issues: []
      });
    }
    return buckets.get(currency);
  };
  const issue = (target, code, reference) => {
    const entry = reference ? { code, reference: idOf(reference) } : { code };
    if (target) target.issues.push(entry); else globalIssues.push(entry);
  };

  const periodInvoiceIds = new Set();
  for (const invoice of invoices) {
    if (invoice.type !== 'sale' || !invoice.isFinalized || isCancelled(invoice.status)) continue;
    periodInvoiceIds.add(idOf(invoice._id));
    if (!invoice.currency) { issue(null, 'INVOICE_CURRENCY_MISSING', invoice._id); continue; }
    const target = bucket(invoice.currency);
    const paise = toPaise(invoice.amount);
    if (paise === null || paise < 0) { issue(target, 'INVALID_INVOICE_AMOUNT', invoice._id); continue; }
    target.grossPaise += paise;
    target.invoiceCount += 1;
  }

  const countedNoteIds = new Set();
  for (const note of creditNotes) {
    if (note.type !== 'credit_note' || note.partyType !== 'Customer' || note.status !== 'finalized') continue;
    const noteId = idOf(note._id);
    if (countedNoteIds.has(noteId)) continue;
    countedNoteIds.add(noteId);

    if (!note.invoiceId) { issue(null, 'UNATTRIBUTABLE_CREDIT_NOTE', note._id); continue; }
    const invoice = linkedById.get(idOf(note.invoiceId));
    if (!invoice) { issue(null, 'CREDIT_NOTE_INVOICE_MISSING', note._id); continue; }
    if (!invoice.currency) { issue(null, 'INVOICE_CURRENCY_MISSING', invoice._id); continue; }
    const target = bucket(invoice.currency);
    if (invoice.type !== 'sale' || !invoice.isFinalized || isCancelled(invoice.status)) {
      issue(target, 'CREDIT_AGAINST_INVALID_INVOICE', note._id);
      continue;
    }
    const paise = toPaise(note.totalAmount);
    if (paise === null || paise < 0) { issue(target, 'INVALID_CREDIT_NOTE_AMOUNT', note._id); continue; }
    target.creditPaise += paise;
    target.creditNoteCount += 1;
    if (!periodInvoiceIds.has(idOf(invoice._id))) target.creditsAgainstPriorPeriodInvoices += 1;
  }

  // Over-crediting: cumulative finalized credits for an invoice must not exceed its amount.
  const inspected = new Set();
  for (const note of creditNotes) {
    const invoice = linkedById.get(idOf(note.invoiceId));
    if (!invoice || !invoice.currency || inspected.has(idOf(invoice._id))) continue;
    inspected.add(idOf(invoice._id));
    const cumulative = toPaise(cumulativeCreditsByInvoice[idOf(invoice._id)]);
    const invoicePaise = toPaise(invoice.amount);
    if (cumulative !== null && invoicePaise !== null && cumulative > invoicePaise + TOLERANCE_PAISE) {
      issue(bucket(invoice.currency), 'INVOICE_OVER_CREDITED', invoice._id);
    }
  }

  for (const ret of returns) {
    if (ret.status !== 'posted') continue;
    const invoice = ret.invoiceId ? linkedById.get(idOf(ret.invoiceId)) : null;
    const target = invoice && invoice.currency ? bucket(invoice.currency) : null;
    if (ret.resolution === 'credit_note') {
      const note = ret.creditNoteId
        ? (returnNoteById.get(idOf(ret.creditNoteId)) || creditNotes.find(item => idOf(item._id) === idOf(ret.creditNoteId)))
        : null;
      if (!note) { issue(target, 'RETURN_WITHOUT_CREDIT_NOTE', ret._id); continue; }
      if (note.status !== 'finalized') { issue(target, 'RETURN_CREDIT_NOTE_NOT_FINALIZED', ret._id); continue; }
      // Already counted through the credit note (or dated in another period); never subtract twice.
      if (target) target.returnsCoveredByCreditNote += 1;
    } else if (ret.resolution === 'refund') {
      const paise = toPaise(ret.totalAmount);
      if (!target) { issue(null, 'RETURN_CURRENCY_UNKNOWN', ret._id); continue; }
      target.returnsNotNetted.count += 1;
      target.returnsNotNetted.paise += paise === null ? 0 : paise;
      issue(target, 'REFUND_RETURN_POLICY_REQUIRED', ret._id);
    }
    // replacement / none carry no monetary credit and are not part of this measure.
  }

  const complete = globalIssues.length === 0 && [...buckets.values()].every(item => item.issues.length === 0);
  const currencies = [...buckets.values()]
    .sort((a, b) => a.currency.localeCompare(b.currency))
    .map(item => {
      const reconciled = globalIssues.length === 0 && item.issues.length === 0;
      return {
        currency: item.currency,
        grossInvoiced: fromPaise(item.grossPaise),
        creditNotes: fromPaise(item.creditPaise),
        netInvoiced: reconciled ? fromPaise(item.grossPaise - item.creditPaise) : null,
        status: reconciled ? 'reconciled' : 'incomplete',
        invoiceCount: item.invoiceCount,
        creditNoteCount: item.creditNoteCount,
        returnsCoveredByCreditNote: item.returnsCoveredByCreditNote,
        returnsNotNetted: { count: item.returnsNotNetted.count, amount: fromPaise(item.returnsNotNetted.paise) },
        creditsAgainstPriorPeriodInvoices: item.creditsAgainstPriorPeriodInvoices,
        issues: item.issues
      };
    });

  return { basis: BASIS, complete, currencies, globalIssues };
}

module.exports = { reconcileNetSales, BASIS };
