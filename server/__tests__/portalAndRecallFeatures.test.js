const express = require('express');
const request = require('supertest');

// Mocks
jest.mock('../models/MrVisit');
jest.mock('../models/Order');
jest.mock('../models/Dispatch');
jest.mock('../models/RetentionSample');
jest.mock('../models/Recall');
jest.mock('../models/Invoice');
jest.mock('../models/BatchProduction');
jest.mock('../models/InventoryEntry');
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(async callback => callback({})) }));
jest.mock('../utils/documentCounter', () => ({ generateAtomicDocumentNumber: jest.fn().mockResolvedValue('RCL/26-27/0001') }));
jest.mock('../models/SystemSettings');
jest.mock('../models/RolePermission');
jest.mock('../utils/whatsappService', () => ({
  safeEscapeRegex: value => String(value || ''),
  sendWhatsAppNotification: jest.fn().mockResolvedValue({ success: true, sid: 'SM-TEST' })
}));
// Order tracking now resolves dispatches through the authoritative Challan
// (posted, finalized) instead of a direct Order->Dispatch lookup; see
// routes/portal/portal.js. Mock Challan so Challan.find() doesn't hang
// against a real unconnected Mongoose model.
jest.mock('../models/Challan');
jest.mock('../models/Complaint');
jest.mock('../models/DeviationCapa');
jest.mock('../models/SalesReturn');
jest.mock('../middleware/authenticatePortalCustomer', () => ({
  authenticatePortalCustomer: (req, res, next) => {
    req.customer = req.customer || {
      _id: 'cust_999',
      name: 'Sharma Pharmacy',
      phone: '9876543210'
    };
    next();
  }
}));
jest.mock('../services/smsFallbackService', () => ({
  sendMultiChannelNotification: jest.fn().mockResolvedValue({ success: true, channel: 'whatsapp', simulated: false })
}));

const MrVisit = require('../models/MrVisit');
const Order = require('../models/Order');
const Dispatch = require('../models/Dispatch');
const RetentionSample = require('../models/RetentionSample');
const Recall = require('../models/Recall');
const Invoice = require('../models/Invoice');
const BatchProduction = require('../models/BatchProduction');
const InventoryEntry = require('../models/InventoryEntry');
const { withTransaction } = require('../utils/withTransaction');
const SystemSettings = require('../models/SystemSettings');
const Challan = require('../models/Challan');
const Complaint = require('../models/Complaint');
const DeviationCapa = require('../models/DeviationCapa');
const SalesReturn = require('../models/SalesReturn');
const RolePermission = require('../models/RolePermission');

RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });

// Routers
const mrRouter = require('../routes/crm/medicalReps');

function makeVisitQuery(visit) {
  return {
    select() { return this; },
    lean: jest.fn().mockResolvedValue({ mrId: visit.mrId }),
    then(resolve, reject) { return Promise.resolve(visit).then(resolve, reject); }
  };
}

const portalRouter = require('../routes/portal/portal');
const retentionRouter = require('../routes/manufacturing/retentionSamples');
const recallRouter = require('../routes/manufacturing/recalls');

