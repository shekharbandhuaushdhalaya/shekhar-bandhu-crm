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
const Warehouse = require('../../models/Warehouse');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../models/RawMaterialLedger');
const assertSupplierBatchCompatibility = require('../../utils/assertSupplierBatchCompatibility');
const resolvePurchaseOrderItem = require('../../utils/resolvePurchaseOrderItem');
const { hasBalancedGrnQuantities } = require('../../utils/grnQuantityBalance');
const findDuplicatePurchaseOrderItemKeys = require('../../utils/findDuplicatePurchaseOrderItemKeys');
const calculatePurchaseInvoiceExpectedAmount = require('../../utils/calculatePurchaseInvoiceExpectedAmount');
const hasMatchingPurchaseInvoiceQuantity = require('../../utils/hasMatchingPurchaseInvoiceQuantity');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const StockLedger = require('../../models/StockLedger');
const Recall = require('../../models/Recall');
const Invoice = require('../../models/Invoice');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { withTransaction } = require('../../utils/withTransaction');
const idempotency = require('../../middleware/requiredIdempotency');
const { logAction } = require('../../utils/auditLogger');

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
  } catch (err) { res.status(500).json({ error: err.message }); }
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
    return res.status(500).json({ error: 'Unable to load supplier activity history' });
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
    req.io?.emit('po_updated', { type: 'created', id: po._id });
    res.status(201).json(po);
  } catch (err) { res.status(err.statusCode || 400).json({ error: err.message, ...(err.code ? { code: err.code } : {}) }); }
});


router.patch('/:id/approve', authorize('vendor:edit'), idempotency, async (req, res) => {
  try {
    const approverId = req.user?.id || req.user?._id;
    if (!approverId) return res.status(403).json({ error: 'Authenticated approver identity is required' });
    const approverName = req.user?.name || req.user?.email || 'Approver';
    const approvedPo = await withTransaction(async session => {
      const po = await PurchaseOrder.findById(req.params.id).session(session);
      if (!po) throw Object.assign(new Error('Purchase Order not found'), { statusCode: 404 });
      if (po.status !== 'draft') throw Object.assign(new Error('Only draft purchase orders can be approved'), { statusCode: 409, code: 'PO_APPROVAL_CONFLICT' });
      if (po.createdByUserId && String(po.createdByUserId) === String(approverId)) {
        throw Object.assign(new Error('Purchase order creator cannot approve their own purchase order'), { statusCode: 403, code: 'PO_MAKER_CHECKER_REQUIRED' });
      }
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      for (const item of (po.items || []).filter(line => line.rawMaterialId)) {
        const qualified = await VendorQualification.findOne({
          vendorId: po.vendorId, qualificationStatus: 'approved',
          verifiedByUserId: { $ne: null }, verifiedAt: { $ne: null },
          nextAuditDue: { $gte: today }, rawMaterialIds: item.rawMaterialId
        }).session(session).lean();
        if (!qualified) throw Object.assign(
          new Error('Vendor has no current approved qualification for raw material ' + item.name),
          { statusCode: 409, code: 'VENDOR_MATERIAL_NOT_QUALIFIED', rawMaterialId: item.rawMaterialId }
        );
      }
      const filter = { _id: po._id, status: 'draft' };
      if (po.updatedAt) filter.updatedAt = po.updatedAt;
      const updated = await PurchaseOrder.findOneAndUpdate(filter, {
        $set: { status: 'approved', approvedByUserId: approverId, approvedBy: approverName, approvedAt: new Date() }
      }, { new: true, runValidators: true, session });
      if (!updated) throw Object.assign(
        new Error('Purchase order changed while approval was being prepared; reload and review it again'),
        { statusCode: 409, code: 'PO_APPROVAL_CONFLICT' }
      );
      return updated;
    });
    req.io?.emit('po_updated', { type: 'approved', id: approvedPo._id });
    res.json(approvedPo);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  }
});

