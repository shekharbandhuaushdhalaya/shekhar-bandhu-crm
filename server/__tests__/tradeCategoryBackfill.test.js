jest.mock('../models/Customer');
jest.mock('mongoose', () => {
  const actual = jest.requireActual('mongoose');
  return {
    ...actual,
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
  };
});

const Customer = require('../models/Customer');
const backfillTradeCategories = require('../scripts/backfill-trade-categories');

function queryReturning(rows) {
  return { select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(rows) }) };
}

describe('trade category backfill', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Customer.collection = { updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };
  });

  test('rewrites parties whose stored category disagrees with the subtype', async () => {
    Customer.find.mockReturnValue(queryReturning([
      { _id: 'a', name: 'Legacy Clinic', partySubType: 'clinic', tradeCategory: 'distributor' },
      { _id: 'b', name: 'Legacy Stockist', partySubType: 'super_stockist' },
      { _id: 'c', name: 'Correct Pharmacy', partySubType: 'pharmacy', tradeCategory: 'retailer' },
    ]));

    const changes = await backfillTradeCategories({ dryRun: true });

    expect(changes.map(change => change.to)).toEqual(['hospital', 'super_stockist']);
    expect(Customer.collection.updateOne).not.toHaveBeenCalled();
  });

  test('applies the corrected category by id when not a dry run', async () => {
    Customer.find.mockReturnValue(queryReturning([
      { _id: 'a', name: 'Legacy Clinic', partySubType: 'clinic', tradeCategory: 'distributor' },
    ]));

    await backfillTradeCategories();

    expect(Customer.collection.updateOne).toHaveBeenCalledWith({ _id: 'a' }, { $set: { tradeCategory: 'hospital' } });
  });

  test('is a no-op once every party agrees with its subtype', async () => {
    Customer.find.mockReturnValue(queryReturning([
      { _id: 'a', name: 'Vaidya Distributors', partySubType: 'distributor', tradeCategory: 'distributor' },
    ]));

    const changes = await backfillTradeCategories();

    expect(changes).toEqual([]);
    expect(Customer.collection.updateOne).not.toHaveBeenCalled();
  });
});
