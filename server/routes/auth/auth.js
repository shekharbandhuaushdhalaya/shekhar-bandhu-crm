const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const Firm = require('../../models/Firm');
const UserFirm = require('../../models/UserFirm');
const RefreshSession = require('../../models/RefreshSession');
const Otp = require('../../models/Otp');
const { trackAgentActivity } = require('../../utils/agentTracker');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const schemas = require('../../validation/schemas');
const { authenticateJWT, invalidateAuthCache } = require('../../middleware/authenticateJWT');
const { sendWhatsAppNotification } = require('../../utils/whatsappService');
const { setRefreshCookie, clearRefreshCookie, readRefreshCookie } = require('../../utils/refreshCookie');

// Shape-only schemas. Presence checks keep their exact messages and status codes
// (401 for a missing refresh token, 400 for a bad phone, 429 for OTP attempts).
const authSchemas = {
  refresh: z.object({ refreshToken: z.string().optional() }).passthrough().default({}),
  logout: z.object({ refreshToken: z.string().optional() }).passthrough().default({}),
  firmSwitch: z.object({ firmId: z.union([z.string(), z.number()]).optional() }).passthrough().default({}),
  whatsappOtpSend: z.object({ phone: z.string().optional() }).passthrough(),
  whatsappOtpVerify: z.object({ phone: z.string().optional(), code: z.union([z.string(), z.number()]).optional() }).passthrough(),
  forgotPassword: z.object({ email: z.string().optional() }).passthrough(),
  resetPassword: z.object({
    email: z.string().optional(),
    code: z.union([z.string(), z.number()]).optional(),
    newPassword: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();
const config = require('../../src/config');
const JWT_SECRET = config.jwtSecret;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set. Please set it in .env');
}


function normalizeAuthEmail(value) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function toFirmObjectId(value) {
  if (typeof value !== 'string' || !/^[a-fA-F0-9]{24}$/.test(value)) return null;
  return mongoose.Types.ObjectId.createFromHexString(value);
}

function hashRefreshToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function hashPasswordResetCode(code) {
  return crypto.createHmac('sha256', JWT_SECRET).update(`password-reset:${code}`).digest('hex');
}
function safeHashEqual(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length || !/^[a-f0-9]+$/i.test(left)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}
function issueRefreshToken({ userId, firmId, req }) {
  const raw = crypto.randomBytes(48).toString('base64url');
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + config.refreshTokenTtlDays * 86400000);
  return RefreshSession.create({ userId, firmId: firmId || null, tokenHash: hashRefreshToken(raw), sessionId, expiresAt, userAgent: req.headers['user-agent'] || '', ipAddress: req.ip || '' }).then(() => raw);
}
function issueAccessToken(user, firmId, firmRole) {
  return jwt.sign({ id: user._id, name: user.name, email: user.email, role: firmRole || user.role, firmRole: firmRole || user.role, firmId: firmId || null, canAccessCash: user.canAccessCash, mustChangePassword: user.mustChangePassword }, JWT_SECRET, { expiresIn: config.accessTokenTtl });
}

const authenticateToken = authenticateJWT;

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Please wait before trying again.' },
});

