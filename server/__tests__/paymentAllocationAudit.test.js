jest.mock('../models/Payment', () => ({ findById: jest.fn() }));
jest.mock('../models/Invoice', () => ({ findById: jest.fn() }));
jest.mock('../models/Customer', () => ({ findById: jest.fn() }));
jest.mock('../models/Vendor', () => ({ findById: jest.fn() }));
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(work => work({ id: 'allocation-session' })) }));

const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const { allocateExistingPayment } = require('../services/paymentPostingService');

describe('Existing payment allocation audit evidence', () => {
  test('records the authenticated allocator and timestamp on each allocation', async () => {
    const actor = { id: '507f191e810c19729de860ea', name: 'Finance Reviewer' };
    const invoice = {
      _id: '507f1f77bcf86cd799439011', invoiceNo: 'INV-1', isFinalized: true, status: 'unpaid',
      type: 'sale', customerId: '507f191e810c19729de860ea', amount: 100, amountPaid: 0,
      payments: [], save: jest.fn().mockResolvedValue(true)
    };
    const payment = {
      _id: '507f191e810c19729de860eb', status: 'active', type: 'receive', partyType: 'Customer', partyId: '507f191e810c19729de860ea',
      amount: 100, unallocatedAmount: 100, allocations: [],
      save: jest.fn().mockResolvedValue(true)
    };
    Payment.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(payment) });
    Invoice.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(invoice) });

    const result = await allocateExistingPayment({
      paymentId: payment._id, allocations: [{ invoiceId: invoice._id, amountApplied: 40 }], actor
    });

    expect(result.allocations[0]).toMatchObject({
      invoiceId: invoice._id, amountApplied: 40,
      allocatedByUserId: actor.id, allocatedByName: actor.name
    });
    expect(result.allocations[0].allocatedAt).toBeInstanceOf(Date);
    expect(result.unallocatedAmount).toBe(60);
    expect(invoice.amountPaid).toBe(40);
    expect(invoice.payments[0]).toMatchObject({ paymentId: payment._id, amountApplied: 40 });
  });

  test('requires authenticated actor evidence before opening a transaction', async () => {
    await expect(allocateExistingPayment({
      paymentId: 'payment-1', allocations: [{ invoiceId: 'invoice-1', amountApplied: 10 }]
    })).rejects.toMatchObject({ code: 'PAYMENT_ALLOCATION_ACTOR_REQUIRED' });
  });

  test('rejects an invalid payment identifier before querying MongoDB', async () => {
    Payment.findById.mockClear();
    await expect(allocateExistingPayment({
      paymentId: 'not-an-object-id', allocations: [], actor: { id: 'actor-1', name: 'Reviewer' }
    })).rejects.toMatchObject({ code: 'INVALID_PAYMENTID' });
    expect(Payment.findById).not.toHaveBeenCalled();
  });

  test('rejects an invalid invoice identifier before querying MongoDB', async () => {
    const payment = {
      _id: '507f191e810c19729de860eb', status: 'active', type: 'receive', partyType: 'Customer',
      partyId: '507f191e810c19729de860ea', amount: 100, unallocatedAmount: 100, allocations: [],
      save: jest.fn().mockResolvedValue(true)
    };
    Payment.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(payment) });
    Invoice.findById.mockClear();

    await expect(allocateExistingPayment({
      paymentId: payment._id,
      allocations: [{ invoiceId: { $ne: null }, amountApplied: 10 }],
      actor: { id: '507f191e810c19729de860ea', name: 'Reviewer' }
    })).rejects.toMatchObject({ code: 'INVALID_INVOICEID' });
    expect(Invoice.findById).not.toHaveBeenCalled();
  });
});
