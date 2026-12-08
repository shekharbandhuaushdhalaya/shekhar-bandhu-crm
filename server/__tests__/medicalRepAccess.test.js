const { verifyMrAccess } = require('../utils/medicalRepAccess');

describe('medical representative self-scope', () => {
  const targetMrId = '507f1f77bcf86cd799439011';
  const otherMrId = '507f1f77bcf86cd799439022';
  let MedicalRepresentative;

  beforeEach(() => {
    MedicalRepresentative = {
      findOne: jest.fn(() => ({ lean: jest.fn().mockResolvedValue(null) }))
    };
  });

  test('fails closed for missing users and unmapped users', async () => {
    expect(await verifyMrAccess({}, targetMrId, MedicalRepresentative)).toBe(false);
    expect(await verifyMrAccess({ user: { role: 'staff' } }, targetMrId, MedicalRepresentative)).toBe(false);
    expect(MedicalRepresentative.findOne).not.toHaveBeenCalled();
  });

  test('allows only explicitly privileged organization roles', async () => {
    for (const role of ['admin', 'manager', 'owner']) {
      expect(await verifyMrAccess({ user: { role } }, targetMrId, MedicalRepresentative)).toBe(true);
    }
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
});
