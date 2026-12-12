'use strict';

jest.mock('../models/MrSampleBag', () => ({ find: jest.fn() }));
jest.mock('../models/Doctor', () => ({}));
jest.mock('../models/MrVisit', () => ({}));
jest.mock('../models/Product', () => ({}));
jest.mock('../models/InventoryEntry', () => ({}));
jest.mock('../models/Warehouse', () => ({}));
jest.mock('../models/StockLedger', () => ({}));
jest.mock('../models/Recall', () => ({}));
jest.mock('../models/MrSampleReturn', () => ({ create: jest.fn() }));
jest.mock('../models/User', () => ({}));
jest.mock('../models/UserFirm', () => ({}));
jest.mock('../models/MrSampleIssuance', () => ({}));
jest.mock('../models/BatchProduction', () => ({}));

const MrSampleBag = require('../models/MrSampleBag');
const MrSampleReturn = require('../models/MrSampleReturn');
const { returnSamplesFromMr } = require('../services/mrSampleInventoryService');

const mrId = '507f1f77bcf86cd799439011';
const actorId = '507f1f77bcf86cd799439012';
const productId = '507f1f77bcf86cd799439013';
const session = { id: 'sample-return-session' };

function setup(qty = 5) {
  jest.clearAllMocks();
  const source = {
    sourceInventoryEntryId: '507f1f77bcf86cd799439014',
    warehouseId: '507f1f77bcf86cd799439015',
    batchNo: 'LOT-1',
    qty,
    packing: 10,
    expiryDate: new Date('2027-12-31T00:00:00.000Z'),
    marketReleased: true,
    unitCostPerBox: 25,
    costStatus: 'verified'
  };
  const bag = {
    _id: '507f1f77bcf86cd799439016',
    mrId,
    productId,
    batchNo: 'LOT-1',
    qty,
    expiryDate: source.expiryDate,
    sourceAllocations: [source],
    save: jest.fn().mockResolvedValue(true)
  };
  const query = { session: jest.fn().mockResolvedValue([bag]) };
  MrSampleBag.find.mockReturnValue(query);
  MrSampleReturn.create.mockImplementation(async ([record]) => [{ ...record, _id: 'return-1' }]);
  return { bag, query, source };
}

function input(items) {
  return {
    mrId,
    items,
    actorId,
    actorName: 'Field Manager',
    reason: 'Sealed stock returned after field activity.',
    returnNo: 'MR-RETURN-001',
    session
  };
}

describe('MR sample return batched field-bag reads', () => {
  test('loads each product/batch bag once and applies repeated return lines sequentially', async () => {
    const { bag, query, source } = setup(5);
    const items = [
      { productId, batchNo: 'LOT-1', qty: 2, condition: 'sealed' },
      { productId, batchNo: 'LOT-1', qty: 2, condition: 'sealed' }
    ];

    const result = await returnSamplesFromMr(input(items));

    expect(MrSampleBag.find).toHaveBeenCalledTimes(1);
    expect(MrSampleBag.find).toHaveBeenCalledWith({
      mrId: { $eq: mrId },
      $or: [{ productId: { $eq: productId }, batchNo: { $eq: 'LOT-1' } }]
    });
    expect(query.session).toHaveBeenCalledWith(session);
    expect(bag.qty).toBe(1);
    expect(source.qty).toBe(1);
    expect(bag.save).toHaveBeenCalledTimes(2);
    expect(bag.save).toHaveBeenNthCalledWith(1, { session });
    expect(bag.save).toHaveBeenNthCalledWith(2, { session });
    expect(result.items).toHaveLength(2);
    expect(MrSampleReturn.create).toHaveBeenCalledTimes(1);
  });

  test('preserves the stock-conflict error when cumulative return quantity exceeds the bag balance', async () => {
    const { bag } = setup(3);
    await expect(returnSamplesFromMr(input([
      { productId, batchNo: 'LOT-1', qty: 2, condition: 'sealed' },
      { productId, batchNo: 'LOT-1', qty: 2, condition: 'sealed' }
    ]))).rejects.toMatchObject({ code: 'MR_SAMPLE_RETURN_STOCK_CONFLICT' });

    expect(bag.save).toHaveBeenCalledTimes(1);
    expect(MrSampleReturn.create).not.toHaveBeenCalled();
  });
});
