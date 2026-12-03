const express = require('express');
const { authorize } = require('../../middleware/authorize');
const router = express.Router();
const Complaint = require('../../models/Complaint');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');

const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');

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
      const searchPattern = new RegExp(safeSearch.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\    if (status && status !== 'all') filter.status = status;
    if (type && type !== 'all') filter.type = type;
    if (search) filter.$or = [
      { customerName: new RegExp(search, 'i') },
      { complaintNo: new RegExp(search, 'i') },
      { invoiceNo: new RegExp(search, 'i') },
    ];'), 'i');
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
    res.status(500).json({ error: e.message });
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
    res.status(500).json({ error: e.message });
  }
});

// POST create complaint
router.post('/', authorize('quality:create'), validate(schemas.complaintSchema), idempotency, async (req, res) => {
  try {
    const complaintNo = await nextComplaintNo();
    const complaintData = { ...req.body, complaintNo };
    const complaint = await Complaint.create(complaintData);

    // Option 1: Check for Complaint Cluster on same batchNo
    if (complaint.batchNo) {
      const batchNoClean = complaint.batchNo.trim();
      const existingCount = await Complaint.countDocuments({ batchNo: batchNoClean });

      if (existingCount >= 2) {
        const DeviationCapa = require('../../models/DeviationCapa');
        let capa = await DeviationCapa.findOne({ batchNo: batchNoClean, deviationType: 'customer_complaint_cluster' });
        
        if (!capa) {
          const capaNo = await generateAtomicDocumentNumber('deviationNo_CAPA_CMP', 'CAPA-CMP-', 5);
          capa = await DeviationCapa.create({
            deviationNo: capaNo,
            batchNo: batchNoClean,
            batchId: complaint.batchId || null,
            deviationType: 'customer_complaint_cluster',
            description: `Customer Complaint Cluster Alert: ${existingCount} customer complaints reported on Batch ${batchNoClean} (${complaint.productName || 'Product'}).`,
            reportedBy: 'QA Auto Audit System',
            status: 'open'
          });
        }

        complaint.autoCapaTriggered = true;
        complaint.capaId = capa._id;
        await complaint.save();

        if (req.io) {
          req.io.emit('quality_alert', {
            type: 'customer_complaint_cluster',
            batchNo: batchNoClean,
            complaintCount: existingCount,
            capaNo: capa.deviationNo
          });
        }
      }
    }

    if (req.io) {
      req.io.emit('complaint_updated', { type: 'created', id: complaint._id });
    }
    res.status(201).json(complaint);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// PATCH update status / resolve
router.patch('/:id', authorize('quality:approve'), validate(schemas.complaintSchema.partial()), idempotency, async (req, res) => {
  try {
    const data = { ...req.body };
    if (data.status === 'resolved' && !data.resolvedAt) data.resolvedAt = new Date();
    const complaint = await Complaint.findByIdAndUpdate(req.params.id, data, { new: true });
    if (!complaint) return res.status(404).json({ error: 'Complaint not found' });
    if (req.io) {
      req.io.emit('complaint_updated', { type: 'updated', id: complaint._id });
    }
    res.json(complaint);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// DELETE
router.delete('/:id', authorize('quality:approve'), idempotency, async (req, res) => {
  try {
    await Complaint.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
