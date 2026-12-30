const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const mongoose = require('mongoose');
const { withTransaction } = require('../utils/withTransaction');
const documentPosting = require('./documentPostingService');

const money = n => Number(Number(n || 0).toFixed(2));

function paymentObjectId(value, fieldName) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) {
    throw paymentError('INVALID_' + fieldName.toUpperCase(), fieldName + ' must be a valid identifier');
  }
  return new mongoose.Types.ObjectId(value);
}

function consolidateInvoiceAllocations(allocations = []) {
  const totals = new Map();
  for (const row of allocations || []) {
    const amount = money(row.amountApplied ?? row.amountAllocated ?? row.amount);
    if (!(amount > 0)) continue;
    const key = String(row.invoiceId || '');
    const existing = totals.get(key);
    if (existing) existing.amountApplied = money(existing.amountApplied + amount);
    else totals.set(key, { invoiceId: row.invoiceId, amountApplied: amount });
  }
  return Array.from(totals.values());
}

function invoicePaymentStatus(amountPaid, amount) {
  const paid = money(amountPaid);
  const total = money(amount);
  if (paid <= 0) return 'unpaid';
  if (paid + 0.01 >= total) return 'paid';
  return 'partially_paid';
}

function paymentError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

async function loadParty({ partyType, partyId, session }) {
  if (partyType === 'Customer') {
    const party = await Customer.findById(paymentObjectId(String(partyId), 'customerId')).session(session);
    if (!party) throw paymentError('CUSTOMER_NOT_FOUND', 'Customer not found');
    return party;
  }
  if (partyType === 'Vendor') {
    const party = await Vendor.findById(paymentObjectId(String(partyId), 'vendorId')).session(session);
    if (!party) throw paymentError('VENDOR_NOT_FOUND', 'Vendor not found');
    return party;
  }
  throw paymentError('INVALID_PARTY_TYPE', 'Payment party type must be Customer or Vendor');
}

function assertAllocationOwnership(invoice, partyType, partyId, paymentType) {
  if (!invoice.isFinalized || invoice.status === 'cancelled' || invoice.status === 'Cancelled') {
    throw paymentError('INVOICE_NOT_FINALIZED', `Invoice ${invoice.invoiceNo} is not an open finalized invoice`);
  }
  if (partyType === 'Customer') {
    if (paymentType !== 'receive') {
      throw paymentError('ALLOCATION_PAYMENT_DIRECTION_MISMATCH', 'Only customer receipts can be allocated to sales invoices');
    }
    if (invoice.type !== 'sale' || !invoice.customerId || String(invoice.customerId) !== String(partyId)) {
      throw paymentError('ALLOCATION_PARTY_MISMATCH', `Invoice ${invoice.invoiceNo} does not belong to this customer`);
    }
  } else if (partyType === 'Vendor') {
    if (paymentType !== 'make') {
      throw paymentError('ALLOCATION_PAYMENT_DIRECTION_MISMATCH', 'Only vendor payments can be allocated to purchase invoices');
    }
    if (invoice.type !== 'purchase' || !invoice.vendorId || String(invoice.vendorId) !== String(partyId)) {
      throw paymentError('ALLOCATION_PARTY_MISMATCH', `Invoice ${invoice.invoiceNo} does not belong to this vendor`);
    }
  } else {
    throw paymentError('INVALID_PARTY_TYPE', 'Payment party type must be Customer or Vendor');
  }
}

function adjustPartyBalance(party, { partyType, type, mode, amount, reverse = false }) {
  const key = mode === 'cash' ? 'cashBalance' : 'regularBalance';
  const delta = (
    partyType === 'Customer'
      ? (type === 'receive' ? -amount : amount)
      : (type === 'make' ? -amount : amount)
  ) * (reverse ? -1 : 1);

  party[key] = money(Number(party[key] || 0) + delta);
}

