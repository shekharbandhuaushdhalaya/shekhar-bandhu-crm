const express = require('express');
const Doctor = require('../../../models/Doctor');
const { authorize } = require('../../../middleware/authorize');
const { requireMrQueryScope } = require('../../../middleware/requireMrScope');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { loadVisitCountsByDoctor } = require('../../../services/doctorInsightsService');

const router = express.Router();

// ─── Doctor Classification & Event Matrix ───

router.get('/doctors/matrix', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {

    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const { mrId } = req.query;
    const filter = { category: { $in: ['A', 'B', 'C'] } };
    if (mrId) filter.assignedMrId = { $eq: mrId };

    const doctors = await Doctor.find(filter)
      .populate('assignedMrId', 'name code')
      .lean();

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    const { byId, byName } = await loadVisitCountsByDoctor({
      visitFilter: { date: { $gte: startOfMonth, $lte: endOfMonth }, status: { $ne: 'cancelled' } }
    });
    // One lookup table keyed by either an id or a typed name; a visit that
    // carries both contributes to both, as it did when this was a loop.
    const visitCounts = { ...byId };
    for (const [name, count] of Object.entries(byName)) {
      visitCounts[name] = (visitCounts[name] || 0) + count;
    }

    const report = doctors.map(doc => {
      const requiredVisits = doc.category === 'A' ? 4 : (doc.category === 'B' ? 2 : 1);
      const idKey = doc._id.toString();
      const nameKey = doc.name.trim().toLowerCase();
      const actualVisits = visitCounts[idKey] || visitCounts[nameKey] || 0;
      const compliancePct = Math.min(100, Number(((actualVisits / requiredVisits) * 100).toFixed(1)));

      return {
        _id: doc._id,
        name: doc.name,
        clinic: doc.clinicName || '',
        category: doc.category,
        specialty: doc.specialization,
        specialization: doc.specialization,
        preferredTime: doc.preferredTime,
        assignedMr: doc.assignedMrId,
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

router.get('/doctors/events', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {
    const doctorFilter = {
      $or: [{ birthday: { $ne: null } }, { anniversary: { $ne: null } }]
    };
    if (req.query.mrId) doctorFilter.assignedMrId = { $eq: req.query.mrId };
    const doctors = await Doctor.find(doctorFilter).populate('assignedMrId', 'name phone').lean();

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

module.exports = router;
