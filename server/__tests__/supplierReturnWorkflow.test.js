const express = require('express');
const request = require('supertest');

jest.mock('../models/PurchaseOrder');
jest.mock('../models/PurchaseRequisition');
jest.mock('../models/SupplierQuotation');
jest.mock('../models/GoodsReceivedNote');
jest.mock('../models/SupplierReturn');
jest.mock('../models/Vendor');
jest.mock('../models/VendorQualification');
jest.mock('../models/Warehouse');
jest.mock('../models/RawMaterial');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/Product');
jest.mock('../models/InventoryEntry');
jest.mock('../models/StockLedger');
jest.mock('../models/RawMaterialLedger');
jest.mock('../models/Recall');
jest.mock('../models/Invoice');
jest.mock('../models/RolePermission');
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(true) }));
jest.mock('../utils/documentCounter', () => ({ generateAtomicDocumentNumber: jest.fn().mockResolvedValue('SR-000001') }));
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(async work => work({})) }));
// The engine is exercised in supplierReturnDecisionMigration.test.js; these suites are
// about the route's own guards, and every other model here is mocked too.
jest.mock('../services/supplierReturnApproval', () => ({
  openDecision: jest.fn().mockResolvedValue(null),
  mirrorOutcome: jest.fn(),
  valueOf: jest.fn(() => 0),
  activePolicy: jest.fn().mockResolvedValue(null),
  SUBJECT_TYPE: 'supplier_return',
}));

const SupplierReturn = require('../models/SupplierReturn');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const RolePermission = require('../models/RolePermission');
const InventoryEntry = require('../models/InventoryEntry');
const Product = require('../models/Product');
const StockLedger = require('../models/StockLedger');
const Recall = require('../models/Recall');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const RawMaterialLedger = require('../models/RawMaterialLedger');
const router = require('../routes/procurement/purchaseOrders');

