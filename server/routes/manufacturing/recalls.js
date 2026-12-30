const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const Recall = require('../../models/Recall');
const Invoice = require('../../models/Invoice');
const Challan = require('../../models/Challan');
const SalesReturn = require('../../models/SalesReturn');
const Complaint = require('../../models/Complaint');
const DeviationCapa = require('../../models/DeviationCapa');
const BatchProduction = require('../../models/BatchProduction');
const InventoryEntry = require('../../models/InventoryEntry');
const { withTransaction } = require('../../utils/withTransaction');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { readListWindow, sendList } = require('../../utils/listWindow');

const numeric = z.union([z.number(), z.string()]);
const recallSchemas = {
  initiate: z.object({
    batchNo: z.string().optional(),
    productId: z.string().optional(),
    productName: z.string().optional(),
    reason: z.string().optional(),
    severity: z.string().optional(),
  }).passthrough(),
  notifyCustomer: z.object({
    invoiceNo: z.string().optional(),
    notificationMethod: z.string().optional(),
    notificationReference: z.string().optional(),
    notificationNotes: z.string().optional(),
  }).passthrough(),
  recordRecovery: z.object({
    invoiceNo: z.string().optional(),
    recoveredQty: numeric.optional(),
    recoveryReference: z.string().optional(),
    recoveryNotes: z.string().optional(),
  }).passthrough(),
  notifyDispatch: z.object({
    challanNo: z.string().optional(),
    notificationMethod: z.string().optional(),
    notificationReference: z.string().optional(),
    notificationNotes: z.string().optional(),
  }).passthrough(),
  status: z.object({
    status: z.string().optional(),
    recalledQty: numeric.optional(),
    closureNotes: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();

// GET /api/recalls — List product recalls
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const { batchNo, status } = req.query;
    const filter = {};
    if (batchNo !== undefined) {
      if (typeof batchNo !== 'string' || !batchNo.trim() || batchNo.trim().length > 100) return res.status(400).json({ error: 'Invalid batch number filter' });
      filter.batchNo = { $eq: batchNo.trim() };
    }
    if (status !== undefined) {
      if (typeof status !== 'string' || status.length > 30) return res.status(400).json({ error: 'Invalid recall status filter' });
      filter.status = { $eq: status };
    }
    const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 200 });
    if (!window) return;
    const total = await Recall.countDocuments(filter);
    const recalls = await Recall.find(filter).sort({ createdAt: -1, _id: -1 }).skip(window.skip).limit(window.limit).lean();
    return sendList(res, { items: recalls, total, window });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/recalls — Initiate a batch recall & auto-trace affected customers
router.post('/', authorize('manufacturing:edit'), idempotency, validate(recallSchemas.initiate), async (req, res) => {
  try {
    const { batchNo, productId, productName, reason, severity = 'class_II' } = req.body;
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!batchNo || String(batchNo).trim().length > 100 || !reason || String(reason).trim().length < 10 ||
        !['class_I', 'class_II', 'class_III'].includes(severity) || !actorId || !actorName) {
      return res.status(400).json({ error: 'Batch, substantive reason, valid severity and authenticated initiator are required', code: 'RECALL_INITIATION_EVIDENCE_REQUIRED' });
    }

    const normalizedBatchNo = String(batchNo).trim();
    const productionBatch = await BatchProduction.findOne({ batchNo: { $eq: normalizedBatchNo } }).lean();
    if (!productionBatch) {
      return res.status(404).json({ error: 'Production batch not found; recall cannot be initiated without a traceable batch record', code: 'RECALL_BATCH_NOT_FOUND' });
    }
    if (productId && String(productId) !== String(productionBatch.productId) &&
        !(productionBatch.plannedYields || []).some(row => String(row.productId) === String(productId)) &&
        !(productionBatch.yields || []).some(row => String(row.productId) === String(productId))) {
      return res.status(409).json({ error: 'Selected product does not belong to this production batch', code: 'RECALL_BATCH_PRODUCT_MISMATCH' });
    }
    const productIds = Array.from(new Set([
      String(productionBatch.productId),
      ...(productionBatch.plannedYields || []).map(row => String(row.productId)),
      ...(productionBatch.yields || []).map(row => String(row.productId))
    ]));
    const stockFilter = {
      productId: { $in: productIds },
      $or: [{ productionBatchId: productionBatch._id }, { batchNo: normalizedBatchNo }]
    };
    const fy = new Date().getFullYear() % 100 + '-' + (new Date().getFullYear() + 1) % 100;
    const recallNo = await generateAtomicDocumentNumber(`recallNo_${fy}`, `RCL/${fy}/`, 4);

    // Auto-trace sale invoices containing this batch number
    // unbounded-ok: a recall must find every invoice carrying the batch
    const saleInvoices = await Invoice.find({
      type: 'sale',
      isFinalized: true,
      'items.batchNo': normalizedBatchNo
    }).lean();

    // One notification record per invoice: aggregate duplicate matching lines so
    // a single customer notification covers the complete invoice distribution.
    const affectedByInvoice = new Map();
    let totalAffectedQty = 0;
    for (const inv of saleInvoices) {
      const qty = (inv.items || []).filter(item => item.batchNo === normalizedBatchNo)
        .reduce((sum, item) => sum + Number(item.qty || item.boxes || 0), 0);
      if (!(qty > 0)) continue;
      totalAffectedQty += qty;
      const key = String(inv._id || inv.invoiceNo);
      const current = affectedByInvoice.get(key) || {
        customerId: inv.customerId || null,
        invoiceId: inv._id || null,
        customerName: inv.partyName || inv.customerName || 'Customer',
        invoiceNo: inv.invoiceNo,
        invoiceDate: inv.date,
        suppliedQty: 0,
        notified: false
      };
      current.suppliedQty += qty;
      affectedByInvoice.set(key, current);
    }
    const affectedCustomers = Array.from(affectedByInvoice.values());

    // Posted sale Challans are the physical-dispatch source of truth. Keep one
    // record per Challan and do not count a linked finalized invoice twice.
    // unbounded-ok: a recall must find every challan carrying the batch
    const saleChallans = await Challan.find({
      challanType: 'sale',
      status: 'finalized',
      inventoryPostingStatus: 'posted',
      'items.batchNo': normalizedBatchNo
    }).lean();
    const affectedDispatches = [];
    const linkedDispatchQtyByInvoice = new Map();
    for (const challan of saleChallans || []) {
      const suppliedQty = (challan.items || [])
        .filter(item => item.batchNo === normalizedBatchNo)
        .reduce((sum, item) => sum + Number(item.qty || 0), 0);
      if (!(suppliedQty > 0)) continue;
      const linkedInvoice = saleInvoices.find(invoice =>
        (challan.invoiceId && String(invoice._id) === String(challan.invoiceId)) ||
        (challan.invoiceNo && String(invoice.invoiceNo) === String(challan.invoiceNo)) ||
        (String(invoice.sourceDocType || '').toLowerCase() === 'challan' && String(invoice.sourceDocId) === String(challan._id))
      );
      if (linkedInvoice) {
        const invoiceKey = String(linkedInvoice._id);
        linkedDispatchQtyByInvoice.set(invoiceKey, (linkedDispatchQtyByInvoice.get(invoiceKey) || 0) + suppliedQty);
      } else {
        totalAffectedQty += suppliedQty;
      }
      affectedDispatches.push({
        challanId: challan._id,
        challanNo: challan.challanNo,
        customerId: challan.customerId || null,
        customerName: challan.partyName || 'Customer',
        invoiceId: linkedInvoice?._id || challan.invoiceId || null,
        invoiceNo: linkedInvoice?.invoiceNo || challan.invoiceNo || '',
        dispatchDate: challan.date || challan.createdAt || null,
        suppliedQty,
        notified: false,
        recoveredQty: 0
      });
    }
    // Where an invoice and one or more Challans describe the same distribution,
    // use the physical posted-Challan quantity instead of adding both quantities.
    for (const [invoiceId, dispatchQty] of linkedDispatchQtyByInvoice.entries()) {
      const invoice = saleInvoices.find(row => String(row._id) === invoiceId);
      const invoiceQty = (invoice?.items || []).filter(item => item.batchNo === normalizedBatchNo)
        .reduce((sum, item) => sum + Number(item.qty || item.boxes || 0), 0);
      totalAffectedQty += dispatchQty - invoiceQty;
      const affectedInvoice = affectedCustomers.find(row => String(row.invoiceId) === invoiceId);
      if (affectedInvoice) affectedInvoice.suppliedQty = dispatchQty;
    }

    const recall = await withTransaction(async (session) => {
      const stockRows = await InventoryEntry.find(stockFilter).select('qtyBoxes').session(session).lean();
      const heldStockBoxes = (stockRows || []).reduce((sum, row) => sum + Math.max(0, Number(row.qtyBoxes || 0)), 0);
      const stockHold = await InventoryEntry.updateMany(stockFilter, {
        $set: { marketReleased: false, marketReleasedAt: null, marketReleasedBy: null }
      }).session(session);
      const heldStockEntryCount = Number(stockHold.modifiedCount ?? stockHold.nModified ?? 0);
      const [createdRecall] = await Recall.create([{
        recallNo,
        batchNo: normalizedBatchNo,
        batchId: productionBatch._id,
        productId: productionBatch.productId,
        productName: productionBatch.productName || productName || 'Batch Product',
        reason,
        severity,
        affectedCustomers,
        affectedDispatches,
        totalAffectedQty,
        stockHoldApplied: true,
        heldStockEntryCount,
        heldStockBoxes,
        containmentAppliedAt: new Date(),
        status: 'initiated',
        initiatedBy: actorName,
        initiatedByUserId: actorId
      }], { session });
      // Persist the hold on the batch itself in the same transaction as recall
      // creation and inventory containment. Market release writes this same batch
      // document, so a concurrent recall/release cannot silently win by snapshot race.
      const batchHold = await BatchProduction.updateOne(
        { _id: productionBatch._id, 'recallHold.active': { $ne: true } },
        { $set: {
          'recallHold.active': true,
          'recallHold.recallId': createdRecall._id,
          'recallHold.initiatedAt': createdRecall.createdAt || new Date(),
          'recallHold.initiatedBy': actorId,
          'recallHold.reason': String(reason).trim()
        } },
        { session }
      );
      if (Number(batchHold.modifiedCount ?? batchHold.nModified ?? 0) !== 1) {
        throw Object.assign(new Error('Batch already has a recall hold; review the existing recall record'), { code: 'BATCH_RECALL_ALREADY_HELD' });
      }
      const relatedComplaints = await Complaint.find({ batchNo: normalizedBatchNo })
        .select('_id capaId').session(session).lean();
      if (relatedComplaints.length) {
        await Complaint.updateMany({ batchNo: { $eq: normalizedBatchNo } }, {
          $set: { recallId: createdRecall._id }
        }).session(session);
        const complaintIds = relatedComplaints.map(row => row._id);
        const capaIds = Array.from(new Set(relatedComplaints.map(row => row.capaId).filter(Boolean).map(String)));
        if (capaIds.length) {
          await DeviationCapa.updateMany({ _id: { $in: capaIds } }, {
            $set: { recallId: createdRecall._id },
            $addToSet: { complaintIds: { $each: complaintIds } }
          }).session(session);
        }
      }
      return createdRecall;
    });

    if (req.io) req.io.emit('recall_initiated', recall);
    res.status(201).json(recall);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the recall request' });
  }
});

