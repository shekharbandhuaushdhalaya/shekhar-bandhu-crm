const express = require('express');
const mongoose = require('mongoose');
const { escapeRegex } = require('../../utils/escapeRegex');
const PurchaseOrder = require('../../models/PurchaseOrder');
const PurchaseRequisition = require('../../models/PurchaseRequisition');
const SupplierQuotation = require('../../models/SupplierQuotation');
const GoodsReceivedNote = require('../../models/GoodsReceivedNote');
const SupplierReturn = require('../../models/SupplierReturn');
const Vendor = require('../../models/Vendor');
const VendorQualification = require('../../models/VendorQualification');
const findDuplicatePurchaseOrderItemKeys = require('../../utils/findDuplicatePurchaseOrderItemKeys');
const calculatePurchaseInvoiceExpectedAmount = require('../../utils/calculatePurchaseInvoiceExpectedAmount');
const hasMatchingPurchaseInvoiceQuantity = require('../../utils/hasMatchingPurchaseInvoiceQuantity');
const Invoice = require('../../models/Invoice');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const schemas = require('../../validation/schemas');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { withTransaction } = require('../../utils/withTransaction');
const idempotency = require('../../middleware/requiredIdempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const purchaseOrderApproval = require('../../services/purchaseOrderApproval');
const decisionService = require('../../services/decisionService');
const { safeMessage } = require('../../utils/httpErrors');

const numeric = z.union([z.number(), z.string()]);

// Shape-only schemas; decision values, quantities and reasons stay in the handlers.
const poSchemas = {
  grnVerify: z.object({
    decision: z.string().optional(),
    verificationNotes: z.string().optional(),
    rejectionReason: z.string().optional(),
  }).passthrough().default({}),
  supplierReturn: z.object({
    itemIndex: numeric.optional(),
    qty: numeric.optional(),
    reason: z.string().optional(),
    resolutionType: z.string().optional(),
    returnType: z.string().optional(),
    replacementBatchNo: z.string().optional(),
  }).passthrough().default({}),
  supplierReturnApprove: z.object({
    decision: z.string().optional(),
    reviewNotes: z.string().optional(),
    rejectionReason: z.string().optional(),
  }).passthrough().default({}),
  purchaseOrderApprove: z.object({
    comment: z.string().max(2000).optional(),
  }).passthrough().default({}),
  supplierReturnDispatch: z.object({ dispatchRef: z.string().optional() }).passthrough().default({}),
  supplierReturnResolve: z.object({
    supplierReference: z.string().optional(),
    supplierDebitNoteDate: z.union([z.string(), z.number()]).optional(),
    replacementBatchNo: z.string().optional(),
  }).passthrough().default({}),
  threeWayMatch: z.object({
    poId: z.string().optional(),
    purchaseInvoiceId: z.string().optional(),
  }).passthrough(),
};

const goodsReceived = require('./purchaseOrderGoodsReceived');
const supplierReturns = require('./purchaseOrderSupplierReturns');

const router = express.Router();

router.get('/', authorize('vendor:view'), async (req, res) => {
  try {
    const { search, status, vendorId } = req.query;
    const requestedLimit = req.query.limit === undefined ? 100 : Number(req.query.limit);
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100) {
      return res.status(400).json({ error: 'Purchase order result limit must be between 1 and 100' });
    }
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) {
      return res.status(400).json({ error: 'Search must be plain text of at most 100 characters' });
    }
    if (status !== undefined && (typeof status !== 'string' || !['all', 'draft', 'approved', 'partially_received', 'completed', 'cancelled'].includes(status))) {
      return res.status(400).json({ error: 'Invalid purchase order status filter' });
    }
    if (vendorId !== undefined && (typeof vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(vendorId))) {
      return res.status(400).json({ error: 'Invalid vendor identifier' });
    }
    const filter = {};
    if (search) {
      const pattern = escapeRegex(search);
      filter.$or = [{ poNo: { $regex: pattern, $options: 'i' } }, { vendorName: { $regex: pattern, $options: 'i' } }];
    }
    if (status && status !== 'all') filter.status = { $eq: status };
    if (vendorId) filter.vendorId = { $eq: vendorId };
    res.json(await PurchaseOrder.find(filter).sort({ orderDate: -1, createdAt: -1 }).limit(requestedLimit).lean());
  } catch (err) { sendInternalError(err, req, res); }
});

