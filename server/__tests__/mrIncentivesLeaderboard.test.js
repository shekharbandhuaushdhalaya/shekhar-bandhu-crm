const request = require('supertest');
const express = require('express');
const mrIncentivesRouter = require('../routes/crm/mrIncentives');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const Doctor = require('../models/Doctor');
const MrVisit = require('../models/MrVisit');
const CommissionRule = require('../models/CommissionRule');
const MrIncentivePayout = require('../models/MrIncentivePayout');
const {
  getMRInvoicedSalesSummary,
  calculateMRLeaderboard
} = require('../services/medicalRepService');

jest.mock('../models/MedicalRepresentative');
jest.mock('../models/Doctor');
jest.mock('../models/MrVisit');
jest.mock('../models/CommissionRule');
jest.mock('../models/MrIncentivePayout');
jest.mock('../services/medicalRepService', () => ({
  getMRInvoicedSalesSummary: jest.fn(),
  calculateMRLeaderboard: jest.fn()
}));

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439099', _id: '507f1f77bcf86cd799439099', name: 'Sales Director', role: 'admin', permissions: ['mr:view', 'commission:view', 'commission:manage', 'commission:approve'] };
    next();
  },
}));

const app = express();
app.use(express.json());
app.use('/api/mr-incentives', mrIncentivesRouter);

const MR_A = '507f1f77bcf86cd799439011';
const MR_B = '507f1f77bcf86cd799439022';