// Create a GRN and inward accepted goods atomically. Accepted receipts remain under_test
// until QC explicitly approves their InventoryEntry/RawMaterialEntry.
router.post('/:id/grn', authorize('vendor:edit'), validate(schemas.grnSchema), idempotency, async (req, res) => {
  try {
    if (!(req.user?.id || req.user?._id) || !(req.user?.name || req.user?.email)) {
      return res.status(403).json({ error: 'Authenticated goods-receiver identity is required to record a GRN' });
    }
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id) ||
        typeof req.body?.warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.warehouseId) ||
        !Array.isArray(req.body?.items) || req.body.items.some(item => !item || typeof item !== 'object' ||
          (item.rawMaterialId !== undefined && (typeof item.rawMaterialId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(item.rawMaterialId))) ||
          (item.productId !== undefined && (typeof item.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(item.productId))) ||
          typeof item.batchNo !== 'string' || item.batchNo.length > 100)) {
      return res.status(400).json({ error: 'GRN contains invalid purchase order, warehouse, material or product identifiers' });
    }
    const result = await withTransaction(async session => {
      const po = await PurchaseOrder.findById(req.params.id).session(session);
      if (!po) throw Object.assign(new Error('Purchase Order not found'), { statusCode: 404 });
      if (!['approved', 'partially_received'].includes(po.status)) {
        throw Object.assign(new Error('Goods can only be received against an approved purchase order'), { statusCode: 409 });
      }

      const wh = await Warehouse.findById(new mongoose.Types.ObjectId(req.body.warehouseId)).session(session);
      if (!wh) throw Object.assign(new Error('Warehouse not found'), { statusCode: 404 });
      const grnNo = await generateAtomicDocumentNumber('goodsReceivedNoteNo', 'GRN', 5, session);
      const grnItems = [];

      for (let idx = 0; idx < req.body.items.length; idx += 1) {
        const item = req.body.items[idx];
        const received = Number(item.qtyReceived || 0);
        const accepted = Number(item.qtyAccepted || 0);
        const rejected = Number(item.qtyRejected || 0);
        if (!hasBalancedGrnQuantities(received, accepted, rejected)) {
          throw Object.assign(new Error(`${item.name}: accepted + rejected quantity must equal received quantity (within 0.0001 units)`), { statusCode: 400 });
        }
        if ((!item.rawMaterialId && !item.productId) || (item.rawMaterialId && item.productId)) {
          throw Object.assign(new Error(`${item.name}: exactly one rawMaterialId or productId is required`), { statusCode: 400 });
        }

        let poItem;
        try {
          poItem = resolvePurchaseOrderItem(po.items, item);
        } catch (error) {
          error.message = `${item.name}: ${error.message} (purchase order ${po.poNo})`;
          throw error;
        }
        const outstanding = Math.max(0, Number(poItem.qtyOrdered || 0) - Number(poItem.qtyReceived || 0));
        if (accepted > outstanding) {
          throw Object.assign(new Error(`${item.name}: accepted quantity ${accepted} exceeds outstanding PO quantity ${outstanding}`), { statusCode: 409 });
        }

        const mfgDate = item.mfgDate ? new Date(item.mfgDate) : null;
        const expiryDate = item.expiryDate ? new Date(item.expiryDate) : null;
        grnItems.push({ ...item, batchNo: String(item.batchNo).trim(), supplierCoaRef: String(item.supplierCoaRef || '').trim(), supplierCoaNo: String(item.supplierCoaNo || '').trim(), supplierCoaDate: item.supplierCoaDate ? new Date(item.supplierCoaDate) : null, supplierCoaLabName: String(item.supplierCoaLabName || '').trim(), supplierCoaBatchNo: String(item.supplierCoaBatchNo || '').trim(), supplierCoaDocumentRef: String(item.supplierCoaDocumentRef || '').trim(), supplierCoaReviewStatus: 'not_reviewed', mfgDate, expiryDate });
        poItem.qtyReceived = Number(poItem.qtyReceived || 0) + accepted;

        if (accepted <= 0) continue;
        if (item.rawMaterialId) {
          const material = await RawMaterial.findById(new mongoose.Types.ObjectId(item.rawMaterialId)).session(session);
          if (!material) throw Object.assign(new Error(`${item.name}: raw material not found`), { statusCode: 404 });
          const existing = await RawMaterialEntry.findOne({
            rawMaterialId: { $eq: new mongoose.Types.ObjectId(item.rawMaterialId) },
            warehouseId: { $eq: wh._id },
            batchNo: { $eq: item.batchNo }
          }).session(session);
          if (existing && existing.qcStatus !== 'under_test') {
            throw Object.assign(new Error(`${item.name}: batch ${item.batchNo} already has QC status ${existing.qcStatus}; receive it under a distinct batch/lot before new QC`), { statusCode: 409 });
          }
          assertSupplierBatchCompatibility(existing, po.vendorId);
          if (existing) {
            existing.initialQty = Number(existing.initialQty || 0) + accepted;
            existing.qty = Number(existing.qty || 0) + accepted;
            existing.purchaseRate = Number(poItem.unitPrice || 0);
            existing.vendorId = po.vendorId;
            existing.vendorName = po.vendorName;
            existing.purchaseRef = grnNo;
            if (existing.supplierCoaRef && item.supplierCoaRef && existing.supplierCoaRef !== String(item.supplierCoaRef).trim()) {
              throw Object.assign(new Error(item.name + ': supplier CoA reference differs from the existing supplier batch record'), { statusCode: 409, code: 'SUPPLIER_COA_BATCH_CONFLICT' });
            }
            existing.supplierCoaRef = String(item.supplierCoaRef || existing.supplierCoaRef || '').trim();
            existing.analyticalReportNo = existing.supplierCoaRef;
            existing.grnReferences = existing.grnReferences || [];
            const priorGrnRef = existing.grnReferences.find(ref => ref.grnNo === grnNo);
            if (priorGrnRef) priorGrnRef.receivedQty = Number(priorGrnRef.receivedQty || 0) + accepted;
            else existing.grnReferences.push({ grnNo, supplierCoaRef: String(item.supplierCoaRef || '').trim(), receivedQty: accepted });
            if (mfgDate) existing.mfgDate = mfgDate;
            if (expiryDate) existing.expiryDate = expiryDate;
            await existing.save({ session });
            grnItems[idx].rawMaterialEntryId = existing._id;
          } else {
            const [createdEntry] = await RawMaterialEntry.create([{
              rawMaterialId: item.rawMaterialId, batchNo: item.batchNo,
              initialQty: accepted, qty: accepted, purchaseRate: Number(poItem.unitPrice || 0),
              vendorId: po.vendorId, vendorName: po.vendorName, purchaseRef: grnNo,
              supplierCoaRef: String(item.supplierCoaRef || '').trim(), analyticalReportNo: String(item.supplierCoaRef || '').trim(),
              grnReferences: [{ grnNo, supplierCoaRef: String(item.supplierCoaRef || '').trim(), receivedQty: accepted }],
              warehouseId: wh._id, warehouseName: wh.name, mfgDate, expiryDate,
              receivedDate: new Date(), qcStatus: 'under_test'
            }], { session });
            grnItems[idx].rawMaterialEntryId = createdEntry._id;
          }
        } else {
          const product = await Product.findById(new mongoose.Types.ObjectId(item.productId)).session(session);
          if (!product) throw Object.assign(new Error(`${item.name}: product not found`), { statusCode: 404 });
          const vendorId = String(po.vendorId || '');
          const filter = {
            warehouseId: { $eq: wh._id }, productId: { $eq: product._id }, vendorId: { $eq: vendorId },
            packing: { $eq: 0 }, batchNo: { $eq: item.batchNo }, qcStatus: { $eq: 'under_test' }
          };
          const entry = await InventoryEntry.findOneAndUpdate(filter, {
            $inc: { qtyBoxes: accepted },
            $set: {
              warehouseName: wh.name, productType: product.productType || '', size: product.size || '',
              colour: product.colour || '', shape: product.shape || '', weight: product.weight || '',
              hsnCode: product.hsnCode || '', vendorName: po.vendorName, purchaseRate: Number(poItem.unitPrice || 0),
              ...(mfgDate ? { mfgDate } : {}), ...(expiryDate ? { expiryDate } : {})
            },
            $setOnInsert: { packing: 0, batchNo: item.batchNo, qcStatus: 'under_test' }
          }, { new: true, upsert: true, session, setDefaultsOnInsert: true });
          grnItems[idx].inventoryEntryId = entry._id;
          await Product.updateOne({ _id: product._id }, { $inc: { stockLevel: accepted } }, { session });
          await StockLedger.create([{
            productId: product._id, warehouseId: wh._id, warehouseName: wh.name,
            type: 'IN', qtyBoxes: accepted, balanceBoxes: Number(entry.qtyBoxes || 0),
            reference: grnNo, note: `GRN receipt (QC under test) for ${po.poNo}`,
            createdBy: req.user?.name || 'System', packing: 0, vendorId, vendorName: po.vendorName,
            batchNo: item.batchNo, mfgDate, expiryDate, movementKey: `grn:${grnNo}:${idx}`
          }], { session });
        }
      }

      po.status = po.items.every(i => Number(i.qtyReceived || 0) >= Number(i.qtyOrdered || 0)) ? 'completed' : 'partially_received';
      await po.save({ session });
      const [grn] = await GoodsReceivedNote.create([{
        grnNo, poId: po._id, poNo: po.poNo, vendorId: po.vendorId, vendorName: po.vendorName,
        warehouseId: wh._id, receivedDate: new Date(), items: grnItems,
        gateEntryNo: String(req.body.gateEntryNo || '').trim(),
        vehicleNo: String(req.body.vehicleNo || '').trim(),
        driverName: String(req.body.driverName || '').trim(),
        transporterName: String(req.body.transporterName || '').trim(),
        eWayBillNo: String(req.body.eWayBillNo || '').trim(),
        gateInAt: req.body.gateInAt ? new Date(req.body.gateInAt) : new Date(),
        grossWeight: req.body.grossWeight ?? null,
        tareWeight: req.body.tareWeight ?? null,
        netWeight: req.body.netWeight ?? null,
        weightUnit: req.body.weightUnit || 'kg',
        weighmentSlipRef: String(req.body.weighmentSlipRef || '').trim(),
        status: 'pending_verification', notes: req.body.notes, receivedBy: req.user?.name || req.user?.email || 'System',
        receivedByName: req.user?.name || req.user?.email || 'System',
        receivedByUserId: req.user?.id || req.user?._id || null
      }], { session });
      return { grn, po };
    });
    await logAction({ action: 'GRN_GATE_ENTRY_RECORDED', description: 'Gate entry and weighment details recorded for ' + result.grn.grnNo, details: { grnId: result.grn._id, grnNo: result.grn.grnNo, gateEntryNo: result.grn.gateEntryNo, vehicleNo: result.grn.vehicleNo, grossWeight: result.grn.grossWeight, tareWeight: result.grn.tareWeight, netWeight: result.grn.netWeight, weightUnit: result.grn.weightUnit, weighmentSlipRef: result.grn.weighmentSlipRef }, req });
    req.io?.emit('grn_updated', { type: 'created', id: result.grn._id });
    res.status(201).json({ message: 'GRN receipt recorded; independent document verification and incoming QC are pending', ...result });
  } catch (err) { res.status(err.statusCode || 400).json({ error: err.message }); }
});

