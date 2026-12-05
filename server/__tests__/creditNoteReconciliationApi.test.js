const express = require('express');
const request = require('supertest');

jest.mock('../models/CreditNote');
jest.mock('../models/Customer');
jest.mock('../models/Vendor');
jest.mock('../models/Invoice');
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));

const CreditNote = require('../models/CreditNote');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const Invoice = require('../models/Invoice');
const router = require('../routes/finance/creditNotes');

function query(value) {
  return { select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(value) };
}

describe('credit/debit note reconciliation API', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use('/api/credit-notes', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('returns aggregate integrity results without note or party identifiers', async () => {
    CreditNote.find.mockReturnValue(query([{
      _id: 'note-1', type: 'credit_note', partyType: 'Customer', partyId: 'customer-1',
      invoiceId: 'invoice-1', baseAmount: 100, cgst: 9, sgst: 9, igst: 0,
      totalAmount: 118, status: 'finalized'
    }]));
    Customer.find.mockReturnValue(query([{ _id: 'customer-1' }]));
    Vendor.find.mockReturnValue(query([]));
    Invoice.find.mockReturnValue(query([{
      _id: 'invoice-1', isFinalized: true, type: 'sale', customerId: 'customer-1'
    }]));

    const response = await request(app).get('/api/credit-notes/reconciliation')
      .query({ startDate: '2026-12-01', endDate: '2026-12-04' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      reconciled: true, noteCount: 1, finalizedCount: 1, cancelledCount: 0,
      discrepancyCount: 0, discrepancies: []
    });
    expect(JSON.stringify(response.body)).not.toContain('customer-1');
    expect(JSON.stringify(response.body)).not.toContain('note-1');
    expect(CreditNote.find).toHaveBeenCalledWith({
      status: { $in: ['finalized', 'cancelled'] },
      date: { $gte: new Date('2026-12-01'), $lte: new Date('2026-12-04') }
    });
  });

  test('rejects invalid ranges before querying notes', async () => {
    const response = await request(app).get('/api/credit-notes/reconciliation')
      .query({ startDate: 'invalid', endDate: '2026-12-04' });
    expect(response.status).toBe(400);
    expect(CreditNote.find).not.toHaveBeenCalled();
  });
});