router.get('/vendor-activity/:vendorId', authorize('vendor:view'), async (req, res) => {
  try {
    const { vendorId } = req.params;
    if (typeof vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(vendorId)) {
      return res.status(400).json({ error: 'Invalid vendor identifier' });
    }
    const vendorFilter = { vendorId: { $eq: vendorId } };
    const [purchaseOrders, goodsReceipts, supplierReturns] = await Promise.all([
      PurchaseOrder.find(vendorFilter).select('_id poNo status orderDate totalAmount createdAt').sort({ orderDate: -1, createdAt: -1 }).limit(20).lean(),
      GoodsReceivedNote.find(vendorFilter).select('_id grnNo poNo status receivedDate items createdAt').sort({ receivedDate: -1, createdAt: -1 }).limit(20).lean(),
      SupplierReturn.find(vendorFilter).select('_id returnNo grnNo poNo itemName batchNo qty unit status createdAt dispatchedAt resolvedAt').sort({ createdAt: -1 }).limit(20).lean(),
    ]);
    const events = [
      ...purchaseOrders.map(row => ({
        id: String(row._id), type: 'Purchase order', date: row.orderDate || row.createdAt,
        reference: row.poNo || '', detail: row.status || 'Status unavailable',
        amount: Number.isFinite(Number(row.totalAmount)) ? Number(row.totalAmount) : null
      })),
      ...goodsReceipts.map(row => ({
        id: String(row._id), type: 'Goods receipt', date: row.receivedDate || row.createdAt,
        reference: row.grnNo || '', detail: `${row.status || 'Status unavailable'} · ${(row.items || []).length} line items`,
        amount: null, sourceRoute: row.grnNo ? `/grn?search=${encodeURIComponent(row.grnNo)}&status=all` : null
      })),
      ...supplierReturns.map(row => ({
        id: String(row._id), type: 'Supplier return', date: row.resolvedAt || row.dispatchedAt || row.createdAt,
        reference: row.returnNo || '', detail: `${row.status || 'Status unavailable'} · ${row.itemName || 'Item'} · Batch ${row.batchNo || 'unavailable'} · Qty ${Number(row.qty || 0)} ${row.unit || ''}`.trim(),
        amount: null, sourceRoute: row.grnNo ? `/grn?search=${encodeURIComponent(row.grnNo)}&status=all` : null
      }))
    ].filter(event => event.date && Number.isFinite(new Date(event.date).getTime()))
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 40);
    return res.json({ events, counts: { purchaseOrders: purchaseOrders.length, goodsReceipts: goodsReceipts.length, supplierReturns: supplierReturns.length } });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load supplier activity history' });
  }
});

