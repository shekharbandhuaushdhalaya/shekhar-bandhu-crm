jest.mock('../models/MrSampleIssuance', () => ({ create: jest.fn() }));
jest.mock('../models/MrSampleBag', () => ({ find: jest.fn(), findOneAndUpdate: jest.fn(), findOne: jest.fn() }));
jest.mock('../models/MrSampleReturn', () => ({ create: jest.fn() }));

const MrSampleIssuance = require('../models/MrSampleIssuance');
const MrSampleBag = require('../models/MrSampleBag');
const MrSampleReturn = require('../models/MrSampleReturn');
const {
  getInventoryEntryUnitCostPerBox,
  mergeBagUnitCost,
  calculateWeightedSampleCost,
  recordMrSampleIssuances,
  returnSamplesFromMr
} = require('../services/mrSampleInventoryService');

const MR_ID = '507f1f77bcf86cd799439011';
const DOCTOR_ID = '507f1f77bcf86cd799439012';
const VISIT_ID = '507f1f77bcf86cd799439013';
const PRODUCT_A = '507f1f77bcf86cd799439014';
const PRODUCT_B = '507f1f77bcf86cd799439015';
const session = { id: 'sample-cost-session' };

describe('MR sample cost propagation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    MrSampleIssuance.create.mockImplementation(async docs => docs.map(doc => ({ ...doc, _id: 'created' })));
  });

  test('converts explicit per-box and per-piece rates to cost per box', () => {
    expect(getInventoryEntryUnitCostPerBox({ purchaseRate: 12.5, purchaseRateBasis: 'per_box', packing: 10 })).toBe(12.5);
    expect(getInventoryEntryUnitCostPerBox({ purchaseRate: 1.25, purchaseRateBasis: 'per_piece', packing: 10 })).toBe(12.5);
  });

  test('does not infer cost from a legacy or unknown purchase-rate basis', () => {
    expect(getInventoryEntryUnitCostPerBox({ purchaseRate: 12.5, purchaseRateBasis: 'unknown', packing: 10 })).toBeNull();
    expect(getInventoryEntryUnitCostPerBox({ purchaseRate: 0, purchaseRateBasis: 'per_box', packing: 10 })).toBeNull();
  });

  test('merges known field-bag cost using the remaining quantity weight', () => {
    expect(mergeBagUnitCost({
      previousQty: 2,
      previousUnitCostPerBox: 10,
      previousCostStatus: 'verified',
      incomingQty: 1,
      incomingUnitCostPerBox: 16
    })).toEqual({ unitCostPerBox: 12, costStatus: 'verified' });
  });

  test('does not promote a field bag with any unknown source cost to verified', () => {
    expect(mergeBagUnitCost({
      previousQty: 2,
      previousUnitCostPerBox: 0,
      previousCostStatus: 'missing',
      incomingQty: 1,
      incomingUnitCostPerBox: 16
    })).toEqual({ unitCostPerBox: 0, costStatus: 'missing' });
    expect(mergeBagUnitCost({
      previousQty: 0,
      previousUnitCostPerBox: 0,
      previousCostStatus: 'missing',
      incomingQty: 1,
      incomingUnitCostPerBox: null
    })).toEqual({ unitCostPerBox: 0, costStatus: 'missing' });
  });

  test('calculates weighted average per-box cost across source batches', () => {
    expect(calculateWeightedSampleCost([
      { qty: 2, unitCostPerBox: 10, costStatus: 'verified' },
      { qty: 1, unitCostPerBox: 16, costStatus: 'verified' }
    ])).toEqual({ unitCost: 12, costStatus: 'verified' });
  });

  test('keeps cost unavailable if any consumed source batch has unknown cost', () => {
    expect(calculateWeightedSampleCost([
      { qty: 2, unitCostPerBox: 10, costStatus: 'verified' },
      { qty: 1, unitCostPerBox: 0, costStatus: 'missing' }
    ])).toEqual({ unitCost: 0, costStatus: 'missing' });
  });

  test('records visit-linked issuance groups with weighted cost and exact batch splits', async () => {
    const allocations = [
      { productId: PRODUCT_A, batchNo: 'BATCH-A', qty: 2, unitCostPerBox: 10, costStatus: 'verified', sourceInventoryEntryId: '507f1f77bcf86cd799439016', warehouseId: '507f1f77bcf86cd799439017', expiryDate: new Date('2027-06-30T00:00:00.000Z') },
      { productId: PRODUCT_A, batchNo: 'BATCH-B', qty: 1, unitCostPerBox: 16, costStatus: 'verified', sourceInventoryEntryId: '507f1f77bcf86cd799439018', warehouseId: '507f1f77bcf86cd799439019', expiryDate: new Date('2027-07-30T00:00:00.000Z') },
      { productId: PRODUCT_B, batchNo: 'BATCH-C', qty: 1, unitCostPerBox: 0, costStatus: 'missing' }
    ];
    const records = await recordMrSampleIssuances({
      mrId: MR_ID,
      doctorId: DOCTOR_ID,
      visitId: VISIT_ID,
      date: new Date('2026-12-08T10:00:00.000Z'),
      allocations,
      session
    });
    expect(records).toHaveLength(2);
    expect(MrSampleIssuance.create).toHaveBeenCalledTimes(2);
    const first = MrSampleIssuance.create.mock.calls[0][0][0];
    const second = MrSampleIssuance.create.mock.calls[1][0][0];
    expect(first).toEqual(expect.objectContaining({
      mrId: MR_ID,
      doctorId: DOCTOR_ID,
      visitId: VISIT_ID,
      productId: PRODUCT_A,
      qty: 3,
      unitCost: 12,
      costStatus: 'verified',
      batchAllocations: [
        { batchNo: 'BATCH-A', sourceInventoryEntryId: '507f1f77bcf86cd799439016', warehouseId: '507f1f77bcf86cd799439017', expiryDate: new Date('2027-06-30T00:00:00.000Z'), qty: 2, unitCostPerBox: 10, costStatus: 'verified' },
        { batchNo: 'BATCH-B', sourceInventoryEntryId: '507f1f77bcf86cd799439018', warehouseId: '507f1f77bcf86cd799439019', expiryDate: new Date('2027-07-30T00:00:00.000Z'), qty: 1, unitCostPerBox: 16, costStatus: 'verified' }
      ]
    }));
    expect(second).toEqual(expect.objectContaining({
      productId: PRODUCT_B,
      qty: 1,
      unitCost: 0,
      costStatus: 'missing'
    }));
    expect(MrSampleIssuance.create.mock.calls[0][1]).toEqual({ session });
  });

  test('preserves verified cost on a quarantined return even when the field bag is emptied', async () => {
    const updatedBag = {
      mrId: MR_ID, productId: PRODUCT_A, batchNo: 'BATCH-A',
      qty: 2,
      sourceAllocations: [{ sourceInventoryEntryId: '507f1f77bcf86cd799439016', warehouseId: '507f1f77bcf86cd799439017', batchNo: 'BATCH-A', qty: 2, packing: 10, expiryDate: new Date('2027-06-30T00:00:00.000Z'), marketReleased: true, unitCostPerBox: 12.5, costStatus: 'verified' }],
      expiryDate: new Date('2027-06-30T00:00:00.000Z'),
      unitCostPerBox: 12.5,
      costStatus: 'verified',
      save: jest.fn().mockResolvedValue(true)
    };
    MrSampleBag.find.mockReturnValue({ session: jest.fn().mockResolvedValue([updatedBag]) });
    MrSampleReturn.create.mockImplementation(async docs => docs.map(doc => ({ ...doc, _id: 'return-created' })));
    await returnSamplesFromMr({
      mrId: MR_ID,
      actorId: DOCTOR_ID,
      actorName: 'Field Operator',
      reason: 'Unused sealed samples returned after territory reassignment.',
      returnNo: 'MR-RET-2026-0001',
      items: [{ productId: PRODUCT_A, batchNo: 'BATCH-A', qty: 2, condition: 'sealed' }],
      session
    });
    const persisted = MrSampleReturn.create.mock.calls[0][0][0];
    expect(persisted.items[0].sourceAllocations).toEqual([expect.objectContaining({
      sourceInventoryEntryId: '507f1f77bcf86cd799439016', warehouseId: '507f1f77bcf86cd799439017', qty: 2, batchNo: 'BATCH-A'
    })]);
    expect(persisted.items[0]).toEqual(expect.objectContaining({
      productId: PRODUCT_A,
      batchNo: 'BATCH-A',
      qty: 2,
      unitCostPerBox: 12.5,
      costStatus: 'verified'
    }));
    expect(updatedBag.qty).toBe(0);
    expect(updatedBag.sourceAllocations).toHaveLength(0);
    expect(updatedBag.unitCostPerBox).toBe(0);
    expect(updatedBag.costStatus).toBe('missing');
    expect(updatedBag.save).toHaveBeenCalledWith({ session });
  });

  test('persists a partial return and reduces only the matching source allocation', async () => {
    const expiryDate = new Date('2027-06-30T00:00:00.000Z');
    const bag = {
      mrId: MR_ID, productId: PRODUCT_A, batchNo: 'BATCH-A',
      qty: 2, expiryDate, unitCostPerBox: 12.5, costStatus: 'verified',
      sourceAllocations: [{ sourceInventoryEntryId: '507f1f77bcf86cd799439016', warehouseId: '507f1f77bcf86cd799439017',
        batchNo: 'BATCH-A', qty: 2, packing: 10, expiryDate, unitCostPerBox: 12.5, costStatus: 'verified' }],
      save: jest.fn().mockResolvedValue(true)
    };
    MrSampleBag.find.mockReturnValue({ session: jest.fn().mockResolvedValue([bag]) });
    MrSampleReturn.create.mockImplementation(async docs => docs.map(doc => ({ ...doc, _id: 'partial-return' })));
    await returnSamplesFromMr({
      mrId: MR_ID, actorId: DOCTOR_ID, actorName: 'Field Operator',
      reason: 'One sealed sample box returned after the planned doctor visit.',
      returnNo: 'MR-RET-PARTIAL', items: [{ productId: PRODUCT_A, batchNo: 'BATCH-A', qty: 1, condition: 'sealed' }], session
    });
    expect(bag.qty).toBe(1);
    expect(bag.sourceAllocations).toHaveLength(1);
    expect(bag.sourceAllocations[0].qty).toBe(1);
    expect(bag.unitCostPerBox).toBe(12.5);
    expect(bag.save).toHaveBeenCalledWith({ session });
    const line = MrSampleReturn.create.mock.calls[0][0][0].items[0];
    expect(line.sourceAllocations[0]).toEqual(expect.objectContaining({
      sourceInventoryEntryId: '507f1f77bcf86cd799439016', qty: 1, unitCostPerBox: 12.5, costStatus: 'verified'
    }));
  });

  test('rejects malformed or sessionless issuance records', async () => {
    await expect(recordMrSampleIssuances({
      mrId: MR_ID,
      doctorId: DOCTOR_ID,
      allocations: [{ productId: PRODUCT_A, batchNo: 'BATCH-A', qty: 1 }],
      session: null
    })).rejects.toMatchObject({ code: 'INVALID_SAMPLE_ISSUANCE_COST_RECORD' });
    expect(MrSampleIssuance.create).not.toHaveBeenCalled();
  });
});
