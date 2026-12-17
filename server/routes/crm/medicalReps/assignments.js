const express = require('express');
const MedicalRepresentative = require('../../../models/MedicalRepresentative');
const MrAssignment = require('../../../models/MrAssignment');
const { authorize } = require('../../../middleware/authorize');
const { escapeRegex } = require('../../../utils/escapeRegex');
const idempotency = require('../../../middleware/idempotency');
const mongoose = require('mongoose');
const { requireMrOrganizationScope } = require('../../../middleware/requireMrScope');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { requireMrRecordScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { verifyMrAccess } = require('../../../utils/medicalRepAccess');

const router = express.Router();

// ─── Flexible Portfolio / Assignment Management ───

router.get('/:mrId/assignments', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const { entityType, active = 'true', area, territory, page } = req.query;
    const hasPagination = page !== undefined;
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const filter = { mrId: { $eq: req.params.mrId } };
    if (active !== 'all') filter.isActive = active === 'true';
    if (typeof entityType === 'string' && entityType.length <= 40) filter.entityType = entityType;
    const safeArea = typeof area === 'string' ? area.trim().slice(0, 100) : '';
    const safeTerritory = typeof territory === 'string' ? territory.trim().slice(0, 100) : '';
    if (safeArea) filter.area = { $regex: escapeRegex(safeArea), $options: 'i' };
    if (safeTerritory) filter.territory = { $regex: escapeRegex(safeTerritory), $options: 'i' };
    const query = MrAssignment.find(filter).sort({ priority: 1, area: 1, entityName: 1 });
    if (!hasPagination) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((pageNum - 1) * limitNum).limit(limitNum).lean(),
      MrAssignment.countDocuments(filter)
    ]);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/:mrId/assignments', authorize('mr:edit'), requireMrParamScope(), idempotency, async (req, res) => {
  try {
    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const parsedAssignment = schemas.mrAssignmentSchema.safeParse(req.body);
    if (!parsedAssignment.success) return res.status(400).json({ error: 'Invalid medical representative assignment' });
    const assignment = await MrAssignment.create({ mrId: req.params.mrId, ...parsedAssignment.data });
    if (req.io) req.io.emit('medrep_updated', { type: 'assignment_created', mrId: req.params.mrId, id: assignment._id });
    res.status(201).json(assignment);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' }); }
});

router.put('/assignments/:assignmentId', authorize('mr:edit'), requireMrRecordScope(MrAssignment, 'assignmentId', 'Assignment'), idempotency, async (req, res) => {
  try {
    if (typeof req.params.assignmentId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.assignmentId)) return res.status(400).json({ error: 'Invalid assignment identifier' });
    const parsedUpdate = schemas.mrAssignmentUpdateSchema.safeParse(req.body);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid assignment update' });
    const assignment = await MrAssignment.findById(new mongoose.Types.ObjectId(req.params.assignmentId));
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
    Object.assign(assignment, parsedUpdate.data);
    await assignment.save();
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
    res.json(assignment);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' }); }
});

router.delete('/assignments/:assignmentId', authorize('mr:edit'), requireMrRecordScope(MrAssignment, 'assignmentId', 'Assignment'), idempotency, async (req, res) => {
  try {
    const assignment = await MrAssignment.findByIdAndUpdate(req.params.assignmentId, { isActive: false, endDate: new Date() }, { returnDocument: 'after' });
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
    res.json({ message: 'Assignment ended', assignment });
  } catch (err) { sendInternalError(err, req, res); }
});

router.get('/assignments/entity/:entityType/:entityId', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const data = await MrAssignment.find({ entityType: req.params.entityType, entityId: req.params.entityId, isActive: true }).populate('mrId', 'name code phone').lean();
    res.json(data);
  } catch (err) { sendInternalError(err, req, res); }
});

module.exports = router;