router.post('/', authorize('vendor:create'), validate(schemas.purchaseOrderSchema), idempotency, async (req, res) => {
  try {
    const { vendorId, vendorName, items, notes, requisitionId } = req.body;
    if (typeof vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(vendorId) ||
        (requisitionId !== undefined && (typeof requisitionId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(requisitionId))) ||
        !Array.isArray(items) || items.some(item => !item || typeof item !== 'object' ||
          (item.rawMaterialId !== undefined && (typeof item.rawMaterialId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(item.rawMaterialId))) ||
          (item.productId !== undefined && (typeof item.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(item.productId))))) {
      return res.status(400).json({ error: 'Purchase order contains invalid vendor, requisition or item identifiers' });
    }
    if (requisitionId) {
      const po = await withTransaction(async session => {
        const requisition = await PurchaseRequisition.findById(new mongoose.Types.ObjectId(requisitionId)).session(session);
        if (!requisition) throw Object.assign(new Error('Purchase requisition not found'), { statusCode: 404 });
        if (requisition.status !== 'approved' || requisition.purchaseOrderId) {
          throw Object.assign(new Error('Only an approved, unconverted requisition can be converted to a purchase order'), { statusCode: 409, code: 'REQUISITION_NOT_CONVERTIBLE' });
        }
        if (!Array.isArray(requisition.items) || requisition.items.length !== items.length) {
          throw Object.assign(new Error('Purchase order must contain every approved requisition line exactly once'), { statusCode: 400 });
        }
        const seen = new Set();
        for (const item of items) {
          if ((!item.rawMaterialId && !item.productId) || (item.rawMaterialId && item.productId)) {
            throw Object.assign(new Error('Each PO line must reference exactly one raw material or finished product'), { statusCode: 400 });
          }
          const key = item.rawMaterialId ? 'raw:' + String(item.rawMaterialId) : 'product:' + String(item.productId);
          if (seen.has(key)) throw Object.assign(new Error('Duplicate purchase order line for the same requisition item'), { statusCode: 400 });
          seen.add(key);
          const requested = requisition.items.find(line =>
            item.rawMaterialId && line.rawMaterialId && String(line.rawMaterialId) === String(item.rawMaterialId) ||
            item.productId && line.productId && String(line.productId) === String(item.productId)
          );
          if (!requested || Math.abs(Number(item.qtyOrdered) - Number(requested.qtyRequested)) > 0.0001 ||
              String(item.unit || '').trim().toLowerCase() !== String(requested.unit || '').trim().toLowerCase()) {
            throw Object.assign(new Error('PO item quantity and unit must exactly match the approved requisition'), { statusCode: 409, code: 'REQUISITION_LINE_MISMATCH' });
          }
        }
        let selectedQuote = null;
        if (requisition.selectedQuotationId) {
          selectedQuote = await SupplierQuotation.findById(requisition.selectedQuotationId).session(session);
          if (!selectedQuote || selectedQuote.status !== 'selected' ||
              String(selectedQuote.requisitionId) !== String(requisition._id) ||
              String(selectedQuote.vendorId) !== String(vendorId) ||
              new Date(selectedQuote.validUntil) <= new Date()) {
            throw Object.assign(new Error('The selected supplier quotation is unavailable, expired or does not match the selected vendor'), { statusCode: 409, code: 'SELECTED_QUOTATION_INVALID' });
          }
          for (const item of items) {
            const quoteLine = selectedQuote.items.find(line =>
              item.rawMaterialId && line.rawMaterialId && String(line.rawMaterialId) === String(item.rawMaterialId) ||
              item.productId && line.productId && String(line.productId) === String(item.productId)
            );
            if (!quoteLine || Math.abs(Number(item.unitPrice) - Number(quoteLine.unitPrice)) > 0.0001 ||
                Math.abs(Number(item.gstRate || 0) - Number(quoteLine.gstRate || 0)) > 0.0001) {
              throw Object.assign(new Error('PO line pricing and GST must match the independently selected supplier quotation'), { statusCode: 409, code: 'SELECTED_QUOTATION_PRICE_MISMATCH' });
            }
          }
        } else if (String(req.body.procurementExceptionReason || '').trim().length < 20) {
          throw Object.assign(new Error('Select an independently reviewed supplier quotation or record a procurement exception of at least 20 characters'), { statusCode: 409, code: 'PROCUREMENT_QUOTATION_OR_EXCEPTION_REQUIRED' });
        }
        const vendor = await Vendor.findById(vendorId).session(session);
        if (!vendor) throw Object.assign(new Error('Vendor not found'), { statusCode: 404 });
        const resolvedVendorName = vendorName || vendor.company || vendor.name || 'Vendor';
        const poNo = await generateAtomicDocumentNumber('purchaseOrderNo', 'PO', 5, session);
        let subtotal = 0;
        let taxAmount = 0;
        const processedItems = items.map(item => {
          const lineBase = Number(item.qtyOrdered) * Number(item.unitPrice);
          const lineTax = lineBase * Number(item.gstRate || 0) / 100;
          subtotal += lineBase;
          taxAmount += lineTax;
          return { ...item, qtyReceived: 0 };
        });
        const [created] = await PurchaseOrder.create([{
          poNo, vendorId, vendorName: resolvedVendorName, sourceRequisitionId: requisition._id,
          sourceQuotationId: selectedQuote ? selectedQuote._id : null,
          procurementExceptionReason: String(req.body.procurementExceptionReason || '').trim(),
          orderDate: new Date(), items: processedItems,
          subtotal: Number(subtotal.toFixed(2)), taxAmount: Number(taxAmount.toFixed(2)),
          totalAmount: Number((subtotal + taxAmount).toFixed(2)), status: 'draft', notes,
          createdBy: req.user?.name || 'System', createdByUserId: req.user?.id || null
        }], { session });
        if (selectedQuote) {
          selectedQuote.status = 'converted';
          await selectedQuote.save({ session });
        }
        requisition.status = 'converted';
        requisition.purchaseOrderId = created._id;
        await requisition.save({ session });
        await purchaseOrderApproval.openDecision({
          purchaseOrder: created,
          user: { id: req.user?.id || req.user?._id, name: req.user?.name || 'System' },
          session,
        });
        return created;
      });
      req.io?.emit('po_updated', { type: 'created', id: po._id });
      req.io?.emit('purchase_requisition_updated', { type: 'converted', id: req.body.requisitionId });
      return res.status(201).json(po);
    }
    const procurementExceptionReason = String(req.body.procurementExceptionReason || '').trim();
    if (procurementExceptionReason.length < 20) {
      throw Object.assign(
        new Error('A direct purchase order requires a documented procurement exception of at least 20 characters'),
        { statusCode: 409, code: 'PROCUREMENT_EXCEPTION_REQUIRED' }
      );
    }
    const seenItemIdentities = new Set();
    for (const item of items) {
      if ((!item.rawMaterialId && !item.productId) || (item.rawMaterialId && item.productId)) {
        throw Object.assign(new Error(`PO item "${item.name}" must reference exactly one raw material or finished product`), { statusCode: 400 });
      }
      const identity = item.rawMaterialId ? 'raw:' + String(item.rawMaterialId) : 'product:' + String(item.productId);
      if (seenItemIdentities.has(identity)) {
        throw Object.assign(new Error('A purchase order cannot contain duplicate lines for the same raw material or finished product'), {
          statusCode: 400, code: 'DUPLICATE_PURCHASE_ORDER_ITEM'
        });
      }
      seenItemIdentities.add(identity);
    }
    const vend = await Vendor.findById(vendorId);
    if (!vend) return res.status(404).json({ error: 'Vendor not found' });
    const resolvedVendorName = vendorName || vend.company || vend.name || 'Vendor';
    const poNo = await generateAtomicDocumentNumber('purchaseOrderNo', 'PO', 5);

    let subtotal = 0;
    let taxAmount = 0;
    const processedItems = items.map(it => {
      if ((!it.rawMaterialId && !it.productId) || (it.rawMaterialId && it.productId)) {
        throw Object.assign(new Error(`PO item "${it.name}" must reference exactly one raw material or finished product`), { statusCode: 400 });
      }
      const lineBase = Number(it.qtyOrdered) * Number(it.unitPrice);
      const lineTax = (lineBase * Number(it.gstRate || 0)) / 100;
      subtotal += lineBase;
      taxAmount += lineTax;
      return { ...it, qtyReceived: 0 };
    });

    const po = await PurchaseOrder.create({
      poNo, vendorId, vendorName: resolvedVendorName, procurementExceptionReason, orderDate: new Date(), items: processedItems,
      subtotal: Number(subtotal.toFixed(2)), taxAmount: Number(taxAmount.toFixed(2)),
      totalAmount: Number((subtotal + taxAmount).toFixed(2)), status: 'draft', notes,
      createdBy: req.user?.name || 'System', createdByUserId: req.user?.id || null
    });
    await purchaseOrderApproval.openDecision({
      purchaseOrder: po,
      user: { id: req.user?.id || req.user?._id, name: req.user?.name || 'System' },
    });
    req.io?.emit('po_updated', { type: 'created', id: po._id });
    res.status(201).json(po);
  } catch (err) { res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the purchase order operation'), ...(err.code ? { code: err.code } : {}) }); }
});


// Qualification is a domain rule, not a question of authority: it runs before the engine is
// asked who may approve, and on both the engine path and the legacy one.
async function assertVendorQualified(po, session = null) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (const item of (po.items || []).filter(line => line.rawMaterialId)) {
    const query = VendorQualification.findOne({
      vendorId: po.vendorId, qualificationStatus: 'approved',
      verifiedByUserId: { $ne: null }, verifiedAt: { $ne: null },
      nextAuditDue: { $gte: today }, rawMaterialIds: item.rawMaterialId
    });
    if (session) query.session(session);
    const qualified = await query.lean();
    if (!qualified) throw Object.assign(
      new Error('Vendor has no current approved qualification for raw material ' + item.name),
      { statusCode: 409, code: 'VENDOR_MATERIAL_NOT_QUALIFIED', rawMaterialId: item.rawMaterialId }
    );
  }
}

