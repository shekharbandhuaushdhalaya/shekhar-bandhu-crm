const express = require('express');
const request = require('supertest');

// Mocks
jest.mock('../models/Complaint');
jest.mock('../models/Recall');
jest.mock('../models/DeviationCapa');
jest.mock('../models/Order');
jest.mock('../models/Product');
jest.mock('../models/InventoryEntry');
jest.mock('../models/StockLedger');
jest.mock('../models/MedicalRepresentative');
jest.mock('../models/Invoice');
jest.mock('../models/CreditNote');
jest.mock('../models/RolePermission');
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());
jest.mock('../middleware/validate', () => ({
  validate: () => (req, res, next) => next()
}));
jest.mock('../utils/documentCounter', () => ({
  generateAtomicDocumentNumber: jest.fn().mockResolvedValue('CMP-001')
}));

const Complaint = require('../models/Complaint');
const Recall = require('../models/Recall');
const DeviationCapa = require('../models/DeviationCapa');
const Order = require('../models/Order');
const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const RolePermission = require('../models/RolePermission');

RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });

// Routers
const complaintsRouter = require('../routes/operations/complaints');
const ordersRouter = require('../routes/sales/orders');
const mrRouter = require('../routes/crm/medicalReps');

describe('Connected Standalone Components Suite (Options 1 & 3)', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011', name: 'Test User', role: 'admin' };
      next();
    });

    app.use('/api/complaints', complaintsRouter);
    app.use('/api/orders', ordersRouter);
    app.use('/api/medical-reps', mrRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  // Option 1 Tests
  describe('Option 1: Customer Complaints ↔ Batch Production & Quality CAPA', () => {
    test('POST /api/complaints creates complaint and auto-triggers CAPA on 2+ complaints for same batch', async () => {
      const mockSave = jest.fn().mockResolvedValue(true);
      const mockComplaint = {
        _id: 'cmp_1',
        complaintNo: 'CMP-001',
        batchNo: 'B-2026-99',
        productName: 'Maha Bhringraj Taila',
        autoCapaTriggered: false,
        save: mockSave
      };
      Complaint.create.mockResolvedValue(mockComplaint);
      Complaint.countDocuments.mockResolvedValue(2); // 2nd complaint on same batch
      Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
      Complaint.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: 'cmp_1' }, { _id: 'cmp_0' }]) }) });
      Complaint.updateMany.mockResolvedValue({ modifiedCount: 2 });
      DeviationCapa.updateOne.mockResolvedValue({ modifiedCount: 1 });
      DeviationCapa.findOne.mockResolvedValue(null);
      DeviationCapa.create.mockResolvedValue({
        _id: 'capa_99',
        deviationNo: 'CAPA-CMP-123456',
        batchNo: 'B-2026-99',
        deviationType: 'customer_complaint_cluster'
      });

      const res = await request(app)
        .post('/api/complaints')
        .send({
          customerName: 'Gupta Medicals',
          batchNo: 'B-2026-99',
          productName: 'Maha Bhringraj Taila',
          description: 'Sedimentation observed in bottle'
        });

      expect(res.status).toBe(201);
      expect(DeviationCapa.create).toHaveBeenCalled();
      expect(mockComplaint.autoCapaTriggered).toBe(true);
      expect(mockSave).toHaveBeenCalled();
    });

    test('GET /api/complaints/batch-clusters returns batch complaint clusters', async () => {
      Complaint.aggregate.mockResolvedValue([
        {
          _id: 'B-2026-99',
          complaintCount: 2,
          productName: 'Maha Bhringraj Taila',
          autoCapaTriggered: true
        }
      ]);

      const res = await request(app).get('/api/complaints/batch-clusters');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]._id).toBe('B-2026-99');
      expect(res.body[0].complaintCount).toBe(2);
    });
  });

  // Option 3 Tests
  describe('Option 3: Field MR Order Booking ↔ Sales Targets & Commissions', () => {
    // POST /api/orders/public/create was intentionally retired (410 Gone) as
    // part of hardening public/customer-facing order creation: unauthenticated
    // order submission with commission calculation was a legitimate attack
    // surface (fake orders could credit a fabricated mrId with commission and
    // move a real SalesTarget). Public order submission must now go through
    // the authenticated customer portal, which creates a Sales Order instead.
    // See routes/public/orders.js and routes/sales/orders.js.
    test('POST /api/orders/public/create is retired and returns 410 Gone', async () => {
      const res = await request(app)
        .post('/api/orders/public/create')
        .send({
          name: 'City Pharmacy',
          email: 'city@pharmacy.com',
          phone: '9876543210',
          shippingAddress: 'Main Road Varanasi',
          mrId: '507f1f77bcf86cd799439035',
          mrName: 'Rajesh Kumar MR',
          items: [{ productId: 'prod_1', qty: 50 }]
        });

      expect(res.status).toBe(410);
      expect(res.body.code).toBe('LEGACY_ORDER_ENDPOINT_RETIRED');
      expect(Order.create).not.toHaveBeenCalled();
    });

    test('GET /api/medical-reps/:mrId/sales-performance separates approved orders from invoice-backed sales', async () => {
      const mrId = '507f1f77bcf86cd799439035';
      MedicalRepresentative.findById.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: mrId, name: 'Rajesh Kumar MR', monthlyTarget: 50000 })
      });
      Order.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { _id: 'ord_101', mrId, totalAmount: 10000, approvalRequired: false, approvalStatus: 'none', status: 'pending' }
        ])
      });
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { _id: '507f1f77bcf86cd799439045', mrId, amount: 10000 }
        ])
      });
      CreditNote.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([])
      });

      const res = await request(app).get('/api/medical-reps/' + mrId + '/sales-performance');
      expect(res.status).toBe(200);
      expect(res.body.mrId).toBe(mrId);
      expect(res.body.totalSalesBooked).toBe(10000);
      expect(res.body.approvedOrderValue).toBe(10000);
      expect(res.body.totalOrdersBooked).toBe(1);
      expect(res.body.totalCommissionEarned).toBeNull();
      expect(res.body.commissionStatus).toBe('policy_not_configured');
      expect(res.body.monthlyTarget.achievementPercentage).toBe(20);
    });
  });
});
