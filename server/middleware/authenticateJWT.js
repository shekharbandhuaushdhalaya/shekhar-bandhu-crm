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

// Every request used to cost three round trips (user, membership, sometimes a
// second membership). A page load fires a burst of parallel requests, so the
// same two documents were fetched a dozen times. A short TTL absorbs the burst
// without delaying revocation for longer than the access token itself lives;
// anything that revokes access calls invalidateAuthCache() so it is immediate.
const AUTH_CACHE_TTL_MS = 5000;
const AUTH_CACHE_MAX_ENTRIES = 5000;
const userCache = new Map();
const membershipCache = new Map();

function readCache(cache, key) {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

function writeCache(cache, key, value) {
  if (cache.size >= AUTH_CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + AUTH_CACHE_TTL_MS });
}

// Drops every cached document for a user. Call it whenever a user, their
// membership or their role changes so the next request reads fresh state.
function invalidateAuthCache(userId) {
  if (userId === undefined || userId === null) {
    userCache.clear();
    membershipCache.clear();
    return;
  }
  const prefix = String(userId);
  userCache.delete(prefix);
  for (const key of membershipCache.keys()) {
    if (key.startsWith(`${prefix}|`)) membershipCache.delete(key);
  }
}

async function authenticateJWT(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Unauthorized: No token provided', requestId: req.requestId });
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const userId = String(decoded.id);
    let dbUser = readCache(userCache, userId);
    if (dbUser === undefined) {
      dbUser = await User.findById(decoded.id).select('_id name email role canAccessCash mustChangePassword mfaEnabled passwordChangedAt').lean();
      if (dbUser) writeCache(userCache, userId, dbUser);
    }
    if (!dbUser) return res.status(401).json({ error: 'User account no longer exists' });
    if (dbUser.passwordChangedAt && (!Number.isFinite(decoded.iat) || decoded.iat * 1000 < dbUser.passwordChangedAt.getTime())) {
      return res.status(401).json({ error: 'Session is no longer valid. Please log in again.' });
    }
    const headerFirmId = req.headers['x-firm-id'];
    const tokenFirmId = decoded.firmId || null;
    const requestedFirmId = headerFirmId || tokenFirmId || null;
    let membership = null;

    const membershipKey = `${userId}|${requestedFirmId || 'default'}`;
    membership = readCache(membershipCache, membershipKey);
    if (membership === undefined) {
      membership = requestedFirmId
        ? await UserFirm.findOne({ userId: dbUser._id, firmId: requestedFirmId, active: true }).lean()
        : await UserFirm.findOne({ userId: dbUser._id, isDefault: true, active: true }).lean();
      if (!membership && !requestedFirmId) {
        membership = await UserFirm.findOne({ userId: dbUser._id, active: true }).sort({ createdAt: 1 }).lean();
      }
      // A missing membership is cached too: otherwise a user without access
      // hammers the database on every request it is rejected for.
      writeCache(membershipCache, membershipKey, membership || null);
    }
    // An explicit firm selection must never silently fall back to another firm.
    if (requestedFirmId && !membership) {
      return res.status(403).json({ error: 'You do not have access to the requested firm' });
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
module.exports = { authenticateJWT, invalidateAuthCache };