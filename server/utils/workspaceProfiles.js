const WORKSPACE_PROFILES = ['office', 'mr', 'factory', 'accounts'];
const DEFAULT_WORKSPACE_PROFILE = 'office';

function isWorkspaceProfile(value) {
  return WORKSPACE_PROFILES.includes(value);
}

function normalizeWorkspaceProfile(value) {
  return isWorkspaceProfile(value) ? value : DEFAULT_WORKSPACE_PROFILE;
}

async function isWorkspacesEnabled(firmId) {
  if (!firmId) return false;
  const Firm = require('../models/Firm');
  const firm = await Firm.findById(firmId).select('settings.workspaces.enabled').lean();
  return firm?.settings?.workspaces?.enabled === true;
}

// The flag is the single switch: while it is off every caller resolves to the
// office profile, so clients behave exactly as they did before workspaces existed.
async function resolveWorkspaceProfile({ firmId, role }) {
  if (!(await isWorkspacesEnabled(firmId))) return DEFAULT_WORKSPACE_PROFILE;
  if (!role) return DEFAULT_WORKSPACE_PROFILE;
  const RolePermission = require('../models/RolePermission');
  const config = await RolePermission.findOne({ firmId, role }).select('workspaceProfile').lean();
  return normalizeWorkspaceProfile(config?.workspaceProfile);
}

module.exports = {
  WORKSPACE_PROFILES,
  DEFAULT_WORKSPACE_PROFILE,
  isWorkspaceProfile,
  normalizeWorkspaceProfile,
  isWorkspacesEnabled,
  resolveWorkspaceProfile,
};
