const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const schemas = require('../validation/schemas');
const { createPaymentAndAllocate } = require('../services/paymentPostingService');
const { reconcilePartyBalances } = require('../services/partyBalanceReconciliation');

let replSet;

const clearingPayment = {
  type: 'receive',
  partyType: 'Clearing',
  partyName: 'Razorpay Online Gateway Clearing Account',
  amount: 900,
  mode: 'regular',
  paymentMethod: 'Bank Transfer',
};

describe('gateway clearing settlement', () => {
  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(replSet.getUri());
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  afterEach(async () => {
    await Payment.deleteMany({});
    await Invoice.deleteMany({});
    await Customer.deleteMany({});
  });

  test('accepts a clearing settlement without a party id and stores no party reference', async () => {
    const { payment, party } = await createPaymentAndAllocate({ paymentData: clearingPayment });

    expect(payment.partyType).toBe('Clearing');
    expect(payment.partyId).toBeUndefined();
    expect(party).toBeNull();

    const stored = await Payment.findById(payment._id).lean();
    expect(stored.partyId).toBeUndefined();
    expect(stored.partyName).toBe(clearingPayment.partyName);
  });

  test('leaves every party balance untouched', async () => {
    const customer = await Customer.create({ name: 'Dabur Distributors', regularBalance: 1200 });
    await createPaymentAndAllocate({ paymentData: clearingPayment });

    const reloaded = await Customer.findById(customer._id).lean();
    expect(reloaded.regularBalance).toBe(1200);
  });

  test('refuses to allocate a clearing settlement to an invoice', async () => {
    const customer = await Customer.create({ name: 'Dabur Distributors', regularBalance: 5000 });
    const invoice = await Invoice.create({
      invoiceNo: 'INV-CLEAR-1',
      customerId: customer._id,
      customerName: customer.name,
      type: 'sale',
      amount: 5000,
      amountPaid: 0,
      status: 'unpaid',
      isFinalized: true,
    });

    await expect(createPaymentAndAllocate({
      paymentData: clearingPayment,
      allocations: [{ invoiceId: invoice._id, amountApplied: 100 }],
    })).rejects.toMatchObject({ code: 'CLEARING_CANNOT_ALLOCATE' });

    expect(await Payment.countDocuments({})).toBe(0);
  });

  test('reverses a clearing settlement without a party to credit back', async () => {
    const { payment } = await createPaymentAndAllocate({ paymentData: clearingPayment });
    const { reversePayment } = require('../services/paymentPostingService');
    const reversed = await reversePayment(
      String(payment._id),
      { id: new mongoose.Types.ObjectId().toString(), name: 'Accounts Reviewer' },
      'Gateway payout reconciled against the wrong settlement date',
    );
    expect(reversed.status).toBe('reversed');
  });

  test('reconciliation ignores clearing settlements instead of reporting an orphan reference', async () => {
    const customer = await Customer.create({ name: 'Dabur Distributors', regularBalance: 0 });
    const { payment } = await createPaymentAndAllocate({ paymentData: clearingPayment });

    const result = reconcilePartyBalances({
      customers: [customer.toObject()],
      payments: [payment.toObject()],
    });

    expect(result.orphanReferenceCount).toBe(0);
    expect(result.reconciled).toBe(true);
  });

  test('validation requires a party id for every non-clearing payment', () => {
    expect(schemas.paymentSchema.safeParse({
      type: 'receive',
      partyType: 'Customer',
      partyName: 'Someone',
      amount: 10,
    }).success).toBe(false);

    expect(schemas.paymentSchema.safeParse({
      type: 'receive',
      partyType: 'Clearing',
      partyName: 'Razorpay Online Gateway Clearing Account',
      amount: 10,
    }).success).toBe(true);
  });
});