async function createPaymentInSession({ paymentData, allocations = [], session }) {
  const amount = money(paymentData.amount);
  if (!(amount > 0)) throw paymentError('INVALID_PAYMENT_AMOUNT', 'Payment amount must be greater than zero');
  const tdsAmount = money(paymentData.tdsAmount);
  if (tdsAmount < 0) throw paymentError('INVALID_TDS_AMOUNT', 'TDS withheld cannot be negative');
  if (tdsAmount > 0 && (paymentData.type !== 'make' || paymentData.partyType !== 'Vendor')) {
    throw paymentError('TDS_ONLY_ON_VENDOR_PAYMENT', 'TDS is withheld from a vendor payment, and only from one');
  }
  // Allocating bills is about what the vendor is owed, not about what left the bank: a
  // ₹1,000 bill settled with ₹900 and ₹100 of TDS is settled in full.
  const settled = money(amount + tdsAmount);
  const isClearing = paymentData.partyType === 'Clearing';
  if (isClearing && consolidateInvoiceAllocations(allocations).length) {
    throw paymentError('CLEARING_CANNOT_ALLOCATE', 'A gateway clearing settlement cannot be allocated to an invoice');
  }
  const party = isClearing ? null : await loadParty({ partyType: paymentData.partyType, partyId: paymentData.partyId, session });

  const cleanAllocations = [];
  let allocated = 0;
  for (const row of consolidateInvoiceAllocations(allocations)) {
    const allocationAmount = row.amountApplied;
    const safeInvoiceId = paymentObjectId(String(row.invoiceId), 'invoiceId');
    const invoice = await Invoice.findById(safeInvoiceId).session(session);
    if (!invoice) throw paymentError('INVOICE_NOT_FOUND', `Invoice not found: ${row.invoiceId}`);
    assertAllocationOwnership(invoice, paymentData.partyType, paymentData.partyId, paymentData.type);
    const outstanding = money(Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)));
    if (allocationAmount > outstanding + 0.01) {
      throw paymentError('ALLOCATION_EXCEEDS_INVOICE', `Allocation exceeds outstanding amount for ${invoice.invoiceNo}`);
    }
    allocated = money(allocated + allocationAmount);
    if (allocated > settled + 0.01) throw paymentError('ALLOCATION_EXCEEDS_PAYMENT', 'Allocated total cannot exceed the amount settled');
    cleanAllocations.push({ invoice, amount: allocationAmount });
  }

  const [payment] = await Payment.create([{
    ...paymentData,
    status: 'active',
    amount,
    tdsAmount,
    settledAmount: settled,
    partyName: paymentData.partyName || (party ? (party.company || party.name) : 'Gateway clearing account'),
    unallocatedAmount: money(settled - allocated),
    allocations: [],
  }], { session });

  for (const row of cleanAllocations) {
    const invoice = row.invoice;
    invoice.amountPaid = money(Number(invoice.amountPaid || 0) + row.amount);
    invoice.status = invoicePaymentStatus(invoice.amountPaid, invoice.amount);
    invoice.payments = invoice.payments || [];
    invoice.payments.push({ paymentId: payment._id, amountAllocated: row.amount, amountApplied: row.amount, allocatedAt: new Date() });
    await invoice.save({ session });
    payment.allocations.push({ invoiceId: invoice._id, invoiceNo: invoice.invoiceNo, amountAllocated: row.amount, amountApplied: row.amount, allocatedAt: new Date(), allocatedByUserId: paymentData.createdByUserId || null, allocatedByName: paymentData.createdByName || '' });
  }
  await payment.save({ session });
  if (party) {
    adjustPartyBalance(party, { partyType: payment.partyType, type: payment.type, mode: payment.mode, amount: settled });
    await party.save({ session });
  }

  await documentPosting.postPayment({ payment, session, postedBy: paymentData.createdByUserId || null });
  return { payment, party };
}

async function createPaymentAndAllocate({ paymentData, allocations = [] }) {
  return withTransaction(session => createPaymentInSession({ paymentData, allocations, session }));
}

async function allocateExistingPayment({ paymentId, allocations = [], actor = {} }) {
  if (!actor.id || !actor.name) throw paymentError('PAYMENT_ALLOCATION_ACTOR_REQUIRED', 'Authenticated allocation reviewer identity is required');
  return withTransaction(async session => {
    const safePaymentId = paymentObjectId(paymentId, 'paymentId');
    const payment = await Payment.findById(safePaymentId).session(session);
    if (!payment) throw paymentError('PAYMENT_NOT_FOUND', 'Payment receipt record not found');
    if (payment.status === 'reversed') throw paymentError('PAYMENT_REVERSED', 'A reversed payment cannot be allocated');
    let remaining = money(payment.unallocatedAmount != null ? payment.unallocatedAmount : payment.amount);
    for (const row of consolidateInvoiceAllocations(allocations)) {
      const amount = row.amountApplied;
      if (amount > remaining + 0.01) throw paymentError('ALLOCATION_EXCEEDS_PAYMENT', 'Allocations exceed the unallocated payment amount');
      const safeInvoiceId = paymentObjectId(row.invoiceId, 'invoiceId');
      const invoice = await Invoice.findById(safeInvoiceId).session(session);
      if (!invoice) throw paymentError('INVOICE_NOT_FOUND', `Invoice not found: ${row.invoiceId}`);
      assertAllocationOwnership(invoice, payment.partyType, payment.partyId, payment.type);
      const outstanding = money(Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)));
      if (amount > outstanding + 0.01) throw paymentError('ALLOCATION_EXCEEDS_INVOICE', `Allocation exceeds outstanding amount for ${invoice.invoiceNo}`);
      invoice.amountPaid = money(Number(invoice.amountPaid || 0) + amount);
      invoice.status = invoicePaymentStatus(invoice.amountPaid, invoice.amount);
      invoice.payments = invoice.payments || [];
      invoice.payments.push({ paymentId: payment._id, amountAllocated: amount, amountApplied: amount, allocatedAt: new Date() });
      await invoice.save({ session });
      payment.allocations = payment.allocations || [];
      payment.allocations.push({ invoiceId: invoice._id, invoiceNo: invoice.invoiceNo, amountAllocated: amount, amountApplied: amount, allocatedAt: new Date(), allocatedByUserId: actor.id, allocatedByName: actor.name });
      remaining = money(remaining - amount);
    }
    payment.unallocatedAmount = remaining;
    await payment.save({ session });
    return payment;
  });
}

