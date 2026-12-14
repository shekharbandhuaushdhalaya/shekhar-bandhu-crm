import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';
import type {
  RolePermissionConfig,
  RBACPermissionsResponse,
  AuthUser,
  MeProfile,
  LoginResponse,
  MfaSetupResponse,
  MfaVerifyResponse,
  MfaToggleResponse,
  FirmSummary,
  SwitchFirmResponse,
  UserRemovalResponse,
  SystemSettings,
  AuditLogPage,
} from '../types';


// --- Auth ---
export async function requestPasswordReset(this: ApiClient, email: string): Promise<{ message: string }> {
  return this.requestJson('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
}

export async function resetPassword(this: ApiClient, email: string, code: string, newPassword: string): Promise<{ message: string }> {
  return this.requestJson('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code, newPassword }) });
}

export async function login(this: ApiClient, email: string, password: string): Promise<LoginResponse> {
  const res = await this.request(`${API_BASE}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return res.json();
}

export async function getUsers(this: ApiClient): Promise<AuthUser[]> {
  const res = await this.request(`${API_BASE}/auth/users`);
  return res.json();
}

export async function register(this: ApiClient, data: Partial<AuthUser> & { password: string }): Promise<AuthUser> {
  const res = await this.request(`${API_BASE}/auth/register`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function updateUserPermissions(this: ApiClient, id: string, data: { role?: string; canAccessCash?: boolean }): Promise<AuthUser> {
  const res = await this.request(`${API_BASE}/auth/users/${id}`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`user-update-${id}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteUser(this: ApiClient, id: string): Promise<UserRemovalResponse> {
  const res = await this.request(`${API_BASE}/auth/users/${id}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': createMutationKey(`user-delete-${id}`) },
  });
  return res.json();
}

export async function getMe(this: ApiClient): Promise<MeProfile> {
  const res = await this.request(`${API_BASE}/auth/me`);
  return res.json();
}

export async function getSystemSettings(this: ApiClient): Promise<SystemSettings> {
  const res = await this.request(`${API_BASE}/system/settings`);
  return res.json();
}

export async function updateSystemSettings(this: ApiClient, data: Partial<SystemSettings>): Promise<SystemSettings> {
  const res = await this.request(`${API_BASE}/system/settings`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey('system-settings-update') },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function getFirms(this: ApiClient): Promise<FirmSummary[]> { const res = await this.request(`${API_BASE}/auth/firms`); return res.json(); }

export async function switchFirm(this: ApiClient, firmId: string): Promise<SwitchFirmResponse> { const res = await this.request(`${API_BASE}/auth/firms/switch`, { method: 'POST', body: JSON.stringify({ firmId }) }); return res.json(); }

export async function logout(this: ApiClient, refreshToken?: string): Promise<{ success: boolean }> {
  const res = await this.request(`${API_BASE}/auth/logout`, { method: 'POST', body: JSON.stringify({ refreshToken }) });
  return res.json();
}


// --- MFA (TOTP) ---
export async function setupMfa(this: ApiClient): Promise<MfaSetupResponse> {
  const res = await this.request(`${API_BASE}/auth/mfa/setup`, { method: 'POST' });
  return res.json();
}

export async function verifyMfaSetup(this: ApiClient, token: string): Promise<MfaToggleResponse> {
  const res = await this.request(`${API_BASE}/auth/mfa/verify-setup`, {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
  return res.json();
}

export async function verifyMfaLogin(this: ApiClient, mfaToken: string, totpCode: string): Promise<MfaVerifyResponse> {
  const res = await this.request(`${API_BASE}/auth/mfa/verify`, {
    method: 'POST',
    body: JSON.stringify({ mfaToken, totpCode }),
  });
  return res.json();
}

export async function disableMfa(this: ApiClient, password: string, totpCode: string): Promise<MfaToggleResponse> {
  const res = await this.request(`${API_BASE}/auth/mfa/disable`, {
    method: 'POST',
    body: JSON.stringify({ password, totpCode }),
  });
  return res.json();
}

export async function adminDisableMfa(this: ApiClient, userId: string): Promise<MfaToggleResponse> {
  const res = await this.request(`${API_BASE}/auth/mfa/admin-disable/${userId}`, { method: 'PUT' });
  return res.json();
}

export async function getAuditLogs(this: ApiClient, search: string = '', page: number = 1, limit: number = 50, dateFrom?: string, dateTo?: string): Promise<AuditLogPage> {

  const params: Record<string, string> = {
    search,
    page: page.toString(),
    limit: limit.toString()
  };
  if (dateFrom) params.dateFrom = dateFrom;
  if (dateTo) params.dateTo = dateTo;
  const queryParams = new URLSearchParams(params);
  const res = await this.request(`${API_BASE}/system/audit-logs?${queryParams}`);
  return res.json();
}

export async function updateProfile(this: ApiClient, data: { name: string; email: string }): Promise<AuthUser> {
  const res = await this.request(`${API_BASE}/auth/update-profile`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey('profile-update') },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function changePassword(this: ApiClient, data: { currentPassword: string; newPassword: string }): Promise<{ message: string }> {
  const res = await this.request(`${API_BASE}/auth/change-password`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function getRBACPermissions(this: ApiClient): Promise<RBACPermissionsResponse> {
  const res = await this.request(`${API_BASE}/rbac/permissions`);
  return res.json();
}

export async function updateRolePermissions(this: ApiClient, role: string, permissions: string[], mfaPermissions?: string[]): Promise<RolePermissionConfig> {
  const res = await this.request(`${API_BASE}/rbac/permissions/${role}`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`rbac-role-update-${role}`) },
    body: JSON.stringify({ permissions, mfaPermissions }),
  });
  return res.json();
}

export async function createRole(this: ApiClient, data: { role: string; permissions?: string[]; label?: string; description?: string }): Promise<RolePermissionConfig> {
  const res = await this.request(`${API_BASE}/rbac/permissions`, {
    method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`rbac-role-create-${data.role}`) }, body: JSON.stringify(data)
  });
  return res.json();
}

export async function deleteRole(this: ApiClient, role: string): Promise<{ message: string }> {
  const res = await this.request(`${API_BASE}/rbac/permissions/${encodeURIComponent(role)}`, { method: 'DELETE', headers: { 'Idempotency-Key': createMutationKey(`rbac-role-delete-${role}`) } });
  return res.json();
}

export async function resetRolePermissions(this: ApiClient, role: string): Promise<RolePermissionConfig> {
  const res = await this.request(`${API_BASE}/rbac/permissions/${role}/reset`, { method: 'POST', headers: { 'Idempotency-Key': createMutationKey(`rbac-role-reset-${role}`) } });
  return res.json();
}

export async function getMyPermissions(this: ApiClient): Promise<{ role: string; permissions: string[]; workspaceProfile?: string; workspacesEnabled?: boolean }> {
  const res = await this.request(`${API_BASE}/rbac/my-permissions`);
  return res.json();
}

export async function getWorkspaceRollout(this: ApiClient): Promise<{ enabled: boolean; profiles: string[] }> {
  const res = await this.request(`${API_BASE}/rbac/workspaces`);
  return res.json();
}

export async function setWorkspaceRollout(this: ApiClient, data: { enabled: boolean; reason: string }): Promise<{ enabled: boolean; profiles: string[] }> {
  const res = await this.request(`${API_BASE}/rbac/workspaces`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`rbac-workspaces-${data.enabled}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function setRoleWorkspaceProfile(this: ApiClient, role: string, data: { workspaceProfile: string; reason: string }): Promise<RolePermissionConfig> {
  const res = await this.request(`${API_BASE}/rbac/workspace-profile/${encodeURIComponent(role)}`, {
    method: 'PUT',
    headers: { 'Idempotency-Key': createMutationKey(`rbac-workspace-profile-${role}-${data.workspaceProfile}`) },
    body: JSON.stringify(data),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    requestPasswordReset(email: string): Promise<{ message: string }>;
    resetPassword(email: string, code: string, newPassword: string): Promise<{ message: string }>;
    login(email: string, password: string): Promise<LoginResponse>;
    getUsers(): Promise<AuthUser[]>;
    register(data: Partial<AuthUser> & { password: string }): Promise<AuthUser>;
    updateUserPermissions(id: string, data: { role?: string; canAccessCash?: boolean }): Promise<AuthUser>;
    deleteUser(id: string): Promise<UserRemovalResponse>;
    getMe(): Promise<MeProfile>;
    getSystemSettings(): Promise<SystemSettings>;
    updateSystemSettings(data: Partial<SystemSettings>): Promise<SystemSettings>;
    getFirms(): Promise<FirmSummary[]>;
    switchFirm(firmId: string): Promise<SwitchFirmResponse>;
    logout(refreshToken?: string): Promise<{ success: boolean }>;
    setupMfa(): Promise<MfaSetupResponse>;
    verifyMfaSetup(token: string): Promise<MfaToggleResponse>;
    verifyMfaLogin(mfaToken: string, totpCode: string): Promise<MfaVerifyResponse>;
    disableMfa(password: string, totpCode: string): Promise<MfaToggleResponse>;
    adminDisableMfa(userId: string): Promise<MfaToggleResponse>;
    getAuditLogs(search?: string, page?: number, limit?: number, dateFrom?: string, dateTo?: string): Promise<AuditLogPage>;
    updateProfile(data: { name: string; email: string }): Promise<AuthUser>;
    changePassword(data: { currentPassword: string; newPassword: string }): Promise<{ message: string }>;
    getRBACPermissions(): Promise<RBACPermissionsResponse>;
    updateRolePermissions(role: string, permissions: string[], mfaPermissions?: string[]): Promise<RolePermissionConfig>;
    createRole(data: { role: string; permissions?: string[]; label?: string; description?: string }): Promise<RolePermissionConfig>;
    deleteRole(role: string): Promise<{ message: string }>;
    resetRolePermissions(role: string): Promise<RolePermissionConfig>;
    getMyPermissions(): Promise<{ role: string; permissions: string[]; workspaceProfile?: string; workspacesEnabled?: boolean }>;
    getWorkspaceRollout(): Promise<{ enabled: boolean; profiles: string[] }>;
    setWorkspaceRollout(data: { enabled: boolean; reason: string }): Promise<{ enabled: boolean; profiles: string[] }>;
    setRoleWorkspaceProfile(role: string, data: { workspaceProfile: string; reason: string }): Promise<RolePermissionConfig>;
  }
}

export const sessionMethods = {
  requestPasswordReset,
  resetPassword,
  login,
  getUsers,
  register,
  updateUserPermissions,
  deleteUser,
  getMe,
  getSystemSettings,
  updateSystemSettings,
  getFirms,
  switchFirm,
  logout,
  setupMfa,
  verifyMfaSetup,
  verifyMfaLogin,
  disableMfa,
  adminDisableMfa,
  getAuditLogs,
  updateProfile,
  changePassword,
  getRBACPermissions,
  updateRolePermissions,
  createRole,
  deleteRole,
  resetRolePermissions,
  getMyPermissions,
  getWorkspaceRollout,
  setWorkspaceRollout,
  setRoleWorkspaceProfile,
};
