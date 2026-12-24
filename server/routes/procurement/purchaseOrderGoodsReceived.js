// The goods-received side of a purchase order: recording a GRN, its verification, and the
// supplier-return requests raised against it. The routes are registered in purchaseOrders.js;
// the handlers live here because a GRN carries its own state machine.
const { applyProductStockDelta } = require('../../services/productStockService');
const mongoose = require('mongoose');
const { escapeRegex } = require('../../utils/escapeRegex');
const PurchaseOrder = require('../../models/PurchaseOrder');
const GoodsReceivedNote = require('../../models/GoodsReceivedNote');
const SupplierReturn = require('../../models/SupplierReturn');
const Warehouse = require('../../models/Warehouse');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const assertSupplierBatchCompatibility = require('../../utils/assertSupplierBatchCompatibility');
const resolvePurchaseOrderItem = require('../../utils/resolvePurchaseOrderItem');
const grnAccrual = require('../../services/grnAccrualService');
const { hasBalancedGrnQuantities } = require('../../utils/grnQuantityBalance');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const StockLedger = require('../../models/StockLedger');
const Recall = require('../../models/Recall');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { withTransaction } = require('../../utils/withTransaction');
const { logAction } = require('../../utils/auditLogger');
const { sendInternalError } = require('../../utils/sendInternalError');
const supplierReturnApproval = require('../../services/supplierReturnApproval');
const { safeMessage } = require('../../utils/httpErrors');

async function recordGoodsReceived(req, res) {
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
          }, { returnDocument: 'after', upsert: true, session, setDefaultsOnInsert: true });
          grnItems[idx].inventoryEntryId = entry._id;
          // The GRN slot carries packing 0 (unset), so the product's own packing is the only
          // conversion available; without it the cache is left alone rather than guessed at.
          await applyProductStockDelta({ productId: product._id, boxes: accepted, packing: product.packing, session });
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
  } catch (err) { res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the purchase order operation') }); }
}

async function listGoodsReceived(req, res) {
  try {
    if (Object.keys(req.query).some(key => ['[', ']', '.'].some(char => key.includes(char)) || key.charCodeAt(0) === 36)) {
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
  } catch (err) { sendInternalError(err, req, res); }
}

async function readGoodsReceived(req, res) {
  try {
    const record = await GoodsReceivedNote.findById(req.params.id).lean();
    if (!record) return res.status(404).json({ error: 'Goods Received Note not found' });
    res.json(record);
  } catch (err) { sendInternalError(err, req, res); }
}

async function verifyGoodsReceived(req, res) {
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

      if (decision === 'verified') {
        // The receipt exists and has passed the independent check, so the firm owes for it
        // from this moment. Posted in the same transaction as the status change.
        const accrualResult = await grnAccrual.postGrnAccrual({ grn: record, session, postedBy: reviewerId });
        if (accrualResult.posted) await record.save({ session });
      }
      return record;
    });
    await logAction({ action: 'GRN_INDEPENDENT_VERIFICATION', description: 'GRN ' + grn.grnNo + ' ' + decision + ' by independent reviewer', details: { grnId: grn._id, grnNo: grn.grnNo, poId: grn.poId, decision, verificationNotes: grn.verificationNotes, rejectionReason: grn.rejectionReason }, req });
    req.io?.emit('grn_updated', { type: decision, id: grn._id });
    return res.json(grn);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the purchase order operation'), code: err.code }); }
}

async function listSupplierReturnsForGrn(req, res) {
  try { const grn = await GoodsReceivedNote.findById(req.params.id).lean(); if (!grn) return res.status(404).json({ error: 'Goods Received Note not found' }); const rows = await SupplierReturn.find({ grnId: grn._id }).sort({ createdAt: -1 }).lean(); return res.json(rows); } catch (err) { return sendInternalError(err, req, res); }
}

async function requestSupplierReturn(req, res) {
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
      const prior = await SupplierReturn.find({ grnId: grn._id, itemIndex: Number(b.itemIndex), ...returnTypeFilter }).session(session);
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
        { returnDocument: 'after', session }
      );
      if (!reservation) throw Object.assign(new Error('Verified GRN changed while reserving rejected quantity; reload and retry'), { statusCode: 409, code: 'SUPPLIER_RETURN_RESERVATION_CONFLICT' });
      const returnNo = await generateAtomicDocumentNumber('supplierReturnNo', 'SR', 6, session);
      const docs = await SupplierReturn.create([{ returnNo, grnId: grn._id, grnNo: grn.grnNo, poId: grn.poId, poNo: grn.poNo, vendorId: grn.vendorId, vendorName: grn.vendorName, itemIndex: b.itemIndex, returnType, sourceInventoryEntryId, sourceRawMaterialEntryId, sourceWarehouseId: grn.warehouseId, rawMaterialId: item.rawMaterialId || null, productId: item.productId || null, itemName: item.name, batchNo: item.batchNo, qty: Number(b.qty), unit: item.unit || '', reason: String(b.reason).trim(), resolutionType: b.resolutionType, status: 'pending_approval', requestedByUserId: makerId, requestedByName: makerName }], { session });
      await supplierReturnApproval.openDecision({
        supplierReturn: docs[0],
        user: { id: makerId, name: makerName },
        session,
      });
      return docs[0];
    });
    await logAction({ action: 'SUPPLIER_RETURN_REQUESTED', description: 'Supplier return ' + record.returnNo + ' requested', details: { supplierReturnId: record._id, returnNo: record.returnNo, grnId: record.grnId, qty: record.qty, resolutionType: record.resolutionType }, req });
    req.io?.emit('supplier_return_updated', { type: 'created', id: record._id }); return res.status(201).json(record);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the purchase order operation'), code: err.code }); }
}

module.exports = { recordGoodsReceived, listGoodsReceived, readGoodsReceived, verifyGoodsReceived, listSupplierReturnsForGrn, requestSupplierReturn };
