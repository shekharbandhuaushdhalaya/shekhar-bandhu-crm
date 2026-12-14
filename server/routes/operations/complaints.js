const express = require('express');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const router = express.Router();
const Complaint = require('../../models/Complaint');
const Recall = require('../../models/Recall');
const DeviationCapa = require('../../models/DeviationCapa');
const { escapeRegex } = require('../../utils/escapeRegex');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');

const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

// Auto-generate complaint number atomically
async function nextComplaintNo() {
  return generateAtomicDocumentNumber('complaintNo', 'CMP', 3);
}

// GET all complaints
router.get('/', authorize('quality:view'), async (req, res) => {
  try {
    const { status, type, search } = req.query;
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const filter = {};
    if (typeof status === 'string' && status !== 'all' && status.length <= 40) filter.status = status;
    if (typeof type === 'string' && type !== 'all' && type.length <= 40) filter.type = type;
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = new RegExp(escapeRegex(safeSearch), 'i');
      filter.$or = [
        { customerName: searchPattern },
        { complaintNo: searchPattern },
        { invoiceNo: searchPattern },
      ];
    }
    const query = Complaint.find(filter).sort({ createdAt: -1 });
    if (!hasPagination) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Complaint.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (e) {
    sendInternalError(e, req, res);
  }
});

// GET /api/complaints/batch-clusters — List batch complaint clusters (batches with 2+ complaints)
router.get('/batch-clusters', authorize('quality:view'), async (req, res) => {
  try {
    const clusters = await Complaint.aggregate([
      { $match: { batchNo: { $exists: true, $ne: '' } } },
      {
        $group: {
          _id: '$batchNo',
          complaintCount: { $sum: 1 },
          productName: { $first: '$productName' },
          lastComplaintDate: { $max: '$createdAt' },
          complaints: { $push: { id: '$_id', complaintNo: '$complaintNo', customerName: '$customerName', description: '$description' } },
          autoCapaTriggered: { $max: '$autoCapaTriggered' }
        }
      },
      { $match: { complaintCount: { $gte: 2 } } },
      { $sort: { complaintCount: -1 } }
    ]);
    res.json(clusters);
  } catch (e) {
    sendInternalError(e, req, res);
  }
});

// POST create complaint
router.post('/', authorize('quality:create'), validate(schemas.complaintSchema), idempotency, async (req, res) => {
  try {
    const complaintNo = await nextComplaintNo();
    const batchNoClean = String(req.body.batchNo || '').trim();
    const description = String(req.body.description || req.body.issue || '').trim();
    if (!description) return res.status(400).json({ error: 'Complaint description is required', code: 'COMPLAINT_DESCRIPTION_REQUIRED' });
    const complaintData = {
      ...req.body,
      complaintNo,
      customerPhone: req.body.customerPhone || req.body.phone || '',
      description
    };
    delete complaintData.phone;
    delete complaintData.issue;
    const complaint = await Complaint.create(complaintData);

    const activeRecall = batchNoClean
      ? await Recall.findOne({ batchNo: batchNoClean, status: { $in: ['initiated', 'in_progress'] } }).select('_id').lean()
      : null;
    if (activeRecall) complaint.recallId = activeRecall._id;

    let capa = null;
    if (batchNoClean) {
      const existingCount = await Complaint.countDocuments({ batchNo: batchNoClean });
      if (existingCount >= 2) {
        capa = await DeviationCapa.findOne({ batchNo: batchNoClean, deviationType: 'customer_complaint_cluster' });
        if (!capa) {
          const capaNo = await generateAtomicDocumentNumber('deviationNo_CAPA_CMP', 'CAPA-CMP-', 5);
          capa = await DeviationCapa.create({
            deviationNo: capaNo,
            batchNo: batchNoClean,
            batchId: complaint.batchId || null,
            deviationType: 'customer_complaint_cluster',
            description: `Customer Complaint Cluster Alert: ${existingCount} customer complaints reported on Batch ${batchNoClean} (${complaint.productName || 'Product'}).`,
            reportedBy: 'QA Auto Audit System',
            status: 'open',
            ...(activeRecall ? { recallId: activeRecall._id } : {})
          });
        }
        complaint.autoCapaTriggered = true;
        complaint.capaId = capa._id;
      }
    }

    await complaint.save();
    if (capa) {
      const linkedComplaints = await Complaint.find({ batchNo: batchNoClean }).select('_id').lean();
      const complaintIds = (linkedComplaints || []).map(row => row._id);
      await Complaint.updateMany({ batchNo: batchNoClean }, {
        $set: { autoCapaTriggered: true, capaId: capa._id, ...(activeRecall ? { recallId: activeRecall._id } : {}) }
      });
      await DeviationCapa.updateOne({ _id: capa._id }, {
        $addToSet: { complaintIds: { $each: complaintIds } },
        ...(activeRecall ? { $set: { recallId: activeRecall._id } } : {})
      });
      if (req.io) {
        req.io.emit('quality_alert', {
          type: 'customer_complaint_cluster',
          batchNo: batchNoClean,
          complaintCount: await Complaint.countDocuments({ batchNo: batchNoClean }),
          capaNo: capa.deviationNo
        });
      }
    }

    if (req.io) req.io.emit('complaint_updated', { type: 'created', id: complaint._id });
    res.status(201).json(complaint);
  } catch (e) {
    respondWithError(res, e, req, { message: 'Unable to complete the complaint request' });
  }
});

// PATCH update status / resolve
router.patch('/:id', authorize('quality:approve'), validate(schemas.complaintSchema.partial()), idempotency, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid complaint identifier' });
    // A partial schema re-materialises defaults, so only keys the caller supplied may be applied.
    const parsed = schemas.complaintSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid complaint update fields' });
    const suppliedKeys = new Set(Object.keys(req.body || {}));
    const data = Object.fromEntries(Object.entries(parsed.data).filter(([key]) => suppliedKeys.has(key)));
    if (data.status === 'resolved' && !data.resolvedAt) data.resolvedAt = new Date();
    const complaint = await Complaint.findOne({ _id: { $eq: new mongoose.Types.ObjectId(req.params.id) } });
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });
    Object.assign(complaint, data);
    await complaint.save();
    if (req.io) {
      req.io.emit('complaint_updated', { type: 'updated', id: complaint._id });
    }
    res.json(complaint);
  } catch (e) {
    respondWithError(res, e, req, { message: 'Unable to complete the complaint request' });
  }
});

// DELETE
router.delete('/:id', authorize('quality:approve'), idempotency, async (req, res) => {
  try {
    await Complaint.findOneAndDelete({ _id: { $eq: req.params.id } });
    res.json({ success: true });
  } catch (e) {
    sendInternalError(e, req, res);
  }
});

module.exports = router;
