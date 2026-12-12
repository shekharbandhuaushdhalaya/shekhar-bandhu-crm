jest.mock('../models/SalesHierarchyNode');
jest.mock('../models/MedicalRepresentative');

const SalesHierarchyNode = require('../models/SalesHierarchyNode');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const { getVisibleMrIds } = require('../routes/crm/doctors');

function queryResult(value) {
  return {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('doctor visibility scope reads', () => {
  beforeEach(() => jest.clearAllMocks());

  test('loads reporting MRs and the caller own-MR record concurrently after hierarchy resolution', async () => {
    SalesHierarchyNode.find.mockReturnValue(queryResult([
      { userId: 'manager-1', parentUserId: null },
      { userId: 'manager-2', parentUserId: 'manager-1' }
    ]));

    let resolveReports;
    let resolveOwnMr;
    MedicalRepresentative.find.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn(() => new Promise(resolve => { resolveReports = resolve; }))
    });
    MedicalRepresentative.findOne.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn(() => new Promise(resolve => { resolveOwnMr = resolve; }))
    });

    const scopePromise = getVisibleMrIds({
      user: { id: 'manager-1', email: ' MANAGER@EXAMPLE.COM ' }
    });

    // getVisibleMrIds must finish its awaited hierarchy read before the two
    // independent MedicalRepresentative reads can be started.
    await Promise.resolve();

    expect(SalesHierarchyNode.find).toHaveBeenCalledWith({ isActive: true });
    expect(MedicalRepresentative.find).toHaveBeenCalledWith({
      reportingTo: { $in: ['manager-1', 'manager-2'] }
    });
    expect(MedicalRepresentative.findOne).toHaveBeenCalledWith({
      email: 'manager@example.com',
      isActive: true
    });

    resolveReports([{ _id: 'mr-report' }]);
    resolveOwnMr({ _id: 'mr-self' });
    await expect(scopePromise).resolves.toEqual(expect.arrayContaining(['mr-report', 'mr-self']));
  });

  test('keeps explicit MR identity authoritative and skips the email fallback', async () => {
    SalesHierarchyNode.find.mockReturnValue(queryResult([]));
    MedicalRepresentative.find.mockReturnValue(queryResult([]));

    await expect(getVisibleMrIds({
      user: { id: 'manager-1', mrId: '507f1f77bcf86cd799439011', email: 'manager@example.com' }
    })).resolves.toEqual(['507f1f77bcf86cd799439011']);

    expect(MedicalRepresentative.findOne).not.toHaveBeenCalled();
  });

  test('does not query hierarchy for administrators', async () => {
    await expect(getVisibleMrIds({ user: { role: 'admin' } })).resolves.toBeNull();
    expect(SalesHierarchyNode.find).not.toHaveBeenCalled();
    expect(MedicalRepresentative.find).not.toHaveBeenCalled();
    expect(MedicalRepresentative.findOne).not.toHaveBeenCalled();
  });
});