router.patch('/:id/approve', authorize('vendor:edit'), idempotency, validate(poSchemas.purchaseOrderApprove), async (req, res) => {
  try {
    const approverId = req.user?.id || req.user?._id;
    if (!approverId) return res.status(403).json({ error: 'Authenticated approver identity is required' });
    const approverName = req.user?.name || req.user?.email || 'Approver';

    const existing = await PurchaseOrder.findById(req.params.id).lean();
    if (!existing) throw Object.assign(new Error('Purchase Order not found'), { statusCode: 404 });
    if (existing.status !== 'draft') throw Object.assign(new Error('Only draft purchase orders can be approved'), { statusCode: 409, code: 'PO_APPROVAL_CONFLICT' });
    if (existing.decisionId) {
      await assertVendorQualified(existing);
      const made = await decisionService.decide({
        decisionId: existing.decisionId,
        actor: { id: approverId, role: req.user?.role },
        outcome: 'approve',
        comment: String((req.body && req.body.comment) || ''),
      });
      if (made.status !== 'approved') {
        // A multi-step policy: this approval moved the order on but did not settle it.
        req.io?.emit('po_updated', { type: 'approval_step', id: existing._id });
        return res.json({ ...existing, decisionStatus: made.status, decisionStep: made.currentStep });
      }
      const mirrored = await purchaseOrderApproval.mirrorOutcome({ decision: made, actor: { id: approverId, name: approverName }, outcome: 'approve' });
      if (!mirrored) throw Object.assign(new Error('Purchase order changed while approval was being prepared; reload and review it again'), { statusCode: 409, code: 'PO_APPROVAL_CONFLICT' });
      req.io?.emit('po_updated', { type: 'approved', id: mirrored._id });
      return res.json(mirrored);
    }

    const approvedPo = await withTransaction(async session => {
      const po = await PurchaseOrder.findById(req.params.id).session(session);
      if (!po) throw Object.assign(new Error('Purchase Order not found'), { statusCode: 404 });
      if (po.status !== 'draft') throw Object.assign(new Error('Only draft purchase orders can be approved'), { statusCode: 409, code: 'PO_APPROVAL_CONFLICT' });
      if (po.createdByUserId && String(po.createdByUserId) === String(approverId)) {
        throw Object.assign(new Error('Purchase order creator cannot approve their own purchase order'), { statusCode: 403, code: 'PO_MAKER_CHECKER_REQUIRED' });
      }
      await assertVendorQualified(po, session);
      const filter = { _id: po._id, status: 'draft' };
      if (po.updatedAt) filter.updatedAt = po.updatedAt;
      const updated = await PurchaseOrder.findOneAndUpdate(filter, {
        $set: { status: 'approved', approvedByUserId: approverId, approvedBy: approverName, approvedAt: new Date() }
      }, { returnDocument: 'after', runValidators: true, session });
      if (!updated) throw Object.assign(
        new Error('Purchase order changed while approval was being prepared; reload and review it again'),
        { statusCode: 409, code: 'PO_APPROVAL_CONFLICT' }
      );
      return updated;
    });
    req.io?.emit('po_updated', { type: 'approved', id: approvedPo._id });
    res.json(approvedPo);
  } catch (err) {
    res.status(err.statusCode || err.status || 500).json({ error: safeMessage(err, 'Unable to complete the purchase order operation'), ...(err.code ? { code: err.code } : {}) });
  }
});

