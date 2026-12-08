jest.mock('../models/MrSampleReturn', () => ({ findById: jest.fn(), findOneAndUpdate: jest.fn() }));
jest.mock('../models/User', () => ({ findById: jest.fn() }));
jest.mock('../models/UserFirm', () => ({ findOne: jest.fn() }));
jest.mock('../models/InventoryEntry', () => ({ findById: jest.fn() }));
jest.mock('../models/Product', () => ({ findById: jest.fn() }));
jest.mock('../models/Recall', () => ({ findOne: jest.fn() }));
jest.mock('../models/StockLedger', () => ({ create: jest.fn() }));
jest.mock('../models/BatchProduction', () => ({ findById: jest.fn() }));

const MrSampleReturn = require('../models/MrSampleReturn');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const InventoryEntry = require('../models/InventoryEntry');
const Product = require('../models/Product');
const Recall = require('../models/Recall');
const StockLedger = require('../models/StockLedger');
const BatchProduction = require('../models/BatchProduction');
const { disposeMrSampleReturn } = require('../services/mrSampleInventoryService');

const RETURN_ID = '507f1f77bcf86cd799439011';
const RETURNER_ID = '507f1f77bcf86cd799439012';
const APPROVER_ID = '507f1f77bcf86cd799439013';
const WITNESS_ID = '507f1f77bcf86cd799439014';
const session = { id: 'transaction-session' };
const existing = { _id: RETURN_ID, returnedBy: RETURNER_ID, status: 'quarantined', updatedAt: new Date('2026-12-08T10:00:00Z') };

function setup() {
  jest.clearAllMocks();
  MrSampleReturn.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(existing) });
  UserFirm.findOne.mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ active: true }) }) });
  User.findById.mockReturnValue({
    select: jest.fn().mockReturnValue({
      session: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: WITNESS_ID, name: 'Independent Witness', email: 'witness@example.test' })
      })
    })
  });
  MrSampleReturn.findOneAndUpdate.mockResolvedValue({
    ...existing,
    status: 'disposed',
    disposition: { outcome: 'destroyed', method: 'authorized_waste_contractor' }
  });
}

const validInput = {
  returnId: RETURN_ID,
  actorId: APPROVER_ID,
  actorName: 'Quality Manager',
  witnessId: WITNESS_ID,
  firmId: '507f1f77bcf86cd799439015',
  method: 'authorized_waste_contractor',
  reason: 'Returned promotional stock is not eligible for reuse.',
  evidenceRef: 'WASTE-MANIFEST-2026-0042',
  session
};

describe('MR sample return quality disposition', () => {
  beforeEach(setup);

  test('requires a separate quality approver and independent witness', async () => {
    await expect(disposeMrSampleReturn({ ...validInput, witnessId: APPROVER_ID }))
      .rejects.toMatchObject({ code: 'SAMPLE_RETURN_DISPOSITION_WITNESS_REQUIRED' });
    expect(MrSampleReturn.findById).not.toHaveBeenCalled();
  });

  test('prevents the return recorder from approving or witnessing destruction', async () => {
    await expect(disposeMrSampleReturn({ ...validInput, actorId: RETURNER_ID }))
      .rejects.toMatchObject({ code: 'SAMPLE_RETURN_MAKER_CHECKER_REQUIRED' });
    expect(User.findById).not.toHaveBeenCalled();
  });

  test('requires an existing independent witness', async () => {
    User.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) })
      })
    });
    await expect(disposeMrSampleReturn(validInput))
      .rejects.toMatchObject({ code: 'SAMPLE_RETURN_WITNESS_NOT_FOUND' });
    expect(MrSampleReturn.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('requires the witness to be an active member of the same firm', async () => {
    UserFirm.findOne.mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    await expect(disposeMrSampleReturn(validInput))
      .rejects.toMatchObject({ code: 'SAMPLE_RETURN_WITNESS_NOT_FOUND' });
    expect(User.findById).not.toHaveBeenCalled();
    expect(MrSampleReturn.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('records evidence-backed destruction with optimistic concurrency', async () => {
    const result = await disposeMrSampleReturn(validInput);
    expect(result.status).toBe('disposed');
    expect(MrSampleReturn.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: { $eq: RETURN_ID },
        status: 'quarantined',
        returnedBy: { $ne: APPROVER_ID },
        updatedAt: existing.updatedAt
      },
      { $set: { status: 'disposed', disposition: expect.objectContaining({
        outcome: 'destroyed',
        method: 'authorized_waste_contractor',
        reason: validInput.reason,
        evidenceRef: validInput.evidenceRef,
        disposedBy: APPROVER_ID,
        witnessedBy: WITNESS_ID
      }) } },
      { new: true, session, runValidators: true }
    );
  });

  test('blocks warehouse re-entry when original source-lot lineage is absent', async () => {
    existing.items = [{ productId: '507f1f77bcf86cd799439020', qty: 1, condition: 'sealed', sourceAllocations: [] }];
    await expect(disposeMrSampleReturn({ ...validInput, outcome: 'returned_to_warehouse', method: 'independent_qc_reinspection' }))
      .rejects.toMatchObject({ code: 'SAMPLE_RETURN_SOURCE_LINEAGE_REQUIRED' });
    expect(InventoryEntry.findById).not.toHaveBeenCalled();
    expect(StockLedger.create).not.toHaveBeenCalled();
    existing.items = undefined;
  });

  test('does not permit a second disposition after the record leaves quarantine', async () => {
    MrSampleReturn.findById.mockReturnValue({
      session: jest.fn().mockResolvedValue({ ...existing, status: 'disposed' })
    });
    await expect(disposeMrSampleReturn(validInput))
      .rejects.toMatchObject({ code: 'SAMPLE_RETURN_ALREADY_DISPOSED' });
    expect(MrSampleReturn.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rejects missing evidence or transaction before database access', async () => {
    await expect(disposeMrSampleReturn({ ...validInput, evidenceRef: '', session: null }))
      .rejects.toMatchObject({ code: 'INVALID_SAMPLE_RETURN_DISPOSITION' });
    expect(MrSampleReturn.findById).not.toHaveBeenCalled();
  });
});