// POST /api/auth/register — Create a user (Admin/system route with bootstrap protection)
router.post('/register', validate(schemas.userSchema), async (req, res) => {
  try {
    const adminExists = await User.exists({ role: 'admin' });
    if (!adminExists && config.isProduction) {
      return res.status(403).json({
        error: 'Public first-admin registration is disabled in production. Use npm run bootstrap:admin with BOOTSTRAP_ADMIN_CONFIRM=YES.',
        code: 'PRODUCTION_BOOTSTRAP_REQUIRED'
      });
    }
    
    if (adminExists) {
      // Authenticate token manually
      const authHeader = req.headers['authorization'];
      const token = authHeader && authHeader.split(' ')[1];
      if (!token) {
        return res.status(401).json({ error: 'Authentication required. Admin registration is locked.' });
      }
      
      let decoded;
      try {
        decoded = jwt.verify(token, JWT_SECRET);
      } catch {
        return res.status(403).json({ error: 'Invalid or expired token' });
      }
      
      if (!decoded.id || !decoded.firmId) {
        return res.status(403).json({ error: 'A current firm-scoped staff session is required to create users.' });
      }
      const [actor, membership] = await Promise.all([
        User.findById(decoded.id).select('_id name email').lean(),
        UserFirm.findOne({ userId: decoded.id, firmId: decoded.firmId, active: true }).lean(),
      ]);
      if (!actor || !membership) {
        return res.status(403).json({ error: 'Your firm membership is no longer active.' });
      }
      req.user = { ...decoded, firmId: String(membership.firmId), firmRole: membership.role, role: membership.role };
      trackAgentActivity(decoded.id, req);

      // Check permissions against the actor's current firm membership, never a stale JWT role.
      const { getRolePermissions } = require('../../middleware/authorize');
      const rolePermissions = await getRolePermissions(membership.role, membership.firmId);
      const { hasPermission } = require('../../utils/permissions');
      if (!hasPermission(rolePermissions, 'user:create')) {
        return res.status(403).json({ error: 'Access denied. Required permission: user:create' });
      }
    }

    const { name, password, role, canAccessCash } = req.body;
    const email = normalizeAuthEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: 'A valid email address is required' });

    // Check if user already exists
    const existing = await User.findOne({ email }).lean();
    if (existing) {
      return res.status(400).json({ error: 'User already exists' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Default canAccessCash to true for admins, otherwise false or request parameter
    const defaultCanAccessCash = role === 'admin' ? true : (canAccessCash || false);

    const user = await User.create({ name, email, password: hashedPassword, role: role || 'agent', canAccessCash: defaultCanAccessCash });
    if (req.user?.firmId) {
      await UserFirm.create({ userId: user._id, firmId: req.user.firmId, role: role || 'agent', isDefault: true });
    }

    res.status(201).json({
      message: 'User registered successfully',
      user: { id: user._id, name: user.name, email: user.email, role: user.role, canAccessCash: user.canAccessCash }
    });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// POST /api/auth/login — Authenticate user
router.post('/login', validate(schemas.loginSchema), async (req, res) => {
  try {
    const email = normalizeAuthEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) return res.status(400).json({ error: 'Invalid email or password' });

    const user = await User.findOne({ email }).lean();
    if (!user) {
      const { logAction } = require('../../utils/auditLogger');
      await logAction({
        userEmail: email,
        action: 'LOGIN_FAILED',
        description: `Failed login attempt for unregistered email: ${email}`,
        req
      });
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(429).json({ error: 'Account temporarily locked after repeated failed logins. Please try again later.' });
    }
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + Math.min(30, Math.pow(2, attempts - 5)) * 60 * 1000) : null;
      await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: attempts, lockedUntil } });
      const { logAction } = require('../../utils/auditLogger');
      await logAction({
        userId: user._id,
        userName: user.name,
        userEmail: user.email,
        action: 'LOGIN_FAILED',
        description: `Failed login attempt (incorrect password) for email: ${email}`,
        req
      });
      return res.status(400).json({ error: 'Invalid email or password' });
    }

    const requestedFirmId = req.body?.firmId ? toFirmObjectId(req.body.firmId) : null;
    if (req.body?.firmId && !requestedFirmId) return res.status(400).json({ error: 'A valid firm identifier is required' });

    // If MFA is enabled, issue a short-lived mfaToken instead of full session.
    // Preserve the firm selected on the login form so MFA cannot silently fall
    // back to a different default firm for multi-tenant users.
    const fullUser = await User.findById(user._id).select('+mfaSecret');
    if (fullUser.mfaEnabled) {
      if (requestedFirmId) {
        const requestedMembership = await UserFirm.findOne({ userId: user._id, firmId: requestedFirmId, active: true }).lean();
        if (!requestedMembership) return res.status(403).json({ error: 'You do not have access to the selected firm' });
      }
      const mfaToken = jwt.sign(
        { id: user._id, firmId: requestedFirmId, mfaPending: true },
        JWT_SECRET,
        { expiresIn: '5m' }
      );
      return res.json({
        mfaRequired: true,
        mfaToken,
        user: { id: user._id, name: user.name, email: user.email, role: user.role }
      });
    }

    await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0, lockedUntil: null } });

    let membership = requestedFirmId ? await UserFirm.findOne({ userId: user._id, firmId: requestedFirmId, active: true }).lean() : null;
    if (!membership) membership = await UserFirm.findOne({ userId: user._id, isDefault: true, active: true }).lean();
    if (!membership) membership = await UserFirm.findOne({ userId: user._id, active: true }).sort({ createdAt: 1 }).lean();
    if (!membership) {
      if (config.isProduction) {
        return res.status(403).json({ error: 'No active firm membership. Complete controlled production setup before login.' });
      }
      const firm = await Firm.create({ name: 'Default Firm' });
      membership = await UserFirm.create({ userId: user._id, firmId: firm._id, role: user.role, isDefault: true });
    }
    // A role that can change a role, a permission or a regulated record should not sign
    // in with a password alone. The policy is checked here, after the membership is
    // resolved, because the effective role at login is the firm membership's role, not
    // the user record's.
    const { mfaEnforcement, mfaRequiredRoles } = require('../../utils/featureFlags');
    const mfaMode = mfaEnforcement();
    const effectiveRole = String(membership.role || user.role || '').toLowerCase();
    const mfaRequiredForRole = mfaRequiredRoles().includes(effectiveRole);
    let mfaEnrollmentRequired = false;
    if (mfaRequiredForRole && mfaMode !== 'off') {
      if (mfaMode === 'block') {
        const { logAction } = require('../../utils/auditLogger');
        await logAction({
          userId: user._id,
          userName: user.name,
          userEmail: user.email,
          action: 'LOGIN_BLOCKED_MFA',
          description: `Login refused: role ${effectiveRole} requires MFA enrolment (MFA_ENFORCEMENT=block)`,
          req
        });
        return res.status(403).json({
          error: 'This account needs two-factor authentication before it can sign in. Ask the owner to send an enrolment link, or sign in with an account that already has it.',
          mfaEnrollmentRequired: true,
          role: effectiveRole
        });
      }
      mfaEnrollmentRequired = true;
      const { logAction } = require('../../utils/auditLogger');
      await logAction({
        userId: user._id,
        userName: user.name,
        userEmail: user.email,
        action: 'LOGIN_MFA_MISSING',
        description: `Signed in without MFA: role ${effectiveRole} is in MFA_REQUIRED_ROLES (MFA_ENFORCEMENT=warn)`,
        req
      });
    }

    const token = issueAccessToken(user, membership.firmId, membership.role);
    const refreshToken = await issueRefreshToken({ userId: user._id, firmId: membership.firmId, req });
    setRefreshCookie(res, refreshToken);

    const { isWorkspacesEnabled, resolveWorkspaceProfile } = require('../../utils/workspaceProfiles');
    const workspacesEnabled = await isWorkspacesEnabled(membership.firmId);
    const workspaceProfile = workspacesEnabled
      ? await resolveWorkspaceProfile({ firmId: membership.firmId, role: membership.role })
      : 'office';

    res.json({ token, refreshToken, expiresIn: config.accessTokenTtl, firmId: String(membership.firmId),
      mfaEnrollmentRequired,
      user: { id: user._id, name: user.name, email: user.email, role: membership.role, canAccessCash: user.canAccessCash, mustChangePassword: user.mustChangePassword, mfaEnabled: false, workspaceProfile, workspacesEnabled }
    });

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: user._id,
      userName: user.name,
      userEmail: user.email,
      action: 'LOGIN_SUCCESS',
      description: `User logged in successfully: ${user.name} (${user.email})`,
      req
    });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});