// Create a GRN and inward accepted goods atomically. Accepted receipts remain under_test
// until QC explicitly approves their InventoryEntry/RawMaterialEntry.
router.post('/:id/grn', authorize('vendor:edit'), validate(schemas.grnSchema), idempotency, goodsReceived.recordGoodsReceived);

// PATCH /api/purchase-orders/grn/:id/verify — independent GRN document/receipt review.
router.get('/grn', authorize('vendor:view'), goodsReceived.listGoodsReceived);

router.get('/grn/:id', authorize('vendor:view'), goodsReceived.readGoodsReceived);

router.patch('/grn/:id/verify', authorize('manufacturing:qcApprove'), idempotency, validate(poSchemas.grnVerify), goodsReceived.verifyGoodsReceived);

// Supplier returns track rejected quantities separately; rejected goods were never inwarded.
router.get('/grn/:id/supplier-returns', authorize('vendor:view'), goodsReceived.listSupplierReturnsForGrn);
router.post('/grn/:id/supplier-returns', authorize('vendor:edit'), idempotency, validate(poSchemas.supplierReturn), goodsReceived.requestSupplierReturn);
router.patch('/supplier-returns/:id/approve', authorize('vendor:approve'), idempotency, validate(poSchemas.supplierReturnApprove), supplierReturns.approveSupplierReturn);
router.patch('/supplier-returns/:id/dispatch', authorize('vendor:edit'), idempotency, validate(poSchemas.supplierReturnDispatch), supplierReturns.dispatchSupplierReturn);
router.patch('/supplier-returns/:id/resolve', authorize('vendor:edit'), idempotency, validate(poSchemas.supplierReturnResolve), supplierReturns.resolveSupplierReturn);
router.post('/3-way-match', authorize('vendor:view'), validate(poSchemas.threeWayMatch), async (req, res) => {
  try {
    const { poId, purchaseInvoiceId } = req.body;
    if (typeof poId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(poId) ||
        typeof purchaseInvoiceId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(purchaseInvoiceId)) {
      return res.status(400).json({ error: 'Valid poId and purchaseInvoiceId are required' });
    }
    const [po, grns, invoice] = await Promise.all([
      PurchaseOrder.findById(poId).lean(),
      GoodsReceivedNote.find({ poId: { $eq: poId }, status: { $eq: 'verified' } }).lean(),
      Invoice.findOne({ _id: { $eq: purchaseInvoiceId }, type: { $eq: 'purchase' } }).lean()
    ]);
    if (!po) return res.status(404).json({ error: 'Purchase Order not found' });
    if (!invoice) return res.status(404).json({ error: 'Purchase Invoice not found' });

    const sameId = (a, b) => Boolean(a && b && String(a) === String(b));
    const itemKey = item => item.rawMaterialId ? 'raw:' + String(item.rawMaterialId)
      : item.productId ? 'product:' + String(item.productId) : null;
    const duplicatePoItemKeys = findDuplicatePurchaseOrderItemKeys(po.items || []);
    const receivedByItem = new Map();
    for (const grn of grns) {
      for (const item of grn.items || []) {
        const key = itemKey(item);
        if (key) receivedByItem.set(key, (receivedByItem.get(key) || 0) + Number(item.qtyAccepted || 0));
      }
    }

    const invoiceByItem = new Map();
    const unlinkedInvoiceItems = [];
    for (const item of invoice.items || []) {
      const key = itemKey(item);
      if (!key) {
        unlinkedInvoiceItems.push(item.name || 'Unnamed invoice line');
        continue;
      }
      const qty = Number(item.qty || item.boxes || 0);
      const gross = qty * Number(item.rate || 0);
      const discount = Number(item.discountAmount || 0) || gross * Number(item.discountPercent || 0) / 100;
      const net = Math.max(0, gross - discount);
      const tax = net * Number(item.gstRate || 0) / 100;
      const prior = invoiceByItem.get(key) || { qty: 0, net: 0, tax: 0, items: [] };
      invoiceByItem.set(key, {
        qty: prior.qty + qty, net: prior.net + net, tax: prior.tax + tax,
        items: [...prior.items, item]
      });
    }

    const lineMatches = [];
    for (const poItem of po.items || []) {
      const key = itemKey(poItem);
      const received = key ? (receivedByItem.get(key) || 0) : 0;
      const invoiceLine = key ? (invoiceByItem.get(key) || { qty: 0, net: 0, tax: 0, items: [] }) : { qty: 0, net: 0, tax: 0, items: [] };
      const billed = invoiceLine.qty;
      const ordered = Number(poItem.qtyOrdered || 0);
      const unitCompatible = invoiceLine.items.every(item =>
        !item.unit || !poItem.unit || String(item.unit).trim().toLowerCase() === String(poItem.unit).trim().toLowerCase()
      );
      const receivedEnough = received >= ordered;
      const billedMatchesReceived = hasMatchingPurchaseInvoiceQuantity(billed, received);
      const expectedNet = received * Number(poItem.unitPrice || 0);
      const expectedTax = expectedNet * Number(poItem.gstRate || 0) / 100;
      const priceMatch = Math.abs(invoiceLine.net - expectedNet) <= 0.01;
      const taxMatch = Math.abs(invoiceLine.tax - expectedTax) <= 0.01;
      lineMatches.push({
        item: poItem.name,
        rawMaterialId: poItem.rawMaterialId || null,
        productId: poItem.productId || null,
        unit: poItem.unit || '',
        ordered,
        accepted: received,
        billed,
        expectedNet: Number(expectedNet.toFixed(2)),
        invoicedNet: Number(invoiceLine.net.toFixed(2)),
        expectedTax: Number(expectedTax.toFixed(2)),
        invoicedTax: Number(invoiceLine.tax.toFixed(2)),
        receivedEnough,
        billedMatchesReceived,
        unitCompatible,
        priceMatch,
        taxMatch,
        ambiguousPoItem: Boolean(key && duplicatePoItemKeys.has(key)),
        matched: Boolean(key) && !duplicatePoItemKeys.has(key) && billedMatchesReceived && unitCompatible && priceMatch && taxMatch
      });
    }

    const vendorMatches = invoice.vendorId
      ? sameId(invoice.vendorId, po.vendorId)
      : String(invoice.supplierName || '').trim().toLowerCase() === String(po.vendorName || '').trim().toLowerCase();
    const hasAmbiguousPoItems = duplicatePoItemKeys.size > 0;
    const qtyMatch = lineMatches.length > 0 && lineMatches.every(line => line.billedMatchesReceived && !line.ambiguousPoItem) && unlinkedInvoiceItems.length === 0;
    const priceAndTaxMatch = lineMatches.length > 0 && lineMatches.every(line => line.priceMatch && line.taxMatch && line.unitCompatible);
    const expectedInvoiceAmount = calculatePurchaseInvoiceExpectedAmount(lineMatches, {
      freightAmount: invoice.freightAmount,
      cartageAmount: invoice.cartageAmount,
      tcsAmount: invoice.tcsAmount
    });
    const invoiceAmountExcludingRoundOff = Number(invoice.amount || 0) - Number(invoice.roundOff || 0);
    const amountMatch = Math.abs(expectedInvoiceAmount - invoiceAmountExcludingRoundOff) <= 0.01;
    const matchStatus = qtyMatch && priceAndTaxMatch && amountMatch && vendorMatches ? 'MATCHED' : 'DISCREPANCY_FOUND';
    const reasons = [];
    if (!vendorMatches) reasons.push('Supplier on invoice does not match the purchase order');
    if (hasAmbiguousPoItems) reasons.push('Purchase order contains duplicate material/product lines; accepted GRN quantities cannot be attributed to individual PO lines');
    if (!qtyMatch) reasons.push('One or more PO lines do not reconcile to accepted GRN and billed invoice quantities');
    if (!priceAndTaxMatch) reasons.push('One or more invoice line prices, GST rates or units differ from the purchase order');
    if (!amountMatch) reasons.push('Purchase invoice amount differs from accepted GRN line value plus declared freight, cartage and TCS after round-off by more than ₹0.01');
    if (unlinkedInvoiceItems.length) reasons.push('Invoice contains lines without a raw-material or product reference');

    res.json({
      matchStatus,
      poNo: po.poNo,
      invoiceNo: invoice.invoiceNo,
      poAmount: po.totalAmount,
      invoiceAmount: invoice.amount,
      expectedInvoiceAmount: Number(expectedInvoiceAmount.toFixed(2)),
      vendorMatches,
      qtyMatch,
      amountMatch,
      lineMatches,
      unlinkedInvoiceItems,
      discrepancyReason: reasons.length ? reasons.join('; ') : null
    });
  } catch (err) { sendInternalError(err, req, res); }
});

