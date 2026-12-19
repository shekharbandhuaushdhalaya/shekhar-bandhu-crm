jest.mock('../models/MrExpense', () => ({
  findById: jest.fn(),
  findOneAndUpdate: jest.fn()
}));
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(work => work(null)) }));
jest.mock('../services/documentPostingService', () => ({ reverseDocument: jest.fn().mockResolvedValue(null) }));

const documentPosting = require('../services/documentPostingService');

const mongoose = require('mongoose');
const MrExpense = require('../models/MrExpense');
const { reverseApprovedMrExpense } = require('../services/mrExpenseService');

const EXPENSE_ID = '507f1f77bcf86cd799439011';
const SUBMITTER_ID = '507f1f77bcf86cd799439012';
const APPROVER_ID = '507f1f77bcf86cd799439013';
const REVERSER_ID = '507f1f77bcf86cd799439014';
const existing = {
  _id: new mongoose.Types.ObjectId(EXPENSE_ID),
  status: 'approved',
  createdBy: SUBMITTER_ID,
  approvedBy: APPROVER_ID,
  updatedAt: new Date('2026-12-08T10:00:00.000Z'),
  amount: 1250
};

const validInput = {
  expenseId: EXPENSE_ID,
  actorId: REVERSER_ID,
  reason: 'Duplicate reimbursement claim identified during monthly reconciliation.',
  reference: 'JOURNAL-ADJ-2026-0194'
};

describe('approved MR expense reversal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    MrExpense.findById.mockResolvedValue(existing);
    MrExpense.findOneAndUpdate.mockResolvedValue({ ...existing, status: 'reversed' });
  });

  test('rejects invalid identifiers, reason or finance reference before database access', async () => {
    await expect(reverseApprovedMrExpense({ ...validInput, reference: 'x' }))
      .rejects.toMatchObject({ code: 'INVALID_EXPENSE_REVERSAL' });
    expect(MrExpense.findById).not.toHaveBeenCalled();
  });

  test('returns not found when the expense does not exist', async () => {
    MrExpense.findById.mockResolvedValue(null);
    await expect(reverseApprovedMrExpense(validInput))
      .rejects.toMatchObject({ code: 'EXPENSE_REVERSAL_NOT_FOUND' });
    expect(MrExpense.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('only reverses an approved claim', async () => {
    MrExpense.findById.mockResolvedValue({ ...existing, status: 'pending' });
    await expect(reverseApprovedMrExpense(validInput))
      .rejects.toMatchObject({ code: 'EXPENSE_REVERSAL_STATE_CONFLICT' });
    expect(MrExpense.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('blocks legacy approved claims without complete submitter and approver identity metadata', async () => {
    MrExpense.findById.mockResolvedValue({ ...existing, createdBy: null });
    await expect(reverseApprovedMrExpense(validInput))
      .rejects.toMatchObject({ code: 'EXPENSE_REVERSAL_MAKER_CHECKER_METADATA_REQUIRED' });
    expect(MrExpense.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test.each([SUBMITTER_ID, APPROVER_ID])('enforces separation from original submitter and approver', async actorId => {
    await expect(reverseApprovedMrExpense({ ...validInput, actorId }))
      .rejects.toMatchObject({ code: 'EXPENSE_REVERSAL_MAKER_CHECKER_REQUIRED' });
    expect(MrExpense.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('records a reversal only while the approved version remains unchanged', async () => {
    const result = await reverseApprovedMrExpense(validInput);
    expect(result.status).toBe('reversed');
    expect(MrExpense.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: { $eq: existing._id },
        status: 'approved',
        createdBy: { $ne: REVERSER_ID },
        approvedBy: { $ne: REVERSER_ID },
        updatedAt: existing.updatedAt
      },
      { $set: expect.objectContaining({
        status: 'reversed',
        reversedBy: REVERSER_ID,
        reversalReason: validInput.reason,
        reversalReference: validInput.reference,
        reversedAt: expect.any(Date)
      }) },
      { returnDocument: 'after', runValidators: true, session: null }
    );
    expect(documentPosting.reverseDocument).toHaveBeenCalledWith(
      expect.objectContaining({ sourceType: 'mr_expense', sourceId: existing._id, postedBy: REVERSER_ID })
    );
  });

  test('rejects a concurrent or duplicate reversal', async () => {
    MrExpense.findOneAndUpdate.mockResolvedValue(null);
    await expect(reverseApprovedMrExpense(validInput))
      .rejects.toMatchObject({ code: 'EXPENSE_REVERSAL_CONCURRENT_UPDATE' });
  });
});