// Rotate refresh token and issue a short-lived access token.
router.post('/refresh', validate(authSchemas.refresh), async (req, res) => {
  try {
    const raw = req.body.refreshToken || readRefreshCookie(req);
    if (!raw) return res.status(401).json({ error: 'Refresh token required' });
    const session = await RefreshSession.findOne({ tokenHash: hashRefreshToken(raw), revokedAt: null }).lean();
    if (!session || session.expiresAt <= new Date()) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Refresh token expired or revoked' });
    }
    const user = await User.findById(session.userId).lean();
    if (!user) return res.status(401).json({ error: 'Session is no longer valid' });
    if (user.passwordChangedAt && session.createdAt && session.createdAt < user.passwordChangedAt) {
      return res.status(401).json({ error: 'Session is no longer valid' });
    }
    const membership = await UserFirm.findOne({ userId: user._id, firmId: session.firmId, active: true }).lean();
    if (!membership) return res.status(401).json({ error: 'Session is no longer valid' });

    const { sessionIdleTimeoutMinutes } = require('../../utils/featureFlags');
    const idleMinutes = sessionIdleTimeoutMinutes();
    if (idleMinutes > 0) {
      const lastUsed = new Date(session.lastUsedAt || session.createdAt || 0).getTime();
      if (Date.now() - lastUsed > idleMinutes * 60000) {
        await RefreshSession.updateOne({ _id: session._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
        clearRefreshCookie(res);
        return res.status(401).json({
          error: 'Session expired after a period of inactivity. Please sign in again.',
          code: 'SESSION_IDLE_TIMEOUT'
        });
      }
    }

    // Atomically consume the refresh token so concurrent refresh requests cannot
    // successfully rotate the same session more than once.
    const consumed = await RefreshSession.findOneAndUpdate(
      { _id: session._id, revokedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { revokedAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
    if (!consumed) return res.status(401).json({ error: 'Refresh token expired or already used' });
    const nextRefresh = await issueRefreshToken({ userId: user._id, firmId: membership.firmId, req });
    setRefreshCookie(res, nextRefresh);
    const token = issueAccessToken(user, membership.firmId, membership.role);
    res.json({ token, refreshToken: nextRefresh, expiresIn: config.accessTokenTtl, firmId: String(membership.firmId) });
  } catch (err) { sendInternalError(err, req, res, { message: 'Unable to refresh session' }); }
});

router.post('/logout', authenticateToken, validate(authSchemas.logout), async (req, res) => {
  try {
    const raw = req.body.refreshToken || readRefreshCookie(req);
    if (raw) await RefreshSession.updateOne({ tokenHash: hashRefreshToken(raw), userId: req.user.id }, { $set: { revokedAt: new Date() } });
    clearRefreshCookie(res);
    res.json({ success: true });
  } catch (err) { sendInternalError(err, req, res, { message: 'Unable to logout' }); }
});

// A user belongs to a handful of firms and a firm has a bounded staff; these
// limits are the point at which the response is wrong, not a page size.
const MAX_MEMBERSHIPS_PER_USER = 50;
const MAX_USERS_PER_FIRM = 1000;
const MAX_ACTIVE_SESSIONS = 50;

router.get('/firms', authenticateToken, async (req, res) => {
  const memberships = await UserFirm.find({ userId: req.user.id, active: true }).limit(MAX_MEMBERSHIPS_PER_USER).populate('firmId', 'name legalName gstin email phone address city state stateCode country pincode currency timezone active').lean();
  res.json(memberships.map(m => ({ ...m.firmId, membershipId: m._id, role: m.role, isDefault: m.isDefault })));
});

router.post('/firms/switch', authenticateToken, validate(authSchemas.firmSwitch), async (req, res) => {
  const firmId = toFirmObjectId(req.body?.firmId);
  if (!firmId) return res.status(400).json({ error: 'A valid firm identifier is required' });
  const membership = await UserFirm.findOne({ userId: req.user.id, firmId, active: true }).lean();
  if (!membership) return res.status(403).json({ error: 'You do not have access to this firm' });
  const user = await User.findById(req.user.id).lean();
  const token = issueAccessToken(user, firmId, membership.role);
  await UserFirm.updateOne({ _id: membership._id }, { $set: { lastSelectedAt: new Date() } });
  res.json({ token, firmId: String(firmId), role: membership.role, expiresIn: config.accessTokenTtl });
});

// GET /api/auth/me — Verify token and get profile
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password -mfaSecret').lean();
    if (!user) return res.status(404).json({ error: 'User not found' });
    const { isWorkspacesEnabled, resolveWorkspaceProfile } = require('../../utils/workspaceProfiles');
    const role = req.user.firmRole || req.user.role || user.role;
    const workspacesEnabled = await isWorkspacesEnabled(req.user.firmId);
    const workspaceProfile = workspacesEnabled
      ? await resolveWorkspaceProfile({ firmId: req.user.firmId, role })
      : 'office';
    res.json({ ...user, role, workspaceProfile, workspacesEnabled });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// The two display choices a person owns. Anything else in the body is refused rather
// than ignored: a field a caller believes it saved but that nothing reads is worse
// than a 400.
const preferencesSchema = z.object({
  simpleHome: z.boolean().optional(),
  uiLanguage: z.enum(['en', 'hi']).optional(),
  userId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'userId must be a user id').optional(),
  reason: z.string().max(500).optional(),
}).strict().refine(
  value => value.simpleHome !== undefined || value.uiLanguage !== undefined,
  { message: 'No preference to change' },
);

function preferencesOf(user) {
  return {
    simpleHome: Boolean(user?.preferences?.simpleHome),
    uiLanguage: user?.preferences?.uiLanguage === 'hi' ? 'hi' : 'en',
  };
}

// GET /api/auth/me/preferences — the caller's simple home and language
router.get('/me/preferences', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('preferences').lean();
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(preferencesOf(user));
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// PATCH /api/auth/me/preferences — simpleHome and uiLanguage, one user at a time.
// The owner turns the simple home on for a person by naming that user; the caller may
// always change their own, and changing somebody else's needs user:edit.
router.patch('/me/preferences', authenticateToken, validate(preferencesSchema), idempotency, async (req, res) => {
  try {
    const { simpleHome, uiLanguage, userId, reason } = req.body;
    const selfId = String(req.user.id);
    const targetId = userId && String(userId) !== selfId ? String(userId) : selfId;
    if (targetId !== selfId) {
      const { getRolePermissions } = require('../../middleware/authorize');
      const { hasPermission } = require('../../utils/permissions');
      const role = req.user.firmRole || req.user.role;
      const granted = await getRolePermissions(role, req.user.firmId);
      if (!granted.includes('*') && !hasPermission(granted, 'user:edit')) {
        return res.status(403).json({ error: 'Changing another user\'s preferences requires user:edit', code: 'FORBIDDEN' });
      }
    }

    const update = {};
    if (simpleHome !== undefined) update['preferences.simpleHome'] = simpleHome;
    if (uiLanguage !== undefined) update['preferences.uiLanguage'] = uiLanguage;

    const user = await User.findByIdAndUpdate(targetId, { $set: update }, { returnDocument: 'after' })
      .select('name email preferences');
    if (!user) return res.status(404).json({ error: 'User not found' });
    invalidateAuthCache(targetId);

    // Audit before answering, so a receipt and its record cannot disagree.
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'USER_PREFERENCES_UPDATED',
      description: `Preferences for ${user.name || user.email} set to ${JSON.stringify(update)}${reason ? `: ${reason}` : ''}`,
      req
    });

    res.json({ ...preferencesOf(user), userId: targetId });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// GET /api/auth/users — List all users (requires user:view)
router.get('/users', authenticateToken, authorize('user:view'), async (req, res) => {
  try {
    const memberships = await UserFirm.find({ firmId: req.user.firmId, active: true }).limit(MAX_USERS_PER_FIRM).lean();
    const ids = memberships.map(m => m.userId);
    const users = await User.find({ _id: { $in: ids } }).limit(MAX_USERS_PER_FIRM).select('-password').lean();
    const roleByUser = new Map(memberships.map(m => [String(m.userId), m.role]));
    res.json(users.map(u => ({ ...u, role: roleByUser.get(String(u._id)) || u.role, firmId: req.user.firmId })));
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// PUT /api/auth/users/:id — Update a user's role and cash access
router.put('/users/:id', authenticateToken, authorize('user:edit'), validate(schemas.userSchema.partial()), idempotency, async (req, res) => {
  try {
    const { role, canAccessCash } = req.body;
    const updateFields = {};
    if (role !== undefined) updateFields.role = role;
    if (canAccessCash !== undefined) updateFields.canAccessCash = canAccessCash;

    const membership = await UserFirm.findOne({ userId: req.params.id, firmId: req.user.firmId, active: true });
    if (!membership) return res.status(404).json({ error: 'User is not a member of the active firm' });
    const previousRole = membership.role;
    if (role !== undefined) membership.role = role;
    await membership.save();
    if (canAccessCash !== undefined) await User.updateOne({ _id: req.params.id }, { $set: { canAccessCash } });
    invalidateAuthCache(req.params.id);

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'USER_ROLE_CHANGED',
      description: `User ${req.params.id} in firm ${req.user.firmId}: role ${previousRole || '(unchanged)'} -> ${membership.role}${canAccessCash !== undefined ? `, canAccessCash ${canAccessCash}` : ''}`,
      details: { targetUserId: req.params.id, before: previousRole, after: membership.role, canAccessCash },
      req,
    });

    const user = await User.findById(req.params.id).select('-password').lean();
    res.json({ ...user, role: membership.role, firmId: req.user.firmId });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// DELETE /api/auth/users/:id — Delete a user
router.delete('/users/:id', authenticateToken, authorize('user:delete'), idempotency, async (req, res) => {
  try {
    
    // Prevent admin from deleting their own account
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own admin account.' });
    }
    
    const membership = await UserFirm.findOneAndUpdate({ userId: req.params.id, firmId: req.user.firmId, active: true }, { $set: { active: false } }, { returnDocument: 'after' });
    if (!membership) return res.status(404).json({ error: 'User is not a member of the active firm' });
    invalidateAuthCache(req.params.id);

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'USER_REMOVED',
      description: `User ${req.params.id} removed from firm ${req.user.firmId} (membership deactivated, role was ${membership.role})`,
      details: { targetUserId: req.params.id, role: membership.role },
      req,
    });

    res.json({ message: 'User removed from the active firm', userId: req.params.id, firmId: req.user.firmId });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// POST /api/auth/whatsapp/send-otp — Generate and deliver an OTP via configured WhatsApp provider
router.post('/whatsapp/send-otp', validate(authSchemas.whatsappOtpSend), async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone number is required' });
    const cleanPhone = phone.trim().replace(/[^0-9+]/g, '');
    if (cleanPhone.length < 10) return res.status(400).json({ error: 'Please enter a valid phone number' });

    // `!config.isProduction` used to enable the mock, which meant any deployment
    // whose NODE_ENV was unset, mistyped or "staging" echoed a working OTP in the
    // response. The mock now needs the flag and a test process, both explicit.
    const allowMock = process.env.ALLOW_MOCK_OTP === 'true' && process.env.NODE_ENV === 'test';
    if (config.isProduction && (!config.twilio.accountSid || !config.twilio.authToken || !config.twilio.whatsappNumber)) {
      return res.status(503).json({ error: 'WhatsApp OTP provider is not configured', code: 'OTP_PROVIDER_NOT_CONFIGURED' });
    }

    const code = allowMock
      ? '123456'
      : String(crypto.randomInt(100000, 1000000));
    const delivery = await sendWhatsAppNotification(cleanPhone, `Your Shekhar Bandhu Aushadhalaya verification code is ${code}. It expires in 5 minutes.`, { purpose: 'transactional', source: 'login_otp' });
    if (!delivery?.success || (config.isProduction && delivery.simulated)) {
      return res.status(503).json({ error: 'Unable to deliver verification code', code: 'OTP_DELIVERY_FAILED' });
    }

    await Otp.findOneAndUpdate(
      { phone: cleanPhone },
      { code, attempts: 0, expiresAt: new Date(Date.now() + 5 * 60 * 1000) },
      { upsert: true, returnDocument: 'after' }
    );

    res.status(200).json({ message: 'Verification code sent to WhatsApp', ...(allowMock ? { devOtp: code } : {}) });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// POST /api/auth/whatsapp/verify-otp — Verify WhatsApp OTP code
router.post('/whatsapp/verify-otp', validate(authSchemas.whatsappOtpVerify), async (req, res) => {
  try {
    const { phone, code } = req.body;
    if (!phone || !code) {
      return res.status(400).json({ error: 'Phone number and verification code are required' });
    }

    const cleanPhone = phone.trim().replace(/[^0-9+]/g, '');
    const cleanCode = code.trim();

    // Query OTP record from DB
    const record = await Otp.findOne({ phone: cleanPhone });
    if (!record) {
      return res.status(400).json({ error: 'Code expired or never requested. Please try again.' });
    }

    // Verify expiration time (as fallback)
    if (record.expiresAt < new Date()) {
      await Otp.deleteOne({ phone: cleanPhone });
      return res.status(400).json({ error: 'Code expired. Please request a new one.' });
    }

    if (record.attempts >= 5) {
      await Otp.deleteOne({ phone: cleanPhone });
      return res.status(429).json({ error: 'Too many invalid verification attempts. Please request a new code.' });
    }

    // Verify matching code
    if (record.code !== cleanCode) {
      await Otp.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
      return res.status(400).json({ error: 'Invalid verification code.' });
    }

    // OTP verified successfully — delete it so it cannot be reused
    await Otp.deleteOne({ phone: cleanPhone });

    // Fetch user details from existing orders to return customerName
    const Order = require('../../models/Order');
    const lastOrder = await Order.findOne({ phone: cleanPhone }).sort({ createdAt: -1 }).lean();
    const customerName = lastOrder ? lastOrder.name : 'Valued Customer';

    res.status(200).json({
      success: true,
      phone: cleanPhone,
      customerName
    });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// PUT /api/auth/update-profile — Update own profile details (Authenticated)
router.put('/update-profile', authenticateToken, validate(schemas.updateProfileSchema), idempotency, async (req, res) => {
  try {
    const { name, email } = req.body;
    const updateFields = {};
    if (name !== undefined) updateFields.name = name.trim();
    if (email !== undefined) {
      const emailLower = email.trim().toLowerCase();
      // Check if email already exists for another user
      const existing = await User.findOne({ email: emailLower, _id: { $ne: req.user.id } }).lean();
      if (existing) {
        return res.status(400).json({ error: 'Email already in use' });
      }
      updateFields.email = emailLower;
    }

    const user = await User.findByIdAndUpdate(req.user.id, updateFields, { returnDocument: 'after' }).select('-password');
    if (!user) return res.status(404).json({ error: 'User not found' });
    invalidateAuthCache(req.user.id);
    res.json(user);

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'UPDATE_PROFILE',
      description: `User updated profile settings: ${user.name} (${user.email})`,
      req
    });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// PUT /api/auth/change-password — Update own password (Authenticated)
router.put('/change-password', authenticateToken, validate(schemas.changePasswordSchema), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid current password' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.passwordChangedAt = new Date();
    await user.save();
    invalidateAuthCache(user._id);
    await RefreshSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: user.passwordChangedAt } }
    );

    res.json({ message: 'Password changed successfully' });

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'CHANGE_PASSWORD',
      description: `User changed password: ${user.name} (${user.email})`,
      req
    });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// POST /api/auth/forgot-password — Initiate password reset via email/OTP
router.post('/forgot-password', passwordResetLimiter, validate(authSchemas.forgotPassword), async (req, res) => {
  const genericMessage = 'If that email address is registered, a password reset code has been issued.';
  try {
    const suppliedEmail = typeof req.body.email === 'string' ? req.body.email.trim() : '';
    if (!suppliedEmail || suppliedEmail.length > 254) {
      return res.status(400).json({ error: 'A valid email address is required' });
    }
    const cleanEmail = suppliedEmail.toLowerCase();
    const user = await User.findOne({ email: cleanEmail });
    if (!user) return res.json({ message: genericMessage });

    const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
    if (config.isProduction && !emailConfigured) {
      logger.error('Password reset email provider is not configured');
      return res.json({ message: genericMessage });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashPasswordResetCode(code);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await Otp.findOneAndUpdate(
      { phone: `email:${cleanEmail}` },
      { code: '', codeHash, attempts: 0, expiresAt },
      { upsert: true, returnDocument: 'after' }
    );

    if (emailConfigured) {
      const { enqueue } = require('../../services/jobQueue');
      await enqueue('email.send', {
        to: cleanEmail,
        // A code the person asked for seconds ago; the consent gate must let it through.
        purpose: 'transactional',
        subject: 'Password reset code',
        text: `Your Shekhar Bandhu password reset code is ${code}. It expires in 15 minutes. If you did not request this, ignore this email.`,
        html: `<p>Your Shekhar Bandhu password reset code is <strong>${code}</strong>.</p><p>It expires in 15 minutes. If you did not request this, ignore this email.</p>`
      });
    } else if (!config.isProduction) {
      logger.warn('[password-reset] email provider is not configured; dev OTP for', cleanEmail, code);
    }

    return res.json({ message: genericMessage, ...(!config.isProduction ? { devOtp: code } : {}) });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// POST /api/auth/reset-password — Complete password reset with a one-time code
router.post('/reset-password', passwordResetLimiter, validate(authSchemas.resetPassword), async (req, res) => {
  try {
    const cleanEmail = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ||
        !/^\d{6}$/.test(code) || newPassword.length < 12 || newPassword.length > 128) {
      return res.status(400).json({ error: 'Enter a valid email, 6-digit reset code, and a password of at least 12 characters' });
    }

    const otpRecord = await Otp.findOne({ phone: `email:${cleanEmail}` });
    if (!otpRecord || !otpRecord.codeHash || otpRecord.expiresAt <= new Date()) {
      return res.status(400).json({ error: 'Invalid or expired reset code' });
    }
    if (otpRecord.attempts >= 5) {
      await Otp.deleteOne({ _id: otpRecord._id });
      return res.status(429).json({ error: 'Too many invalid reset-code attempts. Please request a new code.' });
    }

    const suppliedHash = hashPasswordResetCode(code);
    if (!safeHashEqual(otpRecord.codeHash, suppliedHash)) {
      await Otp.updateOne({ _id: otpRecord._id, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } });
      return res.status(400).json({ error: 'Invalid or expired reset code' });
    }

    const consumed = await Otp.findOneAndDelete({
      _id: otpRecord._id,
      codeHash: otpRecord.codeHash,
      expiresAt: { $gt: new Date() },
      attempts: { $lt: 5 }
    });
    if (!consumed) return res.status(400).json({ error: 'Invalid or expired reset code' });

    const user = await User.findOne({ email: cleanEmail });
    if (!user) return res.status(400).json({ error: 'Invalid or expired reset code' });

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.passwordChangedAt = new Date();
    user.mustChangePassword = false;
    await user.save();
    await RefreshSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: user.passwordChangedAt } }
    );

    res.json({ message: 'Password reset successfully. You may now log in with your new password.' });

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: user._id,
      userName: user.name,
      userEmail: user.email,
      action: 'PASSWORD_RESET',
      description: `Password reset completed for ${user.email}`,
      req
    });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// GET /api/auth/sessions — View active logged-in device sessions
router.get('/sessions', authenticateToken, async (req, res) => {
  try {
    const sessions = await RefreshSession.find({
      userId: req.user.id,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).select('-tokenHash').sort({ lastUsedAt: -1, createdAt: -1 }).limit(MAX_ACTIVE_SESSIONS).lean();
    res.json(sessions);
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

// DELETE /api/auth/sessions/:sessionId — Revoke a logged-in device session
router.delete('/sessions/:sessionId', authenticateToken, async (req, res) => {
  try {
    const session = await RefreshSession.findOneAndUpdate(
      { userId: req.user.id, sessionId: req.params.sessionId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { returnDocument: 'after' }
    ).select('-tokenHash');
    if (!session) return res.status(404).json({ error: 'Active session not found' });

    res.json({ message: 'Device session revoked successfully', sessionId: req.params.sessionId });
  } catch (err) {
    if (!res.headersSent) sendInternalError(err, req, res, { message: 'Unable to complete authentication request' });
  }
});

const { registerJobHandler } = require('../../services/jobQueue');
const { sendInternalError } = require('../../utils/sendInternalError');
const logger = require('../../utils/logger');
registerJobHandler('email.send', async payload => { const { sendEmail } = require('../../services/emailService'); return sendEmail(payload); });

module.exports = { router, authenticateToken };