// PATCH /api/recalls/:id/notify-customer — Mark affected customer as notified
router.patch('/:id/notify-customer', authorize('manufacturing:edit'), idempotency, validate(recallSchemas.notifyCustomer), async (req, res) => {
  try {
    const invoiceNo = String(req.body.invoiceNo || '').trim();
    const method = String(req.body.notificationMethod || '').trim().toLowerCase();
    const reference = String(req.body.notificationReference || '').trim();
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!invoiceNo || !['email', 'phone', 'letter', 'portal', 'other'].includes(method) || !reference || !actorId || !actorName) {
      return res.status(400).json({ error: 'Affected invoice, notification method, evidence reference and authenticated recorder are required', code: 'RECALL_NOTIFICATION_EVIDENCE_REQUIRED' });
    }
    const recall = await Recall.findById(req.params.id);
    if (!recall) return res.status(404).json({ error: 'Recall not found' });

    const cust = recall.affectedCustomers.find(c => c.invoiceNo === invoiceNo);
    if (!cust) return res.status(404).json({ error: 'Invoice is not in this recall distribution list' });
    if (cust.notified) return res.status(409).json({ error: 'Notification is already recorded for this affected invoice', code: 'RECALL_NOTIFICATION_ALREADY_RECORDED' });
    const notifiedAt = new Date();
    const updated = await Recall.findOneAndUpdate({
      _id: recall._id,
      updatedAt: recall.updatedAt,
      affectedCustomers: { $elemMatch: { invoiceNo, notified: { $ne: true } } }
    }, {
      $set: {
        'affectedCustomers.$.notified': true,
        'affectedCustomers.$.notifiedAt': notifiedAt,
        'affectedCustomers.$.notifiedByUserId': actorId,
        'affectedCustomers.$.notifiedByName': actorName,
        'affectedCustomers.$.notificationMethod': method,
        'affectedCustomers.$.notificationReference': reference.slice(0, 500),
        'affectedCustomers.$.notificationNotes': String(req.body.notificationNotes || '').trim().slice(0, 1000)
      }
    }, { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(409).json({ error: 'Recall changed concurrently or notification was already recorded', code: 'RECALL_UPDATE_CONFLICT' });
    res.json(updated);
  } catch (err) {
    sendInternalError(err, req, res);
  }

});

// PATCH /api/recalls/:id/record-invoice-recovery — Record cumulative recovery for an invoice with no linked posted Challan.
router.patch('/:id/record-invoice-recovery', authorize('manufacturing:edit'), idempotency, validate(recallSchemas.recordRecovery), async (req, res) => {
  try {
    const invoiceNo = String(req.body.invoiceNo || '').trim();
    const recoveredQty = Number(req.body.recoveredQty);
    const recoveryReference = String(req.body.recoveryReference || '').trim();
    const recoveryNotes = String(req.body.recoveryNotes || '').trim();
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!invoiceNo || !Number.isFinite(recoveredQty) || recoveredQty < 0 || !recoveryReference || recoveryNotes.length < 10 || !actorId || !actorName) {
      return res.status(400).json({ error: 'Invoice, non-negative cumulative recovered quantity, recovery reference, substantive notes and authenticated recorder are required', code: 'RECALL_INVOICE_RECOVERY_EVIDENCE_REQUIRED' });
    }
    const recall = await Recall.findById(req.params.id);
    if (!recall) return res.status(404).json({ error: 'Recall not found' });
    const index = (recall.affectedCustomers || []).findIndex(row => row.invoiceNo === invoiceNo);
    if (index < 0) return res.status(404).json({ error: 'Invoice is not in this recall distribution list' });
    const customer = recall.affectedCustomers[index];
    const linkedDispatch = (recall.affectedDispatches || []).some(dispatch =>
      (dispatch.invoiceId && customer.invoiceId && String(dispatch.invoiceId) === String(customer.invoiceId)) ||
      (dispatch.invoiceNo && dispatch.invoiceNo === invoiceNo)
    );
    if (linkedDispatch) return res.status(409).json({ error: 'This invoice is linked to a posted Challan; reconcile recovery through posted Sales Returns instead', code: 'RECALL_USE_DISPATCH_RECOVERY' });
    const currentRecoveredQty = Number(customer.recoveredQty || 0);
    const suppliedQty = Number(customer.suppliedQty || 0);
    if (recoveredQty < currentRecoveredQty || recoveredQty > suppliedQty) {
      return res.status(400).json({ error: 'Cumulative recovered quantity cannot decrease or exceed the quantity supplied on this invoice', code: 'INVALID_RECALL_INVOICE_RECOVERY' });
    }
    const dispatchRecoveredQty = (recall.affectedDispatches || []).reduce((sum, row) => sum + Number(row.recoveredQty || 0), 0);
    const otherInvoiceRecoveredQty = (recall.affectedCustomers || []).reduce((sum, row, rowIndex) =>
      sum + (rowIndex === index ? 0 : Number(row.recoveredQty || 0)), 0);
    const totalRecoveredQty = dispatchRecoveredQty + otherInvoiceRecoveredQty + recoveredQty;
    const updated = await Recall.findOneAndUpdate({
      _id: recall._id,
      updatedAt: recall.updatedAt,
      affectedCustomers: { $elemMatch: { invoiceNo } }
    }, { $set: {
      'affectedCustomers.$.recoveredQty': recoveredQty,
      'affectedCustomers.$.recoveryAt': new Date(),
      'affectedCustomers.$.recoveredByUserId': actorId,
      'affectedCustomers.$.recoveredByName': actorName,
      'affectedCustomers.$.recoveryReference': recoveryReference.slice(0, 500),
      'affectedCustomers.$.recoveryNotes': recoveryNotes.slice(0, 1000),
      recalledQty: totalRecoveredQty
    } }, { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(409).json({ error: 'Recall changed during invoice recovery recording; reload and retry', code: 'RECALL_UPDATE_CONFLICT' });
    res.json(updated);
  } catch (err) { sendInternalError(err, req, res); }
});

 // PATCH /api/recalls/:id/notify-dispatch — Record notification for a physical dispatch.
router.patch('/:id/notify-dispatch', authorize('manufacturing:edit'), idempotency, validate(recallSchemas.notifyDispatch), async (req, res) => {
  try {
    const challanNo = String(req.body.challanNo || '').trim();
    const method = String(req.body.notificationMethod || '').trim().toLowerCase();
    const reference = String(req.body.notificationReference || '').trim();
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!challanNo || !['email', 'phone', 'letter', 'portal', 'other'].includes(method) || !reference || !actorId || !actorName) {
      return res.status(400).json({ error: 'Affected Challan, notification method, evidence reference and authenticated recorder are required', code: 'RECALL_NOTIFICATION_EVIDENCE_REQUIRED' });
    }
    const recall = await Recall.findById(req.params.id);
    if (!recall) return res.status(404).json({ error: 'Recall not found' });
    const index = (recall.affectedDispatches || []).findIndex(row => row.challanNo === challanNo);
    if (index < 0) return res.status(404).json({ error: 'Challan is not in this recall distribution list' });
    if (recall.affectedDispatches[index].notified) return res.status(409).json({ error: 'Notification is already recorded for this affected Challan', code: 'RECALL_NOTIFICATION_ALREADY_RECORDED' });
    const updated = await Recall.findOneAndUpdate({
      _id: recall._id,
      updatedAt: recall.updatedAt,
      affectedDispatches: { $elemMatch: { challanNo, notified: { $ne: true } } }
    }, { $set: {
      [`affectedDispatches.${index}.notified`]: true,
      [`affectedDispatches.${index}.notifiedAt`]: new Date(),
      [`affectedDispatches.${index}.notifiedByUserId`]: actorId,
      [`affectedDispatches.${index}.notifiedByName`]: actorName,
      [`affectedDispatches.${index}.notificationMethod`]: method,
      [`affectedDispatches.${index}.notificationReference`]: reference.slice(0, 500),
      [`affectedDispatches.${index}.notificationNotes`]: String(req.body.notificationNotes || '').trim().slice(0, 1000)
    } }, { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(409).json({ error: 'Recall changed concurrently or notification was already recorded', code: 'RECALL_UPDATE_CONFLICT' });
    res.json(updated);
  } catch (err) { sendInternalError(err, req, res); }
});

// PATCH /api/recalls/:id/reconcile-recovery — Recalculate recovery from posted Sales Returns.
router.patch('/:id/reconcile-recovery', authorize('manufacturing:edit'), idempotency, async (req, res) => {
  try {
    const recall = await Recall.findById(req.params.id);
    if (!recall) return res.status(404).json({ error: 'Recall not found' });
    const dispatches = recall.affectedDispatches || [];
    if (!dispatches.length) return res.status(409).json({ error: 'No posted sale Challans are linked to this recall', code: 'RECALL_DISPATCHES_NOT_FOUND' });
    const returns = await SalesReturn.find({
      // unbounded-ok: the returns against this recall's own dispatches
      challanId: { $in: dispatches.map(row => row.challanId) },
      status: 'posted',
      'items.batchNo': recall.batchNo
    }).select('challanId items').lean();
    const recoveredByChallan = new Map();
    for (const saleReturn of returns || []) {
      const key = String(saleReturn.challanId);
      const qty = (saleReturn.items || []).filter(item => item.batchNo === recall.batchNo)
        .reduce((sum, item) => sum + Number(item.qty || 0), 0);
      recoveredByChallan.set(key, (recoveredByChallan.get(key) || 0) + qty);
    }
    const updatedDispatches = dispatches.map(row => {
      const suppliedQty = Number(row.suppliedQty || 0);
      return {
        challanId: row.challanId, challanNo: row.challanNo,
        customerId: row.customerId || null, customerName: row.customerName,
        invoiceId: row.invoiceId || null, invoiceNo: row.invoiceNo || '',
        dispatchDate: row.dispatchDate || null, suppliedQty,
        notified: Boolean(row.notified), notifiedAt: row.notifiedAt || null,
        notifiedByUserId: row.notifiedByUserId || null, notifiedByName: row.notifiedByName || '',
        notificationMethod: row.notificationMethod || '',
        notificationReference: row.notificationReference || '',
        notificationNotes: row.notificationNotes || '',
        recoveredQty: Math.min(suppliedQty, recoveredByChallan.get(String(row.challanId)) || 0)
      };
    });
    const dispatchRecoveredQty = updatedDispatches.reduce((sum, row) => sum + row.recoveredQty, 0);
    const invoiceOnlyRecoveredQty = (recall.affectedCustomers || []).reduce((sum, row) => {
      const linked = updatedDispatches.some(dispatch =>
        (dispatch.invoiceId && row.invoiceId && String(dispatch.invoiceId) === String(row.invoiceId)) ||
        (dispatch.invoiceNo && dispatch.invoiceNo === row.invoiceNo)
      );
      return sum + (linked ? 0 : Number(row.recoveredQty || 0));
    }, 0);
    const recoveredQty = dispatchRecoveredQty + invoiceOnlyRecoveredQty;
    const updated = await Recall.findOneAndUpdate(
      { _id: recall._id, updatedAt: recall.updatedAt },
      { $set: { affectedDispatches: updatedDispatches, recalledQty: recoveredQty } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(409).json({ error: 'Recall changed during recovery reconciliation; reload and retry', code: 'RECALL_UPDATE_CONFLICT' });
    res.json(updated);
  } catch (err) { sendInternalError(err, req, res); }
});

// PATCH /api/recalls/:id/status — Update recall status
router.patch('/:id/status', authorize('manufacturing:edit'), idempotency, validate(recallSchemas.status), async (req, res) => {
  try {
    const { status, recalledQty, closureNotes } = req.body;
    const recall = await Recall.findById(req.params.id);
    if (!recall) return res.status(404).json({ error: 'Recall not found' });

    const transitions = {
      initiated: new Set(['initiated', 'in_progress']),
      in_progress: new Set(['in_progress', 'completed']),
      completed: new Set(['completed', 'closed']),
      closed: new Set(['closed'])
    };
    if (status && (!Object.prototype.hasOwnProperty.call(transitions, recall.status) || !transitions[recall.status].has(status))) {
      return res.status(409).json({ error: 'Invalid recall status transition', code: 'INVALID_RECALL_TRANSITION' });
    }
    const nextRecalledQty = recalledQty === undefined ? Number(recall.recalledQty || 0) : Number(recalledQty);
    const totalAffectedQty = Number(recall.totalAffectedQty || 0);
    if (!Number.isFinite(nextRecalledQty) || nextRecalledQty < 0 || nextRecalledQty > totalAffectedQty) {
      return res.status(400).json({ error: 'Recalled quantity must be finite and between zero and the traced distributed quantity', code: 'INVALID_RECALL_RECONCILIATION' });
    }
    const nextStatus = status || recall.status;
    const nextClosureNotes = closureNotes === undefined ? String(recall.closureNotes || '') : String(closureNotes).trim();
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated recall reviewer identity is required' });
    if (['completed', 'closed'].includes(nextStatus)) {
      if (recall.initiatedByUserId && String(recall.initiatedByUserId) === String(actorId)) {
        return res.status(403).json({ error: 'Recall initiator cannot independently complete or close the same recall', code: 'RECALL_MAKER_CHECKER_REQUIRED' });
      }
      const affected = recall.affectedCustomers || [];
      const dispatches = recall.affectedDispatches || [];
      const notifiedDispatchCount = dispatches.filter(dispatch => dispatch.notified).length;
      const notifiedCount = affected.filter(customer => customer.notified).length + notifiedDispatchCount;
      const distributionCount = affected.length + dispatches.length;
      const dispatchRecoveredQty = dispatches.reduce((sum, dispatch) => sum + Number(dispatch.recoveredQty || 0), 0);
      const invoiceOnlyRecoveredQty = affected.reduce((sum, customer) => {
        const linked = dispatches.some(dispatch =>
          (dispatch.invoiceId && customer.invoiceId && String(dispatch.invoiceId) === String(customer.invoiceId)) ||
          (dispatch.invoiceNo && dispatch.invoiceNo === customer.invoiceNo)
        );
        return sum + (linked ? 0 : Number(customer.recoveredQty || 0));
      }, 0);
      const evidencedRecoveredQty = dispatchRecoveredQty + invoiceOnlyRecoveredQty;
      const recoveryEvidenceIncomplete = Math.abs(evidencedRecoveredQty - nextRecalledQty) > 0.0001;
      if (notifiedCount !== distributionCount || nextRecalledQty !== totalAffectedQty || recoveryEvidenceIncomplete || nextClosureNotes.trim().length < 20) {
        return res.status(409).json({
          error: 'Recall completion requires documented notification for every affected invoice, full quantity reconciliation and substantive closure notes',
          code: 'RECALL_EFFECTIVENESS_EVIDENCE_INCOMPLETE',
          affectedCustomers: affected.length,
          affectedDispatches: dispatches.length,
          notifiedCustomers: notifiedCount,
          notifiedDispatches: notifiedDispatchCount,
          dispatchRecoveredQty,
          invoiceOnlyRecoveredQty,
          evidencedRecoveredQty,
          totalAffectedQty,
          recalledQty: nextRecalledQty
        });
      }
    }

    const updated = await Recall.findOneAndUpdate({
      _id: recall._id,
      updatedAt: recall.updatedAt,
      status: recall.status
    }, {
      $set: {
        status: nextStatus,
        recalledQty: nextRecalledQty,
        closureNotes: nextClosureNotes,
        statusUpdatedByUserId: actorId,
        statusUpdatedByName: actorName,
        statusUpdatedAt: new Date()
      }
    }, { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(409).json({ error: 'Recall status or evidence changed concurrently; reload before retrying', code: 'RECALL_UPDATE_CONFLICT' });
    res.json(updated);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/recalls/:id/audit-report — Auto-generate official AYUSH Drug Inspector recall audit report JSON
router.get('/:id/audit-report', authorize('manufacturing:view'), async (req, res) => {
  try {
    const recall = await Recall.findById(req.params.id).lean();
    if (!recall) return res.status(404).json({ error: 'Recall record not found' });

    const SystemSettings = require('../../models/SystemSettings');
    const settings = await SystemSettings.findOne().lean() || {};

    const totalAffected = recall.totalAffectedQty || 0;
    const recalled = recall.recalledQty || 0;
    const reconciliationPct = totalAffected > 0 ? Number(((recalled / totalAffected) * 100).toFixed(1)) : null;
    const notifiedCount = (recall.affectedCustomers || []).filter(c => c.notified).length;
    const dispatches = recall.affectedDispatches || [];
    const notifiedDispatchCount = dispatches.filter(c => c.notified).length;
    const invoiceOnlyRecoveredQty = (recall.affectedCustomers || []).reduce((sum, customer) => {
      const linked = dispatches.some(dispatch =>
        (dispatch.invoiceId && customer.invoiceId && String(dispatch.invoiceId) === String(customer.invoiceId)) ||
        (dispatch.invoiceNo && dispatch.invoiceNo === customer.invoiceNo)
      );
      return sum + (linked ? 0 : Number(customer.recoveredQty || 0));
    }, 0);

    res.json({
      title: `Internal batch recall traceability and effectiveness report — ${recall.recallNo}`,
      reportStatus: 'INTERNAL_RECORD_NOT_A_STATUTORY_SUBMISSION',
      firmDetails: {
        ...(settings.firmName ? { name: settings.firmName } : {}),
        ...(settings.manufacturingLicenseNo ? { licenseNo: settings.manufacturingLicenseNo } : {}),
        ...(settings.gmpCertificateNo ? { gmpCertNo: settings.gmpCertificateNo } : {})
      },
      recallDetails: {
        recallNo: recall.recallNo,
        batchNo: recall.batchNo,
        productName: recall.productName,
        severityClass: recall.severity,
        reason: recall.reason,
        initiatedAt: recall.createdAt,
        initiatedBy: recall.initiatedBy,
        status: recall.status,
        closureNotes: recall.closureNotes || 'N/A',
        stockContainment: {
          applied: Boolean(recall.stockHoldApplied),
          heldStockEntryCount: Number(recall.heldStockEntryCount || 0),
          heldStockBoxes: Number(recall.heldStockBoxes || 0),
          appliedAt: recall.containmentAppliedAt || null
        }
      },
      reconciliationMetrics: {
        totalDistributedQty: totalAffected,
        recalledQty: recalled,
        unrecoveredQty: Math.max(0, totalAffected - recalled),
        reconciliationPercentage: reconciliationPct,
        reconciliationStatus: totalAffected <= 0 ? 'no_distributed_quantity_identified' :
          recalled > totalAffected ? 'over_recovered' :
            recalled === totalAffected ? 'fully_recovered' : 'partially_recovered',
        totalCustomersNotified: `${notifiedCount} of ${(recall.affectedCustomers || []).length}`,
        totalDispatchesNotified: `${notifiedDispatchCount} of ${dispatches.length}`,
        totalDispatchQty: dispatches.reduce((sum, row) => sum + Number(row.suppliedQty || 0), 0),
        recoveredFromPostedSalesReturns: dispatches.reduce((sum, row) => sum + Number(row.recoveredQty || 0), 0),
        recoveredFromInvoiceOnlyEvidence: invoiceOnlyRecoveredQty
      },
      affectedDistributionList: recall.affectedCustomers || [],
      affectedDispatchList: dispatches
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