function queryWithLean(value) {
  return {
    select() { return this; },
    limit() { return this; },
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('MR invoice-backed achievement and incentive reporting', () => {
  beforeEach(() => jest.clearAllMocks());

  test('scorecard reports invoice-backed achievement and does not invent commission', async () => {
    MedicalRepresentative.findById.mockReturnValue(queryWithLean({
      _id: MR_A,
      name: 'Rohan Sharma',
      monthlyTarget: 100000
    }));
    Doctor.find.mockReturnValue(queryWithLean([{ _id: 'c1' }, { _id: 'c2' }]));
    MrVisit.find.mockReturnValue(queryWithLean([
      { _id: 'v1', doctorId: 'c1', sampleDetails: [{ qty: 1 }] },
      { _id: 'v2', doctorId: 'c2', sampleDetails: [] }
    ]));
    getMRInvoicedSalesSummary.mockResolvedValue(new Map([[MR_A, {
      grossInvoicedSales: 120000,
      creditNoteValue: 0,
      netInvoicedSales: 120000,
      invoiceCount: 1,
      creditNoteCount: 0
    }]]));

    const res = await request(app).get(`/api/mr-incentives/${MR_A}/scorecard?month=09&year=2026`);

    expect(res.status).toBe(200);
    expect(res.body.mrName).toBe('Rohan Sharma');
    expect(res.body.doctorCoveragePercent).toBe(100);
    expect(res.body.sampleVisitRatePercent).toBe(50);
    expect(res.body.actualAchievedSales).toBe(120000);
    expect(res.body.achievementPercent).toBe(120);
    expect(res.body.commissionPercent).toBeNull();
    expect(res.body.estimatedPayout).toBeNull();
    expect(res.body.commissionStatus).toBe('policy_not_configured');
  });

  test('achievement report does not invent a default target or commission rate', async () => {
    MedicalRepresentative.find.mockReturnValue(queryWithLean([
      { _id: MR_A, name: 'Amit Kumar', code: 'MR-001' },
      { _id: MR_B, name: 'Priya Singh', code: 'MR-002', monthlyTarget: 200000 }
    ]));
    getMRInvoicedSalesSummary.mockResolvedValue(new Map([
      [MR_A, { grossInvoicedSales: 50000, creditNoteValue: 0, netInvoicedSales: 50000, invoiceCount: 1, creditNoteCount: 0 }],
      [MR_B, { grossInvoicedSales: 100000, creditNoteValue: 10000, netInvoicedSales: 90000, invoiceCount: 2, creditNoteCount: 1 }]
    ]));

    const res = await request(app).get('/api/mr-incentives/calculate?month=09&year=2026');

    expect(res.status).toBe(200);
    expect(res.body.commissionPolicyConfigured).toBe(false);
    expect(res.body.results).toHaveLength(2);
    expect(res.body.results[0]).toMatchObject({
      targetAmount: null,
      actualAchievedAmount: 50000,
      achievementPercent: null,
      slabCommissionPercent: null,
      incentivePayoutAmount: null,
      commissionStatus: 'policy_not_configured'
    });
    expect(res.body.results[1]).toMatchObject({
      targetAmount: 200000,
      actualAchievedAmount: 90000,
      creditNoteValue: 10000,
      achievementPercent: 45,
      slabCommissionPercent: null,
      incentivePayoutAmount: null
    });
  });

  test('leaderboard uses invoice-backed net sales and manager-only aggregate reporting', async () => {
    calculateMRLeaderboard.mockResolvedValue({
      month: '09',
      year: 2026,
      leaderboard: [
        {
          mrId: MR_A, name: 'Amit Kumar', territory: 'Varanasi',
          totalOrderValue: 250000, orderEnquiryValue: 90000,
          totalVisits: 12, geofenceCompliancePct: 80,
          monthlyTarget: 200000, targetAchievementPct: 125, performanceScore: 90
        },
        {
          mrId: MR_B, name: 'Priya Singh', territory: 'Lucknow',
          totalOrderValue: 100000, orderEnquiryValue: 30000,
          totalVisits: 8, geofenceCompliancePct: 75,
          monthlyTarget: null, targetAchievementPct: null, performanceScore: 85
        }
      ]
    });

    const res = await request(app).get('/api/mr-incentives/leaderboard?month=09&year=2026');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({
      rank: 1,
      badge: 'Gold MR',
      mrName: 'Amit Kumar',
      totalSales: 250000,
      orderEnquiryValue: 90000,
      commissionStatus: 'policy_not_configured'
    });
    expect(res.body[1].badge).toBe('Silver MR');
  });

  test('creates commission policy as inactive pending approval', async () => {
    const created = { _id: '507f1f77bcf86cd799439055', approvalStatus: 'pending_approval', active: false };
    CommissionRule.create.mockResolvedValue(created);
    const res = await request(app).post('/api/mr-incentives/commission-policies').send({
      name: 'North Zone FY27', appliesTo: 'all', basis: 'net_sales',
      percent: 2.5, validFrom: '2027-04-01T00:00:00.000Z', validUntil: '2028-03-31T23:59:59.999Z'
    });
    expect(res.status).toBe(201);
    expect(CommissionRule.create).toHaveBeenCalledWith(expect.objectContaining({
      approvalStatus: 'pending_approval', active: false, percent: 2.5
    }));
  });

  test('accepts a per-representative proposal from the commission screen', async () => {
    CommissionRule.create.mockResolvedValue({ _id: '507f1f77bcf86cd799439066', approvalStatus: 'pending_approval' });
    const res = await request(app).post('/api/mr-incentives/commission-policies').send({
      name: 'Asha FY27', appliesTo: 'mr', personId: MR_A, basis: 'collections',
      percent: 3, validFrom: '2027-04-01', validUntil: null
    });
    expect(res.status).toBe(201);
    expect(CommissionRule.create).toHaveBeenCalledWith(expect.objectContaining({
      appliesTo: 'mr', personId: MR_A, basis: 'collections', validUntil: null
    }));
  });

  test('rejects a pending policy with the reason the reviewer typed', async () => {
    CommissionRule.findOneAndUpdate.mockResolvedValue({
      _id: '507f1f77bcf86cd799439066', approvalStatus: 'rejected', active: false,
      rejectionReason: 'Rate not agreed with finance'
    });
    const res = await request(app).post('/api/mr-incentives/commission-policies/507f1f77bcf86cd799439066/reject')
      .send({ reason: 'Rate not agreed with finance' });
    expect(res.status).toBe(200);
    expect(res.body.policy.approvalStatus).toBe('rejected');
    expect(CommissionRule.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ approvalStatus: 'pending_approval', createdByUserId: { $ne: '507f1f77bcf86cd799439099' } }),
      expect.objectContaining({ $set: expect.objectContaining({ approvalStatus: 'rejected', active: false, rejectionReason: 'Rate not agreed with finance' }) }),
      expect.anything()
    );
  });

  test('refuses a rejection reason too short to explain the decision', async () => {
    const res = await request(app).post('/api/mr-incentives/commission-policies/507f1f77bcf86cd799439066/reject')
      .send({ reason: 'no' });
    expect(res.status).toBe(400);
    expect(CommissionRule.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rejects self-approval of a commission policy', async () => {
    CommissionRule.findById.mockResolvedValue({
      _id: '507f1f77bcf86cd799439055', approvalStatus: 'pending_approval',
      createdByUserId: '507f1f77bcf86cd799439099', validFrom: new Date('2027-04-01')
    });
    const res = await request(app).post('/api/mr-incentives/commission-policies/507f1f77bcf86cd799439055/approve');
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/cannot approve their own/i);
    expect(CommissionRule.findOneAndUpdate).not.toHaveBeenCalled();
  });

  describe('payout list filters', () => {
    function payoutQuery(rows) {
      return {
        sort() { return this; },
        limit() { return this; },
        lean: jest.fn().mockResolvedValue(rows),
      };
    }

    test('passes a known status through and returns the rows', async () => {
      MrIncentivePayout.find.mockReturnValue(payoutQuery([{ _id: 'p1', status: 'paid' }]));
      const res = await request(app).get('/api/mr-incentives/payouts?status=paid');
      expect(res.status).toBe(200);
      expect(res.body.payouts).toHaveLength(1);
      expect(MrIncentivePayout.find).toHaveBeenCalledWith({ status: 'paid' });
    });

    test('answers 400, not 500, for a status that is not one of the four', async () => {
      const res = await request(app).get('/api/mr-incentives/payouts?status=settled');
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MR_INCENTIVE_PAYOUT_STATUS_INVALID');
      expect(MrIncentivePayout.find).not.toHaveBeenCalled();
    });

    test('answers 400 for a repeated query parameter instead of building an array filter', async () => {
      const res = await request(app).get('/api/mr-incentives/payouts?status=draft&status=paid');
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MR_INCENTIVE_PAYOUT_STATUS_INVALID');
      expect(MrIncentivePayout.find).not.toHaveBeenCalled();
    });
  });

});
