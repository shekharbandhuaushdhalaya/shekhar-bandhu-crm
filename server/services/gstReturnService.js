// GST returns are filed in rupees and paise, and the columns have to add up.
// Summing floats lets a total drift from the sum of the rows a CA can see -
// 0.1 + 0.2 is 0.30000000000000004 - so every figure here is summed as an
// integer number of paise and converted back once, at the boundary.
//
// The rules below are the ones the return already applied, kept deliberately
// explicit: a taxable base that was never recorded is counted, never guessed
// from the tax-inclusive total, because a fabricated base is a filing error.

const money = require('../utils/money');

const toPaise = value => {
  const amount = Number(value);
  return Number.isFinite(amount) ? money.toMinor(amount) : 0;
};
const rupees = paise => paise / 100;

function baseTotals(records) {
  return records.reduce((result, record) => {
    const raw = record.baseAmount;
    if (raw === undefined || raw === null || !Number.isFinite(Number(raw)) || Number(raw) < 0) {
      result.unquantified += 1;
      return result;
    }
    result.paise += toPaise(raw);
    return result;
  }, { paise: 0, unquantified: 0 });
}

function taxTotals(records) {
  return records.reduce((result, record) => {
    result.cgst += toPaise(record.cgst || 0);
    result.sgst += toPaise(record.sgst || 0);
    result.igst += toPaise(record.igst || 0);
    result.total += toPaise(record.totalAmount || record.amount || 0);
    return result;
  }, { cgst: 0, sgst: 0, igst: 0, total: 0 });
}

function noteRows(notes) {
  return notes.map(note => ({
    noteNo: note.noteNo,
    date: note.date,
    partyName: note.partyName,
    invoiceNo: note.invoiceNo,
    reason: note.reason,
    baseAmount: rupees(toPaise(recordedBase(note))),
    baseAmountMissing: !isRecordedBase(note),
    cgst: rupees(toPaise(note.cgst || 0)),
    sgst: rupees(toPaise(note.sgst || 0)),
    igst: rupees(toPaise(note.igst || 0)),
    totalAmount: rupees(toPaise(note.totalAmount || 0)),
  }));
}

function isRecordedBase(record) {
  const raw = record.baseAmount;
  return raw !== undefined && raw !== null && Number.isFinite(Number(raw)) && Number(raw) >= 0;
}

function recordedBase(record) {
  return isRecordedBase(record) ? Number(record.baseAmount) : 0;
}

function noteSection(notes) {
  const base = baseTotals(notes);
  const tax = taxTotals(notes);
  return {
    count: notes.length,
    baseAmount: rupees(base.paise),
    unquantifiedBaseAmountCount: base.unquantified,
    cgst: rupees(tax.cgst),
    sgst: rupees(tax.sgst),
    igst: rupees(tax.igst),
    totalAmount: rupees(tax.total),
    items: noteRows(notes),
  };
}

function summariseGstr1({ month, year, invoices, creditNotes }) {
  const gross = baseTotals(invoices);
  const grossTax = taxTotals(invoices);

  const creditNoteList = creditNotes.filter(note => note.type === 'credit_note');
  const debitNoteList = creditNotes.filter(note => note.type === 'debit_note');
  const creditNoteBase = baseTotals(creditNoteList);
  const debitNoteBase = baseTotals(debitNoteList);
  const creditNoteTax = taxTotals(creditNoteList);
  const debitNoteTax = taxTotals(debitNoteList);

  const netBase = gross.paise - creditNoteBase.paise + debitNoteBase.paise;
  const netCGST = grossTax.cgst - creditNoteTax.cgst + debitNoteTax.cgst;
  const netSGST = grossTax.sgst - creditNoteTax.sgst + debitNoteTax.sgst;
  const netIGST = grossTax.igst - creditNoteTax.igst + debitNoteTax.igst;

  const b2b = invoices.filter(invoice => invoice.gstin && invoice.gstin.trim());
  const b2c = invoices.filter(invoice => !invoice.gstin || !invoice.gstin.trim());
  const b2cBase = baseTotals(b2c);
  const b2cTax = taxTotals(b2c);

  return {
    month,
    year,
    totalInvoices: invoices.length,
    unquantifiedInvoiceBaseAmountCount: gross.unquantified,
    totalTaxableValue: rupees(netBase),
    totalCGST: rupees(netCGST),
    totalSGST: rupees(netSGST),
    totalIGST: rupees(netIGST),
    totalGST: rupees(netCGST + netSGST + netIGST),
    grossTaxableValue: rupees(gross.paise),
    grossGST: rupees(grossTax.cgst + grossTax.sgst + grossTax.igst),
    table9B_CreditNotes: noteSection(creditNoteList),
    table9B_DebitNotes: noteSection(debitNoteList),
    b2b: b2b.map(invoice => ({
      invoiceNo: invoice.invoiceNo,
      date: invoice.date,
      customerName: invoice.customerName,
      gstin: invoice.gstin,
      taxableValue: rupees(toPaise(recordedBase(invoice))),
      taxableValueMissing: !isRecordedBase(invoice),
      cgst: rupees(toPaise(invoice.cgst || 0)),
      sgst: rupees(toPaise(invoice.sgst || 0)),
      igst: rupees(toPaise(invoice.igst || 0)),
      total: rupees(toPaise(invoice.amount || 0)),
    })),
    b2c: {
      count: b2c.length,
      totalTaxableValue: rupees(b2cBase.paise),
      unquantifiedBaseAmountCount: b2cBase.unquantified,
      totalGST: rupees(b2cTax.cgst + b2cTax.sgst + b2cTax.igst),
    },
  };
}