describe('Features 3, 7, 8: Sample E-Sign, Customer Portal Tracking & Retention Recall Audit Suite', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());

    // Inject user middleware for admin/rep routes
    app.use((req, res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011', name: 'Test User', role: 'admin' };
      // Inject customer middleware for portal routes
      req.customer = {
        _id: 'cust_999',
        name: 'Sharma Pharmacy',
        phone: '9876543210'
      };
      next();
    });

    app.use('/api/medical-reps', mrRouter);
    app.use('/api/portal', portalRouter);
    app.use('/api/retention-samples', retentionRouter);
    app.use('/api/recalls', recallRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    withTransaction.mockImplementation(async callback => callback({}));
    SalesReturn.find = jest.fn(() => ({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }));
    Complaint.find = jest.fn(() => ({ select: jest.fn().mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) }));
    Complaint.updateMany = jest.fn(() => ({ session: jest.fn().mockResolvedValue({ modifiedCount: 0 }) }));
    DeviationCapa.updateMany = jest.fn(() => ({ session: jest.fn().mockResolvedValue({ modifiedCount: 0 }) }));
    Recall.findOneAndUpdate = jest.fn().mockImplementation(async (_filter, update) => ({ ...update.$set }));
    BatchProduction.updateOne = jest.fn().mockResolvedValue({ modifiedCount: 1, nModified: 1 });
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  // Feature 3 Tests
  describe('Feature 3: Digital Sample Handover E-Sign & WhatsApp Acknowledgment', () => {
    test('POST /api/medical-reps/visits/:visitId/send-sample-ack-whatsapp dispatches 1-tap link', async () => {
      MrVisit.findById.mockReturnValue(makeVisitQuery({
        _id: '507f1f77bcf86cd799439123',
        mrId: '507f1f77bcf86cd799439011',
        doctorName: 'R. K. Pandey',
        phone: '9876543210',
        sampleDetails: [{ name: 'Chyawanprash Special', qty: 2 }]
      }));

      const res = await request(app)
        .post('/api/medical-reps/visits/507f1f77bcf86cd799439123/send-sample-ack-whatsapp')
        .send({ doctorPhone: '9876543210' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.status).toBe('dispatched');
      expect(res.body.ackUrl).toContain('visitId=507f1f77bcf86cd799439123');
    });

    test('POST /api/medical-reps/visits/:visitId/acknowledge-samples updates digital sample confirmation', async () => {
      const mockSave = jest.fn().mockResolvedValue(true);
      const mockVisit = {
        _id: '507f1f77bcf86cd799439123',
        mrId: '507f1f77bcf86cd799439011',
        doctorName: 'R. K. Pandey',
        sampleAcknowledged: false,
        save: mockSave
      };
      MrVisit.findById.mockReturnValue(makeVisitQuery(mockVisit));

      const res = await request(app)
        .post('/api/medical-reps/visits/507f1f77bcf86cd799439123/acknowledge-samples')
        .send({ doctorSignature: 'data:image/png;base64,sampleSig' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockVisit.sampleAcknowledged).toBe(true);
      expect(mockVisit.doctorSignature).toBe('data:image/png;base64,sampleSig');
      expect(mockSave).toHaveBeenCalled();
    });
  });

  // Feature 7 Tests
  describe('Feature 7: Customer Portal Self-Service Order & Dispatch Tracking', () => {
    test('GET /api/portal/orders lists customer orders', async () => {
      Order.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          skip: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({
              lean: jest.fn().mockResolvedValue([
                { _id: 'ord_1', orderNo: 'ORD-1001', customerId: 'cust_999', totalAmount: 15000 }
              ])
            })
          })
        })
      });

      const res = await request(app).get('/api/portal/orders');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].orderNo).toBe('ORD-1001');
    });

    // Tracking was reworked to resolve dispatches through the authoritative,
    // posted Sale Challan linked to the order (see routes/portal/portal.js),
    // and the customer scope is now enforced inside the Order query itself
    // (Order.findOne({ _id, customerId })) rather than checked after the fetch.
    test('GET /api/portal/orders/:id/track returns tracking info if customer owns order', async () => {
      Order.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'ord_1',
          orderNo: 'ORD-1001',
          customerId: 'cust_999',
          status: 'dispatched',
          totalAmount: 15000
        })
      });

      Challan.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([{ _id: 'challan_1', challanNo: 'CH-0001' }])
          })
        })
      });

      Dispatch.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([{
              _id: 'disp_1',
              challanId: 'challan_1',
              transporter: 'VRL Logistics',
              vehicleNo: 'UP65-AT-1234',
              status: 'in_transit',
              dispatchDate: new Date('2026-09-01')
            }])
          })
        })
      });

      const res = await request(app).get('/api/portal/orders/ord_1/track');
      expect(res.status).toBe(200);
      expect(res.body.orderNo).toBe('ORD-1001');
      expect(Array.isArray(res.body.tracking)).toBe(true);
      expect(res.body.tracking[0].transporter).toBe('VRL Logistics');
      expect(res.body.tracking[0].vehicleNo).toBe('UP65-AT-1234');
    });

    // Because the customer scope is now part of the query, an order that
    // belongs to another customer simply doesn't match and returns 404 —
    // this avoids leaking whether the order ID exists at all (an improvement
    // over the previous fetch-then-403 pattern).
    test('GET /api/portal/orders/:id/track returns 404 if order belongs to another customer', async () => {
      Order.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null)
      });

      const res = await request(app).get('/api/portal/orders/ord_other/track');
      expect(res.status).toBe(404);
      expect(res.body.error).toContain('Order not found');
    });
  });

  // Feature 8 Tests
  describe('Feature 8: AYUSH Retention Sample Disposal & Recall Audit Log', () => {
    test('GET /api/retention-samples/due-for-disposal lists expired retention samples', async () => {
      RetentionSample.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { _id: 'ret_1', batchNo: 'B-2023-01', productName: 'Ashwagandha Churna', status: 'stored' }
          ])
        })
      });

      const res = await request(app).get('/api/retention-samples/due-for-disposal');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].batchNo).toBe('B-2023-01');
    });

    test('PATCH /api/retention-samples/:id/dispose records disposal method and witness', async () => {
      const sampleId = '507f1f77bcf86cd799439011';
      RetentionSample.findById.mockResolvedValue({
        _id: sampleId,
        batchNo: 'B-2023-01',
        status: 'stored',
        retentionUntil: new Date(Date.now() - 86400000)
      });
      RetentionSample.findOneAndUpdate.mockResolvedValue({
        _id: sampleId,
        status: 'disposed',
        disposalMethod: 'incineration',
        witnessedBy: 'Dr. S. K. Verma QC',
        disposalNotes: 'Destroyed under approved incineration procedure and logged'
      });

      const res = await request(app)
        .patch(`/api/retention-samples/${sampleId}/dispose`)
        .send({
          disposalMethod: 'Incineration',
          witnessedBy: 'Dr. S. K. Verma QC',
          disposalNotes: 'Destroyed under approved incineration procedure and logged'
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('disposed');
      expect(RetentionSample.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: sampleId, status: 'stored' }),
        expect.objectContaining({ $set: expect.objectContaining({
          disposalMethod: 'incineration',
          witnessedBy: 'Dr. S. K. Verma QC'
        }) }),
        { returnDocument: 'after', runValidators: true }
      );
    });

    test('GET /api/recalls pages the register instead of answering with every recall', async () => {
      const rows = [{ _id: 'recall_1', recallNo: 'REC-2026-001' }];
      const lean = jest.fn().mockResolvedValue(rows);
      const limit = jest.fn().mockReturnValue({ lean });
      const skip = jest.fn().mockReturnValue({ limit });
      const sort = jest.fn().mockReturnValue({ skip });
      Recall.find.mockReturnValue({ sort });
      Recall.countDocuments.mockResolvedValue(61);

      const response = await request(app).get('/api/recalls?page=2&limit=25');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ items: rows, total: 61, page: 2, limit: 25, totalPages: 3 });
      expect(sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
      expect(skip).toHaveBeenCalledWith(25);
      expect(response.headers['x-total-count']).toBe('61');
    });

    test('GET /api/recalls/:id/audit-report generates an internal traceability report without claiming statutory status', async () => {
      Recall.findById.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'recall_1',
          recallNo: 'REC-2026-001',
          batchNo: 'B-2026-88',
          productName: 'Maha Bhringraj Taila',
          severity: 'Class I',
          reason: 'Viscosity deviation',
          totalAffectedQty: 1000,
          recalledQty: 950,
          status: 'completed',
          affectedCustomers: [
            { customerName: 'Apex Distributors', qty: 500, notified: true },
            { customerName: 'City Retailers', qty: 500, notified: true }
          ]
        })
      });

      SystemSettings.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          firmName: 'SHEKHAR BANDHU AUSHADHALAYA',
          manufacturingLicenseNo: 'AYUSH-1983-UP'
        })
      });

      const res = await request(app).get('/api/recalls/recall_1/audit-report');
      expect(res.status).toBe(200);
      expect(res.body.title).toContain('Internal batch recall traceability and effectiveness report');
      expect(res.body.reportStatus).toBe('INTERNAL_RECORD_NOT_A_STATUTORY_SUBMISSION');
      expect(res.body.firmDetails.name).toBe('SHEKHAR BANDHU AUSHADHALAYA');
      expect(res.body.firmDetails.licenseNo).toBe('AYUSH-1983-UP');
      expect(res.body.firmDetails.gmpCertNo).toBeUndefined();
      expect(res.body.reconciliationMetrics.reconciliationPercentage).toBe(95);
      expect(res.body.reconciliationMetrics.unrecoveredQty).toBe(50);
      expect(res.body.reconciliationMetrics.reconciliationStatus).toBe('partially_recovered');
    });


    test('recall initiation traces finalized invoices only and aggregates duplicate batch lines per invoice', async () => {
      const invoiceA = {
        _id: 'invoice-a', invoiceNo: 'INV-A', customerId: 'customer-a', partyName: 'Customer A', date: new Date('2026-10-01'),
        items: [{ batchNo: 'BATCH-R1', qty: 4 }, { batchNo: 'BATCH-R1', qty: 6 }]
      };
      const invoiceB = {
        _id: 'invoice-b', invoiceNo: 'INV-B', customerId: 'customer-b', partyName: 'Customer B', date: new Date('2026-10-02'),
        items: [{ batchNo: 'BATCH-R1', qty: 3 }]
      };
      BatchProduction.findOne = jest.fn(() => ({ lean: jest.fn().mockResolvedValue({
        _id: 'batch-r1', batchNo: 'BATCH-R1', productId: 'product-r1', productName: 'Test Product',
        plannedYields: [], yields: []
      }) }));
      InventoryEntry.find = jest.fn(() => ({
        select: jest.fn().mockReturnValue({
          session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ qtyBoxes: 5 }, { qtyBoxes: 2 }]) })
        })
      }));
      InventoryEntry.updateMany = jest.fn(() => ({ session: jest.fn().mockResolvedValue({ modifiedCount: 2 }) }));
      Invoice.find = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([invoiceA, invoiceB]) }));
      Challan.find = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([]) }));
      Recall.create = jest.fn().mockImplementation(async ([payload]) => [{ _id: 'recall-created', ...payload }]);
      const response = await request(app).post('/api/recalls').send({
        batchNo: 'BATCH-R1', productName: 'Test Product', reason: 'Quality investigation identified a batch concern', severity: 'class_II'
      });
      expect(response.status).toBe(201);
      expect(BatchProduction.findOne).toHaveBeenCalledWith({ batchNo: { $eq: 'BATCH-R1' } });
      expect(InventoryEntry.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ productId: { $in: ['product-r1'] } }),
        { $set: { marketReleased: false, marketReleasedAt: null, marketReleasedBy: null } }
      );
      expect(withTransaction).toHaveBeenCalled();
      expect(response.body.stockHoldApplied).toBe(true);
      expect(response.body.heldStockEntryCount).toBe(2);
      expect(response.body.heldStockBoxes).toBe(7);
      expect(Invoice.find).toHaveBeenCalledWith({ type: 'sale', isFinalized: true, 'items.batchNo': 'BATCH-R1' });
      expect(response.body.totalAffectedQty).toBe(13);
      expect(response.body.affectedCustomers).toHaveLength(2);
      expect(response.body.affectedCustomers).toEqual(expect.arrayContaining([
        expect.objectContaining({ invoiceNo: 'INV-A', suppliedQty: 10 }),
        expect.objectContaining({ invoiceNo: 'INV-B', suppliedQty: 3 })
      ]));
    });


    test('recall distribution includes posted sale Challans and deduplicates linked finalized invoices', async () => {
      const invoice = { _id: 'invoice-linked', invoiceNo: 'INV-LINKED', customerId: 'customer-a', partyName: 'Customer A', date: new Date('2026-10-01'), items: [{ batchNo: 'BATCH-R2', qty: 4 }] };
      BatchProduction.findOne = jest.fn(() => ({ lean: jest.fn().mockResolvedValue({
        _id: 'batch-r2', batchNo: 'BATCH-R2', productId: 'product-r2', productName: 'Test Product', plannedYields: [], yields: []
      }) }));
      InventoryEntry.find = jest.fn(() => ({ select: jest.fn().mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) }));
      InventoryEntry.updateMany = jest.fn(() => ({ session: jest.fn().mockResolvedValue({ modifiedCount: 0 }) }));
      Invoice.find = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([invoice]) }));
      Challan.find = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([
        { _id: 'challan-linked', challanNo: 'CH-LINKED', invoiceId: 'invoice-linked', customerId: 'customer-a', partyName: 'Customer A', items: [{ batchNo: 'BATCH-R2', qty: 5 }] },
        { _id: 'challan-unbilled', challanNo: 'CH-UNBILLED', customerId: 'customer-b', partyName: 'Customer B', items: [{ batchNo: 'BATCH-R2', qty: 3 }] }
      ]) }));
      Recall.create = jest.fn().mockImplementation(async ([payload]) => [{ _id: 'recall-dispatch', ...payload }]);
      const response = await request(app).post('/api/recalls').send({
        batchNo: 'BATCH-R2', reason: 'Quality investigation identified a batch concern', severity: 'class_II'
      });
      expect(response.status).toBe(201);
      expect(response.body.affectedDispatches).toHaveLength(2);
      expect(response.body.totalAffectedQty).toBe(8);
      expect(response.body.affectedCustomers).toEqual([expect.objectContaining({ invoiceNo: 'INV-LINKED', suppliedQty: 5 })]);
      expect(response.body.affectedDispatches).toEqual(expect.arrayContaining([
        expect.objectContaining({ challanNo: 'CH-LINKED', invoiceNo: 'INV-LINKED', suppliedQty: 5 }),
        expect.objectContaining({ challanNo: 'CH-UNBILLED', suppliedQty: 3 })
      ]));
    });

    test('records evidence-backed partial recovery against invoice-only distributions', async () => {
      const recall = {
        _id: 'recall-invoice-recovery', updatedAt: new Date('2026-11-25T10:00:00Z'),
        affectedCustomers: [{ invoiceNo: 'INV-ONLY', invoiceId: 'invoice-only', suppliedQty: 10, recoveredQty: 0 }],
        affectedDispatches: []
      };
      Recall.findById.mockResolvedValue(recall);
      const response = await request(app).patch('/api/recalls/recall-invoice-recovery/record-invoice-recovery').send({
        invoiceNo: 'INV-ONLY', recoveredQty: 4,
        recoveryReference: 'CUSTOMER-RETURN-RECEIPT-001',
        recoveryNotes: 'Four units physically received and quarantined for QA inspection'
      });
      expect(response.status).toBe(200);
      expect(Recall.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: recall._id, updatedAt: recall.updatedAt }),
        { $set: expect.objectContaining({
          'affectedCustomers.$.recoveredQty': 4,
          'affectedCustomers.$.recoveryReference': 'CUSTOMER-RETURN-RECEIPT-001',
          recalledQty: 4
        }) },
        { returnDocument: 'after', runValidators: true }
      );
    });

    test('prevents invoice recovery from duplicating a Challan-backed Sales Return', async () => {
      Recall.findById.mockResolvedValue({
        _id: 'recall-linked-invoice', updatedAt: new Date(),
        affectedCustomers: [{ invoiceNo: 'INV-LINKED', invoiceId: 'invoice-1', suppliedQty: 5, recoveredQty: 0 }],
        affectedDispatches: [{ invoiceId: 'invoice-1', invoiceNo: 'INV-LINKED', challanNo: 'CH-LINKED', suppliedQty: 5, recoveredQty: 0 }]
      });
      const response = await request(app).patch('/api/recalls/recall-linked-invoice/record-invoice-recovery').send({
        invoiceNo: 'INV-LINKED', recoveredQty: 2, recoveryReference: 'receipt-1',
        recoveryNotes: 'Two units physically received and recorded'
      });
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('RECALL_USE_DISPATCH_RECOVERY');
      expect(Recall.findOneAndUpdate).not.toHaveBeenCalled();
    });

    test('records notification evidence for each affected posted dispatch', async () => {
      const recall = {
        _id: 'recall-dispatch-notify', updatedAt: new Date('2026-11-25T10:00:00Z'),
        affectedDispatches: [{ challanNo: 'CH-RECALL-1', notified: false }]
      };
      Recall.findById.mockResolvedValue(recall);
      const response = await request(app).patch('/api/recalls/recall-dispatch-notify/notify-dispatch').send({
        challanNo: 'CH-RECALL-1', notificationMethod: 'phone', notificationReference: 'call-log-001'
      });
      expect(response.status).toBe(200);
      expect(Recall.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: recall._id, updatedAt: recall.updatedAt,
          affectedDispatches: { $elemMatch: { challanNo: 'CH-RECALL-1', notified: { $ne: true } } } }),
        expect.objectContaining({ $set: expect.objectContaining({
          'affectedDispatches.0.notified': true,
          'affectedDispatches.0.notificationMethod': 'phone',
          'affectedDispatches.0.notificationReference': 'call-log-001'
        }) }),
        { returnDocument: 'after', runValidators: true }
      );
    });

    test('reconciles partial recovered quantities only from posted Sales Returns', async () => {
      const recall = {
        _id: 'recall-recovery', batchNo: 'BATCH-REC-1', updatedAt: new Date('2026-11-25T10:00:00Z'),
        affectedDispatches: [{ challanId: 'challan-1', challanNo: 'CH-1', customerName: 'Customer A', suppliedQty: 10, notified: true, recoveredQty: 0 }]
      };
      Recall.findById.mockResolvedValue(recall);
      SalesReturn.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { challanId: 'challan-1', items: [{ batchNo: 'BATCH-REC-1', qty: 3 }, { batchNo: 'OTHER-BATCH', qty: 4 }] },
            { challanId: 'challan-1', items: [{ batchNo: 'BATCH-REC-1', qty: 2 }] }
          ])
        })
      });
      const response = await request(app).patch('/api/recalls/recall-recovery/reconcile-recovery');
      expect(response.status).toBe(200);
      expect(SalesReturn.find).toHaveBeenCalledWith({
        challanId: { $in: ['challan-1'] }, status: 'posted', 'items.batchNo': 'BATCH-REC-1'
      });
      expect(Recall.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: recall._id, updatedAt: recall.updatedAt },
        { $set: { affectedDispatches: expect.arrayContaining([expect.objectContaining({ recoveredQty: 5 })]), recalledQty: 5 } },
        { returnDocument: 'after', runValidators: true }
      );
    });

    test('recall initiation links existing batch complaints and their CAPA records', async () => {
      BatchProduction.findOne = jest.fn(() => ({ lean: jest.fn().mockResolvedValue({
        _id: 'batch-r3', batchNo: 'BATCH-R3', productId: 'product-r3', productName: 'Test Product',
        plannedYields: [], yields: []
      }) }));
      InventoryEntry.find = jest.fn(() => ({ select: jest.fn().mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }) }));
      InventoryEntry.updateMany = jest.fn(() => ({ session: jest.fn().mockResolvedValue({ modifiedCount: 0 }) }));
      Invoice.find = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([]) }));
      Challan.find = jest.fn(() => ({ lean: jest.fn().mockResolvedValue([]) }));
      Complaint.find = jest.fn(() => ({
        select: jest.fn().mockReturnValue({
          session: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([
              { _id: 'complaint-1', capaId: 'capa-1' },
              { _id: 'complaint-2', capaId: 'capa-1' }
            ])
          })
        })
      }));
      Complaint.updateMany = jest.fn(() => ({ session: jest.fn().mockResolvedValue({ modifiedCount: 2 }) }));
      DeviationCapa.updateMany = jest.fn(() => ({ session: jest.fn().mockResolvedValue({ modifiedCount: 1 }) }));
      Recall.create = jest.fn().mockImplementation(async ([payload]) => [{ _id: 'recall-linked', ...payload }]);

      const response = await request(app).post('/api/recalls').send({
        batchNo: 'BATCH-R3', reason: 'Quality investigation identified a batch concern', severity: 'class_II'
      });

      expect(response.status).toBe(201);
      expect(Complaint.updateMany).toHaveBeenCalledWith(
        { batchNo: { $eq: 'BATCH-R3' } }, { $set: { recallId: 'recall-linked' } }
      );
      expect(DeviationCapa.updateMany).toHaveBeenCalledWith(
        { _id: { $in: ['capa-1'] } },
        { $set: { recallId: 'recall-linked' }, $addToSet: { complaintIds: { $each: ['complaint-1', 'complaint-2'] } } }
      );
    });

    test('rejects recall initiation for an unknown production batch before tracing invoices or changing stock', async () => {
      BatchProduction.findOne = jest.fn(() => ({ lean: jest.fn().mockResolvedValue(null) }));
      InventoryEntry.updateMany = jest.fn();
      Invoice.find = jest.fn();
      const response = await request(app).post('/api/recalls').send({
        batchNo: 'UNKNOWN-BATCH', reason: 'Quality investigation identified a batch concern', severity: 'class_II'
      });
      expect(response.status).toBe(404);
      expect(response.body.code).toBe('RECALL_BATCH_NOT_FOUND');
      expect(InventoryEntry.updateMany).not.toHaveBeenCalled();
      expect(Invoice.find).not.toHaveBeenCalled();
    });

    test('requires traceable notification evidence for an affected invoice', async () => {
      const recall = { _id: 'recall_notify', updatedAt: new Date('2026-11-25T10:00:00Z'), affectedCustomers: [{ invoiceNo: 'INV-1', notified: false }] };
      Recall.findById.mockResolvedValue(recall);
      const missing = await request(app).patch('/api/recalls/recall_notify/notify-customer').send({ invoiceNo: 'INV-1' });
      expect(missing.status).toBe(400);
      expect(Recall.findOneAndUpdate).not.toHaveBeenCalled();
      const recorded = await request(app).patch('/api/recalls/recall_notify/notify-customer').send({
        invoiceNo: 'INV-1', notificationMethod: 'email', notificationReference: 'mail-log-2026-001'
      });
      expect(recorded.status).toBe(200);
      expect(Recall.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: 'recall_notify', updatedAt: recall.updatedAt,
          affectedCustomers: { $elemMatch: { invoiceNo: 'INV-1', notified: { $ne: true } } } }),
        expect.objectContaining({ $set: expect.objectContaining({
          'affectedCustomers.$.notified': true,
          'affectedCustomers.$.notifiedByName': 'Test User',
          'affectedCustomers.$.notificationMethod': 'email',
          'affectedCustomers.$.notificationReference': 'mail-log-2026-001'
        }) }),
        { returnDocument: 'after', runValidators: true }
      );
    });

    test('blocks recall completion until notification and full recovery evidence are reconciled', async () => {
      const recall = {
        _id: 'recall_close', updatedAt: new Date('2026-11-25T10:00:00Z'), status: 'in_progress', totalAffectedQty: 100,
        recalledQty: 90, closureNotes: '',
        affectedCustomers: [{ invoiceNo: 'INV-1', notified: false, suppliedQty: 100, recoveredQty: 90 }],
        save: jest.fn()
      };
      Recall.findById.mockResolvedValue(recall);
      const incomplete = await request(app).patch('/api/recalls/recall_close/status').send({
        status: 'completed', recalledQty: 100, closureNotes: 'Closure reviewed and approved'
      });
      expect(incomplete.status).toBe(409);
      expect(incomplete.body.code).toBe('RECALL_EFFECTIVENESS_EVIDENCE_INCOMPLETE');
      expect(recall.save).not.toHaveBeenCalled();
    });

    test('prevents the recall initiator from independently closing a fully reconciled recall', async () => {
      const recall = {
        _id: 'recall_maker_checker', updatedAt: new Date('2026-11-25T10:00:00Z'),
        initiatedByUserId: '507f1f77bcf86cd799439011', status: 'in_progress',
        totalAffectedQty: 100, recalledQty: 100,
        closureNotes: 'All affected stock accounted for and reviewed',
        affectedCustomers: [{ invoiceNo: 'INV-1', notified: true, suppliedQty: 100, recoveredQty: 100 }]
      };
      Recall.findById.mockResolvedValue(recall);
      const response = await request(app).patch('/api/recalls/recall_maker_checker/status').send({
        status: 'completed', recalledQty: 100,
        closureNotes: 'All affected stock accounted for and reviewed'
      });
      expect(response.status).toBe(403);
      expect(response.body.code).toBe('RECALL_MAKER_CHECKER_REQUIRED');
      expect(Recall.findOneAndUpdate).not.toHaveBeenCalled();
    });

    test('returns a conflict when recall closure evidence changes concurrently', async () => {
      const recall = {
        _id: 'recall_stale_close', updatedAt: new Date('2026-11-25T10:00:00Z'),
        initiatedByUserId: '507f191e810c19729de860ea', status: 'in_progress',
        totalAffectedQty: 100, recalledQty: 100,
        closureNotes: 'All affected stock accounted for and reviewed',
        affectedCustomers: [{ invoiceNo: 'INV-1', notified: true, suppliedQty: 100, recoveredQty: 100 }]
      };
      Recall.findById.mockResolvedValue(recall);
      Recall.findOneAndUpdate.mockResolvedValue(null);
      const response = await request(app).patch('/api/recalls/recall_stale_close/status').send({
        status: 'completed', recalledQty: 100,
        closureNotes: 'All affected stock accounted for and reviewed'
      });
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('RECALL_UPDATE_CONFLICT');
    });

    test('allows an independent reviewer to complete a fully reconciled recall and records reviewer evidence', async () => {
      const recall = {
        _id: 'recall_valid_close', updatedAt: new Date('2026-11-25T10:00:00Z'),
        initiatedByUserId: '507f191e810c19729de860ea', status: 'in_progress',
        totalAffectedQty: 100, recalledQty: 100,
        affectedCustomers: [{ invoiceNo: 'INV-1', notified: true, suppliedQty: 100, recoveredQty: 100 }]
      };
      Recall.findById.mockResolvedValue(recall);
      const response = await request(app).patch('/api/recalls/recall_valid_close/status').send({
        status: 'completed', recalledQty: 100,
        closureNotes: 'All affected quantities reconciled and customer notifications evidenced'
      });
      expect(response.status).toBe(200);
      expect(Recall.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ _id: recall._id, updatedAt: recall.updatedAt, status: 'in_progress' }),
        expect.objectContaining({ $set: expect.objectContaining({
          status: 'completed',
          recalledQty: 100,
          statusUpdatedByUserId: '507f1f77bcf86cd799439011',
          statusUpdatedByName: 'Test User',
          statusUpdatedAt: expect.any(Date)
        }) }),
        { returnDocument: 'after', runValidators: true }
      );
    });

    test('returns a conflict when customer notification loses a concurrent update race', async () => {
      const recall = {
        _id: 'recall_notify_race', updatedAt: new Date('2026-11-25T10:00:00Z'),
        affectedCustomers: [{ invoiceNo: 'INV-1', notified: false }]
      };
      Recall.findById.mockResolvedValue(recall);
      Recall.findOneAndUpdate.mockResolvedValue(null);
      const response = await request(app).patch('/api/recalls/recall_notify_race/notify-customer').send({
        invoiceNo: 'INV-1', notificationMethod: 'email', notificationReference: 'mail-log-race-001'
      });
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('RECALL_UPDATE_CONFLICT');
      expect(Recall.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ updatedAt: recall.updatedAt,
          affectedCustomers: { $elemMatch: { invoiceNo: 'INV-1', notified: { $ne: true } } } }),
        expect.any(Object),
        { returnDocument: 'after', runValidators: true }
      );
    });

    test('rejects recalled quantities above the traced distributed quantity', async () => {
      const recall = {
        _id: 'recall_qty', updatedAt: new Date('2026-11-25T10:00:00Z'), status: 'in_progress', totalAffectedQty: 100,
        recalledQty: 0, affectedCustomers: [], save: jest.fn()
      };
      Recall.findById.mockResolvedValue(recall);
      const response = await request(app).patch('/api/recalls/recall_qty/status').send({ recalledQty: 101 });
      expect(response.status).toBe(400);
      expect(response.body.code).toBe('INVALID_RECALL_RECONCILIATION');
      expect(recall.save).not.toHaveBeenCalled();
    });

    test('does not invent firm identity, licence or GMP certificate values when configuration is absent', async () => {
      Recall.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue({
        _id: 'recall_2', recallNo: 'REC-2026-002', batchNo: 'B-2026-89',
        productName: 'Test formulation', severity: 'class_II', reason: 'Investigation',
        totalAffectedQty: 0, recalledQty: 0, status: 'initiated', affectedCustomers: []
      }) });
      SystemSettings.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({}) });
      const res = await request(app).get('/api/recalls/recall_2/audit-report');
      expect(res.status).toBe(200);
      expect(res.body.firmDetails).toEqual({});
      expect(res.body.reconciliationMetrics.reconciliationPercentage).toBeNull();
      expect(res.body.reconciliationMetrics.reconciliationStatus).toBe('no_distributed_quantity_identified');
    });
  });
});
