const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const { escapeRegex } = require('../../utils/escapeRegex');
const Doctor = require('../../models/Doctor');
const MrVisit = require('../../models/MrVisit');
const MedicalRepresentative = require('../../models/MedicalRepresentative');
const SalesHierarchyNode = require('../../models/SalesHierarchyNode');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { readListWindow } = require('../../utils/listWindow');
const {
  loadVisitCountsByDoctor,
  doctorInvoiceMatch,
  loadDoctorInvoiceTotals,
} = require('../../services/doctorInsightsService');


function parseDoctorUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const updates = {};
  const stringFields = ['name', 'clinicName', 'specialization', 'phone', 'email', 'address', 'city', 'pincode', 'preferredTime', 'areaName', 'notes'];
  for (const field of stringFields) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string' || body[field].length > 1000) return null;
    updates[field] = body[field];
  }
  if (body.category !== undefined) {
    if (!['A', 'B', 'C', ''].includes(body.category)) return null;
    updates.category = body.category;
  }
  if (body.preferredVisitDay !== undefined) {
    if (!['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', ''].includes(body.preferredVisitDay)) return null;
    updates.preferredVisitDay = body.preferredVisitDay;
  }
  for (const field of ['latitude', 'longitude', 'monthlySampleQuota']) {
    if (body[field] === undefined) continue;
    if (body[field] !== null && (typeof body[field] !== 'number' || !Number.isFinite(body[field]))) return null;
    if (field === 'monthlySampleQuota' && body[field] !== null && (!Number.isInteger(body[field]) || body[field] < 0)) return null;
    updates[field] = body[field];
  }
  for (const field of ['birthday', 'anniversary']) {
    if (body[field] === undefined) continue;
    if (body[field] !== null && (typeof body[field] !== 'string' || Number.isNaN(Date.parse(body[field])))) return null;
    updates[field] = body[field] === null ? null : new Date(body[field]);
  }
  for (const field of ['linkedContactId', 'linkedCustomerId']) {
    if (body[field] === undefined) continue;
    if (body[field] === null || body[field] === '') updates[field] = null;
    else if (typeof body[field] !== 'string' || !/^[a-fA-F0-9]{24}$/.test(body[field])) return null;
    else updates[field] = new mongoose.Types.ObjectId(body[field]);
  }
  return updates;
}

const numeric = z.union([z.number(), z.string()]);
const doctorSchemas = {
  create: z.object({
    monthlySampleQuota: numeric.nullable().optional(),
  }).passthrough(),
  update: z.object({}).passthrough(),
};

const router = express.Router();

async function getVisibleMrIds(req) {
  const role = String(req.user?.firmRole || req.user?.role || '').toLowerCase();
  if (['admin', 'owner'].includes(role)) return null;
  const userId = req.user?.id || req.user?._id;
  const managerIds = new Set();
  if (userId) {
    const nodes = await SalesHierarchyNode.find({ isActive: true }).select('userId parentUserId').lean();
    const children = new Map();
    for (const node of nodes) {
      const parent = node.parentUserId ? String(node.parentUserId) : '';
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(String(node.userId));
    }
    const queue = [String(userId)];
    while (queue.length) {
      const current = queue.shift();
      if (managerIds.has(current)) continue;
      managerIds.add(current);
      for (const child of children.get(current) || []) queue.push(child);
    }
  }
  const mrIds = new Set();
  const hasExplicitMrId = req.user?.mrId && /^[a-fA-F0-9]{24}$/.test(String(req.user.mrId));

  // The reporting-line lookup and the caller's own-MR lookup are independent
  // once the hierarchy has been resolved. Start both together to reduce the
  // access-scope cost on doctor list, event and detail requests.
  const reportsPromise = managerIds.size
    ? MedicalRepresentative.find({ reportingTo: { $in: Array.from(managerIds) } }).select('_id').lean()
    : Promise.resolve([]);
  const ownMrPromise = !hasExplicitMrId && req.user?.email
    ? MedicalRepresentative.findOne({
      email: String(req.user.email).trim().toLowerCase(),
      isActive: true
    }).select('_id').lean()
    : Promise.resolve(null);

  const [reports, ownMr] = await Promise.all([reportsPromise, ownMrPromise]);
  reports.forEach(mr => mrIds.add(String(mr._id)));
  if (hasExplicitMrId) mrIds.add(String(req.user.mrId));
  else if (ownMr) mrIds.add(String(ownMr._id));
  return Array.from(mrIds);
}

