const { verifyMrAccess } = require('../utils/medicalRepAccess');

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;
const ORGANIZATION_ROLES = new Set(['admin', 'owner']);

function canViewOrganizationMrData(user) {
  return Boolean(user && ORGANIZATION_ROLES.has(String(user.firmRole || user.role || '').toLowerCase()));
}

function requireMrOrganizationScope() {
  return function mrOrganizationScope(req, res, next) {
    if (!canViewOrganizationMrData(req.user)) return res.status(403).json({ error: 'Access denied' });
    return next();
  };
}

function requireMrQueryScope(field = 'mrId', { required = true } = {}) {
  return async function mrQueryScope(req, res, next) {
    try {
      const value = req.query?.[field];
      if (value === undefined || value === null || value === '') {
        if (required) return res.status(400).json({ error: `${field} query parameter is required` });
        if (!canViewOrganizationMrData(req.user)) return res.status(403).json({ error: 'Access denied' });
        return next();
      }
      if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
        return res.status(400).json({ error: `Invalid ${field} identifier` });
      }
      if (!(await verifyMrAccess(req, value, require('../models/MedicalRepresentative')))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function requireMrBodyScope(field = 'mrId') {
  return async function mrBodyScope(req, res, next) {
    try {
      const value = req.body?.[field];
      if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
        return res.status(400).json({ error: `Invalid ${field} identifier` });
      }
      if (!(await verifyMrAccess(req, value, require('../models/MedicalRepresentative')))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

// Scopes a route whose :mrId path segment names the representative, e.g.
// GET /mr-field/:mrId/my-day. Field users see only their own record; managers
// see their reporting line; admin and owner see the firm.
function requireMrParamScope(paramName = 'mrId') {
  return async function mrParamScope(req, res, next) {
    try {
      const id = req.params?.[paramName];
      if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
        return res.status(400).json({ error: 'Invalid medical representative identifier' });
      }
      if (!(await verifyMrAccess(req, id, require('../models/MedicalRepresentative')))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function requireMrRecordScope(Model, paramName, label = 'Record', mrIdPath = 'mrId') {
  if (!Model || typeof Model.findById !== 'function') throw new TypeError('A Mongoose model is required for MR record scope');
  return async function mrRecordScope(req, res, next) {
    try {
      const id = req.params?.[paramName];
      if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
        return res.status(400).json({ error: `Invalid ${label.toLowerCase()} identifier` });
      }
      const record = await Model.findById(id).select(mrIdPath).lean();
      if (!record) return res.status(404).json({ error: `${label} not found` });
      const targetMrId = mrIdPath === '_id' ? record._id : record[mrIdPath];
      if (!targetMrId || !(await verifyMrAccess(req, targetMrId, require('../models/MedicalRepresentative')))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      req.mrScopedRecord = record;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  canViewOrganizationMrData,
  requireMrBodyScope,
  requireMrOrganizationScope,
  requireMrQueryScope,
  requireMrRecordScope,
  requireMrParamScope
};
