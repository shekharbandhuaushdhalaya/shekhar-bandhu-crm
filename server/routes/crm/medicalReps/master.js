const express = require('express');
const MedicalRepresentative = require('../../../models/MedicalRepresentative');
const MrAssignment = require('../../../models/MrAssignment');
const MrSampleBag = require('../../../models/MrSampleBag');
const MrSampleReturn = require('../../../models/MrSampleReturn');
const { REPORT_LIMIT } = require('../../../services/mrSampleStockExceptions');
const Recall = require('../../../models/Recall');
const SalesHierarchyNode = require('../../../models/SalesHierarchyNode');
const { authorize } = require('../../../middleware/authorize');
const { buildMrSampleStockExceptionReport } = require('../../../services/mrSampleStockExceptions');
const { escapeRegex } = require('../../../utils/escapeRegex');
const { generateAtomicDocumentNumber } = require('../../../utils/documentCounter');
const idempotency = require('../../../middleware/idempotency');
const logger = require('../../../utils/logger');
const mongoose = require('mongoose');
const { parsePagination } = require('../../../utils/pagination');
const { requireMrOrganizationScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');
const { verifyMrAccess } = require('../../../utils/medicalRepAccess');

const router = express.Router();

// ─── MR Master CRUD ───

router.get('/', authorize('mr:view'), async (req, res) => {
  try {
    const { search, active } = req.query;
    // The simple query parser exposes "search[$ne]" as a literal key rather than a nested object.
    const nestedSearch = Object.keys(req.query || {}).some(key => key.startsWith('search['));
    if (nestedSearch || (search !== undefined && (typeof search !== 'string' || search.length > 100))) {
      return res.status(400).json({ error: 'Medical representative search must be text of at most 100 characters', code: 'INVALID_MR_SEARCH' });
    }
    if (active !== undefined && (typeof active !== 'string' || !['true', 'false'].includes(active))) {
      return res.status(400).json({ error: 'active must be true or false', code: 'INVALID_MR_ACTIVE_FILTER' });
    }
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const pagination = parsePagination(req.query, { defaultLimit: hasPagination ? 25 : 1000, maxLimit: 1000 });
    const filter = {};
    if (active === 'true') filter.isActive = true;
    if (active === 'false') filter.isActive = false;
    if (search) {
      filter.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { phone: { $regex: escapeRegex(search), $options: 'i' } },
        { code: { $regex: escapeRegex(search), $options: 'i' } },
        { territory: { $regex: escapeRegex(search), $options: 'i' } },
      ];
    }
    const [items, total] = await Promise.all([
      MedicalRepresentative.find(filter)
        .populate('reportingTo', 'name email')
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      MedicalRepresentative.countDocuments(filter),
    ]);
    res.set('X-Total-Count', String(total));
    if (!hasPagination && total > pagination.limit) {
      res.set('X-Results-Truncated', 'true');
      logger.warn(JSON.stringify({
        level: 'warn', event: 'mr_master_list_ceiling_reached',
        requestId: req.requestId, path: req.path, total, limit: pagination.limit
      }));
    }
    res.json(hasPagination
      ? { items, total, page: pagination.page, limit: pagination.limit, totalPages: Math.ceil(total / pagination.limit) }
      : items);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

router.post('/', authorize('mr:create'), validate(schemas.medicalRepSchema), idempotency, async (req, res) => {
  try {
    const data = { ...req.body };
    const actorId = String(req.user?._id || req.user?.id || '');
    const actorRole = String(req.user?.firmRole || req.user?.role || '').toLowerCase();
    if (!['admin', 'owner'].includes(actorRole)) {
      if (!/^[a-fA-F0-9]{24}$/.test(actorId)) {
        return res.status(403).json({ error: 'A configured reporting superior is required to create an MR' });
      }
      const seat = await SalesHierarchyNode.findOne({ userId: actorId, isActive: true }).lean();
      if (!seat) return res.status(403).json({ error: 'Only a configured reporting superior can create an MR' });
      if (data.reportingTo && String(data.reportingTo) !== actorId) {
        return res.status(403).json({ error: 'A superior cannot forge another reporting line' });
      }
      const territory = typeof data.territory === 'string' ? data.territory.trim() : '';
      const allowedTerritories = Array.isArray(seat.territories) ? seat.territories.map(value => String(value).trim()) : [];
      if (!territory || !allowedTerritories.includes(territory)) {
        return res.status(403).json({ error: 'The MR territory is outside your configured management scope' });
      }
      data.reportingTo = actorId;
      data.territory = territory;
      data.territories = [territory];
      data.territoryHistory = [{
        territory,
        territories: [territory],
        reportingTo: actorId,
        changedBy: actorId,
        reason: 'MR created within the superior assigned territory',
        effectiveAt: new Date()
      }];
    }
    if (!data.code || !data.code.trim()) {
      data.code = await generateAtomicDocumentNumber('medicalRepresentativeCode', 'MR-', 4);
    }
    const mr = await MedicalRepresentative.create(data);
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'created', id: mr._id });
    }
    res.status(201).json(mr);
  } catch (err) {
    if (err.code === 11000) {
      const isCode = err.keyPattern && err.keyPattern.code;
      const isPhone = err.keyPattern && err.keyPattern.phone;
      const fieldMsg = isCode ? 'code' : (isPhone ? 'phone number' : 'unique key');
      return res.status(400).json({ error: `A Medical Representative with this ${fieldMsg} already exists.` });
    }
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// Organization-level exception queue for field sample custody. Only firm admins/owners
// may view cross-MR data; tenant plugins scope every source query to the active firm.
router.get('/sample-stock-exceptions', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const [bags, returns, recalls] = await Promise.all([
      MrSampleBag.find({ qty: { $gt: 0 } }).sort({ updatedAt: 1, _id: 1 }).limit(REPORT_LIMIT + 1)
        .populate('mrId', 'name code').populate('productId', 'name sku').lean(),
      MrSampleReturn.find({ status: 'quarantined' }).sort({ returnedAt: 1, _id: 1 }).limit(REPORT_LIMIT + 1)
        .populate('mrId', 'name code').populate('items.productId', 'name sku').lean(),
      Recall.find({ status: { $in: ['initiated', 'in_progress'] } }).select('productId batchNo status').limit(REPORT_LIMIT + 1).lean()
    ]);
    const truncated = {
      fieldBags: bags.length > REPORT_LIMIT,
      quarantinedReturns: returns.length > REPORT_LIMIT,
      activeRecalls: recalls.length > REPORT_LIMIT
    };
    const report = buildMrSampleStockExceptionReport({
      bags: bags.slice(0, REPORT_LIMIT),
      returns: returns.slice(0, REPORT_LIMIT),
      recalls: recalls.slice(0, REPORT_LIMIT),
      limit: REPORT_LIMIT
    });
    const truncation = { ...truncated, reportRows: report.truncated };
    res.json({ ...report, truncated: truncation, complete: !Object.values(truncation).some(Boolean) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/:id', authorize('mr:view'), async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next();
  try {
    if (!(await verifyMrAccess(req, req.params.id, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const mr = await MedicalRepresentative.findById(req.params.id)
      .populate('reportingTo', 'name email')
      .lean();
    if (!mr) return res.status(404).json({ error: 'MR not found' });
    res.json(mr);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.put('/:id', authorize('mr:edit'), validate(schemas.medicalRepSchema.partial()), idempotency, async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (!(await verifyMrAccess(req, req.params.id, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    // A partial schema re-materialises defaults, so only keys the caller supplied may be applied.
    const parsedUpdate = schemas.medicalRepSchema.partial().safeParse(req.body);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid medical representative update' });
    const suppliedKeys = new Set(Object.keys(req.body || {}));
    const updateData = Object.fromEntries(Object.entries(parsedUpdate.data).filter(([key]) => suppliedKeys.has(key)));
    const mr = await MedicalRepresentative.findById(new mongoose.Types.ObjectId(req.params.id));
    if (!mr) return res.status(404).json({ error: 'MR not found' });
    Object.assign(mr, updateData);
    await mr.save();
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    // Revoke system user access if deactivated
    if (updateData.isActive === false) {
      const User = require('../../../models/User');
      if (mr.email) {
        await User.updateMany({ email: mr.email.toLowerCase() }, { canAccessCash: false, role: 'disabled' });
      }
    }

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'updated', id: mr._id });
    }
    res.json(mr);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

router.delete('/:id', authorize('mr:delete'), idempotency, async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid medical representative identifier' });
    }
    if (!(await verifyMrAccess(req, req.params.id, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const mr = await MedicalRepresentative.findById(req.params.id);
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    // Preserve field, financial and sample evidence. Deactivation revokes access
    // without destroying the records needed for audit, returns or reconciliation.
    const deactivatedAt = mr.deactivatedAt || new Date();
    mr.isActive = false;
    mr.deactivatedAt = deactivatedAt;
    const actorId = req.user?._id || req.user?.id;
    if (!mr.deactivatedBy && typeof actorId === 'string' && /^[a-fA-F0-9]{24}$/.test(actorId)) {
      mr.deactivatedBy = actorId;
    }
    await mr.save();

    const User = require('../../../models/User');
    if (mr.email) {
      await User.updateMany(
        { email: mr.email.toLowerCase() },
        { $set: { canAccessCash: false, role: 'disabled', activeSessions: [], passwordChangedAt: deactivatedAt } }
      );
    }
    await MrAssignment.updateMany(
      { mrId: mr._id, isActive: true },
      { $set: { isActive: false, endDate: deactivatedAt } }
    );

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'deactivated', id: mr._id });
    }
    res.json({ message: 'MR deactivated; operational history retained', mr });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
