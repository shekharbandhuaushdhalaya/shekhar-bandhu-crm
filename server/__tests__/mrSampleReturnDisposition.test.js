jest.mock('../models/MrSampleReturn', () => ({ findById: jest.fn(), findOneAndUpdate: jest.fn() }));
jest.mock('../models/User', () => ({ findById: jest.fn() }));
jest.mock('../models/UserFirm', () => ({ findOne: jest.fn() }));
jest.mock('../models/InventoryEntry', () => ({ findById: jest.fn(), find: jest.fn() }));
jest.mock('../models/Product', () => ({ findById: jest.fn(), find: jest.fn() }));
jest.mock('../models/Recall', () => ({ findOne: jest.fn(), find: jest.fn() }));
jest.mock('../models/StockLedger', () => ({ create: jest.fn() }));
jest.mock('../models/BatchProduction', () => ({ findById: jest.fn(), find: jest.fn() }));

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
      { returnDocument: 'after', session, runValidators: true }
    );
  });

  test('returns sealed samples to the exact original released lot after independent QC', async () => {
    const expiryDate = new Date('2027-12-31T00:00:00.000Z');
    const sourceEntry = {
      _id: '507f1f77bcf86cd799439021',
      productId: '507f1f77bcf86cd799439020',
      warehouseId: '507f1f77bcf86cd799439022',
      warehouseName: 'Main Warehouse',
      batchNo: 'BATCH-RETURN-1',
      packing: 10,
      expiryDate,
      qcStatus: 'approved',
      marketReleased: true,
      productionBatchId: '507f1f77bcf86cd799439023',
      qtyBoxes: 4,
      save: jest.fn().mockResolvedValue(true)
    };
    const product = { _id: '507f1f77bcf86cd799439020', stockLevel: 8, save: jest.fn().mockResolvedValue(true) };
    existing.items = [{
      productId: product._id, qty: 2, condition: 'sealed',
      sourceAllocations: [{
        sourceInventoryEntryId: sourceEntry._id, warehouseId: sourceEntry.warehouseId,
        batchNo: sourceEntry.batchNo, qty: 2, packing: 10, expiryDate,
        marketReleased: true, unitCostPerBox: 25, costStatus: 'verified'
      }]
    }];
    InventoryEntry.find.mockReturnValue({ session: jest.fn().mockResolvedValue([sourceEntry]) });
    Product.find.mockReturnValue({ session: jest.fn().mockResolvedValue([product]) });
    Recall.find.mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) });
    const productionBatch = { _id: sourceEntry.productionBatchId, status: 'completed', qcStatus: 'approved', releasedBy: APPROVER_ID, releasedAt: new Date('2026-12-01T00:00:00Z') };
    BatchProduction.find.mockReturnValue({ session: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue([productionBatch]) }) });
    MrSampleReturn.findOneAndUpdate.mockResolvedValue({
      ...existing, status: 'disposed',
      disposition: { outcome: 'returned_to_warehouse', method: 'independent_qc_reinspection' }
    });

    const result = await disposeMrSampleReturn({
      ...validInput, outcome: 'returned_to_warehouse', method: 'independent_qc_reinspection',
      reason: 'Seal and packaging independently inspected and accepted.'
    });

    expect(result.disposition.outcome).toBe('returned_to_warehouse');
    expect(InventoryEntry.find).toHaveBeenCalledTimes(1);
    expect(InventoryEntry.find).toHaveBeenCalledWith({ _id: { $in: [sourceEntry._id] } });
    expect(Product.find).toHaveBeenCalledTimes(1);
    expect(Product.find).toHaveBeenCalledWith({ _id: { $in: [product._id] } });
    expect(Recall.find).toHaveBeenCalledTimes(1);
    expect(Recall.find).toHaveBeenCalledWith({ $or: [{ productId: { $eq: product._id }, batchNo: { $eq: 'BATCH-RETURN-1' } }] });
    expect(BatchProduction.find).toHaveBeenCalledTimes(1);
    expect(BatchProduction.find).toHaveBeenCalledWith({ _id: { $in: [sourceEntry.productionBatchId] } });
    expect(BatchProduction.findById).not.toHaveBeenCalled();
    expect(InventoryEntry.findById).not.toHaveBeenCalled();
    expect(Product.findById).not.toHaveBeenCalled();
    expect(Recall.findOne).not.toHaveBeenCalled();
    expect(sourceEntry.qtyBoxes).toBe(6);
    expect(sourceEntry.save).toHaveBeenCalledWith({ session });
    expect(product.stockLevel).toBe(10);
    expect(product.save).toHaveBeenCalledWith({ session });
    expect(StockLedger.create).toHaveBeenCalledWith([expect.objectContaining({
      type: 'IN', qtyBoxes: 2, balanceBoxes: 6, reference: existing.returnNo,
      warehouseId: sourceEntry.warehouseId, batchNo: sourceEntry.batchNo,
      costStatus: 'verified', unitCostPerBox: 25
    })], { session });
    existing.items = undefined;
  });

  test('blocks warehouse re-entry when original source-lot lineage is absent', async () => {
    existing.items = [{ productId: '507f1f77bcf86cd799439020', qty: 1, condition: 'sealed', sourceAllocations: [] }];
    await expect(disposeMrSampleReturn({ ...validInput, outcome: 'returned_to_warehouse', method: 'independent_qc_reinspection' }))
      .rejects.toMatchObject({ code: 'SAMPLE_RETURN_SOURCE_LINEAGE_REQUIRED' });
    expect(InventoryEntry.find).not.toHaveBeenCalled();
    expect(Product.find).not.toHaveBeenCalled();
    expect(Recall.find).not.toHaveBeenCalled();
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
