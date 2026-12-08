jest.mock('../models/SalesHierarchyNode', () => ({ findOne: jest.fn() }));
const SalesHierarchyNode = require('../models/SalesHierarchyNode');
const { verifyMrAccess } = require('../utils/medicalRepAccess');

describe('medical representative self-scope', () => {
  const targetMrId = '507f1f77bcf86cd799439011';
  const otherMrId = '507f1f77bcf86cd799439022';
  let MedicalRepresentative;

  beforeEach(() => {
    MedicalRepresentative = {
      findOne: jest.fn(() => ({ lean: jest.fn().mockResolvedValue(null) })),
      findById: jest.fn(() => ({ select: jest.fn(() => ({ lean: jest.fn().mockResolvedValue(null) })) }))
    };
    SalesHierarchyNode.findOne.mockReset();
  });

  test('fails closed for missing users and unmapped users', async () => {
    expect(await verifyMrAccess({}, targetMrId, MedicalRepresentative)).toBe(false);
    expect(await verifyMrAccess({ user: { role: 'staff' } }, targetMrId, MedicalRepresentative)).toBe(false);
    expect(MedicalRepresentative.findOne).not.toHaveBeenCalled();
  });

  test('allows only explicitly privileged organization roles', async () => {
    for (const role of ['admin', 'owner']) {
      expect(await verifyMrAccess({ user: { role } }, targetMrId, MedicalRepresentative)).toBe(true);
    }
    expect(await verifyMrAccess({ user: { role: 'manager' } }, targetMrId, MedicalRepresentative)).toBe(false);
    expect(await verifyMrAccess({ user: { role: 'staff' } }, targetMrId, MedicalRepresentative)).toBe(false);
  });

  test('requires an MR claim to match the requested MR', async () => {
    expect(await verifyMrAccess({ user: { mrId: targetMrId } }, targetMrId, MedicalRepresentative)).toBe(true);
    expect(await verifyMrAccess({ user: { mrId: otherMrId } }, targetMrId, MedicalRepresentative)).toBe(false);
  });

  test('resolves email-only MR identity and rejects missing or mismatched mappings', async () => {
    MedicalRepresentative.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: targetMrId })
    });
    expect(await verifyMrAccess({
      user: { email: ' FIELD.USER@EXAMPLE.COM ' }
    }, targetMrId, MedicalRepresentative)).toBe(true);
    expect(MedicalRepresentative.findOne).toHaveBeenCalledWith({ email: 'field.user@example.com' });

    MedicalRepresentative.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: otherMrId })
    });
    expect(await verifyMrAccess({ user: { email: 'field.user@example.com' } }, targetMrId, MedicalRepresentative)).toBe(false);
  });

  test('rejects conflicting MR claim and email mapping', async () => {
    MedicalRepresentative.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: otherMrId })
    });
    expect(await verifyMrAccess({
      user: { mrId: targetMrId, email: 'field.user@example.com' }
    }, targetMrId, MedicalRepresentative)).toBe(false);
  });
  test('allows a configured zonal or regional superior to access a subordinate MR', async () => {
    const managerId = '507f1f77bcf86cd799439033';
    MedicalRepresentative.findById.mockReturnValue({
      select: jest.fn(() => ({ lean: jest.fn().mockResolvedValue({ reportingTo: managerId }) }))
    });
    expect(await verifyMrAccess({
      user: { id: managerId, role: 'manager' }
    }, targetMrId, MedicalRepresentative)).toBe(true);
  });

  test('resolves a multi-level superior chain and rejects users outside that chain', async () => {
    const areaManagerId = '507f1f77bcf86cd799439044';
    const zonalManagerId = '507f1f77bcf86cd799439055';
    MedicalRepresentative.findById.mockReturnValue({
      select: jest.fn(() => ({ lean: jest.fn().mockResolvedValue({ reportingTo: areaManagerId }) }))
    });
    SalesHierarchyNode.findOne.mockReturnValue({
      select: jest.fn(() => ({ lean: jest.fn().mockResolvedValue({ parentUserId: zonalManagerId }) }))
    });
    expect(await verifyMrAccess({
      user: { id: zonalManagerId, role: 'regional_manager' }
    }, targetMrId, MedicalRepresentative)).toBe(true);
    expect(await verifyMrAccess({
      user: { id: '507f1f77bcf86cd799439066', role: 'regional_manager' }
    }, targetMrId, MedicalRepresentative)).toBe(false);
  });

});
