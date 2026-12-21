const express = require('express');
const request = require('supertest');

jest.mock('../models/DrugLicense');
jest.mock('../models/RolePermission');
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));
// The close itself is proved against a real database in licenceRenewalRule.test.js; here the
// question is only whether the route asks for it at the right moment.
jest.mock('../services/rules/licenceRenewal', () => ({ closeOpenTasks: jest.fn().mockResolvedValue(2) }));
const DrugLicense = require('../models/DrugLicense');
const RolePermission = require('../models/RolePermission');
const { logAction } = require('../utils/auditLogger');
const licenceRenewal = require('../services/rules/licenceRenewal');
const { statusFor } = require('../utils/licenceStatus');
const router = require('../routes/manufacturing/drugLicenses');

const DAY = 86400000;

describe('licence standing', () => {
  const now = new Date('2026-06-01T00:00:00Z');

  test('is expired on the expiry instant itself, not a day later', () => {
    expect(statusFor(new Date(now.getTime()), now)).toBe('expired');
  });

  test('warns inside the 60-day window and stays quiet outside it', () => {
    expect(statusFor(new Date(now.getTime() + 60 * DAY), now)).toBe('expiring_soon');
    expect(statusFor(new Date(now.getTime() + 60 * DAY + 1000), now)).toBe('valid');
    expect(statusFor(new Date(now.getTime() + 1 * DAY), now)).toBe('expiring_soon');
  });

  test('a missing or unparseable expiry does not read as expired', () => {
    expect(statusFor(undefined, now)).toBe('valid');
    expect(statusFor('not a date', now)).toBe('valid');
  });
});

describe('drug licence register routes', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: 'qa-1', name: 'QA Head', role: 'admin' };
      next();
    });
    app.use('/api/drug-licenses', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('the list reports standing from the expiry date, not from the stored field', async () => {
    const past = new Date(Date.now() - DAY);
    DrugLicense.find.mockReturnValue({
      sort: () => ({ lean: async () => [
        { _id: 'a', licenseNo: 'AY/25D/1', expiryDate: past, status: 'valid' },
        { _id: 'b', licenseNo: 'GMP/2', expiryDate: new Date(Date.now() + 10 * DAY), status: 'valid' },
      ] }),
    });
    const response = await request(app).get('/api/drug-licenses');
    expect(response.status).toBe(200);
    expect(response.body.map((row) => row.status)).toEqual(['expired', 'expiring_soon']);
  });

  test('a renewal moves the expiry and the status follows', async () => {
    const licence = {
      _id: 'a', licenseNo: 'AY/25D/1', title: 'Ayurvedic manufacturing licence',
      expiryDate: new Date(Date.now() - 5 * DAY), status: 'expired',
      save: jest.fn().mockResolvedValue(undefined),
    };
    DrugLicense.findById.mockResolvedValue(licence);
    const response = await request(app)
      .patch('/api/drug-licenses/a')
      .send({ expiryDate: new Date(Date.now() + 400 * DAY).toISOString(), renewalAppliedDate: new Date().toISOString() });

    expect(response.status).toBe(200);
    expect(licence.status).toBe('valid');
    expect(licence.save).toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'DRUG_LICENCE_RENEWED' }));
    expect(licenceRenewal.closeOpenTasks).toHaveBeenCalledWith(expect.objectContaining({ licenceId: 'a' }));
  });

  test('a correction that leaves the expiry alone is logged as an update, not a renewal', async () => {
    const expiry = new Date(Date.now() + 300 * DAY);
    const licence = { _id: 'a', licenseNo: 'AY/25D/1', title: 'Old title', expiryDate: expiry, status: 'valid', save: jest.fn() };
    DrugLicense.findById.mockResolvedValue(licence);
    const response = await request(app).patch('/api/drug-licenses/a').send({ title: 'Corrected title' });
    expect(response.status).toBe(200);
    expect(licence.title).toBe('Corrected title');
    expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'DRUG_LICENCE_UPDATED' }));
    expect(licenceRenewal.closeOpenTasks).not.toHaveBeenCalled();
  });

  test('refuses an unknown licence type and an unparseable date without saving', async () => {
    const licence = { _id: 'a', licenseNo: 'AY/25D/1', expiryDate: new Date(), status: 'valid', save: jest.fn() };
    DrugLicense.findById.mockResolvedValue(licence);

    const badType = await request(app).patch('/api/drug-licenses/a').send({ licenseType: 'Made_Up_Form' });
    expect(badType.status).toBe(400);
    expect(badType.body.code).toBe('INVALID_LICENCE_TYPE');

    const badDate = await request(app).patch('/api/drug-licenses/a').send({ expiryDate: 'sometime next year' });
    expect(badDate.status).toBe(400);
    expect(badDate.body.code).toBe('INVALID_LICENCE_DATE');
    expect(licence.save).not.toHaveBeenCalled();
  });

  test('answers 404 for a licence that does not exist', async () => {
    DrugLicense.findById.mockResolvedValue(null);
    const response = await request(app).patch('/api/drug-licenses/missing').send({ notes: 'x' });
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('LICENCE_NOT_FOUND');
  });
});
