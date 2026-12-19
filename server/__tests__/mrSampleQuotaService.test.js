jest.mock('../models/Doctor', () => ({
  findById: jest.fn(),
  findOneAndUpdate: jest.fn(),
  updateOne: jest.fn()
}));
jest.mock('../models/MrVisit', () => ({ find: jest.fn() }));
jest.mock('../models/MrSampleBag', () => ({ find: jest.fn(), findOne: jest.fn() }));
jest.mock('../models/Recall', () => ({ find: jest.fn() }));
jest.mock('../models/MrSampleReturn', () => ({ create: jest.fn() }));

const Doctor = require('../models/Doctor');
const MrVisit = require('../models/MrVisit');
const MrSampleBag = require('../models/MrSampleBag');
const Recall = require('../models/Recall');
const MrSampleReturn = require('../models/MrSampleReturn');
const { reserveDoctorMonthlySampleQuota, issueSamplesToMr, consumeSamplesFromMr, returnSamplesFromMr } = require('../services/mrSampleInventoryService');

const DOCTOR_ID = '507f1f77bcf86cd799439011';


describe('MR sample stock movement input integrity', () => {
  test.each([
    [[{ productId: 'not-an-object-id', qty: 1 }]],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 0 }]],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 1.5 }]],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 1, batchNo: 42 }]],
  ])('rejects malformed field-bag allocation lines before stock work', async items => {
    await expect(issueSamplesToMr({
      mrId: '507f1f77bcf86cd799439012',
      items
    })).rejects.toMatchObject({ code: 'INVALID_SAMPLE_ALLOCATION_LINE' });
  });

  test('rejects an empty field-bag allocation instead of returning a successful no-op', async () => {
    await expect(issueSamplesToMr({
      mrId: '507f1f77bcf86cd799439012',
      items: []
    })).rejects.toMatchObject({ code: 'INVALID_SAMPLE_ALLOCATION' });
  });

  test.each([
    [[{ productId: 'not-an-object-id', qty: 1 }]],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 0 }]],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 1.25 }]],
    [[{ productId: '507f1f77bcf86cd799439011', qty: 1, batchNo: {} }]],
  ])('rejects malformed visit consumption lines rather than silently skipping them', async sampleDetails => {
    await expect(consumeSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      sampleDetails,
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({ code: 'INVALID_SAMPLE_CONSUMPTION_LINE' });
  });

  test('requires a transaction and at least one sample detail for consumption', async () => {
    await expect(consumeSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      sampleDetails: []
    })).rejects.toMatchObject({ code: 'INVALID_SAMPLE_CONSUMPTION' });
  });

  test('blocks a recalled batch before decrementing the field bag', async () => {
    const bag = {
      productId: '507f1f77bcf86cd799439011',
      expiryDate: new Date('2030-12-01T00:00:00Z'),
      batchNo: 'BATCH-RECALLED',
      qty: 4,
      save: jest.fn().mockResolvedValue(undefined)
    };
    MrSampleBag.find.mockReturnValue({
      session: jest.fn().mockReturnValue({
        sort: jest.fn().mockResolvedValue([bag])
      })
    });
    Recall.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([{ productId: '507f1f77bcf86cd799439011', batchNo: 'BATCH-RECALLED' }])
        })
      })
    });
    await expect(consumeSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      sampleDetails: [{ productId: '507f1f77bcf86cd799439011', qty: 2 }],
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({ code: 'RECALLED_SAMPLE_BATCH_BLOCKED' });
    expect(bag.save).not.toHaveBeenCalled();
  });

  test('blocks fractional legacy field-bag balances before stock mutation', async () => {
    const bag = {
      productId: '507f1f77bcf86cd799439011',
      expiryDate: new Date('2030-12-01T00:00:00Z'),
      batchNo: 'BATCH-FRACTIONAL',
      qty: 1.5,
      save: jest.fn().mockResolvedValue(undefined)
    };
    MrSampleBag.find.mockReturnValue({
      session: jest.fn().mockReturnValue({
        sort: jest.fn().mockResolvedValue([bag])
      })
    });
    Recall.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      })
    });
    await expect(consumeSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      sampleDetails: [{ productId: '507f1f77bcf86cd799439011', qty: 1 }],
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({ code: 'MR_SAMPLE_STOCK_QUANTITY_INVALID' });
    expect(bag.save).not.toHaveBeenCalled();
  });

  test('returns the exact batch split consumed from the field bag', async () => {
    const bag = {
      productId: '507f1f77bcf86cd799439011',
      expiryDate: new Date('2030-12-01T00:00:00Z'),
      batchNo: 'BATCH-2026-001',
      qty: 7,
      sourceAllocations: [{ sourceInventoryEntryId: '507f1f77bcf86cd799439021', warehouseId: '507f1f77bcf86cd799439022', batchNo: 'BATCH-2026-001', qty: 7, packing: 10, expiryDate: new Date('2027-12-01T00:00:00Z'), unitCostPerBox: 0, costStatus: 'missing' }],
      save: jest.fn().mockResolvedValue(undefined)
    };
    MrSampleBag.find.mockReturnValue({
      session: jest.fn().mockReturnValue({
        sort: jest.fn().mockResolvedValue([bag])
      })
    });
    Recall.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      })
    });
    const result = await consumeSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      sampleDetails: [{ productId: '507f1f77bcf86cd799439011', qty: 3 }],
      session: { id: 'transaction-session' }
    });
    expect(bag.qty).toBe(4);
    expect(bag.save).toHaveBeenCalledWith({ session: expect.any(Object) });
    expect(result.allocations).toEqual([expect.objectContaining({
      productId: '507f1f77bcf86cd799439011',
      batchNo: 'BATCH-2026-001',
      sourceInventoryEntryId: '507f1f77bcf86cd799439021',
      warehouseId: '507f1f77bcf86cd799439022',
      qty: 3,
      unitCostPerBox: 0,
      costStatus: 'missing'
    })]);
  });
});

