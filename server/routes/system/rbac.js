const express = require('express');
const RolePermission = require('../../models/RolePermission');
const UserFirm = require('../../models/UserFirm');
const { authorize, clearPermissionCache } = require('../../middleware/authorize');
const { invalidateAuthCache } = require('../../middleware/authenticateJWT');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { getAllPermissions, getDefaultPermissionsForRole } = require('../../utils/permissions');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();

// GET /api/rbac/permissions — List all possible permissions + role configs
router.get('/permissions', authorize('rbac:manage', 'user:view'), async (req, res) => {
  try {
    const allPerms = getAllPermissions();
    const roleConfigs = await RolePermission.find({}).sort({ role: 1 }).lean();
    const grouped = {};
    for (const p of allPerms) {
      const [resource] = p.split(':');
      if (!grouped[resource]) grouped[resource] = [];
      grouped[resource].push(p);
    }
    res.json({
      allPermissions: allPerms,
      grouped,
      roles: roleConfigs,
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/rbac/permissions — Create a new custom role
router.post('/permissions', authorize('rbac:manage'), validate(schemas.rbacPermissionsSchema), idempotency, async (req, res) => {
  try {
    const { role, permissions, mfaPermissions, label, description } = req.body;
    if (!role || !role.trim()) {
      return res.status(400).json({ error: 'Role name is required' });
    }
    const normalizedRole = role.trim().toLowerCase().replace(/\s+/g, '_');
    const existing = await RolePermission.findOne({ role: normalizedRole });
    if (existing) {
      return res.status(409).json({ error: `Role "${normalizedRole}" already exists` });
    }
    const allPerms = getAllPermissions();
    const perms = Array.isArray(permissions) ? permissions : [];
    const invalid = perms.filter(p => p !== '*' && !allPerms.includes(p));
    if (invalid.length > 0) {
      return res.status(400).json({ error: `Invalid permissions: ${invalid.join(', ')}` });
    }
    const config = await RolePermission.create({
      role: normalizedRole,
      permissions: perms,
      mfaPermissions: Array.isArray(mfaPermissions) ? mfaPermissions : [],
      label: label || normalizedRole.charAt(0).toUpperCase() + normalizedRole.slice(1),
      description: description || `Custom role: ${normalizedRole}`,
      isCustom: true,
    });
    clearPermissionCache();

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'ROLE_CREATED',
      description: `Role ${normalizedRole} created with ${perms.length} permission(s): ${perms.join(', ') || 'none'}`,
      req,
    });
    if (req.io) {
      req.io.emit('rbac_updated', { type: 'created' });
    }
    res.status(201).json(config);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PUT /api/rbac/permissions/:role — Update permissions for a role
router.put('/permissions/:role', authorize('rbac:manage'), validate(schemas.rbacPermissionsSchema), idempotency, async (req, res) => {
  try {
    const { role } = req.params;
    const { permissions, mfaPermissions, label, description } = req.body;

    if (!Array.isArray(permissions)) {
      return res.status(400).json({ error: 'Permissions must be an array' });
    }

    const allPerms = getAllPermissions();
    const invalid = permissions.filter(p => p !== '*' && !allPerms.includes(p));
    if (invalid.length > 0) {
      return res.status(400).json({ error: `Invalid permissions: ${invalid.join(', ')}` });
    }

    let config = await RolePermission.findOne({ role });
    if (!config) {
      config = new RolePermission({ role, isCustom: false });
    }
    const before = [...(config.permissions || [])].sort();
    // The admin wildcard is the way back in when another role is misconfigured, so
    // saving the admin role keeps it even when the payload leaves it out.
    const stored = String(role).trim().toLowerCase() === 'admin' && !permissions.includes('*')
      ? [...permissions, '*']
      : permissions;
    config.permissions = stored;
    if (Array.isArray(mfaPermissions)) config.mfaPermissions = mfaPermissions;
    if (label !== undefined) config.label = label;
    if (description !== undefined) config.description = description;
    await config.save();

    clearPermissionCache();

    // A permission change is the one edit that can hand a role the ability to do
    // everything else, so the entry records both sides of the change.
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'ROLE_PERMISSIONS_CHANGED',
      description: `Role ${role} permissions changed: ${before.join(', ') || 'none'} -> ${[...stored].sort().join(', ') || 'none'}`,
      details: { role, before, after: [...stored].sort() },
      req,
    });

    res.json(config);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// DELETE /api/rbac/permissions/:role — Delete a custom role
router.delete('/permissions/:role', authorize('rbac:manage'), idempotency, async (req, res) => {
  try {
    const { role } = req.params;
    const BUILTIN_ROLES = ['admin', 'manager', 'agent', 'mr'];
    if (BUILTIN_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Cannot delete built-in roles' });
    }
    const config = await RolePermission.findOneAndDelete({ role });
    if (!config) {
      return res.status(404).json({ error: 'Role not found' });
    }
    // Reassign only memberships in the active firm. The global User role is a legacy fallback and must not change another firm's access.
    await UserFirm.updateMany({ firmId: req.user.firmId, role, active: true }, { $set: { role: 'agent' } });
    clearPermissionCache();
    // Every membership in the firm may have just changed role, so the whole
    // identity cache is stale rather than one user's entry.
    invalidateAuthCache();

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'ROLE_DELETED',
      description: `Role ${role} deleted; every active membership on it in firm ${req.user.firmId} was reassigned to agent`,
      details: { role, permissions: config.permissions || [] },
      req,
    });
    if (req.io) {
      req.io.emit('rbac_updated', { type: 'updated' });
    }
    res.json({ message: `Role "${role}" deleted. Affected users reassigned to agent.` });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/rbac/permissions/:role/reset — Reset role to default permissions (built-in only)
router.post('/permissions/:role/reset', authorize('rbac:manage'), idempotency, async (req, res) => {
  try {
    const { role } = req.params;
    const defaults = getDefaultPermissionsForRole(role);
    if (!defaults || defaults.length === 0) {
      return res.status(400).json({ error: `No default permissions defined for role "${role}". Built-in roles: admin, manager, agent, mr` });
    }
    let config = await RolePermission.findOne({ role });
    if (!config) {
      config = new RolePermission({ role, isCustom: false });
    }
    const before = [...(config.permissions || [])].sort();
    config.permissions = defaults;
    config.mfaPermissions = [];
    await config.save();

    clearPermissionCache();

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'ROLE_PERMISSIONS_RESET',
      description: `Role ${role} permissions reset to the built-in default (${defaults.length} permission(s)); was ${before.join(', ') || 'none'}`,
      details: { role, before, after: defaults },
      req,
    });

    res.json(config);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/rbac/my-permissions — Get current user's effective permissions
router.get('/my-permissions', async (req, res) => {
  try {
    const role = req.user.firmRole || req.user.role;
    // Read through the helper the authorize middleware uses, so the list the client
    // checks is the list the server enforces. A stored admin role without '*' passes
    // the server (getEffectivePermissions adds it) but was sent to the client raw, and
    // the client then hid every admin-only page.
    const { permissions, mfaPermissions } = await RolePermission.getEffectivePermissions(role);
    const { isWorkspacesEnabled, resolveWorkspaceProfile } = require('../../utils/workspaceProfiles');
    const workspacesEnabled = await isWorkspacesEnabled(req.user.firmId);
    const workspaceProfile = workspacesEnabled
      ? await resolveWorkspaceProfile({ firmId: req.user.firmId, role })
      : 'office';
    res.json({ role, permissions, mfaPermissions, workspaceProfile, workspacesEnabled });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/rbac/workspaces — Workspace rollout state for the active firm
router.get('/workspaces', authorize('rbac:manage'), async (req, res) => {
  try {
    const { WORKSPACE_PROFILES } = require('../../utils/workspaceProfiles');
    const Firm = require('../../models/Firm');
    const firm = await Firm.findById(req.user.firmId).select('settings.workspaces').lean();
    res.json({ enabled: firm?.settings?.workspaces?.enabled === true, profiles: WORKSPACE_PROFILES });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PUT /api/rbac/workspaces — Enable or disable workspaces for the active firm
router.put('/workspaces', authorize('rbac:manage'), validate(schemas.workspacesFlagSchema), idempotency, async (req, res) => {
  try {
    const { enabled, reason } = req.body;
    const { WORKSPACE_PROFILES } = require('../../utils/workspaceProfiles');
    const Firm = require('../../models/Firm');
    const firm = await Firm.findById(req.user.firmId);
    if (!firm) return res.status(404).json({ error: 'Firm not found' });

    firm.settings = {
      ...(firm.settings || {}),
      workspaces: { ...(firm.settings?.workspaces || {}), enabled },
    };
    firm.markModified('settings');
    await firm.save();

    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'WORKSPACES_FLAG_CHANGED',
      description: `Workspaces ${enabled ? 'enabled' : 'disabled'} for firm ${req.user.firmId}. Reason: ${reason}`,
      req,
    });
    if (req.io) req.io.emit('rbac_updated', { type: 'workspaces_flag', enabled });
    res.json({ enabled, profiles: WORKSPACE_PROFILES });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PUT /api/rbac/workspace-profile/:role — Choose the workspace profile for a role
router.put('/workspace-profile/:role', authorize('rbac:manage'), validate(schemas.workspaceProfileSchema), idempotency, async (req, res) => {
  try {
    const role = String(req.params.role || '').trim().toLowerCase();
    if (!role) return res.status(400).json({ error: 'Role is required' });
    const { workspaceProfile, reason } = req.body;

    // The office profile is the only one that can reach access control, the audit log
    // and pricing, so moving the admin role elsewhere would hide the pages needed to
    // move it back.
    if (role === 'admin' && workspaceProfile !== 'office') {
      return res.status(409).json({ error: 'The admin role must keep the office workspace so it cannot be locked out.' });
    }

    const existing = await RolePermission.findOne({ role });
    if (!existing && !RolePermission.BUILTIN_ROLES.includes(role)) {
      return res.status(404).json({ error: `Unknown role "${role}"` });
    }

    const previousProfile = existing?.workspaceProfile || 'office';
    let config = existing;
    if (!config) {
      config = await RolePermission.create({
        role,
        permissions: getDefaultPermissionsForRole(role),
        label: role.charAt(0).toUpperCase() + role.slice(1),
        description: `${role} role with default permissions`,
        isCustom: false,
        workspaceProfile,
      });
    } else {
      config.workspaceProfile = workspaceProfile;
      await config.save();
    }

    clearPermissionCache();
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      userId: req.user.id,
      userName: req.user.name,
      userEmail: req.user.email,
      action: 'RBAC_WORKSPACE_PROFILE_CHANGED',
      description: `Role ${role} workspace profile ${previousProfile} -> ${workspaceProfile}. Reason: ${reason}`,
      req,
    });
    if (req.io) req.io.emit('rbac_updated', { type: 'workspace_profile', role });
    res.json(config);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;