async function applyDoctorScope(req, filter) {
  const visibleMrIds = await getVisibleMrIds(req);
  if (visibleMrIds === null) return true;
  if (filter.assignedMrId && filter.assignedMrId.$eq && !visibleMrIds.includes(String(filter.assignedMrId.$eq))) return false;
  filter.assignedMrId = { $in: visibleMrIds.map(id => new mongoose.Types.ObjectId(id)) };
  return true;
}

async function canAccessDoctor(req, doctor) {
  if (!doctor) return false;
  const visibleMrIds = await getVisibleMrIds(req);
  return visibleMrIds === null || (doctor.assignedMrId && visibleMrIds.includes(String(doctor.assignedMrId)));
}

// GET /api/doctors/events — Birthday & Anniversary Reminders
router.get('/events', authorize('mr:view'), async (req, res) => {
  try {
    const eventFilter = { approvalStatus: { $nin: ['pending', 'returned_for_correction', 'rejected'] }, isActive: { $ne: false }, $or: [{ birthday: { $ne: null } }, { anniversary: { $ne: null } }] };
    if (!await applyDoctorScope(req, eventFilter)) return res.status(403).json({ error: 'Access denied' });
    const doctors = await Doctor.find(eventFilter).populate('assignedMrId', 'name phone').lean();

    const events = [];
    doctors.forEach(doc => {
      if (doc.birthday) {
        events.push({
          doctorId: doc._id,
          doctorName: doc.name,
          clinic: doc.clinicName || '',
          eventType: 'Birthday',
          date: new Date(doc.birthday),
          assignedMr: doc.assignedMrId
        });
      }
      if (doc.anniversary) {
        events.push({
          doctorId: doc._id,
          doctorName: doc.name,
          clinic: doc.clinicName || '',
          eventType: 'Anniversary',
          date: new Date(doc.anniversary),
          assignedMr: doc.assignedMrId
        });
      }
    });

    events.sort((a, b) => a.date.getTime() - b.date.getTime());
    res.json(events);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/doctors/matrix — Doctor Classification & Visit Compliance Matrix
router.get('/matrix', authorize('mr:view'), async (req, res) => {
  try {
    const { mrId } = req.query;
    if (mrId !== undefined && (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const filter = { category: { $in: ['A', 'B', 'C'] }, approvalStatus: { $nin: ['pending', 'returned_for_correction', 'rejected'] }, isActive: { $ne: false } };
    if (mrId) filter.assignedMrId = { $eq: new mongoose.Types.ObjectId(mrId) };

    // Resolve the hierarchy scope once, then reuse it for both independent reads.
    // This avoids a second hierarchy traversal and keeps doctor and visit visibility aligned.
    const visibleMrIds = await getVisibleMrIds(req);
    if (visibleMrIds !== null) {
      if (filter.assignedMrId && filter.assignedMrId.$eq &&
        !visibleMrIds.includes(String(filter.assignedMrId.$eq))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      filter.assignedMrId = { $in: visibleMrIds.map(id => new mongoose.Types.ObjectId(id)) };
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    const visitFilter = { date: { $gte: startOfMonth, $lte: endOfMonth } };
    if (visibleMrIds !== null) visitFilter.mrId = { $in: visibleMrIds.map(id => new mongoose.Types.ObjectId(id)) };

    const [doctors, { byId: visitCountsById, byName: visitCountsByName }] = await Promise.all([
      Doctor.find(filter).populate('assignedMrId', 'name code').lean(),
      loadVisitCountsByDoctor({ visitFilter })
    ]);

    const report = doctors.map(doc => {
      const requiredVisits = doc.category === 'A' ? 4 : (doc.category === 'B' ? 2 : 1);
      const idKey = doc._id.toString();
      const nameKey = doc.name.trim().toLowerCase();
      const actualVisits = visitCountsById[idKey] || visitCountsByName[nameKey] || 0;
      const compliancePct = Math.min(100, Number(((actualVisits / requiredVisits) * 100).toFixed(1)));

      return {
        _id: doc._id,
        name: doc.name,
        clinic: doc.clinicName || '',
        clinicName: doc.clinicName || '',
        category: doc.category,
        specialty: doc.specialization,
        specialization: doc.specialization,
        preferredTime: doc.preferredTime,
        assignedMr: doc.assignedMrId,
        assignedMrId: doc.assignedMrId,
        requiredVisits,
        actualVisits,
        compliancePct
      };
    });

    res.json(report);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/doctors — List doctors with search, category/assignedMrId filter, and optional pagination
router.get('/', authorize('mr:view'), async (req, res) => {
  try {
    const { search, category, assignedMrId, page, limit } = req.query;
    if (search !== undefined && (typeof search !== 'string' || search.length > 100)) return res.status(400).json({ error: 'Search must be plain text of at most 100 characters' });
    if (category !== undefined && (typeof category !== 'string' || !['A', 'B', 'C', ''].includes(category))) return res.status(400).json({ error: 'Invalid doctor category' });
    if (assignedMrId !== undefined && (typeof assignedMrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(assignedMrId))) return res.status(400).json({ error: 'Invalid assigned MR identifier' });
    const filter = { approvalStatus: { $nin: ['pending', 'returned_for_correction', 'rejected'] }, isActive: { $ne: false } };

    if (category) filter.category = { $eq: category };
    if (assignedMrId) filter.assignedMrId = { $eq: new mongoose.Types.ObjectId(assignedMrId) };

    if (search) {
      const pattern = escapeRegex(search);
      filter.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { clinicName: { $regex: pattern, $options: 'i' } },
        { specialization: { $regex: pattern, $options: 'i' } },
        { city: { $regex: pattern, $options: 'i' } },
        { areaName: { $regex: pattern, $options: 'i' } },
      ];
    }

    if (!await applyDoctorScope(req, filter)) return res.status(403).json({ error: 'Access denied' });

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10) || 50;
    const isPaginated = !isNaN(pageNum) && pageNum > 0;

    let query = Doctor.find(filter)
      .populate('assignedMrId', 'name code phone')
      .sort({ name: 1 });

    if (isPaginated) {
      query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    }

    const doctors = await query.lean();

    if (isPaginated) {
      const total = await Doctor.countDocuments(filter);
      return res.json({
        data: doctors,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      });
    }

    res.json(doctors);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/doctors/:id — Get doctor detail
router.get('/:id', authorize('mr:view'), async (req, res) => {
  try {
    const doctor = await Doctor.findById(req.params.id)
      .populate('assignedMrId', 'name code phone email')
      .populate('linkedContactId')
      .populate('linkedCustomerId')
      .lean();

    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    if (!await canAccessDoctor(req, doctor)) return res.status(403).json({ error: 'Access denied' });

    res.json(doctor);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// The MR workspace shows a doctor's visits under the doctor, newest first.
//
// The window and the summary answer different questions: the page is what the rep
// scrolls, the summary is the doctor's whole history. Summing the page would make
// "Calls: 200" mean "we stopped at 200".
// GET /api/doctors/:id/calls — one page of visits, newest first, with the doctor's totals.
router.get('/:id/calls', authorize('mr:view'), async (req, res) => {
  try {
    const doctor = await Doctor.findById(req.params.id).select('assignedMrId name').lean();
    if (!doctor) return res.status(404).json({ error: 'Doctor not found' });
    if (!await canAccessDoctor(req, doctor)) return res.status(403).json({ error: 'Access denied' });

    const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 200 });
    if (!window) return;
    const match = { doctorId: { $eq: doctor._id } };
    const totals = await MrVisit.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          calls: { $sum: 1 },
          orders: { $sum: { $cond: ['$orderTaken', 1, 0] } },
          value: { $sum: { $ifNull: ['$orderAmount', 0] } },
          lastCall: { $max: '$date' },
        },
      },
    ]);
    const items = await MrVisit.find(match)
      .sort({ date: -1, _id: -1 })
      .skip(window.skip)
      .limit(window.limit)
      .populate('mrId', 'name code')
      .lean();
    const summary = totals[0] || { calls: 0, orders: 0, value: 0, lastCall: null };
    res.set('X-Total-Count', String(summary.calls));
    res.json({
      items,
      total: summary.calls,
      page: window.page,
      limit: window.limit,
      totalPages: Math.ceil(summary.calls / window.limit),
      summary: {
        calls: summary.calls,
        orders: summary.orders,
        value: summary.value,
        lastCall: summary.lastCall || '',
      },
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/doctors/:id/rx-analytics — Prescription Revenue Analytics for a Doctor
router.get('/:id/rx-analytics', authorize('mr:view'), async (req, res) => {
  try {
    const Invoice = require('../../models/Invoice');
    const doctor = await Doctor.findById(req.params.id).lean();
    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    if (!await canAccessDoctor(req, doctor)) return res.status(403).json({ error: 'Access denied' });

    const match = doctorInvoiceMatch(doctor);
    const window = readListWindow(req, res, { defaultLimit: 100, maxLimit: 500 });
    if (!window) return;

    const [{ totalRxRevenue, invoiceCount }, invoices] = await Promise.all([
      loadDoctorInvoiceTotals(match),
      Invoice.find(match)
        .select('invoiceNo customerName amount date status')
        .sort({ date: -1, _id: -1 })
        .skip(window.skip)
        .limit(window.limit)
        .lean()
    ]);

    res.set('X-Total-Count', String(invoiceCount));
    res.json({
      doctorId: doctor._id,
      doctorName: doctor.name,
      totalRxRevenue,
      invoiceCount,
      invoices
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/doctors/:id/sample-roi — Doctor Sample ROI Report (Sample Cost vs Rx Revenue)
router.get('/:id/sample-roi', authorize('mr:view'), async (req, res) => {
  try {
    const MrSampleIssuance = require('../../models/MrSampleIssuance');
    const SampleConversion = require('../../models/SampleConversion');

    const doctor = await Doctor.findById(req.params.id).lean();
    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    if (!await canAccessDoctor(req, doctor)) return res.status(403).json({ error: 'Access denied' });

    const [invoiceTotals, issuances, conversions] = await Promise.all([
      loadDoctorInvoiceTotals(doctorInvoiceMatch(doctor)),
      MrSampleIssuance.find({ doctorId: doctor._id }).lean(),
      SampleConversion.find({ doctorId: doctor._id }).lean()
    ]);

    const convertedRecords = conversions.filter(c => c.conversionStatus === 'converted');
    const pendingRecords = conversions.filter(c => c.conversionStatus === 'pending');

    const convertedRevenue = convertedRecords.reduce((sum, c) => sum + (c.prescriptionOrderAmount || 0), 0);
    const estimatedInvoiceRevenue = invoiceTotals.totalRxRevenue;

    let totalRxRevenue = 0;
    if (convertedRecords.length > 0) {
      totalRxRevenue = convertedRevenue + (pendingRecords.length > 0 ? estimatedInvoiceRevenue : 0);
    } else {
      totalRxRevenue = estimatedInvoiceRevenue;
    }

    const invoiceCount = invoiceTotals.invoiceCount;
    const totalSampleCost = issuances.reduce((sum, iss) => sum + ((iss.qty || 0) * (iss.unitCost || 0)), 0);
    const roiRatio = totalSampleCost > 0 ? Number((totalRxRevenue / totalSampleCost).toFixed(2)) : 0;

    res.json({
      doctorId: doctor._id,
      doctorName: doctor.name,
      totalSampleCost: Number(totalSampleCost.toFixed(2)),
      totalRxRevenue: Number(totalRxRevenue.toFixed(2)),
      roiRatio,
      invoiceCount,
      sampleIssuanceCount: issuances.length
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/doctors — Create doctor
router.post('/', authorize('mr:create'), idempotency, validate(doctorSchemas.create), async (req, res) => {
  try {
    const role = String(req.user?.firmRole || req.user?.role || '').toLowerCase();
    if (!['admin', 'owner'].includes(role)) return res.status(403).json({ error: 'Doctors added by field staff must be submitted through the superior approval workflow', code: 'DOCTOR_APPROVAL_REQUIRED' });
    if (req.body?.monthlySampleQuota !== undefined && req.body.monthlySampleQuota !== null &&
        (!Number.isInteger(req.body.monthlySampleQuota) || req.body.monthlySampleQuota < 0)) {
      return res.status(400).json({ error: 'Monthly sample quota must be a non-negative whole number', code: 'INVALID_SAMPLE_QUOTA' });
    }
    const doctor = await Doctor.create({ ...req.body, approvalStatus: 'approved', isActive: true, approvedBy: req.user?.id, approvedAt: new Date() });
    const Customer = require('../../models/Customer');
    const linkedCustomer = new Customer({ name: doctor.name, company: doctor.clinicName || '', phone: doctor.phone || '', customerSegment: 'doctor', partySubType: 'doctor', customerType: 'cash', recordTracking: 'cash_ledger', paymentTerms: 'Not applicable — HCP engagement profile', tradeCategory: 'other', linkedDoctorId: doctor._id, customerLifecycleStatus: 'active' });
    await linkedCustomer.save();
    doctor.linkedCustomerId = linkedCustomer._id;
    await doctor.save();
    res.status(201).json(doctor);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the doctor request' });
  }
});

// PUT /api/doctors/:id — Update doctor
router.put('/:id', authorize('mr:edit'), idempotency, validate(doctorSchemas.update), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid doctor identifier' });
    const updates = parseDoctorUpdate(req.body);
    if (!updates || Object.keys(updates).length === 0) return res.status(400).json({ error: 'Invalid doctor update fields' });
    const role = String(req.user?.firmRole || req.user?.role || '').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(updates, 'monthlySampleQuota') && !['admin', 'owner'].includes(role)) {
      return res.status(403).json({ error: 'Only an administrator or owner may set a doctor monthly sample quota', code: 'SAMPLE_QUOTA_POLICY_AUTHORITY_REQUIRED' });
    }
    const doctor = await Doctor.findById(new mongoose.Types.ObjectId(req.params.id));
    if (doctor && !await canAccessDoctor(req, doctor)) return res.status(403).json({ error: 'Access denied' });
    if (doctor) {
      Object.assign(doctor, updates);
      await doctor.save();
    }
    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    res.json(doctor);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the doctor request' });
  }
});

// DELETE /api/doctors/:id — Delete doctor
router.delete('/:id', authorize('mr:delete'), idempotency, async (req, res) => {
  try {
    const role = String(req.user?.firmRole || req.user?.role || '').toLowerCase();
    if (!['admin', 'owner'].includes(role)) return res.status(403).json({ error: 'Only an administrator can delete a doctor record; use reassignment for field-book changes' });
    const doctor = await Doctor.findByIdAndDelete(req.params.id);
    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    res.json({ message: 'Doctor deleted successfully' });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

module.exports.getVisibleMrIds = getVisibleMrIds;
