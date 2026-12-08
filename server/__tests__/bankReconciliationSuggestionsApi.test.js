const express = require('express');
const request = require('supertest');

jest.mock('../models/BankStatement');
jest.mock('../models/Payment');
jest.mock('../models/RolePermission');
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(work => work({ id: 'session-1' })) }));

const BankStatement = require('../models/BankStatement');
const Payment = require('../models/Payment');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/finance/bankReconciliations');

function query(rows) {
  return {
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue(rows),
    lean: jest.fn().mockReturnThis()
  };
}

describe('Bank reconciliation suggestion API bounds', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use((req, _res, next) => {
      req.user = { id: '507f1f77bcf86cd799439099', name: 'Finance Reviewer', role: 'admin' };
      next();
    });
    app.use('/api/bank-reconciliations', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('caps both ledgers and explicitly marks capped output incomplete', async () => {
    const bankRows = Array.from({ length: 2001 }, (_, i) => ({
      _id: String(i), transactionDate: new Date('2026-11-20'), credit: 100 + i, debit: 0
    }));
    const paymentRows = Array.from({ length: 2001 }, (_, i) => ({
      _id: String(i), status: 'active', type: 'receive', amount: 100 + i, date: new Date('2026-11-20')
    }));
    const bankQuery = query(bankRows);
    const paymentQuery = query(paymentRows);
    BankStatement.find.mockReturnValue(bankQuery);
    Payment.find.mockReturnValue(paymentQuery);

    const response = await request(app).get('/api/bank-reconciliations');

    expect(response.status).toBe(200);
    expect(bankQuery.sort).toHaveBeenCalledWith({ transactionDate: 1, _id: 1 });
    expect(bankQuery.limit).toHaveBeenCalledWith(2001);
    expect(paymentQuery.limit).toHaveBeenCalledWith(2001);
    expect(response.body).toMatchObject({
      complete: false,
      scanLimit: 2000,
      totalBankLinesAnalyzed: 2000,
      ledgerPaymentsAnalyzed: 2000,
      hasMoreBankLines: true,
      hasMoreLedgerPayments: true
    });
    expect(response.body.warning).toMatch(/partial/);
    expect(response.body.matches.length).toBeLessThanOrEqual(2000);
  });

  test('marks a scan complete when both source queries fit within the cap', async () => {
    BankStatement.find.mockReturnValue(query([]));
    Payment.find.mockReturnValue(query([]));

    const response = await request(app).get('/api/bank-reconciliations');

    expect(response.status).toBe(200);
    expect(response.body.complete).toBe(true);
    expect(response.body.warning).toBeNull();
    expect(response.body.hasMoreBankLines).toBe(false);
    expect(response.body.hasMoreLedgerPayments).toBe(false);
  });
});