// PATCH /api/purchase-orders/grn/:id/verify — independent GRN document/receipt review.
router.get('/grn', authorize('vendor:view'), async (req, res) => {
  try {
    if (Object.keys(req.query).some(key => key.includes('[') || key.includes(']') || key.includes('.') || key.includes(') {
      return res.status(400).json({ error: 'Unsupported query parameter syntax' });
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const { status, poId, vendorId, search } = req.query;
    if (status !== undefined && (typeof status !== 'string' || !['all', 'draft', 'pending_verification', 'verified', 'rejected'].includes(status))) {
      return res.status(400).json({ error: 'Invalid GRN status filter' });
    }
    if (poId !== undefined && (typeof poId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(poId))) {
      return res.status(400).json({ error: 'Invalid purchase order identifier' });
    }
    if (vendorId !== undefined && (typeof vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(vendorId))) {
      return res.status(400).json({ error: 'Invalid vendor identifier' });
    }
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) {
      return res.status(400).json({ error: 'Search must be plain text of at most 100 characters' });
    }
    const filter = {};
    if (status && status !== 'all') filter.status = { $eq: status };
    if (poId) filter.poId = { $eq: poId };
    if (vendorId) filter.vendorId = { $eq: vendorId };
    if (search) {
      const escapedSearch = escapeRegex(search);
      if (escapedSearch) filter.$or = [
        { grnNo: { $regex: escapedSearch, $options: 'i' } },
        { poNo: { $regex: escapedSearch, $options: 'i' } },
        { vendorName: { $regex: escapedSearch, $options: 'i' } }
      ];
    }
    const [items, total] = await Promise.all([
      GoodsReceivedNote.find(filter).sort({ receivedDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      GoodsReceivedNote.countDocuments(filter)
    ]);
    res.json({ items, page, limit, total, totalPages: Math.ceil(total / limit) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/grn/:id', authorize('vendor:view'), async (req, res) => {
  try {
    const record = await GoodsReceivedNote.findById(req.params.id).lean();
    if (!record) return res.status(404).json({ error: 'Goods Received Note not found' });
    res.json(record);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/grn/:id/verify', authorize('manufacturing:qcApprove'), idempotency, async (req, res) => {
  try {
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    const decision = req.body?.decision || 'verified';
    const verificationNotes = typeof req.body?.verificationNotes === 'string' ? req.body.verificationNotes.trim() : '';
    if (!reviewerId || !reviewerName) return res.status(403).json({ error: 'Authenticated independent reviewer identity is required' });
    if (!['verified', 'rejected'].includes(decision)) return res.status(400).json({ error: 'decision must be verified or rejected' });
    if (verificationNotes.length < 10) return res.status(400).json({ error: 'Substantive verification notes of at least 10 characters are required' });
    const rejectionReason = String(req.body.rejectionReason || '').trim();
    if (decision === 'rejected' && rejectionReason.length < 10) return res.status(400).json({ error: 'A substantive rejection reason of at least 10 characters is required' });
    const grn = await withTransaction(async session => {
      const record = await GoodsReceivedNote.findById(req.params.id).session(session);
      if (!record) throw Object.assign(new Error('Goods Received Note not found'), { statusCode: 404 });
      if (record.status !== 'pending_verification') throw Object.assign(new Error('Only pending GRNs can be independently verified'), { statusCode: 409 });
      if (record.receivedByUserId && String(record.receivedByUserId) === String(reviewerId)) throw Object.assign(new Error('The person recording receipt cannot verify the same GRN'), { statusCode: 403, code: 'GRN_MAKER_CHECKER_REQUIRED' });
      if (decision === 'rejected' && (record.items || []).some(item => Number(item.qtyAccepted || 0) > 0)) {
        throw Object.assign(
          new Error('This GRN has accepted quantities already inwarded into under-test inventory; verify the receipt and complete a separate QC disposition instead of rejecting the entire GRN'),
          { statusCode: 409, code: 'GRN_REJECTION_REQUIRES_STOCK_DISPOSITION' }
        );
      }
      if (decision === 'verified') {
        const incompleteCoa = (record.items || []).filter(item => item.rawMaterialId && (!String(item.supplierCoaRef || '').trim() || !String(item.supplierCoaNo || '').trim() || !item.supplierCoaDate || !String(item.supplierCoaLabName || '').trim() || !String(item.supplierCoaBatchNo || '').trim() || !String(item.supplierCoaDocumentRef || '').trim() || String(item.supplierCoaBatchNo).trim().toUpperCase() !== String(item.batchNo).trim().toUpperCase()));
        if (incompleteCoa.length) throw Object.assign(new Error('Complete supplier CoA metadata, source-document reference and matching supplier batch are required for every raw-material line before GRN verification: ' + incompleteCoa.map(item => item.name).join(', ')), { statusCode: 409, code: 'GRN_SUPPLIER_COA_REQUIRED' });
        for (const item of record.items || []) {
          if (!item.rawMaterialId) continue;
          item.supplierCoaReviewStatus = 'reviewed';
          item.supplierCoaReviewedByUserId = reviewerId;
          item.supplierCoaReviewedByName = reviewerName;
          item.supplierCoaReviewedAt = new Date();
        }
      }
      record.status = decision;
      record.verifiedByUserId = reviewerId;
      record.verifiedByName = reviewerName;
      record.verifiedAt = new Date();
      record.verificationNotes = verificationNotes;
      record.rejectionReason = decision === 'rejected' ? rejectionReason : '';
      await record.save({ session });
      return record;
    });
    await logAction({ action: 'GRN_INDEPENDENT_VERIFICATION', description: 'GRN ' + grn.grnNo + ' ' + decision + ' by independent reviewer', details: { grnId: grn._id, grnNo: grn.grnNo, poId: grn.poId, decision, verificationNotes: grn.verificationNotes, rejectionReason: grn.rejectionReason }, req });
    req.io?.emit('grn_updated', { type: decision, id: grn._id });
    return res.json(grn);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});

// Supplier returns track rejected quantities separately; rejected goods were never inwarded.
router.get('/grn/:id/supplier-returns', authorize('vendor:view'), async (req, res) => {
  try { const grn = await GoodsReceivedNote.findById(req.params.id).lean(); if (!grn) return res.status(404).json({ error: 'Goods Received Note not found' }); const rows = await SupplierReturn.find({ grnId: grn._id }).sort({ createdAt: -1 }).lean(); return res.json(rows); } catch (err) { return res.status(500).json({ error: err.message }); }
});
router.post('/grn/:id/supplier-returns', authorize('vendor:edit'), idempotency, async (req, res) => {
  try {
    const makerId = req.user?.id || req.user?._id; const makerName = req.user?.name || req.user?.email;
    if (!makerId || !makerName) return res.status(403).json({ error: 'Authenticated return-request identity is required' });
    const b = req.body || {};
    if (!Number.isInteger(b.itemIndex) || !Number.isFinite(Number(b.qty)) || Number(b.qty) <= 0 || !String(b.reason || '').trim()) return res.status(400).json({ error: 'A valid item index, positive quantity and reason are required' });
    if (!['return_to_supplier','replacement_requested','debit_note_requested'].includes(b.resolutionType)) return res.status(400).json({ error: 'Invalid supplier return resolution type' });
    const returnType = b.returnType === undefined ? 'rejected_quantity' : b.returnType;
    if (!['rejected_quantity', 'accepted_stock'].includes(returnType)) return res.status(400).json({ error: 'Invalid supplier return quantity source' });
    if (returnType === 'accepted_stock' && b.resolutionType === 'debit_note_requested') return res.status(400).json({ error: 'Accepted stock must be physically returned or replaced; debit-note-only requests apply only to rejected quantities' });
    const record = await withTransaction(async session => {
      const grn = await GoodsReceivedNote.findById(req.params.id).session(session);
      if (!grn) throw Object.assign(new Error('Goods Received Note not found'), { statusCode: 404 });
      if (grn.status !== 'verified') throw Object.assign(new Error('Supplier returns require an independently verified GRN'), { statusCode: 409 });
      const item = (grn.items || [])[b.itemIndex]; if (!item) throw Object.assign(new Error('GRN item not found'), { statusCode: 404 });
      const returnTypeFilter = returnType === 'rejected_quantity'
        ? { $or: [{ returnType: 'rejected_quantity' }, { returnType: { $exists: false } }] }
        : { returnType };
      const prior = await SupplierReturn.find({ grnId: grn._id, itemIndex: b.itemIndex, ...returnTypeFilter }).session(session);
      const outstanding = prior.filter(x => !['rejected','cancelled'].includes(x.status)).reduce((sum,x) => sum + Number(x.qty || 0), 0);
      const quantityLimit = returnType === 'accepted_stock' ? Number(item.qtyAccepted || 0) : Number(item.qtyRejected || 0);
      if (outstanding + Number(b.qty) > quantityLimit) throw Object.assign(new Error('Return quantity exceeds remaining GRN quantity for the selected source'), { statusCode: 409, code: 'SUPPLIER_RETURN_QTY_EXCEEDED' });
      let sourceInventoryEntryId = null;
      let sourceRawMaterialEntryId = null;
      if (returnType === 'accepted_stock') {
        const expiry = item.expiryDate ? new Date(item.expiryDate) : null;
        if (!expiry || !Number.isFinite(expiry.getTime()) || expiry <= new Date()) {
          throw Object.assign(new Error('Accepted stock cannot be returned without valid future expiry evidence'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_EXPIRY_INVALID' });
        }
        if (item.rawMaterialId) {
          sourceRawMaterialEntryId = item.rawMaterialEntryId;
          if (!sourceRawMaterialEntryId) throw Object.assign(new Error('GRN does not retain the accepted raw-material stock entry; reconcile the source record before return'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_ENTRY_MISSING' });
          const source = await RawMaterialEntry.findById(sourceRawMaterialEntryId).session(session);
          if (!source || String(source.rawMaterialId) !== String(item.rawMaterialId) || String(source.warehouseId) !== String(grn.warehouseId) ||
              String(source.batchNo || '') !== String(item.batchNo || '') || String(source.vendorId || '') !== String(grn.vendorId || '') || source.qcStatus !== 'approved' ||
              !source.expiryDate || new Date(source.expiryDate) <= new Date() ||
              Number(source.qty || 0) - Number(source.reservedQty || 0) < Number(b.qty)) {
            throw Object.assign(new Error('Accepted raw-material stock is not QC-approved, unexpired or available after reservations'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
        } else {
          sourceInventoryEntryId = item.inventoryEntryId;
          if (!sourceInventoryEntryId) throw Object.assign(new Error('GRN does not retain the accepted product inventory entry; reconcile the source record before return'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_ENTRY_MISSING' });
          const source = await InventoryEntry.findById(sourceInventoryEntryId).session(session);
          const recall = await Recall.findOne({ productId: { $eq: item.productId }, batchNo: { $eq: item.batchNo } }).session(session).lean();
          if (!source || String(source.productId) !== String(item.productId) || String(source.warehouseId) !== String(grn.warehouseId) ||
              String(source.batchNo || '') !== String(item.batchNo || '') || String(source.vendorId || '') !== String(grn.vendorId || '') || source.qcStatus !== 'approved' || source.marketReleased !== true ||
              !source.expiryDate || new Date(source.expiryDate) <= new Date() || Number(source.qtyBoxes || 0) < Number(b.qty) || recall) {
            throw Object.assign(new Error('Accepted product stock is not QC-approved, market-released, unexpired or available, or is recalled'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
        }
      }
      // Force all return reservations for this GRN to write the same document in the
      // transaction. Concurrent requests conflict/retry and re-read committed returns.
      const reservation = await GoodsReceivedNote.findOneAndUpdate(
        { _id: grn._id, status: 'verified' },
        { $inc: { returnReservationVersion: 1 } },
        { new: true, session }
      );
      if (!reservation) throw Object.assign(new Error('Verified GRN changed while reserving rejected quantity; reload and retry'), { statusCode: 409, code: 'SUPPLIER_RETURN_RESERVATION_CONFLICT' });
      const returnNo = await generateAtomicDocumentNumber('supplierReturnNo', 'SR', 6, session);
      const docs = await SupplierReturn.create([{ returnNo, grnId: grn._id, grnNo: grn.grnNo, poId: grn.poId, poNo: grn.poNo, vendorId: grn.vendorId, vendorName: grn.vendorName, itemIndex: b.itemIndex, returnType, sourceInventoryEntryId, sourceRawMaterialEntryId, sourceWarehouseId: grn.warehouseId, rawMaterialId: item.rawMaterialId || null, productId: item.productId || null, itemName: item.name, batchNo: item.batchNo, qty: Number(b.qty), unit: item.unit || '', reason: String(b.reason).trim(), resolutionType: b.resolutionType, status: 'pending_approval', requestedByUserId: makerId, requestedByName: makerName }], { session });
      return docs[0];
    });
    await logAction({ action: 'SUPPLIER_RETURN_REQUESTED', description: 'Supplier return ' + record.returnNo + ' requested', details: { supplierReturnId: record._id, returnNo: record.returnNo, grnId: record.grnId, qty: record.qty, resolutionType: record.resolutionType }, req });
    req.io?.emit('supplier_return_updated', { type: 'created', id: record._id }); return res.status(201).json(record);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});
router.patch('/supplier-returns/:id/approve', authorize('vendor:approve'), idempotency, async (req, res) => {
  try {
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    if (!reviewerId || !reviewerName) return res.status(403).json({ error: 'Authenticated independent reviewer identity is required' });
    const record = await SupplierReturn.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Supplier return not found' });
    if (record.status !== 'pending_approval') return res.status(409).json({ error: 'Only pending supplier returns can be reviewed' });
    if (String(record.requestedByUserId) === String(reviewerId)) return res.status(403).json({ error: 'Requester cannot approve own supplier return', code: 'SUPPLIER_RETURN_MAKER_CHECKER_REQUIRED' });
    const decision = req.body?.decision || 'approved';
    if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Invalid decision' });
    const reviewNotes = String(req.body?.reviewNotes || '').trim();
    const rejectionReason = String(req.body?.rejectionReason || '').trim();
    if (reviewNotes.length < 10 || (decision === 'rejected' && rejectionReason.length < 10)) {
      return res.status(400).json({ error: 'Substantive review notes and, when rejecting, a substantive rejection reason are required' });
    }
    const reviewed = await SupplierReturn.findOneAndUpdate(
      { _id: record._id, status: 'pending_approval', requestedByUserId: { $ne: reviewerId } },
      { $set: {
        status: decision, reviewedByUserId: reviewerId, reviewedByName: reviewerName,
        reviewedAt: new Date(), reviewNotes, rejectionReason: decision === 'rejected' ? rejectionReason : ''
      } },
      { new: true, runValidators: true }
    );
    if (!reviewed) return res.status(409).json({ error: 'Supplier return was changed by another reviewer', code: 'SUPPLIER_RETURN_REVIEW_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_REVIEWED', description: 'Supplier return ' + reviewed.returnNo + ' ' + decision, details: { supplierReturnId: reviewed._id, decision }, req });
    return res.json(reviewed);
  } catch (err) { return res.status(400).json({ error: err.message, code: err.code }); }
});
router.patch('/supplier-returns/:id/dispatch', authorize('vendor:edit'), idempotency, async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated dispatch identity is required' });
    const record = await SupplierReturn.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Supplier return not found' });
    if (record.status !== 'approved') return res.status(409).json({ error: 'Only approved returns can be dispatched' });
    if (record.resolutionType === 'debit_note_requested') return res.status(409).json({ error: 'Debit-note-only requests do not require physical dispatch', code: 'SUPPLIER_DEBIT_NOTE_DISPATCH_NOT_REQUIRED' });
    const ref = String(req.body?.dispatchRef || '').trim();
    if (!ref) return res.status(400).json({ error: 'Dispatch/handover reference is required' });
    let dispatched;
    if (record.returnType === 'accepted_stock') {
      dispatched = await withTransaction(async session => {
        const current = await SupplierReturn.findById(record._id).session(session);
        if (!current || current.status !== 'approved') throw Object.assign(new Error('Supplier return is no longer approved for dispatch'), { statusCode: 409, code: 'SUPPLIER_RETURN_DISPATCH_CONFLICT' });
        const qty = Number(current.qty);
        if (current.sourceRawMaterialEntryId) {
          const source = await RawMaterialEntry.findById(current.sourceRawMaterialEntryId).session(session);
          const expiry = source?.expiryDate ? new Date(source.expiryDate) : null;
          if (!source || String(source.rawMaterialId) !== String(current.rawMaterialId) || String(source.warehouseId) !== String(current.sourceWarehouseId) || String(source.vendorId || '') !== String(current.vendorId || '') || String(source.batchNo || '') !== String(current.batchNo || '') ||
              source.qcStatus !== 'approved' || !expiry || !Number.isFinite(expiry.getTime()) || expiry <= new Date() ||
              Number(source.qty || 0) - Number(source.reservedQty || 0) < qty) {
            throw Object.assign(new Error('Accepted raw-material source stock is no longer eligible or available for supplier dispatch'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
          source.qty = Number((Number(source.qty || 0) - qty).toFixed(3));
          source.returnedQty = Number((Number(source.returnedQty || 0) + qty).toFixed(3));
          await source.save({ session });
          await RawMaterialLedger.create([{
            rawMaterialId: source.rawMaterialId, warehouseId: source.warehouseId, warehouseName: source.warehouseName,
            type: 'OUT', qty: -qty, balance: source.qty, reference: current.returnNo,
            note: 'Accepted raw material returned to supplier: ' + current.reason,
            batchNo: source.batchNo, movementKey: `supplier-return:${current._id}`, createdBy: actorName
          }], { session });
        } else if (current.sourceInventoryEntryId) {
          const source = await InventoryEntry.findById(current.sourceInventoryEntryId).session(session);
          const product = await Product.findById(current.productId).session(session);
          const expiry = source?.expiryDate ? new Date(source.expiryDate) : null;
          const recall = await Recall.findOne({ productId: { $eq: current.productId }, batchNo: { $eq: current.batchNo } }).session(session).lean();
          if (!source || !product || String(source.productId) !== String(current.productId) ||
              String(source.warehouseId) !== String(current.sourceWarehouseId) || String(source.vendorId || '') !== String(current.vendorId || '') || String(source.batchNo || '') !== String(current.batchNo || '') || source.qcStatus !== 'approved' ||
              source.marketReleased !== true || !expiry || !Number.isFinite(expiry.getTime()) || expiry <= new Date() ||
              Number(source.qtyBoxes || 0) < qty || Number(product.stockLevel || 0) < qty || recall) {
            throw Object.assign(new Error('Accepted product source stock is no longer eligible or available for supplier dispatch, or is recalled'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
          source.qtyBoxes = Number((Number(source.qtyBoxes || 0) - qty).toFixed(4));
          product.stockLevel = Number((Number(product.stockLevel || 0) - qty).toFixed(4));
          await source.save({ session });
          await product.save({ session });
          await StockLedger.create([{
            productId: product._id, warehouseId: source.warehouseId, warehouseName: source.warehouseName,
            type: 'OUT', qtyBoxes: -qty, balanceBoxes: source.qtyBoxes, reference: current.returnNo,
            note: 'Accepted product stock returned to supplier: ' + current.reason,
            createdBy: actorName, packing: source.packing, vendorId: source.vendorId, vendorName: source.vendorName,
            batchNo: source.batchNo || '', mfgDate: source.mfgDate, expiryDate: source.expiryDate,
            movementKey: `supplier-return:${current._id}`
          }], { session });
        } else {
          throw Object.assign(new Error('Accepted supplier return has no original inventory entry'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_ENTRY_MISSING' });
        }
        const updated = await SupplierReturn.findOneAndUpdate(
          { _id: current._id, status: 'approved' },
          { $set: { status: 'dispatched', dispatchRef: ref, dispatchedByUserId: actorId, dispatchedByName: actorName, dispatchedAt: new Date() } },
          { new: true, runValidators: true, session }
        );
        if (!updated) throw Object.assign(new Error('Supplier return changed before stock dispatch was posted'), { statusCode: 409, code: 'SUPPLIER_RETURN_DISPATCH_CONFLICT' });
        return updated;
      });
    } else {
      const filter = { _id: record._id, status: 'approved' };
      if (record.updatedAt) filter.updatedAt = record.updatedAt;
      dispatched = await SupplierReturn.findOneAndUpdate(
        filter,
        { $set: { status: 'dispatched', dispatchRef: ref, dispatchedByUserId: actorId, dispatchedByName: actorName, dispatchedAt: new Date() } },
        { new: true, runValidators: true }
      );
    }
    if (!dispatched) return res.status(409).json({ error: 'Supplier return changed before dispatch was recorded', code: 'SUPPLIER_RETURN_DISPATCH_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_DISPATCHED', description: 'Supplier return ' + dispatched.returnNo + ' dispatched', details: { supplierReturnId: dispatched._id, dispatchRef: ref }, req });
    return res.json(dispatched);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});
router.patch('/supplier-returns/:id/resolve', authorize('vendor:edit'), idempotency, async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated resolution identity is required' });
    const record = await SupplierReturn.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Supplier return not found' });
    const requiredResolutionStatus = record.resolutionType === 'debit_note_requested' ? 'approved' : 'dispatched';
    if (record.status !== requiredResolutionStatus) return res.status(409).json({ error: record.resolutionType === 'debit_note_requested' ? 'Only approved debit-note requests can be resolved' : 'Only dispatched returns can be resolved' });
    const ref = String(req.body?.supplierReference || '').trim();
    if (!ref) return res.status(400).json({ error: 'Supplier replacement/debit-note reference is required' });
    const set = {
      status: 'closed', supplierReference: ref,
      resolvedByUserId: actorId, resolvedByName: actorName, resolvedAt: new Date()
    };
    let replacementGrn = null;
    if (record.resolutionType === 'replacement_requested') {
      const batch = String(req.body?.replacementBatchNo || '').trim();
      if (!batch) return res.status(400).json({ error: 'Replacement batch number is required' });
      const itemIdentity = record.rawMaterialId
        ? { rawMaterialId: record.rawMaterialId }
        : record.productId ? { productId: record.productId } : null;
      if (!itemIdentity) return res.status(409).json({ error: 'Supplier return has no linked material/product identity; replacement receipt cannot be verified', code: 'SUPPLIER_REPLACEMENT_ITEM_UNLINKED' });
      replacementGrn = await GoodsReceivedNote.findOne({
        _id: { $ne: record.grnId },
        poId: record.poId,
        vendorId: record.vendorId,
        status: 'verified',
        items: { $elemMatch: { ...itemIdentity, batchNo: batch, qtyAccepted: { $gt: 0 } } }
      }).lean();
      if (!replacementGrn) return res.status(409).json({
        error: 'Replacement cannot be closed until a verified GRN records the same supplier, PO, material/product and batch',
        code: 'SUPPLIER_REPLACEMENT_GRN_NOT_VERIFIED'
      });
      const matchingLines = (replacementGrn.items || []).filter(line =>
        String(line.batchNo || '') === batch &&
        (record.rawMaterialId ? String(line.rawMaterialId || '') === String(record.rawMaterialId) : String(line.productId || '') === String(record.productId))
      );
      const acceptedQty = matchingLines.reduce((sum, line) => sum + Number(line.qtyAccepted || 0), 0);
      if (acceptedQty <= 0) return res.status(409).json({ error: 'Verified replacement GRN has no accepted quantity for the requested item and batch', code: 'SUPPLIER_REPLACEMENT_GRN_LINE_MISMATCH' });
      set.replacementBatchNo = batch;
      set.replacementGrnId = replacementGrn._id;
      set.replacementGrnNo = replacementGrn.grnNo;
      set.replacementReceivedAt = replacementGrn.verifiedAt || replacementGrn.receivedDate || null;
      set._replacementAcceptedQty = acceptedQty;
      set._replacementItemIdentity = itemIdentity;
    }
    if (record.resolutionType === 'debit_note_requested') {
      const noteDate = req.body?.supplierDebitNoteDate ? new Date(req.body.supplierDebitNoteDate) : null;
      if (req.body?.supplierDebitNoteDate && !Number.isFinite(noteDate.getTime())) return res.status(400).json({ error: 'Supplier debit-note date is invalid' });
      set.supplierDebitNoteRef = ref;
      set.supplierDebitNoteDate = noteDate;
    }
    const filter = { _id: record._id, status: requiredResolutionStatus };
    if (record.updatedAt) filter.updatedAt = record.updatedAt;
    let resolved;
    if (record.resolutionType === 'replacement_requested') {
      const acceptedQty = set._replacementAcceptedQty;
      const itemIdentity = set._replacementItemIdentity;
      delete set._replacementAcceptedQty;
      delete set._replacementItemIdentity;
      resolved = await withTransaction(async session => {
        // Touch the replacement GRN inside the transaction so competing closures
        // serialize on the same document and retry against committed allocations.
        const reservation = await GoodsReceivedNote.findOneAndUpdate(
          { _id: replacementGrn._id, status: 'verified' },
          { $inc: { replacementReservationVersion: 1 } },
          { new: true, session }
        );
        if (!reservation) throw Object.assign(new Error('Replacement GRN changed before quantity could be reserved; reload and retry'), { statusCode: 409, code: 'SUPPLIER_REPLACEMENT_RESERVATION_CONFLICT' });
        const priorAllocations = await SupplierReturn.find({
          replacementGrnId: replacementGrn._id,
          replacementBatchNo: set.replacementBatchNo,
          status: 'closed',
          ...itemIdentity
        }, null, { session }).lean();
        const alreadyAllocated = priorAllocations.reduce((sum, item) => sum + Number(item.qty || 0), 0);
        if (alreadyAllocated + Number(record.qty || 0) > acceptedQty + 0.0001) {
          throw Object.assign(new Error('Replacement GRN accepted quantity has already been allocated to other supplier returns'), { statusCode: 409, code: 'SUPPLIER_REPLACEMENT_QTY_ALREADY_ALLOCATED' });
        }
        return SupplierReturn.findOneAndUpdate(
          filter, { $set: set }, { new: true, runValidators: true, session }
        );
      });
    } else {
      resolved = await SupplierReturn.findOneAndUpdate(
        filter, { $set: set }, { new: true, runValidators: true }
      );
    }
    if (!resolved) return res.status(409).json({ error: 'Supplier return changed before resolution was recorded', code: 'SUPPLIER_RETURN_RESOLUTION_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_RESOLVED', description: 'Supplier return ' + resolved.returnNo + ' resolved', details: { supplierReturnId: resolved._id, supplierReference: ref, resolutionType: resolved.resolutionType }, req });
    return res.json(resolved);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});
router.post('/3-way-match', authorize('vendor:view'), async (req, res) => {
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
  } catch (err) { res.status(500).json({ error: err.message }); }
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
    res.status(500).json({ error: err.message });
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
    return res.status(500).json({ error: 'Failed to load purchase order' });
  }
});

module.exports = router;
))) {
      return res.status(400).json({ error: 'Unsupported query parameter syntax' });
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const { status, poId, vendorId, search } = req.query;
    if (status !== undefined && (typeof status !== 'string' || !['all', 'draft', 'pending_verification', 'verified', 'rejected'].includes(status))) {
      return res.status(400).json({ error: 'Invalid GRN status filter' });
    }
    if (poId !== undefined && (typeof poId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(poId))) {
      return res.status(400).json({ error: 'Invalid purchase order identifier' });
    }
    if (vendorId !== undefined && (typeof vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(vendorId))) {
      return res.status(400).json({ error: 'Invalid vendor identifier' });
    }
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) {
      return res.status(400).json({ error: 'Search must be plain text of at most 100 characters' });
    }
    const filter = {};
    if (status && status !== 'all') filter.status = { $eq: status };
    if (poId) filter.poId = { $eq: poId };
    if (vendorId) filter.vendorId = { $eq: vendorId };
    if (search) {
      const escapedSearch = escapeRegex(search);
      if (escapedSearch) filter.$or = [
        { grnNo: { $regex: escapedSearch, $options: 'i' } },
        { poNo: { $regex: escapedSearch, $options: 'i' } },
        { vendorName: { $regex: escapedSearch, $options: 'i' } }
      ];
    }
    const [items, total] = await Promise.all([
      GoodsReceivedNote.find(filter).sort({ receivedDate: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      GoodsReceivedNote.countDocuments(filter)
    ]);
    res.json({ items, page, limit, total, totalPages: Math.ceil(total / limit) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/grn/:id', authorize('vendor:view'), async (req, res) => {
  try {
    const record = await GoodsReceivedNote.findById(req.params.id).lean();
    if (!record) return res.status(404).json({ error: 'Goods Received Note not found' });
    res.json(record);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/grn/:id/verify', authorize('manufacturing:qcApprove'), idempotency, async (req, res) => {
  try {
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    const decision = req.body?.decision || 'verified';
    const verificationNotes = typeof req.body?.verificationNotes === 'string' ? req.body.verificationNotes.trim() : '';
    if (!reviewerId || !reviewerName) return res.status(403).json({ error: 'Authenticated independent reviewer identity is required' });
    if (!['verified', 'rejected'].includes(decision)) return res.status(400).json({ error: 'decision must be verified or rejected' });
    if (verificationNotes.length < 10) return res.status(400).json({ error: 'Substantive verification notes of at least 10 characters are required' });
    const rejectionReason = String(req.body.rejectionReason || '').trim();
    if (decision === 'rejected' && rejectionReason.length < 10) return res.status(400).json({ error: 'A substantive rejection reason of at least 10 characters is required' });
    const grn = await withTransaction(async session => {
      const record = await GoodsReceivedNote.findById(req.params.id).session(session);
      if (!record) throw Object.assign(new Error('Goods Received Note not found'), { statusCode: 404 });
      if (record.status !== 'pending_verification') throw Object.assign(new Error('Only pending GRNs can be independently verified'), { statusCode: 409 });
      if (record.receivedByUserId && String(record.receivedByUserId) === String(reviewerId)) throw Object.assign(new Error('The person recording receipt cannot verify the same GRN'), { statusCode: 403, code: 'GRN_MAKER_CHECKER_REQUIRED' });
      if (decision === 'rejected' && (record.items || []).some(item => Number(item.qtyAccepted || 0) > 0)) {
        throw Object.assign(
          new Error('This GRN has accepted quantities already inwarded into under-test inventory; verify the receipt and complete a separate QC disposition instead of rejecting the entire GRN'),
          { statusCode: 409, code: 'GRN_REJECTION_REQUIRES_STOCK_DISPOSITION' }
        );
      }
      if (decision === 'verified') {
        const incompleteCoa = (record.items || []).filter(item => item.rawMaterialId && (!String(item.supplierCoaRef || '').trim() || !String(item.supplierCoaNo || '').trim() || !item.supplierCoaDate || !String(item.supplierCoaLabName || '').trim() || !String(item.supplierCoaBatchNo || '').trim() || !String(item.supplierCoaDocumentRef || '').trim() || String(item.supplierCoaBatchNo).trim().toUpperCase() !== String(item.batchNo).trim().toUpperCase()));
        if (incompleteCoa.length) throw Object.assign(new Error('Complete supplier CoA metadata, source-document reference and matching supplier batch are required for every raw-material line before GRN verification: ' + incompleteCoa.map(item => item.name).join(', ')), { statusCode: 409, code: 'GRN_SUPPLIER_COA_REQUIRED' });
        for (const item of record.items || []) {
          if (!item.rawMaterialId) continue;
          item.supplierCoaReviewStatus = 'reviewed';
          item.supplierCoaReviewedByUserId = reviewerId;
          item.supplierCoaReviewedByName = reviewerName;
          item.supplierCoaReviewedAt = new Date();
        }
      }
      record.status = decision;
      record.verifiedByUserId = reviewerId;
      record.verifiedByName = reviewerName;
      record.verifiedAt = new Date();
      record.verificationNotes = verificationNotes;
      record.rejectionReason = decision === 'rejected' ? rejectionReason : '';
      await record.save({ session });
      return record;
    });
    await logAction({ action: 'GRN_INDEPENDENT_VERIFICATION', description: 'GRN ' + grn.grnNo + ' ' + decision + ' by independent reviewer', details: { grnId: grn._id, grnNo: grn.grnNo, poId: grn.poId, decision, verificationNotes: grn.verificationNotes, rejectionReason: grn.rejectionReason }, req });
    req.io?.emit('grn_updated', { type: decision, id: grn._id });
    return res.json(grn);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});

// Supplier returns track rejected quantities separately; rejected goods were never inwarded.
router.get('/grn/:id/supplier-returns', authorize('vendor:view'), async (req, res) => {
  try { const grn = await GoodsReceivedNote.findById(req.params.id).lean(); if (!grn) return res.status(404).json({ error: 'Goods Received Note not found' }); const rows = await SupplierReturn.find({ grnId: grn._id }).sort({ createdAt: -1 }).lean(); return res.json(rows); } catch (err) { return res.status(500).json({ error: err.message }); }
});
router.post('/grn/:id/supplier-returns', authorize('vendor:edit'), idempotency, async (req, res) => {
  try {
    const makerId = req.user?.id || req.user?._id; const makerName = req.user?.name || req.user?.email;
    if (!makerId || !makerName) return res.status(403).json({ error: 'Authenticated return-request identity is required' });
    const b = req.body || {};
    if (!Number.isInteger(b.itemIndex) || !Number.isFinite(Number(b.qty)) || Number(b.qty) <= 0 || !String(b.reason || '').trim()) return res.status(400).json({ error: 'A valid item index, positive quantity and reason are required' });
    if (!['return_to_supplier','replacement_requested','debit_note_requested'].includes(b.resolutionType)) return res.status(400).json({ error: 'Invalid supplier return resolution type' });
    const returnType = b.returnType === undefined ? 'rejected_quantity' : b.returnType;
    if (!['rejected_quantity', 'accepted_stock'].includes(returnType)) return res.status(400).json({ error: 'Invalid supplier return quantity source' });
    if (returnType === 'accepted_stock' && b.resolutionType === 'debit_note_requested') return res.status(400).json({ error: 'Accepted stock must be physically returned or replaced; debit-note-only requests apply only to rejected quantities' });
    const record = await withTransaction(async session => {
      const grn = await GoodsReceivedNote.findById(req.params.id).session(session);
      if (!grn) throw Object.assign(new Error('Goods Received Note not found'), { statusCode: 404 });
      if (grn.status !== 'verified') throw Object.assign(new Error('Supplier returns require an independently verified GRN'), { statusCode: 409 });
      const item = (grn.items || [])[b.itemIndex]; if (!item) throw Object.assign(new Error('GRN item not found'), { statusCode: 404 });
      const returnTypeFilter = returnType === 'rejected_quantity'
        ? { $or: [{ returnType: 'rejected_quantity' }, { returnType: { $exists: false } }] }
        : { returnType };
      const prior = await SupplierReturn.find({ grnId: grn._id, itemIndex: b.itemIndex, ...returnTypeFilter }).session(session);
      const outstanding = prior.filter(x => !['rejected','cancelled'].includes(x.status)).reduce((sum,x) => sum + Number(x.qty || 0), 0);
      const quantityLimit = returnType === 'accepted_stock' ? Number(item.qtyAccepted || 0) : Number(item.qtyRejected || 0);
      if (outstanding + Number(b.qty) > quantityLimit) throw Object.assign(new Error('Return quantity exceeds remaining GRN quantity for the selected source'), { statusCode: 409, code: 'SUPPLIER_RETURN_QTY_EXCEEDED' });
      let sourceInventoryEntryId = null;
      let sourceRawMaterialEntryId = null;
      if (returnType === 'accepted_stock') {
        const expiry = item.expiryDate ? new Date(item.expiryDate) : null;
        if (!expiry || !Number.isFinite(expiry.getTime()) || expiry <= new Date()) {
          throw Object.assign(new Error('Accepted stock cannot be returned without valid future expiry evidence'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_EXPIRY_INVALID' });
        }
        if (item.rawMaterialId) {
          sourceRawMaterialEntryId = item.rawMaterialEntryId;
          if (!sourceRawMaterialEntryId) throw Object.assign(new Error('GRN does not retain the accepted raw-material stock entry; reconcile the source record before return'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_ENTRY_MISSING' });
          const source = await RawMaterialEntry.findById(sourceRawMaterialEntryId).session(session);
          if (!source || String(source.rawMaterialId) !== String(item.rawMaterialId) || String(source.warehouseId) !== String(grn.warehouseId) ||
              String(source.batchNo || '') !== String(item.batchNo || '') || String(source.vendorId || '') !== String(grn.vendorId || '') || source.qcStatus !== 'approved' ||
              !source.expiryDate || new Date(source.expiryDate) <= new Date() ||
              Number(source.qty || 0) - Number(source.reservedQty || 0) < Number(b.qty)) {
            throw Object.assign(new Error('Accepted raw-material stock is not QC-approved, unexpired or available after reservations'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
        } else {
          sourceInventoryEntryId = item.inventoryEntryId;
          if (!sourceInventoryEntryId) throw Object.assign(new Error('GRN does not retain the accepted product inventory entry; reconcile the source record before return'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_ENTRY_MISSING' });
          const source = await InventoryEntry.findById(sourceInventoryEntryId).session(session);
          const recall = await Recall.findOne({ productId: { $eq: item.productId }, batchNo: { $eq: item.batchNo } }).session(session).lean();
          if (!source || String(source.productId) !== String(item.productId) || String(source.warehouseId) !== String(grn.warehouseId) ||
              String(source.batchNo || '') !== String(item.batchNo || '') || String(source.vendorId || '') !== String(grn.vendorId || '') || source.qcStatus !== 'approved' || source.marketReleased !== true ||
              !source.expiryDate || new Date(source.expiryDate) <= new Date() || Number(source.qtyBoxes || 0) < Number(b.qty) || recall) {
            throw Object.assign(new Error('Accepted product stock is not QC-approved, market-released, unexpired or available, or is recalled'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
        }
      }
      // Force all return reservations for this GRN to write the same document in the
      // transaction. Concurrent requests conflict/retry and re-read committed returns.
      const reservation = await GoodsReceivedNote.findOneAndUpdate(
        { _id: grn._id, status: 'verified' },
        { $inc: { returnReservationVersion: 1 } },
        { new: true, session }
      );
      if (!reservation) throw Object.assign(new Error('Verified GRN changed while reserving rejected quantity; reload and retry'), { statusCode: 409, code: 'SUPPLIER_RETURN_RESERVATION_CONFLICT' });
      const returnNo = await generateAtomicDocumentNumber('supplierReturnNo', 'SR', 6, session);
      const docs = await SupplierReturn.create([{ returnNo, grnId: grn._id, grnNo: grn.grnNo, poId: grn.poId, poNo: grn.poNo, vendorId: grn.vendorId, vendorName: grn.vendorName, itemIndex: b.itemIndex, returnType, sourceInventoryEntryId, sourceRawMaterialEntryId, sourceWarehouseId: grn.warehouseId, rawMaterialId: item.rawMaterialId || null, productId: item.productId || null, itemName: item.name, batchNo: item.batchNo, qty: Number(b.qty), unit: item.unit || '', reason: String(b.reason).trim(), resolutionType: b.resolutionType, status: 'pending_approval', requestedByUserId: makerId, requestedByName: makerName }], { session });
      return docs[0];
    });
    await logAction({ action: 'SUPPLIER_RETURN_REQUESTED', description: 'Supplier return ' + record.returnNo + ' requested', details: { supplierReturnId: record._id, returnNo: record.returnNo, grnId: record.grnId, qty: record.qty, resolutionType: record.resolutionType }, req });
    req.io?.emit('supplier_return_updated', { type: 'created', id: record._id }); return res.status(201).json(record);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});
router.patch('/supplier-returns/:id/approve', authorize('vendor:approve'), idempotency, async (req, res) => {
  try {
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    if (!reviewerId || !reviewerName) return res.status(403).json({ error: 'Authenticated independent reviewer identity is required' });
    const record = await SupplierReturn.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Supplier return not found' });
    if (record.status !== 'pending_approval') return res.status(409).json({ error: 'Only pending supplier returns can be reviewed' });
    if (String(record.requestedByUserId) === String(reviewerId)) return res.status(403).json({ error: 'Requester cannot approve own supplier return', code: 'SUPPLIER_RETURN_MAKER_CHECKER_REQUIRED' });
    const decision = req.body?.decision || 'approved';
    if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Invalid decision' });
    const reviewNotes = String(req.body?.reviewNotes || '').trim();
    const rejectionReason = String(req.body?.rejectionReason || '').trim();
    if (reviewNotes.length < 10 || (decision === 'rejected' && rejectionReason.length < 10)) {
      return res.status(400).json({ error: 'Substantive review notes and, when rejecting, a substantive rejection reason are required' });
    }
    const reviewed = await SupplierReturn.findOneAndUpdate(
      { _id: record._id, status: 'pending_approval', requestedByUserId: { $ne: reviewerId } },
      { $set: {
        status: decision, reviewedByUserId: reviewerId, reviewedByName: reviewerName,
        reviewedAt: new Date(), reviewNotes, rejectionReason: decision === 'rejected' ? rejectionReason : ''
      } },
      { new: true, runValidators: true }
    );
    if (!reviewed) return res.status(409).json({ error: 'Supplier return was changed by another reviewer', code: 'SUPPLIER_RETURN_REVIEW_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_REVIEWED', description: 'Supplier return ' + reviewed.returnNo + ' ' + decision, details: { supplierReturnId: reviewed._id, decision }, req });
    return res.json(reviewed);
  } catch (err) { return res.status(400).json({ error: err.message, code: err.code }); }
});
router.patch('/supplier-returns/:id/dispatch', authorize('vendor:edit'), idempotency, async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated dispatch identity is required' });
    const record = await SupplierReturn.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Supplier return not found' });
    if (record.status !== 'approved') return res.status(409).json({ error: 'Only approved returns can be dispatched' });
    if (record.resolutionType === 'debit_note_requested') return res.status(409).json({ error: 'Debit-note-only requests do not require physical dispatch', code: 'SUPPLIER_DEBIT_NOTE_DISPATCH_NOT_REQUIRED' });
    const ref = String(req.body?.dispatchRef || '').trim();
    if (!ref) return res.status(400).json({ error: 'Dispatch/handover reference is required' });
    let dispatched;
    if (record.returnType === 'accepted_stock') {
      dispatched = await withTransaction(async session => {
        const current = await SupplierReturn.findById(record._id).session(session);
        if (!current || current.status !== 'approved') throw Object.assign(new Error('Supplier return is no longer approved for dispatch'), { statusCode: 409, code: 'SUPPLIER_RETURN_DISPATCH_CONFLICT' });
        const qty = Number(current.qty);
        if (current.sourceRawMaterialEntryId) {
          const source = await RawMaterialEntry.findById(current.sourceRawMaterialEntryId).session(session);
          const expiry = source?.expiryDate ? new Date(source.expiryDate) : null;
          if (!source || String(source.rawMaterialId) !== String(current.rawMaterialId) || String(source.warehouseId) !== String(current.sourceWarehouseId) || String(source.vendorId || '') !== String(current.vendorId || '') || String(source.batchNo || '') !== String(current.batchNo || '') ||
              source.qcStatus !== 'approved' || !expiry || !Number.isFinite(expiry.getTime()) || expiry <= new Date() ||
              Number(source.qty || 0) - Number(source.reservedQty || 0) < qty) {
            throw Object.assign(new Error('Accepted raw-material source stock is no longer eligible or available for supplier dispatch'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
          source.qty = Number((Number(source.qty || 0) - qty).toFixed(3));
          source.returnedQty = Number((Number(source.returnedQty || 0) + qty).toFixed(3));
          await source.save({ session });
          await RawMaterialLedger.create([{
            rawMaterialId: source.rawMaterialId, warehouseId: source.warehouseId, warehouseName: source.warehouseName,
            type: 'OUT', qty: -qty, balance: source.qty, reference: current.returnNo,
            note: 'Accepted raw material returned to supplier: ' + current.reason,
            batchNo: source.batchNo, movementKey: `supplier-return:${current._id}`, createdBy: actorName
          }], { session });
        } else if (current.sourceInventoryEntryId) {
          const source = await InventoryEntry.findById(current.sourceInventoryEntryId).session(session);
          const product = await Product.findById(current.productId).session(session);
          const expiry = source?.expiryDate ? new Date(source.expiryDate) : null;
          const recall = await Recall.findOne({ productId: { $eq: current.productId }, batchNo: { $eq: current.batchNo } }).session(session).lean();
          if (!source || !product || String(source.productId) !== String(current.productId) ||
              String(source.warehouseId) !== String(current.sourceWarehouseId) || String(source.vendorId || '') !== String(current.vendorId || '') || String(source.batchNo || '') !== String(current.batchNo || '') || source.qcStatus !== 'approved' ||
              source.marketReleased !== true || !expiry || !Number.isFinite(expiry.getTime()) || expiry <= new Date() ||
              Number(source.qtyBoxes || 0) < qty || Number(product.stockLevel || 0) < qty || recall) {
            throw Object.assign(new Error('Accepted product source stock is no longer eligible or available for supplier dispatch, or is recalled'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_STOCK_INELIGIBLE' });
          }
          source.qtyBoxes = Number((Number(source.qtyBoxes || 0) - qty).toFixed(4));
          product.stockLevel = Number((Number(product.stockLevel || 0) - qty).toFixed(4));
          await source.save({ session });
          await product.save({ session });
          await StockLedger.create([{
            productId: product._id, warehouseId: source.warehouseId, warehouseName: source.warehouseName,
            type: 'OUT', qtyBoxes: -qty, balanceBoxes: source.qtyBoxes, reference: current.returnNo,
            note: 'Accepted product stock returned to supplier: ' + current.reason,
            createdBy: actorName, packing: source.packing, vendorId: source.vendorId, vendorName: source.vendorName,
            batchNo: source.batchNo || '', mfgDate: source.mfgDate, expiryDate: source.expiryDate,
            movementKey: `supplier-return:${current._id}`
          }], { session });
        } else {
          throw Object.assign(new Error('Accepted supplier return has no original inventory entry'), { statusCode: 409, code: 'SUPPLIER_RETURN_SOURCE_ENTRY_MISSING' });
        }
        const updated = await SupplierReturn.findOneAndUpdate(
          { _id: current._id, status: 'approved' },
          { $set: { status: 'dispatched', dispatchRef: ref, dispatchedByUserId: actorId, dispatchedByName: actorName, dispatchedAt: new Date() } },
          { new: true, runValidators: true, session }
        );
        if (!updated) throw Object.assign(new Error('Supplier return changed before stock dispatch was posted'), { statusCode: 409, code: 'SUPPLIER_RETURN_DISPATCH_CONFLICT' });
        return updated;
      });
    } else {
      const filter = { _id: record._id, status: 'approved' };
      if (record.updatedAt) filter.updatedAt = record.updatedAt;
      dispatched = await SupplierReturn.findOneAndUpdate(
        filter,
        { $set: { status: 'dispatched', dispatchRef: ref, dispatchedByUserId: actorId, dispatchedByName: actorName, dispatchedAt: new Date() } },
        { new: true, runValidators: true }
      );
    }
    if (!dispatched) return res.status(409).json({ error: 'Supplier return changed before dispatch was recorded', code: 'SUPPLIER_RETURN_DISPATCH_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_DISPATCHED', description: 'Supplier return ' + dispatched.returnNo + ' dispatched', details: { supplierReturnId: dispatched._id, dispatchRef: ref }, req });
    return res.json(dispatched);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});
router.patch('/supplier-returns/:id/resolve', authorize('vendor:edit'), idempotency, async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated resolution identity is required' });
    const record = await SupplierReturn.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Supplier return not found' });
    const requiredResolutionStatus = record.resolutionType === 'debit_note_requested' ? 'approved' : 'dispatched';
    if (record.status !== requiredResolutionStatus) return res.status(409).json({ error: record.resolutionType === 'debit_note_requested' ? 'Only approved debit-note requests can be resolved' : 'Only dispatched returns can be resolved' });
    const ref = String(req.body?.supplierReference || '').trim();
    if (!ref) return res.status(400).json({ error: 'Supplier replacement/debit-note reference is required' });
    const set = {
      status: 'closed', supplierReference: ref,
      resolvedByUserId: actorId, resolvedByName: actorName, resolvedAt: new Date()
    };
    let replacementGrn = null;
    if (record.resolutionType === 'replacement_requested') {
      const batch = String(req.body?.replacementBatchNo || '').trim();
      if (!batch) return res.status(400).json({ error: 'Replacement batch number is required' });
      const itemIdentity = record.rawMaterialId
        ? { rawMaterialId: record.rawMaterialId }
        : record.productId ? { productId: record.productId } : null;
      if (!itemIdentity) return res.status(409).json({ error: 'Supplier return has no linked material/product identity; replacement receipt cannot be verified', code: 'SUPPLIER_REPLACEMENT_ITEM_UNLINKED' });
      replacementGrn = await GoodsReceivedNote.findOne({
        _id: { $ne: record.grnId },
        poId: record.poId,
        vendorId: record.vendorId,
        status: 'verified',
        items: { $elemMatch: { ...itemIdentity, batchNo: batch, qtyAccepted: { $gt: 0 } } }
      }).lean();
      if (!replacementGrn) return res.status(409).json({
        error: 'Replacement cannot be closed until a verified GRN records the same supplier, PO, material/product and batch',
        code: 'SUPPLIER_REPLACEMENT_GRN_NOT_VERIFIED'
      });
      const matchingLines = (replacementGrn.items || []).filter(line =>
        String(line.batchNo || '') === batch &&
        (record.rawMaterialId ? String(line.rawMaterialId || '') === String(record.rawMaterialId) : String(line.productId || '') === String(record.productId))
      );
      const acceptedQty = matchingLines.reduce((sum, line) => sum + Number(line.qtyAccepted || 0), 0);
      if (acceptedQty <= 0) return res.status(409).json({ error: 'Verified replacement GRN has no accepted quantity for the requested item and batch', code: 'SUPPLIER_REPLACEMENT_GRN_LINE_MISMATCH' });
      set.replacementBatchNo = batch;
      set.replacementGrnId = replacementGrn._id;
      set.replacementGrnNo = replacementGrn.grnNo;
      set.replacementReceivedAt = replacementGrn.verifiedAt || replacementGrn.receivedDate || null;
      set._replacementAcceptedQty = acceptedQty;
      set._replacementItemIdentity = itemIdentity;
    }
    if (record.resolutionType === 'debit_note_requested') {
      const noteDate = req.body?.supplierDebitNoteDate ? new Date(req.body.supplierDebitNoteDate) : null;
      if (req.body?.supplierDebitNoteDate && !Number.isFinite(noteDate.getTime())) return res.status(400).json({ error: 'Supplier debit-note date is invalid' });
      set.supplierDebitNoteRef = ref;
      set.supplierDebitNoteDate = noteDate;
    }
    const filter = { _id: record._id, status: requiredResolutionStatus };
    if (record.updatedAt) filter.updatedAt = record.updatedAt;
    let resolved;
    if (record.resolutionType === 'replacement_requested') {
      const acceptedQty = set._replacementAcceptedQty;
      const itemIdentity = set._replacementItemIdentity;
      delete set._replacementAcceptedQty;
      delete set._replacementItemIdentity;
      resolved = await withTransaction(async session => {
        // Touch the replacement GRN inside the transaction so competing closures
        // serialize on the same document and retry against committed allocations.
        const reservation = await GoodsReceivedNote.findOneAndUpdate(
          { _id: replacementGrn._id, status: 'verified' },
          { $inc: { replacementReservationVersion: 1 } },
          { new: true, session }
        );
        if (!reservation) throw Object.assign(new Error('Replacement GRN changed before quantity could be reserved; reload and retry'), { statusCode: 409, code: 'SUPPLIER_REPLACEMENT_RESERVATION_CONFLICT' });
        const priorAllocations = await SupplierReturn.find({
          replacementGrnId: replacementGrn._id,
          replacementBatchNo: set.replacementBatchNo,
          status: 'closed',
          ...itemIdentity
        }, null, { session }).lean();
        const alreadyAllocated = priorAllocations.reduce((sum, item) => sum + Number(item.qty || 0), 0);
        if (alreadyAllocated + Number(record.qty || 0) > acceptedQty + 0.0001) {
          throw Object.assign(new Error('Replacement GRN accepted quantity has already been allocated to other supplier returns'), { statusCode: 409, code: 'SUPPLIER_REPLACEMENT_QTY_ALREADY_ALLOCATED' });
        }
        return SupplierReturn.findOneAndUpdate(
          filter, { $set: set }, { new: true, runValidators: true, session }
        );
      });
    } else {
      resolved = await SupplierReturn.findOneAndUpdate(
        filter, { $set: set }, { new: true, runValidators: true }
      );
    }
    if (!resolved) return res.status(409).json({ error: 'Supplier return changed before resolution was recorded', code: 'SUPPLIER_RETURN_RESOLUTION_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_RESOLVED', description: 'Supplier return ' + resolved.returnNo + ' resolved', details: { supplierReturnId: resolved._id, supplierReference: ref, resolutionType: resolved.resolutionType }, req });
    return res.json(resolved);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: err.message, code: err.code }); }
});
router.post('/3-way-match', authorize('vendor:view'), async (req, res) => {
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
  } catch (err) { res.status(500).json({ error: err.message }); }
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
    res.status(500).json({ error: err.message });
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
    return res.status(500).json({ error: 'Failed to load purchase order' });
  }
});

module.exports = router;
