jest.mock('../models/Doctor', () => ({
  findOneAndUpdate: jest.fn()
}));

const Doctor = require('../models/Doctor');
const { reserveDoctorMonthlySampleQuota } = require('../services/mrSampleInventoryService');

const DOCTOR_ID = '507f1f77bcf86cd799439011';

describe('MR monthly sample quota reservation', () => {
  beforeEach(() => jest.clearAllMocks());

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
      { new: true, session, runValidators: true }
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
