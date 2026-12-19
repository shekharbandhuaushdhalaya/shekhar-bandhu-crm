const express = require('express');
const { sendInternalError } = require('../../../utils/sendInternalError');
const BatchProduction = require('../../../models/BatchProduction');
const Vendor = require('../../../models/Vendor');
const idempotency = require('../../../middleware/requiredIdempotency');
const mongoose = require('mongoose');
const { authorize } = require('../../../middleware/authorize');
const { generateAtomicDocumentNumber } = require('../../../utils/documentCounter');
const { safeMessage } = require('../../../utils/httpErrors');
const { validate } = require('../../../middleware/validate');
const bpSchemas = require('../../../validation/batchProductionSchemas');

const router = express.Router();

// ─── FEATURE 12: Job-Work & Loan-License Manufacturing Module ───

// GET /api/batch-productions/job-work-summary — Ledger summary of outsourcing job work
router.get('/job-work-summary', authorize('manufacturing:view'), async (req, res) => {
  try {
    const jobBatches = await BatchProduction.find({ productionType: 'job_work' })
      .populate('jobWorkerId', 'name phone vendorType')
      .populate('productId', 'name')
      .sort({ createdAt: -1 })
      .lean();

    let totalJobWorkCharges = 0;
    let totalDispatched = 0;
    let totalReceived = 0;

    const summaryList = jobBatches.map(b => {
      totalJobWorkCharges += (b.jobWorkCharges || 0);
      totalDispatched += (b.expectedYieldQty || b.plannedQty || 0);
      totalReceived += (b.receivedYieldQty || 0);

      return {
        _id: b._id,
        batchNo: b.batchNo,
        productName: b.productId ? b.productId.name : 'N/A',
        jobWorkerName: b.jobWorkerName || (b.jobWorkerId ? b.jobWorkerId.name : 'Third-Party Vendor'),
        jobWorkStatus: b.jobWorkStatus || 'pending',
        challanRef: b.jobWorkerChallanRef,
        dispatchedAt: b.dispatchedAt,
        expectedYieldQty: b.expectedYieldQty || b.plannedQty,
        receivedYieldQty: b.receivedYieldQty,
        conversionLossPct: b.conversionLossPct,
        jobWorkCharges: b.jobWorkCharges || 0
      };
    });

    res.json({
      totalJobWorkOrders: jobBatches.length,
      totalJobWorkCharges,
      averageConversionLossPct: totalDispatched > 0 ? Number((((totalDispatched - totalReceived) / totalDispatched) * 100).toFixed(2)) : 0,
      orders: summaryList
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/batch-productions/:id/job-work/dispatch — Dispatch raw materials/bulk to job worker vendor
router.post('/:id/job-work/dispatch', authorize('manufacturing:edit'), idempotency, validate(bpSchemas.jobWorkDispatch), async (req, res) => {
  try {
    const { jobWorkerId, jobWorkerName, expectedYieldQty, jobWorkCharges } = req.body || {};
    if (!/^[a-f0-9]{24}$/i.test(String(req.params.id || ''))) {
      return res.status(400).json({ error: 'A valid batch identifier is required', code: 'INVALID_BATCH_ID' });
    }
    if (jobWorkerId !== undefined && jobWorkerId !== null &&
        (typeof jobWorkerId !== 'string' || !/^[a-f0-9]{24}$/i.test(jobWorkerId))) {
      return res.status(400).json({ error: 'jobWorkerId must be a valid vendor identifier', code: 'INVALID_JOB_WORKER' });
    }
    if (jobWorkerName !== undefined &&
        (typeof jobWorkerName !== 'string' || !jobWorkerName.trim() || jobWorkerName.trim().length > 120)) {
      return res.status(400).json({ error: 'jobWorkerName must be 1–120 characters', code: 'INVALID_JOB_WORKER_NAME' });
    }

    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production record not found' });
    if (batch.jobWorkStatus !== 'pending') {
      return res.status(409).json({ error: 'Only a pending job-work batch can be dispatched', code: 'JOB_WORK_ALREADY_DISPATCHED' });
    }
    const expected = expectedYieldQty === undefined ? Number(batch.plannedQty) : Number(expectedYieldQty);
    const charges = jobWorkCharges === undefined ? 0 : Number(jobWorkCharges);
    if (!Number.isFinite(expected) || expected <= 0 || !Number.isFinite(charges) || charges < 0) {
      return res.status(400).json({ error: 'Expected yield must be positive and job-work charges must be non-negative', code: 'INVALID_JOB_WORK_QUANTITY' });
    }
    if (jobWorkerId) {
      const vendorId = new mongoose.Types.ObjectId(jobWorkerId);
      const vendor = await Vendor.findOne({ _id: vendorId }).select('_id').lean();
      if (!vendor) return res.status(400).json({ error: 'Selected job worker vendor does not exist', code: 'JOB_WORKER_NOT_FOUND' });
    }

    const challanNo = await generateAtomicDocumentNumber('jobWorkChallanNo', 'JW-CHALLAN-', 6);
    const dispatchedAt = new Date();
    const update = {
      productionType: 'job_work',
      jobWorkStatus: 'dispatched_to_vendor',
      jobWorkerName: (jobWorkerName || batch.jobWorkerName || 'Contract Manufacturer').trim(),
      jobWorkerChallanRef: challanNo,
      dispatchedAt,
      expectedYieldQty: expected,
      jobWorkCharges: charges,
      jobWorkDispatchedBy: req.user?.id || null
    };
    if (jobWorkerId) update.jobWorkerId = jobWorkerId;
    const dispatched = await BatchProduction.findOneAndUpdate(
      { _id: batch._id, jobWorkStatus: 'pending' },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );
    if (!dispatched) {
      return res.status(409).json({ error: 'Batch job-work state changed during dispatch; reload before retrying', code: 'JOB_WORK_DISPATCH_CONCURRENT_UPDATE' });
    }

    res.json({
      success: true,
      message: `Job Work material dispatched to ${dispatched.jobWorkerName} under Delivery Challan ${challanNo}`,
      challanNo,
      batch: dispatched
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: safeMessage(err, 'Unable to complete the batch operation'), code: err.code || 'JOB_WORK_DISPATCH_FAILED' });
  }
});

// POST /api/batch-productions/:id/job-work/receive — Record cumulative received bulk/finished goods & conversion loss
router.post('/:id/job-work/receive', authorize('manufacturing:edit'), idempotency, validate(bpSchemas.jobWorkReceive), async (req, res) => {
  try {
    const { receivedYieldQty, jobWorkerCertificateRef, coaDocumentRef, status } = req.body || {};
    if (!/^[a-f0-9]{24}$/i.test(String(req.params.id || ''))) {
      return res.status(400).json({ error: 'A valid batch identifier is required', code: 'INVALID_BATCH_ID' });
    }
    if (status !== undefined) {
      return res.status(400).json({ error: 'Job-work receipt status is calculated from received quantity and cannot be supplied', code: 'INVALID_JOB_WORK_STATUS' });
    }
    for (const [field, value] of [['jobWorkerCertificateRef', jobWorkerCertificateRef], ['coaDocumentRef', coaDocumentRef]]) {
      if (value !== undefined && (typeof value !== 'string' || value.trim().length > 200)) {
        return res.status(400).json({ error: field + ' must be text of at most 200 characters', code: 'INVALID_JOB_WORK_DOCUMENT_REFERENCE' });
      }
    }
    const received = Number(receivedYieldQty);
    if (receivedYieldQty === undefined || receivedYieldQty === null || !Number.isFinite(received) || received <= 0) {
      return res.status(400).json({ error: 'receivedYieldQty must be a positive finite number', code: 'INVALID_RECEIVED_YIELD' });
    }

    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production record not found' });
    if (!['dispatched_to_vendor', 'received_partially'].includes(batch.jobWorkStatus)) {
      return res.status(409).json({ error: 'Only dispatched or partially received job-work batches can record a receipt', code: 'JOB_WORK_NOT_RECEIVABLE' });
    }
    const previousReceived = Number(batch.receivedYieldQty || 0);
    if (received < previousReceived) {
      return res.status(400).json({ error: 'Cumulative received yield cannot be lower than the quantity already recorded', code: 'JOB_WORK_RECEIPT_CANNOT_DECREASE' });
    }
    const expected = Number(batch.expectedYieldQty || batch.plannedQty);
    if (!Number.isFinite(expected) || expected <= 0) {
      return res.status(409).json({ error: 'The dispatched batch has no valid expected yield', code: 'INVALID_EXPECTED_YIELD' });
    }
    const lossQty = Math.max(0, expected - received);
    const lossPct = Number(((lossQty / expected) * 100).toFixed(2));
    const nextStatus = received >= expected ? 'received_fully' : 'received_partially';
    const update = {
      receivedYieldQty: received,
      actualYieldQty: received,
      conversionLossPct: lossPct,
      jobWorkStatus: nextStatus
    };
    if (jobWorkerCertificateRef !== undefined) update.jobWorkerCertificateRef = jobWorkerCertificateRef.trim();
    if (coaDocumentRef !== undefined) update.coaDocumentRef = coaDocumentRef.trim();

    const receivedBatch = await BatchProduction.findOneAndUpdate(
      { _id: batch._id, jobWorkStatus: batch.jobWorkStatus, receivedYieldQty: previousReceived },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );
    if (!receivedBatch) {
      return res.status(409).json({ error: 'Job-work receipt changed concurrently; reload and reconcile the cumulative received quantity', code: 'JOB_WORK_RECEIPT_CONCURRENT_UPDATE' });
    }

    res.json({
      success: true,
      message: `Received cumulative quantity of ${received} units from Job Worker. Conversion Loss: ${lossPct}%`,
      batch: receivedBatch
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: safeMessage(err, 'Unable to complete the batch operation'), code: err.code || 'JOB_WORK_RECEIVE_FAILED' });
  }
});

module.exports = router;