// GET /api/purchase-orders/supplier-scorecards/:vendorId — evidence-based supplier performance metrics.
router.get('/supplier-scorecards/:vendorId', authorize('vendor:view'), async (req, res) => {
  try {
    const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    const to = req.query.to ? new Date(req.query.to) : new Date();
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
      return res.status(400).json({ error: 'Valid from/to date range is required' });
    }
    const vendor = await Vendor.findById(req.params.vendorId).lean();
    if (!vendor) return res.status(404).json({ error: 'Supplier not found' });
    const [purchaseOrders, goodsReceivedNotes, supplierReturns, qualifications] = await Promise.all([
      PurchaseOrder.find({ vendorId: vendor._id, orderDate: { $gte: from, $lte: to } }).lean(),
      GoodsReceivedNote.find({ vendorId: vendor._id, receivedDate: { $gte: from, $lte: to } }).lean(),
      SupplierReturn.find({ vendorId: vendor._id, createdAt: { $gte: from, $lte: to } }).lean(),
      VendorQualification.find({ vendorId: vendor._id }).lean()
    ]);
    const { buildSupplierScorecard } = require('../../services/supplierScorecardService');
    res.json({
      vendor: { _id: vendor._id, name: vendor.company || vendor.name || vendor.vendorName || 'Supplier' },
      scorecard: buildSupplierScorecard({ purchaseOrders, goodsReceivedNotes, supplierReturns, qualifications, from, to }),
      scoringPolicy: 'Raw evidence metrics only; no composite supplier rating is inferred from missing or incomplete records.'
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});


router.get('/:id', authorize('vendor:view'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid purchase order identifier' });
    }
    const purchaseOrder = await PurchaseOrder.findById(req.params.id).lean();
    if (!purchaseOrder) return res.status(404).json({ error: 'Purchase order not found' });
    return res.json(purchaseOrder);
  } catch (err) {
    return sendInternalError(err, req, res, { message: 'Failed to load purchase order' });
  }
});

module.exports = router;
