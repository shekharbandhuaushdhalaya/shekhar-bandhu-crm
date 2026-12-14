const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const config = require('../src/config');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const { runWithTenant } = require('../utils/tenantContext');
const { trackAgentActivity } = require('../utils/agentTracker');
const { logServerError } = require('../utils/sendInternalError');

// Apply a per-user quota after JWT and active firm membership validation. The key
// includes the selected firm so switching firms cannot consume another firm's quota.
const authenticatedUserRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: config.authenticatedUserRateLimitPerMinute,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => `firm:${req.user?.firmId || 'none'}:user:${req.user?.id || 'unknown'}`,
  message: { error: 'Your account has sent too many requests. Please try again shortly.' },
});

// The firm limiter prevents one tenant from exhausting shared API capacity across
// many accounts or IP addresses. Keep its key tenant-scoped.
const firmRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.firmId
    ? `firm:${req.user.firmId}`
    : `user:${req.user?.id || 'unknown'}`,
  message: { error: 'This firm has sent too many requests. Please try again shortly.' },
});

async function authenticateJWT(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Unauthorized: No token provided', requestId: req.requestId });
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const dbUser = await User.findById(decoded.id).select('_id name email role canAccessCash mustChangePassword mfaEnabled passwordChangedAt').lean();
    if (!dbUser) return res.status(401).json({ error: 'User account no longer exists' });
    if (dbUser.passwordChangedAt && (!Number.isFinite(decoded.iat) || decoded.iat * 1000 < dbUser.passwordChangedAt.getTime())) {
      return res.status(401).json({ error: 'Session is no longer valid. Please log in again.' });
    }
    const headerFirmId = req.headers['x-firm-id'];
    const tokenFirmId = decoded.firmId || null;
    const requestedFirmId = headerFirmId || tokenFirmId || null;
    let membership = null;

    if (requestedFirmId) {
      membership = await UserFirm.findOne({
        userId: dbUser._id,
        firmId: requestedFirmId,
        active: true
      }).lean();
      // An explicit firm selection must never silently fall back to another firm.
      if (!membership) {
        return res.status(403).json({ error: 'You do not have access to the requested firm' });
      }
    } else {
      membership = await UserFirm.findOne({ userId: dbUser._id, isDefault: true, active: true }).lean();
      if (!membership) membership = await UserFirm.findOne({ userId: dbUser._id, active: true }).sort({ createdAt: 1 }).lean();
    }

    if (config.enforceTenancy && !membership) return res.status(403).json({ error: 'No active firm membership' });
    const firmId = membership?.firmId || null;
    req.user = { ...dbUser, id: String(dbUser._id), firmId: firmId ? String(firmId) : null, firmRole: membership?.role || dbUser.role, role: membership?.role || dbUser.role };
    trackAgentActivity(dbUser._id, req);
    return runWithTenant({ firmId, userId: String(dbUser._id) }, () =>
      authenticatedUserRateLimiter(req, res, () => firmRateLimiter(req, res, next))
    );
  } catch (error) {
    // A malformed or expired token is the caller's problem; anything else (a
    // database outage, a membership query failing) is ours and must not be
    // reported as an authentication failure.
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(403).json({ error: 'Forbidden: Invalid or expired token', requestId: req.requestId });
    }
    logServerError(error, req);
    return res.status(503).json({ error: 'Authentication is temporarily unavailable', requestId: req.requestId });
  }
}
module.exports = { authenticateJWT };