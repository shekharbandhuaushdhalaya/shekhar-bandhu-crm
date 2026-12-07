jest.mock('../models/User');
jest.mock('../models/UserFirm');
jest.mock('../models/Warehouse');

const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const Warehouse = require('../models/Warehouse');
const {
  assertFirmMembers,
  findFirmMemberUser,
  assertFirmWarehouse
} = require('../utils/qualityAuditScope');

describe('quality audit tenant reference validation', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires every assigned auditor to be an active member of the current firm', async () => {
    UserFirm.find.mockReturnValue({
      select: () => ({ lean: async () => [{ userId: 'user-a' }] })
    });

    await expect(assertFirmMembers(['user-a'], 'firm-a')).resolves.toBeUndefined();
    await expect(assertFirmMembers(['user-a', 'user-b'], 'firm-a'))
      .rejects.toMatchObject({ status: 400 });
    expect(UserFirm.find).toHaveBeenCalledWith({
      firmId: 'firm-a', active: true, userId: { $in: ['user-a'] }
    });
  });

  it('rejects audit assignment without a firm context', async () => {
    await expect(assertFirmMembers(['user-a'], null))
      .rejects.toMatchObject({ status: 403 });
    expect(UserFirm.find).not.toHaveBeenCalled();
  });

  it('resolves a training operator only after active firm membership is confirmed', async () => {
    UserFirm.exists.mockResolvedValue(null);
    await expect(findFirmMemberUser('user-b', 'firm-a')).resolves.toBeNull();
    expect(User.findById).not.toHaveBeenCalled();

    UserFirm.exists.mockResolvedValue({ _id: 'membership' });
    User.findById.mockReturnValue({
      select: () => ({ lean: async () => ({ _id: 'user-b', name: 'Operator B' }) })
    });
    await expect(findFirmMemberUser('user-b', 'firm-a'))
      .resolves.toEqual({ _id: 'user-b', name: 'Operator B' });
    expect(UserFirm.exists).toHaveBeenCalledWith({
      userId: 'user-b', firmId: 'firm-a', active: true
    });
  });

  it('requires the manufacturing location to exist in the active tenant', async () => {
    const warehouseId = '507f1f77bcf86cd799439011';
    Warehouse.exists.mockResolvedValue({ _id: warehouseId });
    await expect(assertFirmWarehouse(warehouseId)).resolves.toBeUndefined();
    expect(Warehouse.exists).toHaveBeenCalledWith({ _id: expect.any(require('mongoose').Types.ObjectId) });

    Warehouse.exists.mockResolvedValue(null);
    await expect(assertFirmWarehouse('507f1f77bcf86cd799439012'))
      .rejects.toMatchObject({ status: 404 });
    await expect(assertFirmWarehouse('not-an-object-id'))
      .rejects.toMatchObject({ status: 400 });
  });
});
