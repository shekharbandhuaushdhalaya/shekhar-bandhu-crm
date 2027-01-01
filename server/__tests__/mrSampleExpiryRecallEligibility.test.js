jest.mock('../models/MrSampleBag', () => ({ find: jest.fn() }));
jest.mock('../models/Recall', () => ({ find: jest.fn() }));

const MrSampleBag = require('../models/MrSampleBag');
const Recall = require('../models/Recall');
const { consumeSamplesFromMr } = require('../services/mrSampleInventoryService');

const MR_ID = '507f1f77bcf86cd799439011';
const PRODUCT_ID = '507f1f77bcf86cd799439012';
const OTHER_PRODUCT_ID = '507f1f77bcf86cd799439013';
const session = { id: 'expiry-recall-session' };

function setupBags(bags) {
  MrSampleBag.find.mockReturnValue({
    session: jest.fn().mockReturnValue({
      sort: jest.fn().mockResolvedValue(bags)
    })
  });
}

function setupRecalls(recalls) {
  Recall.find.mockReturnValue({
    select: jest.fn().mockReturnValue({
      session: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(recalls)
      })
    })
  });
}

// Expiry is read against the real clock (`expiryDate: { $gte: new Date() }`), so the fixture
// dates are offsets from today. Absolute dates made the suite expire with them: on 2027-01-01 the
// "earlier" lot was a few hours old and the bag held 2 of the 4 the flow asked for.
const inDays = days => new Date(Date.now() + days * 86400000);

function makeBag({ productId = PRODUCT_ID, batchNo = 'BATCH-A', qty = 1, expiryDate = inDays(365) } = {}) {
  return {
    productId, batchNo, qty, expiryDate,
    sourceAllocations: [{
      batchNo, qty, sourceInventoryEntryId: 'entry-1', warehouseId: 'warehouse-1',
      expiryDate, unitCostPerBox: 10, costStatus: 'verified'
    }],
    save: jest.fn().mockResolvedValue(true)
  };
}

describe('MR sample expiry and recall eligibility', () => {
  beforeEach(() => jest.clearAllMocks());

  test('excludes field-bag stock with unknown expiry dates', async () => {
    setupBags([]);
    await expect(consumeSamplesFromMr({
      mrId: MR_ID,
      sampleDetails: [{ productId: PRODUCT_ID, batchNo: 'LOT-UNKNOWN-EXPIRY', qty: 1 }],
      session
    })).rejects.toMatchObject({ code: 'INSUFFICIENT_MR_SAMPLE_STOCK' });

    const filter = MrSampleBag.find.mock.calls[0][0];
    expect(filter).toEqual(expect.objectContaining({
      mrId: { $eq: MR_ID }, qty: { $gt: 0 }, expiryDate: { $gte: expect.any(Date) },
      $or: [expect.objectContaining({
        productId: { $eq: PRODUCT_ID }, batchNo: { $eq: 'LOT-UNKNOWN-EXPIRY' }
      })]
    }));
    expect(MrSampleBag.find).toHaveBeenCalledTimes(1);
    expect(Recall.find).not.toHaveBeenCalled();
  });

  test('scopes recall screening by both product and batch', async () => {
    const bag = makeBag({ batchNo: 'COMMON-BATCH-LABEL' });
    setupBags([bag]);
    setupRecalls([{ productId: PRODUCT_ID, batchNo: 'COMMON-BATCH-LABEL' }]);

    await expect(consumeSamplesFromMr({
      mrId: MR_ID,
      sampleDetails: [{ productId: PRODUCT_ID, batchNo: 'COMMON-BATCH-LABEL', qty: 1 }],
      session
    })).rejects.toMatchObject({ code: 'RECALLED_SAMPLE_BATCH_BLOCKED' });

    expect(Recall.find).toHaveBeenCalledWith({
      $or: [{
        productId: { $eq: PRODUCT_ID },
        batchNo: { $eq: 'COMMON-BATCH-LABEL' }
      }]
    });
    expect(Recall.find).toHaveBeenCalledTimes(1);
    expect(bag.save).not.toHaveBeenCalled();
  });

  test('does not query recalls when no eligible dated field stock exists', async () => {
    setupBags([]);
    await expect(consumeSamplesFromMr({
      mrId: MR_ID,
      sampleDetails: [{ productId: OTHER_PRODUCT_ID, qty: 1 }],
      session
    })).rejects.toMatchObject({ code: 'INSUFFICIENT_MR_SAMPLE_STOCK' });
    expect(Recall.find).not.toHaveBeenCalled();
  });

  test('batches bag and recall reads across products while retaining FEFO consumption order', async () => {
    const later = makeBag({ batchNo: 'LOT-LATE', qty: 2, expiryDate: inDays(400) });
    const earlier = makeBag({ batchNo: 'LOT-EARLY', qty: 2, expiryDate: inDays(30) });
    const otherProduct = makeBag({ productId: OTHER_PRODUCT_ID, batchNo: 'OTHER-LOT', qty: 1 });
    setupBags([earlier, later, otherProduct]);
    setupRecalls([]);

    const result = await consumeSamplesFromMr({
      mrId: MR_ID,
      sampleDetails: [
        { productId: PRODUCT_ID, qty: 3 },
        { productId: OTHER_PRODUCT_ID, qty: 1 }
      ],
      session
    });

    expect(MrSampleBag.find).toHaveBeenCalledTimes(1);
    expect(Recall.find).toHaveBeenCalledTimes(1);
    expect(MrSampleBag.find.mock.calls[0][0].$or).toHaveLength(2);
    expect(result.allocations.map(item => item.batchNo)).toEqual(['LOT-EARLY', 'LOT-LATE', 'OTHER-LOT']);
    expect(earlier.qty).toBe(0);
    expect(later.qty).toBe(1);
    expect(otherProduct.qty).toBe(0);
    expect(earlier.save).toHaveBeenCalledTimes(1);
    expect(later.save).toHaveBeenCalledTimes(1);
    expect(otherProduct.save).toHaveBeenCalledTimes(1);
  });

  test('does not let a batch-specific request consume another batch with same product', async () => {
    const requested = makeBag({ batchNo: 'REQUESTED', qty: 1 });
    const unrelated = makeBag({ batchNo: 'UNRELATED', qty: 4 });
    setupBags([requested, unrelated]);
    setupRecalls([]);

    await consumeSamplesFromMr({
      mrId: MR_ID,
      sampleDetails: [{ productId: PRODUCT_ID, batchNo: 'REQUESTED', qty: 1 }],
      session
    });

    expect(requested.qty).toBe(0);
    expect(unrelated.qty).toBe(4);
    expect(unrelated.save).not.toHaveBeenCalled();
  });
});
