const express = require('express');
const request = require('supertest');

jest.mock('../models/Invoice', () => ({ find: jest.fn(), countDocuments: jest.fn() }));
jest.mock('../models/CreditNote', () => ({ find: jest.fn() }));
jest.mock('../models/GeneralExpense', () => ({}));
jest.mock('../models/MrExpense', () => ({}));
jest.mock('../models/Dispatch', () => ({ find: jest.fn() }));
jest.mock('../models/Challan', () => ({ find: jest.fn() }));
jest.mock('../models/Payment', () => ({ find: jest.fn() }));
jest.mock('../models/SalesReturn', () => ({ find: jest.fn() }));
jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const Dispatch = require('../models/Dispatch');
const Challan = require('../models/Challan');
const Payment = require('../models/Payment');
const SalesReturn = require('../models/SalesReturn');
const router = require('../routes/finance/financialReports');

function query(value) {
  return {
    sort: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('sales fulfillment and collection reconciliation report', () => {
  let app;
  const invoiceId = '507f1f77bcf86cd799439011';

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(express.json());
    app.use('/api/finance/reports', router);
    Invoice.find.mockReturnValue(query([{
      _id: invoiceId, invoiceNo: 'INV-1001', customerName: 'Retail Customer',
      date: new Date('2026-12-01T00:00:00Z'), currency: 'INR', amount: 1000,
      amountPaid: 400, items: [{ qty: 10, freeQty: 1 }]
    }]));
    Invoice.countDocuments.mockResolvedValue(1);
    Challan.find.mockReturnValue(query([{ _id: 'challan_1', invoiceId }]));
    Dispatch.find.mockReturnValue(query([
      { invoiceId, status: 'delivered', items: [{ qty: 6, batchNo: 'B-100' }] },
      { invoiceId, status: 'in_transit', items: [{ qty: 3, batchNo: '' }] },
      { challanId: 'challan_1', status: 'delivered', items: [{ qty: 1, batchNo: 'B-101' }] }
    ]));
    Payment.find.mockReturnValue(query([{
      type: 'receive', status: 'active',
      allocations: [{ invoiceId, amountAllocated: 350 }, { invoiceId, amountApplied: 50 }]
    }]));
    SalesReturn.find.mockReturnValue(query([{
      invoiceId, status: 'posted',
      items: [
        { qty: 1, condition: 'saleable', qcDisposition: 'approved' },
        { qty: 1, condition: 'damaged', qcDisposition: 'pending' }
      ]
    }, {
      challanId: 'challan_1', status: 'posted',
      items: [{ qty: 1, condition: 'saleable', qcDisposition: 'approved' }]
    }]));
    CreditNote.find.mockReturnValue(query([{
      invoiceId, type: 'credit_note', status: 'finalized', partyType: 'Customer', totalAmount: 100
    }]));
  });

  test('reconciles invoice, dispatch, delivery, returns, credit notes and active collections', async () => {
    const response = await request(app).get('/api/finance/reports/sales-fulfillment-reconciliation');
    expect(response.status).toBe(200);
    const row = response.body.data[0];
    expect(row.invoiceQuantity).toBe(11);
    expect(row.dispatchedQuantity).toBe(10);
    expect(row.deliveredQuantity).toBe(7);
    expect(row.returnedQuantity).toBe(3);
    expect(row.qualityApprovedSaleableReturnQuantity).toBe(2);
    expect(row.returnAwaitingOrFailingQualityQuantity).toBe(1);
    expect(row.finalizedCreditNoteAmount).toBe(100);
    expect(row.activePaymentAllocations).toBe(400);
    expect(row.paymentAllocationVariance).toBe(0);
    expect(row.balanceAfterCreditsAndRecordedPayments).toBe(500);
    expect(row.flags).toContain('invoice_quantity_not_fully_dispatched');
    expect(row.flags).toContain('dispatch_not_fully_delivered');
    expect(row.flags).toContain('returned_quantity_not_quality_approved');
    expect(row.flags).toContain('dispatch_batch_reference_missing');
  });

  test('rejects invalid date ranges and unbounded pagination', async () => {
    const invalidDate = await request(app).get('/api/finance/reports/sales-fulfillment-reconciliation?startDate=2026-02-30');
    expect(invalidDate.status).toBe(400);
    const invalidLimit = await request(app).get('/api/finance/reports/sales-fulfillment-reconciliation?limit=1000');
    expect(invalidLimit.status).toBe(400);
    expect(Invoice.find).not.toHaveBeenCalled();
  });

  test('does not compare collection amounts when invoice currency is not confirmed by payment records', async () => {
    Invoice.find.mockReturnValue(query([{
      _id: invoiceId, invoiceNo: 'INV-USD-1', currency: 'USD', amount: 100,
      amountPaid: 40, items: [{ qty: 1 }]
    }]));
    const response = await request(app).get('/api/finance/reports/sales-fulfillment-reconciliation');
    expect(response.status).toBe(200);
    expect(response.body.data[0].paymentAllocationVariance).toBeNull();
    expect(response.body.data[0].flags).toContain('payment_currency_not_confirmed');
  });

  test('returns a stable empty result without querying child records', async () => {
    Invoice.find.mockReturnValue(query([]));
    Invoice.countDocuments.mockResolvedValue(0);
    const response = await request(app).get('/api/finance/reports/sales-fulfillment-reconciliation');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(Dispatch.find).not.toHaveBeenCalled();
    expect(Challan.find).not.toHaveBeenCalled();
    expect(Payment.find).not.toHaveBeenCalled();
    expect(SalesReturn.find).not.toHaveBeenCalled();
    expect(CreditNote.find).not.toHaveBeenCalled();
  });
});