describe('Supplier return lifecycle', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: req.headers['x-user-id'] || 'reviewer-2', name: 'Workflow User', role: 'admin' };
      next();
    });
    app.use('/api/purchase-orders', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('requires an independent reviewer and evidence notes to approve', async () => {
    const record = { _id: 'return-1', status: 'pending_approval', requestedByUserId: 'maker-1', save: jest.fn().mockResolvedValue(true) };
    SupplierReturn.findById.mockResolvedValue(record);
    const response = await request(app).patch('/api/purchase-orders/supplier-returns/return-1/approve').set('x-user-id', 'maker-1').send({ decision: 'approved', reviewNotes: 'Reviewed' });
    expect(response.status).toBe(403);
    expect(record.save).not.toHaveBeenCalled();
  });

  test('records independent approval identity and review evidence with a conditional update', async () => {
    SupplierReturn.findById.mockResolvedValue({ _id: 'return-2', returnNo: 'SR-2', status: 'pending_approval', requestedByUserId: 'maker-1' });
    SupplierReturn.findOneAndUpdate.mockResolvedValue({
      _id: 'return-2', returnNo: 'SR-2', status: 'approved',
      reviewedByUserId: 'reviewer-2', reviewNotes: 'Quantity and evidence checked'
    });
    const response = await request(app).patch('/api/purchase-orders/supplier-returns/return-2/approve').set('x-user-id', 'reviewer-2').send({ decision: 'approved', reviewNotes: 'Quantity and evidence checked' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'approved', reviewedByUserId: 'reviewer-2', reviewNotes: 'Quantity and evidence checked' });
    expect(SupplierReturn.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'return-2', status: 'pending_approval', requestedByUserId: { $ne: 'reviewer-2' } },
      { $set: expect.objectContaining({ status: 'approved', reviewedByUserId: 'reviewer-2' }) },
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('returns conflict when another reviewer wins supplier-return approval', async () => {
    SupplierReturn.findById.mockResolvedValue({ _id: 'return-2', status: 'pending_approval', requestedByUserId: 'maker-1' });
    SupplierReturn.findOneAndUpdate.mockResolvedValue(null);
    const response = await request(app).patch('/api/purchase-orders/supplier-returns/return-2/approve').set('x-user-id', 'reviewer-2').send({ decision: 'approved', reviewNotes: 'Quantity and evidence checked' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('SUPPLIER_RETURN_REVIEW_CONFLICT');
  });

  test('requires dispatch evidence and only dispatches approved returns', async () => {
    const record = { _id: 'return-3', status: 'pending_approval', save: jest.fn() };
    SupplierReturn.findById.mockResolvedValue(record);
    const response = await request(app).patch('/api/purchase-orders/supplier-returns/return-3/dispatch').send({ dispatchRef: 'LR-123' });
    expect(response.status).toBe(409);
    expect(record.save).not.toHaveBeenCalled();
  });

  test('creates an accepted-stock return only against the exact verified GRN source lot', async () => {
    const expiryDate = new Date('2027-12-31T00:00:00.000Z');
    const grn = {
      _id: 'grn-accepted-1', grnNo: 'GRN-ACCEPTED-1', status: 'verified',
      poId: 'po-accepted-1', poNo: 'PO-ACCEPTED-1', vendorId: 'vendor-1', vendorName: 'Supplier',
      warehouseId: 'warehouse-1',
      items: [{ productId: 'product-1', name: 'Finished Product', qtyAccepted: 5, qtyRejected: 0,
        inventoryEntryId: 'entry-1', batchNo: 'BATCH-1', expiryDate }]
    };
    const source = { productId: 'product-1', warehouseId: 'warehouse-1', vendorId: 'vendor-1',
      batchNo: 'BATCH-1', qcStatus: 'approved', marketReleased: true, expiryDate, qtyBoxes: 5 };
    GoodsReceivedNote.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(grn) });
    SupplierReturn.find.mockReturnValue({ session: jest.fn().mockResolvedValue([]) });
    InventoryEntry.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(source) });
    Recall.findOne.mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    GoodsReceivedNote.findOneAndUpdate.mockResolvedValue({ _id: grn._id });
    SupplierReturn.create.mockResolvedValue([{
      _id: 'return-accepted-request-1', returnNo: 'SR-000001', returnType: 'accepted_stock',
      sourceInventoryEntryId: 'entry-1', sourceWarehouseId: 'warehouse-1', qty: 2
    }]);

    const response = await request(app)
      .post('/api/purchase-orders/grn/grn-accepted-1/supplier-returns')
      .send({ itemIndex: 0, qty: 2, returnType: 'accepted_stock', resolutionType: 'return_to_supplier',
        reason: 'Defect found after release; supplier agreed to take back.' });

    expect(response.status).toBe(201);
    expect(SupplierReturn.create).toHaveBeenCalledWith([expect.objectContaining({
      returnType: 'accepted_stock', sourceInventoryEntryId: 'entry-1',
      sourceWarehouseId: 'warehouse-1', qty: 2, batchNo: 'BATCH-1'
    })], { session: {} });
    expect(GoodsReceivedNote.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: grn._id, status: 'verified' }, { $inc: { returnReservationVersion: 1 } },
      { returnDocument: 'after', session: {} }
    );
  });

  test('dispatches accepted finished goods back to the supplier with atomic stock and ledger updates', async () => {
    const expiryDate = new Date('2027-12-31T00:00:00.000Z');
    const record = {
      _id: 'return-accepted-1', returnNo: 'SR-ACCEPTED-1', status: 'approved',
      returnType: 'accepted_stock', resolutionType: 'return_to_supplier', qty: 2,
      sourceInventoryEntryId: 'entry-accepted-1', sourceWarehouseId: 'warehouse-1', vendorId: 'vendor-1', productId: 'product-accepted-1', batchNo: 'BATCH-ACCEPTED-1',
      reason: 'Supplier quality issue discovered after QC release'
    };
    const source = {
      productId: record.productId, warehouseId: 'warehouse-1', warehouseName: 'Main Warehouse',
      batchNo: record.batchNo, qcStatus: 'approved', marketReleased: true, expiryDate,
      qtyBoxes: 8, packing: 0, vendorId: 'vendor-1', vendorName: 'Supplier',
      save: jest.fn().mockResolvedValue(true)
    };
    const product = { _id: record.productId, stockLevel: 8, save: jest.fn().mockResolvedValue(true) };
    SupplierReturn.findById.mockResolvedValueOnce(record).mockReturnValueOnce({ session: jest.fn().mockResolvedValue(record) });
    InventoryEntry.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(source) });
    Product.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(product) });
    Recall.findOne.mockReturnValue({ session: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    SupplierReturn.findOneAndUpdate.mockResolvedValue({ ...record, status: 'dispatched', dispatchRef: 'LR-SR-1' });

    const response = await request(app)
      .patch('/api/purchase-orders/supplier-returns/return-accepted-1/dispatch')
      .send({ dispatchRef: 'LR-SR-1' });

    expect(response.status).toBe(200);
    expect(source.qtyBoxes).toBe(6);
    expect(source.save).toHaveBeenCalledWith({ session: {} });
    expect(product.stockLevel).toBe(6);
    expect(product.save).toHaveBeenCalledWith({ session: {} });
    expect(StockLedger.create).toHaveBeenCalledWith([expect.objectContaining({
      type: 'OUT', qtyBoxes: -2, balanceBoxes: 6, reference: 'SR-ACCEPTED-1',
      batchNo: 'BATCH-ACCEPTED-1', movementKey: 'supplier-return:return-accepted-1'
    })], { session: {} });
    expect(SupplierReturn.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'return-accepted-1', status: 'approved' },
      { $set: expect.objectContaining({ status: 'dispatched', dispatchRef: 'LR-SR-1' }) },
      { returnDocument: 'after', runValidators: true, session: {} }
    );
  });

  test('dispatches accepted raw materials while preserving production reservations', async () => {
    const expiryDate = new Date('2027-12-31T00:00:00.000Z');
    const record = {
      _id: 'return-accepted-raw-1', returnNo: 'SR-RAW-1', status: 'approved',
      returnType: 'accepted_stock', resolutionType: 'return_to_supplier', qty: 2,
      sourceRawMaterialEntryId: 'raw-entry-1', rawMaterialId: 'raw-material-1',
      sourceWarehouseId: 'warehouse-raw-1', vendorId: 'vendor-raw-1', batchNo: 'RAW-BATCH-1',
      reason: 'Supplier quality issue after independent approval'
    };
    const source = {
      rawMaterialId: record.rawMaterialId, warehouseId: record.sourceWarehouseId, warehouseName: 'Raw Warehouse',
      vendorId: record.vendorId, batchNo: record.batchNo, qcStatus: 'approved', expiryDate,
      qty: 10, reservedQty: 3, returnedQty: 0, save: jest.fn().mockResolvedValue(true)
    };
    SupplierReturn.findById.mockResolvedValueOnce(record).mockReturnValueOnce({ session: jest.fn().mockResolvedValue(record) });
    RawMaterialEntry.findById.mockReturnValue({ session: jest.fn().mockResolvedValue(source) });
    SupplierReturn.findOneAndUpdate.mockResolvedValue({ ...record, status: 'dispatched', dispatchRef: 'RAW-LR-1' });

    const response = await request(app)
      .patch('/api/purchase-orders/supplier-returns/return-accepted-raw-1/dispatch')
      .send({ dispatchRef: 'RAW-LR-1' });

    expect(response.status).toBe(200);
    expect(source.qty).toBe(8);
    expect(source.reservedQty).toBe(3);
    expect(source.returnedQty).toBe(2);
    expect(source.save).toHaveBeenCalledWith({ session: {} });
    expect(RawMaterialLedger.create).toHaveBeenCalledWith([expect.objectContaining({
      type: 'OUT', qty: -2, balance: 8, reference: 'SR-RAW-1',
      batchNo: 'RAW-BATCH-1', movementKey: 'supplier-return:return-accepted-raw-1'
    })], { session: {} });
  });

  test('closes a debit-note-only request with supplier evidence without inventing a physical dispatch', async () => {
    SupplierReturn.findById.mockResolvedValue({
      _id: 'return-debit-1', returnNo: 'SR-DEBIT-1', status: 'approved',
      resolutionType: 'debit_note_requested', qty: 2
    });
    SupplierReturn.findOneAndUpdate.mockResolvedValue({
      _id: 'return-debit-1', status: 'closed', supplierDebitNoteRef: 'DN-2026-01',
      supplierDebitNoteDate: new Date('2026-11-26')
    });
    const response = await request(app)
      .patch('/api/purchase-orders/supplier-returns/return-debit-1/resolve')
      .set('x-user-id', 'stores-1')
      .send({ supplierReference: 'DN-2026-01', supplierDebitNoteDate: '2026-11-26' });
    expect(response.status).toBe(200);
    expect(SupplierReturn.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'return-debit-1', status: 'approved' },
      { $set: expect.objectContaining({ status: 'closed', supplierDebitNoteRef: 'DN-2026-01' }) },
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('does not require or record physical dispatch for debit-note-only requests', async () => {
    SupplierReturn.findById.mockResolvedValue({
      _id: 'return-debit-2', status: 'approved', resolutionType: 'debit_note_requested'
    });
    const response = await request(app)
      .patch('/api/purchase-orders/supplier-returns/return-debit-2/dispatch')
      .send({ dispatchRef: 'LR-UNNECESSARY' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('SUPPLIER_DEBIT_NOTE_DISPATCH_NOT_REQUIRED');
    expect(SupplierReturn.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('requires replacement batch evidence before closing a replacement request', async () => {
    const record = { _id: 'return-4', status: 'dispatched', resolutionType: 'replacement_requested', save: jest.fn() };
    SupplierReturn.findById.mockResolvedValue(record);
    const response = await request(app).patch('/api/purchase-orders/supplier-returns/return-4/resolve').send({ supplierReference: 'SUP-ACK-4' });
    expect(response.status).toBe(400);
    expect(record.save).not.toHaveBeenCalled();
  });

  test('closes a replacement request through a conditional update with supplier evidence', async () => {
    SupplierReturn.findById.mockResolvedValue({
      _id: 'return-5', returnNo: 'SR-5', status: 'dispatched', resolutionType: 'replacement_requested',
      grnId: 'original-grn-5', poId: 'po-5', vendorId: 'vendor-5', rawMaterialId: 'raw-5', qty: 2
    });
    GoodsReceivedNote.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({
      _id: 'replacement-grn-5', grnNo: 'GRN-REPL-5', status: 'verified',
      verifiedAt: new Date(), items: [{ rawMaterialId: 'raw-5', batchNo: 'REPL-BATCH-5', qtyAccepted: 2 }]
    }) });
    GoodsReceivedNote.findOneAndUpdate.mockResolvedValue({ _id: 'replacement-grn-5', status: 'verified' });
    SupplierReturn.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
    SupplierReturn.findOneAndUpdate.mockResolvedValue({
      _id: 'return-5', returnNo: 'SR-5', status: 'closed', supplierReference: 'SUP-ACK-5',
      replacementBatchNo: 'REPL-BATCH-5', replacementGrnId: 'replacement-grn-5',
      replacementGrnNo: 'GRN-REPL-5', resolvedByUserId: 'stores-1'
    });
    const response = await request(app).patch('/api/purchase-orders/supplier-returns/return-5/resolve').set('x-user-id', 'stores-1').send({ supplierReference: 'SUP-ACK-5', replacementBatchNo: 'REPL-BATCH-5' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'closed', supplierReference: 'SUP-ACK-5', replacementBatchNo: 'REPL-BATCH-5', replacementGrnNo: 'GRN-REPL-5', resolvedByUserId: 'stores-1' });
    expect(GoodsReceivedNote.findOne).toHaveBeenCalledWith(expect.objectContaining({ _id: { $ne: 'original-grn-5' }, poId: 'po-5', vendorId: 'vendor-5', status: 'verified' }));
    expect(GoodsReceivedNote.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'replacement-grn-5', status: 'verified' },
      { $inc: { replacementReservationVersion: 1 } },
      { returnDocument: 'after', session: {} }
    );
    expect(SupplierReturn.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'return-5', status: 'dispatched' },
      { $set: expect.objectContaining({ status: 'closed', supplierReference: 'SUP-ACK-5', replacementBatchNo: 'REPL-BATCH-5' }) },
      { returnDocument: 'after', runValidators: true, session: {} }
    );
  });
});