async function reversePayment(paymentId, actor = {}, reason = '') {
  const reversalReason = String(reason || '').trim();
  if (!actor.id || !actor.name || reversalReason.length < 10) {
    throw paymentError('PAYMENT_REVERSAL_EVIDENCE_REQUIRED', 'Authenticated reversal identity and a substantive reason are required');
  }
  const safePaymentId = paymentObjectId(paymentId, 'paymentId');
  return withTransaction(async session => {
    const payment = await Payment.findById(safePaymentId).session(session);
    if (!payment) throw paymentError('PAYMENT_NOT_FOUND', 'Payment not found');
    if (payment.status === 'reversed') throw paymentError('PAYMENT_ALREADY_REVERSED', 'Payment has already been reversed');
    if (payment.createdByUserId && String(payment.createdByUserId) === String(actor.id)) {
      throw paymentError('PAYMENT_REVERSAL_MAKER_CHECKER_REQUIRED', 'The payment creator cannot independently reverse the same payment');
    }
    for (const alloc of payment.allocations || []) {
      const safeInvoiceId = paymentObjectId(String(alloc.invoiceId), 'invoiceId');
      const invoice = await Invoice.findById(safeInvoiceId).session(session);
      if (!invoice) continue;
      const amount = money(alloc.amountApplied ?? alloc.amountAllocated);
      invoice.amountPaid = money(Math.max(0, Number(invoice.amountPaid || 0) - amount));
      invoice.status = invoicePaymentStatus(invoice.amountPaid, invoice.amount);
      invoice.payments = (invoice.payments || []).filter(p => String(p.paymentId) !== String(payment._id));
      await invoice.save({ session });
    }
    if (payment.partyType !== 'Clearing') {
      const party = await loadParty({ partyType: payment.partyType, partyId: payment.partyId, session });
      adjustPartyBalance(party, {
        partyType: payment.partyType,
        type: payment.type,
        mode: payment.mode,
        amount: Number(payment.settledAmount ?? payment.amount),
        reverse: true,
      });
      await party.save({ session });
    }
    // Preserve the original receipt as an immutable audit record. Reversal is
    // represented as a state transition rather than destructive deletion.
    payment.status = 'reversed';
    payment.reversedAt = new Date();
    payment.reversedBy = actor.id;
    payment.reversedByName = actor.name;
    payment.reversalReason = reversalReason.slice(0, 1000);
    await payment.save({ session });

    await documentPosting.reverseDocument({
      sourceType: 'payment',
      sourceId: payment._id,
      reason: reversalReason,
      postedBy: actor.id,
      session,
    });
    return payment;
  });
}


async function createSplitPayments({ invoiceId, tenders = [], actorName = 'System' }) {
  return withTransaction(async session => {
    const safeInvoiceId = paymentObjectId(String(invoiceId), 'invoiceId');
    const invoice = await Invoice.findOne({ _id: safeInvoiceId, type: 'sale', isFinalized: true }).session(session);
    if (!invoice || !invoice.customerId) throw paymentError('INVOICE_NOT_FOUND', 'Finalized customer-linked Sale Invoice not found');
    const clean = (tenders || []).filter(t => Number(t.amount || 0) > 0);
    if (!clean.length) throw paymentError('TENDERS_REQUIRED', 'At least one payment tender is required');
    const outstanding = money(Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)));
    const total = money(clean.reduce((sum, t) => sum + Number(t.amount || 0), 0));
    if (total > outstanding + 0.01) throw paymentError('PAYMENT_EXCEEDS_BALANCE', `Payment total ${total} exceeds balance ${outstanding}`);
    const payments = [];
    for (const tender of clean) {
      const result = await createPaymentInSession({
        paymentData: {
          type: 'receive', partyType: 'Customer', partyId: invoice.customerId,
          partyName: invoice.customerName, amount: Number(tender.amount),
          mode: tender.method === 'Cash' ? 'cash' : 'regular', paymentMethod: tender.method,
          referenceNo: tender.referenceNo || '', notes: tender.notes || `Split payment for ${invoice.invoiceNo}`,
          receivedBy: actorName,
        },
        allocations: [{ invoiceId: invoice._id, amountAllocated: Number(tender.amount) }],
        session,
      });
      payments.push(result.payment);
    }
    const refreshed = await Invoice.findById(invoice._id).session(session);
    return { invoice: refreshed, payments };
  });
}