function summariseGstr3b({ month, year, saleInvoices, purchaseInvoices, saleCreditNotes, purchaseCreditNotes }) {
  const outward = baseTotals(saleInvoices);
  const outwardTax = taxTotals(saleInvoices);
  const saleCN = saleCreditNotes.filter(note => note.type === 'credit_note');
  const saleDN = saleCreditNotes.filter(note => note.type === 'debit_note');
  const saleCNBase = baseTotals(saleCN);
  const saleDNBase = baseTotals(saleDN);
  const saleCNTax = taxTotals(saleCN);
  const saleDNTax = taxTotals(saleDN);

  const outwardTaxable = outward.paise - saleCNBase.paise + saleDNBase.paise;
  const outwardCGST = outwardTax.cgst - saleCNTax.cgst + saleDNTax.cgst;
  const outwardSGST = outwardTax.sgst - saleCNTax.sgst + saleDNTax.sgst;
  const outwardIGST = outwardTax.igst - saleCNTax.igst + saleDNTax.igst;

  const inward = baseTotals(purchaseInvoices);
  const inwardTax = taxTotals(purchaseInvoices);
  const purchCN = purchaseCreditNotes.filter(note => note.type === 'credit_note');
  const purchDN = purchaseCreditNotes.filter(note => note.type === 'debit_note');
  const purchCNBase = baseTotals(purchCN);
  const purchDNBase = baseTotals(purchDN);
  const purchCNTax = taxTotals(purchCN);
  const purchDNTax = taxTotals(purchDN);

  const inwardTaxable = inward.paise - purchCNBase.paise + purchDNBase.paise;
  const inwardCGST = inwardTax.cgst - purchCNTax.cgst + purchDNTax.cgst;
  const inwardSGST = inwardTax.sgst - purchCNTax.sgst + purchDNTax.sgst;
  const inwardIGST = inwardTax.igst - purchCNTax.igst + purchDNTax.igst;

  const outwardTotal = outwardCGST + outwardSGST + outwardIGST;
  const inwardTotal = inwardCGST + inwardSGST + inwardIGST;

  return {
    month,
    year,
    outwardSupplies: {
      taxableValue: rupees(outwardTaxable),
      cgst: rupees(outwardCGST),
      sgst: rupees(outwardSGST),
      igst: rupees(outwardIGST),
      totalTax: rupees(outwardTotal),
      invoiceCount: saleInvoices.length,
      creditNotesCount: saleCN.length,
      creditNoteDeduction: rupees(saleCNBase.paise),
      debitNotesCount: saleDN.length,
      debitNoteAddition: rupees(saleDNBase.paise),
      unquantifiedCreditDebitNoteBaseAmountCount: saleCNBase.unquantified + saleDNBase.unquantified,
      unquantifiedInvoiceBaseAmountCount: outward.unquantified,
    },
    inwardSupplies: {
      taxableValue: rupees(inwardTaxable),
      itcCGST: rupees(inwardCGST),
      itcSGST: rupees(inwardSGST),
      itcIGST: rupees(inwardIGST),
      totalITC: rupees(inwardTotal),
      totalRecordedPurchaseTax: rupees(inwardTotal),
      itcEligibilityVerified: false,
      invoiceCount: purchaseInvoices.length,
      unquantifiedCreditDebitNoteBaseAmountCount: purchCNBase.unquantified + purchDNBase.unquantified,
      unquantifiedInvoiceBaseAmountCount: inward.unquantified,
    },
    netGSTPayable: rupees(outwardTotal - inwardTotal),
    indicativeTaxDifference: rupees(outwardTotal - inwardTotal),
    taxPayableVerified: false,
    limitations: [
      'This is a CRM preparation summary, not a filed return or portal-validated computation. The net tax difference is indicative only and is not a payment instruction.',
      'Recorded purchase tax is not verified eligible input tax credit; supplier filing status, invoice matching, blocked-credit rules and other statutory conditions are not evaluated.',
      'Credit/debit notes without a recorded taxable base are excluded from taxable-value adjustments and counted as unquantified.',
    ],
  };
}

module.exports = { summariseGstr1, summariseGstr3b, toPaise, rupees };
