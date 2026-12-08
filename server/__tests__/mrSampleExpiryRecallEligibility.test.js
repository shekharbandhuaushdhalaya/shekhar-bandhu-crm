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

describe('MR sample expiry and recall eligibility', () => {
  beforeEach(() => jest.clearAllMocks());

  test('excludes field-bag stock with unknown expiry dates', async () => {
    setupBags([]);
    await expect(consumeSamplesFromMr({
      mrId: MR_ID,
      sampleDetails: [{ productId: PRODUCT_ID, batchNo: 'LOT-UNKNOWN-EXPIRY', qty: 1 }],
      session
    })).rejects.toMatchObject({ code: 'INSUFFICIENT_MR_SAMPLE_STOCK' });

    expect(MrSampleBag.find).toHaveBeenCalledWith(expect.objectContaining({
      mrId: { $eq: MR_ID },
      productId: { $eq: PRODUCT_ID },
      qty: { $gt: 0 },
      expiryDate: { $gte: expect.any(Date) },
      batchNo: { $eq: 'LOT-UNKNOWN-EXPIRY' }
    }));
    expect(Recall.find).not.toHaveBeenCalled();
  });

  test('scopes recall screening by both product and batch', async () => {
    const bag = {
      batchNo: 'COMMON-BATCH-LABEL',
      qty: 1,
      expiryDate: new Date('2027-12-31T00:00:00.000Z'),
      costStatus: 'verified',
      unitCostPerBox: 10,
      save: jest.fn().mockResolvedValue(true)
    };
    setupBags([bag]);
    setupRecalls([{ productId: PRODUCT_ID, batchNo: 'COMMON-BATCH-LABEL' }]);

    await expect(consumeSamplesFromMr({
      mrId: MR_ID,
      sampleDetails: [{ productId: PRODUCT_ID, batchNo: 'COMMON-BATCH-LABEL', qty: 1 }],
      session
    })).rejects.toMatchObject({ code: 'RECALLED_SAMPLE_BATCH_BLOCKED' });

    expect(Recall.find).toHaveBeenCalledWith({
      productId: { $eq: PRODUCT_ID },
      batchNo: { $in: ['COMMON-BATCH-LABEL'] }
    });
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
});