async function findExistingGatewayPayment({ invoice, transactionId, gatewayOrderId, payAmount }) {
  if (!transactionId) return null;
  const existing = await Payment.findOne({ gatewayTransactionId: transactionId }).lean();
  if (!existing) return null;

  const matches = existing.status !== 'reversed' &&
    existing.type === 'receive' &&
    existing.partyType === 'Customer' &&
    String(existing.partyId) === String(invoice.customerId) &&
    String(existing.gatewayOrderId || '') === String(gatewayOrderId || '') &&
    money(existing.amount) === payAmount;
  if (!matches) {
    throw paymentError('GATEWAY_TRANSACTION_CONFLICT', 'Gateway transaction ID is already associated with a different or reversed payment');
  }

  const currentInvoice = await Invoice.findById(invoice._id).lean();
  return { invoice: currentInvoice || invoice, payment: existing, duplicate: true };
}

async function postGatewayPayment({ invoice, amount, transactionId, gatewayOrderId, gatewayMethod = '', gatewayData, createdByUserId = null, createdByName = '' }) {
  if (!invoice || invoice.type !== 'sale' || !invoice.isFinalized || !invoice.customerId) {
    throw paymentError('INVALID_GATEWAY_INVOICE', 'Gateway payments require a finalized customer-linked sale invoice');
  }
  const defaultAmount = money(Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)));
  const payAmount = money(amount == null ? defaultAmount : amount);
  if (!(payAmount > 0)) throw paymentError('INVALID_GATEWAY_PAYMENT_AMOUNT', 'Gateway payment amount must be greater than zero');

  const existingPayment = await findExistingGatewayPayment({ invoice, transactionId, gatewayOrderId, payAmount });
  if (existingPayment) return existingPayment;

  try {
    return await withTransaction(async session => {
      const fresh = await Invoice.findById(invoice._id).session(session);
      if (!fresh || !fresh.isFinalized || fresh.type !== 'sale' || !fresh.customerId) throw paymentError('INVALID_GATEWAY_INVOICE', 'Invoice is not eligible for gateway payment');
      const freshOutstanding = money(Math.max(0, Number(fresh.amount || 0) - Number(fresh.amountPaid || 0)));
      // Record the full captured amount. Any amount above the remaining invoice
      // balance stays unallocated as customer credit instead of being discarded.
      const allocationAmount = money(Math.min(freshOutstanding, payAmount));
      const result = await createPaymentInSession({
        paymentData: {
          type: 'receive', partyType: 'Customer', partyId: fresh.customerId,
          partyName: fresh.customerName, amount: payAmount, mode: 'regular', paymentMethod: 'UPI',
          referenceNo: transactionId || '', notes: `Gateway payment for ${fresh.invoiceNo}`,
          gatewayTransactionId: transactionId || '', gatewayOrderId: gatewayOrderId || '',
          gatewayMethod: String(gatewayMethod || '').slice(0, 40),
          createdByUserId: createdByUserId || null,
          createdByName: createdByName || 'Razorpay webhook',
        },
        allocations: allocationAmount > 0 ? [{ invoiceId: fresh._id, amountAllocated: allocationAmount }] : [],
        session,
      });
      fresh.paymentTransactionId = transactionId || fresh.paymentTransactionId;
      fresh.gatewayOrderId = gatewayOrderId || fresh.gatewayOrderId;
      fresh.paymentGatewayData = gatewayData || fresh.paymentGatewayData;
      await fresh.save({ session });
      return { invoice: fresh, payment: result.payment, duplicate: false };
    });
  } catch (error) {
    // Concurrent webhook/checkout verification can race on the unique provider
    // transaction index. Resolve that race to the already-posted payment only
    // after validating the same customer, order, amount and active status.
    if (error?.code === 11000 && transactionId) {
      const duplicate = await findExistingGatewayPayment({ invoice, transactionId, gatewayOrderId, payAmount });
      if (duplicate) return duplicate;
    }
    throw error;
  }
}

module.exports = {
  invoicePaymentStatus,
  adjustPartyBalance,
  createPaymentAndAllocate,
  createPaymentInSession,
  createSplitPayments,
  allocateExistingPayment,
  reversePayment,
  postGatewayPayment,
  assertAllocationOwnership,
  consolidateInvoiceAllocations,
};
