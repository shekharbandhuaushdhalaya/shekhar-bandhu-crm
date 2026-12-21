// The supplier-return decisions: approve, dispatch and resolve. The routes are registered in
// purchaseOrders.js so the path table stays readable in one place.
const GoodsReceivedNote = require('../../models/GoodsReceivedNote');
const SupplierReturn = require('../../models/SupplierReturn');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../models/RawMaterialLedger');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const StockLedger = require('../../models/StockLedger');
const Recall = require('../../models/Recall');
const { withTransaction } = require('../../utils/withTransaction');
const { logAction } = require('../../utils/auditLogger');
const supplierReturnApproval = require('../../services/supplierReturnApproval');
const decisionService = require('../../services/decisionService');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');

async function approveSupplierReturn(req, res) {
  try {
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    if (!reviewerId || !reviewerName) return res.status(403).json({ error: 'Authenticated independent reviewer identity is required' });
    const record = await SupplierReturn.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Supplier return not found' });
    if (record.status !== 'pending_approval') return res.status(409).json({ error: 'Only pending supplier returns can be reviewed' });
    // Records raised before the engine existed have no decision; they keep the original
    // maker check, answered before the body is judged.
    if (!record.decisionId && String(record.requestedByUserId) === String(reviewerId)) {
      return res.status(403).json({ error: 'Requester cannot approve own supplier return', code: 'SUPPLIER_RETURN_MAKER_CHECKER_REQUIRED' });
    }
    const decision = req.body?.decision || 'approved';
    if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Invalid decision' });
    const reviewNotes = String(req.body?.reviewNotes || '').trim();
    const rejectionReason = String(req.body?.rejectionReason || '').trim();
    if (reviewNotes.length < 10 || (decision === 'rejected' && rejectionReason.length < 10)) {
      return res.status(400).json({ error: 'Substantive review notes and, when rejecting, a substantive rejection reason are required' });
    }
    if (record.decisionId) {
      const outcome = decision === 'rejected' ? 'reject' : 'approve';
      const made = await decisionService.decide({
        decisionId: record.decisionId,
        actor: { id: reviewerId, role: req.user?.role },
        outcome,
        comment: decision === 'rejected' ? rejectionReason : reviewNotes,
      });
      if (made.status !== (outcome === 'reject' ? 'rejected' : 'approved')) {
        // A multi-step policy: this review moved the return on but did not settle it.
        return res.json({ ...record.toObject(), decisionStatus: made.status, decisionStep: made.currentStep });
      }
      const mirrored = await supplierReturnApproval.mirrorOutcome({
        decision: made,
        actor: { id: reviewerId, name: reviewerName },
        outcome,
        reason: decision === 'rejected' ? rejectionReason : reviewNotes,
      });
      if (!mirrored) return res.status(409).json({ error: 'Supplier return was changed by another reviewer', code: 'SUPPLIER_RETURN_REVIEW_CONFLICT' });
      await logAction({ action: 'SUPPLIER_RETURN_REVIEWED', description: 'Supplier return ' + mirrored.returnNo + ' ' + decision, details: { supplierReturnId: mirrored._id, decision }, req });
      req.io?.emit('supplier_return_updated', { type: decision, id: mirrored._id });
      return res.json(mirrored);
    }
    const reviewed = await SupplierReturn.findOneAndUpdate(
      { _id: record._id, status: 'pending_approval', requestedByUserId: { $ne: reviewerId } },
      { $set: {
        status: decision, reviewedByUserId: reviewerId, reviewedByName: reviewerName,
        reviewedAt: new Date(), reviewNotes, rejectionReason: decision === 'rejected' ? rejectionReason : ''
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!reviewed) return res.status(409).json({ error: 'Supplier return was changed by another reviewer', code: 'SUPPLIER_RETURN_REVIEW_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_REVIEWED', description: 'Supplier return ' + reviewed.returnNo + ' ' + decision, details: { supplierReturnId: reviewed._id, decision }, req });
    return res.json(reviewed);
  } catch (err) { return respondWithError(res, err, req, { message: 'Unable to complete the purchase order request' }); }
}

async function dispatchSupplierReturn(req, res) {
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
          { returnDocument: 'after', runValidators: true, session }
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
        { returnDocument: 'after', runValidators: true }
      );
    }
    if (!dispatched) return res.status(409).json({ error: 'Supplier return changed before dispatch was recorded', code: 'SUPPLIER_RETURN_DISPATCH_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_DISPATCHED', description: 'Supplier return ' + dispatched.returnNo + ' dispatched', details: { supplierReturnId: dispatched._id, dispatchRef: ref }, req });
    return res.json(dispatched);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the purchase order operation'), code: err.code }); }
}

async function resolveSupplierReturn(req, res) {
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
          { returnDocument: 'after', session }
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
          filter, { $set: set }, { returnDocument: 'after', runValidators: true, session }
        );
      });
    } else {
      resolved = await SupplierReturn.findOneAndUpdate(
        filter, { $set: set }, { returnDocument: 'after', runValidators: true }
      );
    }
    if (!resolved) return res.status(409).json({ error: 'Supplier return changed before resolution was recorded', code: 'SUPPLIER_RETURN_RESOLUTION_CONFLICT' });
    await logAction({ action: 'SUPPLIER_RETURN_RESOLVED', description: 'Supplier return ' + resolved.returnNo + ' resolved', details: { supplierReturnId: resolved._id, supplierReference: ref, resolutionType: resolved.resolutionType }, req });
    return res.json(resolved);
  } catch (err) { return res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the purchase order operation'), code: err.code }); }
}

module.exports = { approveSupplierReturn, dispatchSupplierReturn, resolveSupplierReturn };