describe('MR batch-specific sample returns', () => {
  test('blocks doctor handover from legacy field-bag quantities without source-lot lineage', async () => {
    const bag = { productId: '507f1f77bcf86cd799439011', expiryDate: new Date('2030-12-01T00:00:00Z'), batchNo: 'BATCH-LEGACY', qty: 2, sourceAllocations: [], save: jest.fn() };
    MrSampleBag.find.mockReturnValue({ session: jest.fn().mockReturnValue({ sort: jest.fn().mockResolvedValue([bag]) }) });
    Recall.find.mockReturnValue({ select: jest.fn().mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) });
    await expect(consumeSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      sampleDetails: [{ productId: '507f1f77bcf86cd799439011', qty: 1 }],
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({ code: 'MR_SAMPLE_LEGACY_LINEAGE_REQUIRED' });
    expect(bag.save).not.toHaveBeenCalled();
  });

  test('rejects malformed return lines before any field-bag update', async () => {
    await expect(returnSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      actorId: '507f1f77bcf86cd799439013',
      actorName: 'Warehouse Manager',
      reason: 'End of territory assignment',
      returnNo: 'MRR-000001',
      items: [{ productId: 'not-an-id', batchNo: 'BATCH-1', qty: 1, condition: 'sealed' }],
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({ code: 'INVALID_SAMPLE_RETURN_LINE' });
    expect(MrSampleBag.findOne).not.toHaveBeenCalled();
  });

  test('decrements only the specified batch and records returned stock in quarantine', async () => {
    const session = { id: 'transaction-session' };
    const expiryDate = new Date('2027-12-01T00:00:00Z');
    const bag = { productId: '507f1f77bcf86cd799439011', batchNo: 'BATCH-2026-001',
      expiryDate, qty: 2, unitCostPerBox: 0, costStatus: 'missing',
      sourceAllocations: [{ sourceInventoryEntryId: '507f1f77bcf86cd799439021', warehouseId: '507f1f77bcf86cd799439022', batchNo: 'BATCH-2026-001', qty: 2, packing: 10, expiryDate, unitCostPerBox: 0, costStatus: 'missing' }],
      save: jest.fn().mockResolvedValue(undefined) };
    // The return path loads every requested product/batch pair in one query.
    MrSampleBag.find.mockReturnValue({ session: jest.fn().mockResolvedValue([bag]) });
    MrSampleReturn.create.mockImplementation(async ([data]) => [{ _id: 'return_1', ...data }]);
    const result = await returnSamplesFromMr({
      mrId: '507f1f77bcf86cd799439012',
      actorId: '507f1f77bcf86cd799439013',
      actorName: 'Warehouse Manager',
      reason: 'Territory closure and stock reconciliation',
      returnNo: 'MRR-000001',
      items: [{
        productId: '507f1f77bcf86cd799439011',
        batchNo: 'BATCH-2026-001',
        qty: 2,
        condition: 'sealed',
        expiryDate: new Date('2035-01-01T00:00:00Z')
      }],
      session
    });
    expect(MrSampleBag.find).toHaveBeenCalledWith({
      mrId: { $eq: '507f1f77bcf86cd799439012' },
      $or: [{
        productId: { $eq: '507f1f77bcf86cd799439011' },
        batchNo: { $eq: 'BATCH-2026-001' }
      }]
    });
    expect(bag.qty).toBe(0);
    expect(bag.sourceAllocations).toHaveLength(0);
    expect(bag.save).toHaveBeenCalledWith({ session });
    expect(result.status).toBe('quarantined');
    expect(result.items[0].expiryDate).toEqual(expiryDate);
    expect(MrSampleReturn.create).toHaveBeenCalledWith([expect.objectContaining({
      returnNo: 'MRR-000001',
      status: 'quarantined',
      items: [expect.objectContaining({ batchNo: 'BATCH-2026-001', qty: 2, expiryDate })]
    })], { session });
  });
});

describe('MR monthly sample quota reservation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Doctor.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            sampleQuotaUsage: new Map([['y202612', 5]])
          })
        })
      })
    });
    Doctor.updateOne.mockResolvedValue({ matchedCount: 0 });
  });

  test('uses one conditional atomic increment for the doctor and calendar month', async () => {
    const session = { id: 'transaction-session' };
    Doctor.findOneAndUpdate.mockResolvedValue({
      _id: DOCTOR_ID,
      sampleQuotaUsage: new Map([['y202612', 8]])
    });

    const result = await reserveDoctorMonthlySampleQuota({
      doctorId: DOCTOR_ID,
      visitDate: new Date(2026, 11, 8),
      requestedQty: 3,
      monthlyQuota: 10,
      session
    });

    expect(Doctor.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: { $eq: DOCTOR_ID },
        $or: [
          { 'sampleQuotaUsage.y202612': { $exists: false } },
          { 'sampleQuotaUsage.y202612': { $lte: 7 } }
        ]
      },
      { $inc: { 'sampleQuotaUsage.y202612': 3 } },
      { returnDocument: 'after', session, runValidators: true }
    );
    expect(result).toEqual({
      doctorId: DOCTOR_ID,
      month: 'y202612',
      usedQty: 8,
      monthlyQuota: 10
    });
  });

  test('rejects the reservation when the atomic quota condition no longer matches', async () => {
    Doctor.findOneAndUpdate.mockResolvedValue(null);

    await expect(reserveDoctorMonthlySampleQuota({
      doctorId: DOCTOR_ID,
      visitDate: new Date(2026, 11, 8),
      requestedQty: 3,
      monthlyQuota: 10,
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({
      code: 'SAMPLE_MONTHLY_QUOTA_EXCEEDED'
    });
  });

  test('seeds the first counter from legacy visits before applying the atomic increment', async () => {
    Doctor.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ sampleQuotaUsage: new Map() })
        })
      })
    });
    MrVisit.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { sampleDetails: [{ qty: 2 }, { qty: 1 }] },
            { sampleDetails: [{ qty: 1 }] }
          ])
        })
      })
    });
    Doctor.findOneAndUpdate.mockResolvedValue(null);

    await expect(reserveDoctorMonthlySampleQuota({
      doctorId: DOCTOR_ID,
      doctorName: 'Dr. Legacy',
      visitDate: new Date(2026, 11, 8),
      requestedQty: 2,
      monthlyQuota: 5,
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({ code: 'SAMPLE_MONTHLY_QUOTA_EXCEEDED' });

    expect(Doctor.updateOne).toHaveBeenCalledWith(
      { _id: { $eq: DOCTOR_ID }, 'sampleQuotaUsage.y202612': { $exists: false } },
      { $set: { 'sampleQuotaUsage.y202612': 4 } },
      { session: expect.any(Object), runValidators: true }
    );
    expect(Doctor.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: { $eq: DOCTOR_ID },
        $or: [
          { 'sampleQuotaUsage.y202612': { $exists: false } },
          { 'sampleQuotaUsage.y202612': { $lte: 3 } }
        ]
      },
      { $inc: { 'sampleQuotaUsage.y202612': 2 } },
      { returnDocument: 'after', session: expect.any(Object), runValidators: true }
    );
  });

  test('rejects a single request larger than the full monthly allowance', async () => {
    await expect(reserveDoctorMonthlySampleQuota({
      doctorId: DOCTOR_ID,
      visitDate: new Date(2026, 11, 8),
      requestedQty: 6,
      monthlyQuota: 5,
      session: { id: 'transaction-session' }
    })).rejects.toMatchObject({ code: 'SAMPLE_MONTHLY_QUOTA_EXCEEDED' });
    expect(Doctor.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rejects malformed reservations before touching the database', async () => {
    await expect(reserveDoctorMonthlySampleQuota({
      doctorId: 'not-an-object-id',
      visitDate: new Date(),
      requestedQty: 1,
      monthlyQuota: 10,
      session: {}
    })).rejects.toMatchObject({ code: 'INVALID_SAMPLE_QUOTA_RESERVATION' });
    expect(Doctor.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
