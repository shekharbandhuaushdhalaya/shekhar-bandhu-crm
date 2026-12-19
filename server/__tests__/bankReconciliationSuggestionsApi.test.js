const express = require('express');
const request = require('supertest');

jest.mock('../models/BankStatement');
jest.mock('../models/Payment');
jest.mock('../models/RolePermission');
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(work => work({ id: 'session-1' })) }));

const BankStatement = require('../models/BankStatement');
const Payment = require('../models/Payment');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/finance/bankReconciliations');

function query(rows) {
  return {
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(rows)
  };
}

function sessionQuery(value) {
  // Mongoose queries are thenable and also support .lean() after .session().
  const query = {
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject)
  };
  return query;
}

describe('Bank reconciliation API', () => {
  let app;
  const statement = {
    _id: '507f1f77bcf86cd799439001',
    transactionDate: new Date('2026-11-20'),
    debit: 0,
    credit: 1250,
    reference: 'UTR-123',
    status: 'unmatched'
  };
  const payment = {
    _id: '507f1f77bcf86cd799439002',
    status: 'active',
    type: 'receive',
    amount: 1250,
    referenceNo: 'UTR-123',
    date: new Date('2026-11-20')
  };

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: '507f1f77bcf86cd799439099', name: 'Finance Reviewer', role: 'admin' };
      next();
    });
    app.use('/api/bank-reconciliations', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    BankStatement.countDocuments.mockResolvedValue(0);
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('caps both ledgers and explicitly marks capped output incomplete', async () => {
    const bankRows = Array.from({ length: 2001 }, (_, i) => ({
      _id: String(i), transactionDate: new Date('2026-11-20'), credit: 100 + i, debit: 0
    }));
    const paymentRows = Array.from({ length: 2001 }, (_, i) => ({
      _id: String(i), status: 'active', type: 'receive', amount: 100 + i, date: new Date('2026-11-20')
    }));
    const pendingQuery = query(bankRows);
    const exceptionQuery = query([]);
    const paymentQuery = query(paymentRows);
    BankStatement.find.mockReturnValueOnce(pendingQuery).mockReturnValueOnce(exceptionQuery);
    Payment.find.mockReturnValue(paymentQuery);

    const response = await request(app).get('/api/bank-reconciliations');

    expect(response.status).toBe(200);
    expect(pendingQuery.sort).toHaveBeenCalledWith({ transactionDate: 1, _id: 1 });
    expect(pendingQuery.limit).toHaveBeenCalledWith(1001);
    expect(exceptionQuery.limit).toHaveBeenCalledWith(1001);
    expect(paymentQuery.limit).toHaveBeenCalledWith(2001);
    expect(response.body).toMatchObject({
      reviewRequired: true,
      complete: false,
      scanLimit: 2000,
      totalBankLinesAnalyzed: 1000,
      ledgerPaymentsAnalyzed: 2000,
      hasMoreBankLines: true,
      hasMorePendingReview: true,
      hasMoreExceptions: false,
      hasMoreLedgerPayments: true
    });
    expect(response.body.warning).toMatch(/partial/);
    expect(response.body.matches.length).toBeLessThanOrEqual(2000);
  });

  test('keeps exceptions visible even when pending statements exceed their scan bucket', async () => {
    const pendingRows = Array.from({ length: 1001 }, (_, i) => ({
      _id: `pending-${i}`, transactionDate: new Date('2026-11-20'), credit: 100, debit: 0, status: 'unmatched', reviewStatus: 'pending'
    }));
    const exceptionRow = {
      _id: 'exception-1', transactionDate: new Date('2026-11-19'), credit: 0, debit: 25,
      status: 'flagged', reviewStatus: 'exception'
    };
    BankStatement.find
      .mockReturnValueOnce(query(pendingRows))
      .mockReturnValueOnce(query([exceptionRow]));
    Payment.find.mockReturnValue(query([]));
    BankStatement.countDocuments
      .mockResolvedValueOnce(1002)
      .mockResolvedValueOnce(1001)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);

    const response = await request(app).get('/api/bank-reconciliations');

    expect(response.status).toBe(200);
    expect(response.body.complete).toBe(false);
    expect(response.body.pendingReviewCount).toBe(1001);
    expect(response.body.exceptionCount).toBe(1);
    expect(response.body.reviewQueue).toEqual(expect.arrayContaining([
      expect.objectContaining({ bankStatementId: 'exception-1', reviewStatus: 'exception' })
    ]));
    expect(response.body.hasMorePendingReview).toBe(true);
    expect(response.body.hasMoreExceptions).toBe(false);
  });

  test('marks a scan complete when both source queries fit within the cap', async () => {
    BankStatement.find.mockReturnValueOnce(query([])).mockReturnValueOnce(query([]));
    Payment.find.mockReturnValue(query([]));

    const response = await request(app).get('/api/bank-reconciliations');

    expect(response.status).toBe(200);
    expect(response.body.complete).toBe(true);
    expect(response.body.warning).toBeNull();
    expect(response.body.hasMoreBankLines).toBe(false);
    expect(response.body.hasMoreLedgerPayments).toBe(false);
  });

  test('confirms an evidence-backed match with reviewer identity and notes', async () => {
    const updated = { ...statement, status: 'matched', matchedPaymentId: payment._id };
    BankStatement.findOne
      .mockReturnValueOnce(sessionQuery(statement))
      .mockReturnValueOnce(sessionQuery(null));
    Payment.findOne.mockReturnValueOnce(sessionQuery(payment));
    BankStatement.findOneAndUpdate.mockResolvedValue(updated);

    const response = await request(app)
      .patch(`/api/bank-reconciliations/${statement._id}/match`)
      .send({ paymentId: payment._id, reviewNotes: 'Verified against bank advice' });

    expect(response.status).toBe(200);
    expect(BankStatement.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: statement._id, status: { $in: ['unmatched', 'flagged', 'matched'] }, matchedPaymentId: null, reviewStatus: { $ne: 'verified_posted' } },
      { $set: expect.objectContaining({
        status: 'matched',
        matchedPaymentId: payment._id,
        reviewStatus: 'verified_posted',
        reviewDecision: 'posted_in_ledger',
        reviewedByUserId: '507f1f77bcf86cd799439099',
        reviewedByName: 'Finance Reviewer',
        reviewNotes: 'Verified against bank advice',
        matchedByUserId: '507f1f77bcf86cd799439099',
        matchedByName: 'Finance Reviewer',
        matchBasis: 'reference_amount_direction',
        matchNotes: 'Verified against bank advice'
      }) },
      { returnDocument: 'after', runValidators: true, session: { id: 'session-1' } }
    );
  });

  test('rejects a bank line and payment with different amounts or direction', async () => {
    BankStatement.findOne.mockReturnValueOnce(sessionQuery(statement));
    Payment.findOne.mockReturnValueOnce(sessionQuery({ ...payment, amount: 999 }));

    const response = await request(app)
      .patch(`/api/bank-reconciliations/${statement._id}/match`)
      .send({ paymentId: payment._id, reviewNotes: 'Checked but amount differs' });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('BANK_MATCH_EVIDENCE_MISMATCH');
    expect(BankStatement.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('prevents assigning a payment already matched to another bank line', async () => {
    BankStatement.findOne
      .mockReturnValueOnce(sessionQuery(statement))
      .mockReturnValueOnce(sessionQuery({ _id: 'another-line' }));
    Payment.findOne.mockReturnValueOnce(sessionQuery(payment));

    const response = await request(app)
      .patch(`/api/bank-reconciliations/${statement._id}/match`)
      .send({ paymentId: payment._id, reviewNotes: 'Checked prior reconciliation' });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PAYMENT_ALREADY_RECONCILED');
    expect(BankStatement.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rejects missing reviewer evidence before starting a transaction', async () => {
    const response = await request(app)
      .patch(`/api/bank-reconciliations/${statement._id}/match`)
      .send({ paymentId: payment._id, reviewNotes: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('BANK_MATCH_REVIEW_EVIDENCE_REQUIRED');
    expect(BankStatement.findOne).not.toHaveBeenCalled();
  });


  test('records an authority-reviewed statement exception without creating a ledger payment', async () => {
    const statementQuery = sessionQuery(statement);
    BankStatement.findOne.mockReturnValueOnce(statementQuery);
    BankStatement.findOneAndUpdate.mockResolvedValue({
      ...statement,
      status: 'flagged',
      reviewStatus: 'exception',
      reviewDecision: 'not_posted'
    });

    const response = await request(app)
      .patch(`/api/bank-reconciliations/${statement._id}/review`)
      .send({ decision: 'not_posted', reviewNotes: 'Bank charge requires separate finance classification' });

    expect(response.status).toBe(200);
    expect(BankStatement.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: statement._id, reviewStatus: { $ne: 'verified_posted' } },
      { $set: expect.objectContaining({
        status: 'flagged',
        reviewStatus: 'exception',
        reviewDecision: 'not_posted',
        reviewedByUserId: '507f1f77bcf86cd799439099',
        reviewedByName: 'Finance Reviewer',
        reviewNotes: 'Bank charge requires separate finance classification'
      }) },
      { returnDocument: 'after', runValidators: true, session: { id: 'session-1' } }
    );
    expect(Payment.create).not.toHaveBeenCalled();
  });

  test('requires a substantive review reason for statement exceptions', async () => {
    const response = await request(app)
      .patch(`/api/bank-reconciliations/${statement._id}/review`)
      .send({ decision: 'not_posted', reviewNotes: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('BANK_STATEMENT_REVIEW_EVIDENCE_REQUIRED');
    expect(BankStatement.findOne).not.toHaveBeenCalled();
  });

  test('returns a conflict when the conditional statement update loses a race', async () => {
    BankStatement.findOne
      .mockReturnValueOnce(sessionQuery(statement))
      .mockReturnValueOnce(sessionQuery(null));
    Payment.findOne.mockReturnValueOnce(sessionQuery(payment));
    BankStatement.findOneAndUpdate.mockResolvedValue(null);

    const response = await request(app)
      .patch(`/api/bank-reconciliations/${statement._id}/match`)
      .send({ paymentId: payment._id, reviewNotes: 'Verified but row changed' });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('BANK_MATCH_CONCURRENT_UPDATE');
  });
});
