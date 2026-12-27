import { useToast } from '../../utils/ToastContext';
import { messageOf } from '../../utils/errorMessage';
import { WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { PageHeader } from '../../components/PageHeader';
import WorkspaceProfilePanel from '../../components/WorkspaceProfilePanel';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useState, useCallback } from 'react';
import { View, ScrollView, useWindowDimensions, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../utils/themeContext';
import { api, RolePermissionConfig } from '../../utils/api';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useConfirm } from '../../utils/ConfirmContext';
import { Typography } from '../../constants/theme';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { UserDirectoryCard } from './rbac/UserDirectoryCard';
import { PermissionMatrix } from './rbac/PermissionMatrix';
import { RegisterUserModal } from './rbac/RegisterUserModal';
import { CreateRoleModal } from './rbac/CreateRoleModal';
import { createRbacStyles, getRoleColor, BUILTIN_ROLES } from './rbac/rbacStyles';
import type { UserItem } from './rbac/types';
import { Screen } from '../../components/Screen';
import { usePermission } from '../../utils/permissions';

type TabType = 'users' | 'permissions' | 'workspaces';

export default function RbacScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createRbacStyles);
  const { confirm } = useConfirm();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const perm = usePermission();
  const canManageRbac = perm.can('rbac:manage');
  const canViewUsers = perm.can('user:view');
  const canCreateUser = perm.can('user:create');
  const canEditUser = perm.can('user:edit');
  const canDeleteUser = perm.can('user:delete');
  const tabs: { id: TabType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [];
  if (canViewUsers) tabs.push({ id: 'users', label: 'Users', icon: 'people-outline' });
  if (canManageRbac) {
    tabs.push({ id: 'permissions', label: 'Role permissions', icon: 'shield-checkmark-outline' });
    tabs.push({ id: 'workspaces', label: 'Workspaces', icon: 'grid-outline' });
  }

  const [activeTab, setActiveTab] = useState<TabType>(() => (canViewUsers ? 'users' : 'permissions'));

  // --- User Management State ---
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState('agent');
  const [newCanAccessCash, setNewCanAccessCash] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // --- Permission Management State ---
  const [permSaving, setPermSaving] = useState(false);
  const [selectedRole, setSelectedRole] = useState<string>('manager');
  const [editPermissions, setEditPermissions] = useState<Set<string>>(new Set());
  const [editMfaPermissions, setEditMfaPermissions] = useState<Set<string>>(new Set());
  const [searchPerm, setSearchPerm] = useState('');

  // --- Create Role Modal ---
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleLabel, setNewRoleLabel] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [roleModalError, setRoleModalError] = useState('');
  const [roleModalSubmitting, setRoleModalSubmitting] = useState(false);

  // --- Delete Role Confirm ---
  const [deletingRole, setDeletingRole] = useState(false);

  const usersQuery = useRetainedQuery<UserItem[]>('rbac:users', () => api.getUsers(), 'Failed to load users. Please retry.');
  const permsQuery = useRetainedQuery('rbac:permissions', () => api.getRBACPermissions(), 'Failed to load role permissions. Please retry.');
  const users = usersQuery.data ?? [];
  const allPermissions = permsQuery.data?.allPermissions ?? [];
  const groupedPermissions = permsQuery.data?.grouped ?? {};
  const roleConfigs = permsQuery.data?.roles ?? [];
  const loading = usersQuery.loading;
  const permLoading = permsQuery.loading;
  const refreshing = usersQuery.loading && Boolean(usersQuery.data);

  // Switching role starts that role's draft from its saved permissions. The draft is
  // seeded during render rather than after it, so the grid never paints the old role's set.
  const selectedConfig = roleConfigs.find(r => r.role === selectedRole);
  const [seededRole, setSeededRole] = useState<string | null>(null);
  if (selectedConfig && seededRole !== selectedRole) {
    setSeededRole(selectedRole);
    setEditPermissions(new Set(selectedConfig.permissions));
    setEditMfaPermissions(new Set(selectedConfig.mfaPermissions || []));
  }

  const setUsers = (update: (previous: UserItem[]) => UserItem[]) => {
    usersQuery.patch(update(users));
  };
  const setRoleConfigs = (update: (previous: RolePermissionConfig[]) => RolePermissionConfig[]) => {
    if (!permsQuery.data) return;
    permsQuery.patch({ ...permsQuery.data, roles: update(permsQuery.data.roles) });
  };
  const fetchUsers = usersQuery.reload;
  const fetchPermissions = permsQuery.reload;

  const onRefresh = useCallback(async () => {
    api.clearCache();
    await (activeTab === 'users' ? fetchUsers() : fetchPermissions());
  }, [activeTab, fetchUsers, fetchPermissions]);

  // --- User Handlers ---
  const handleRoleChange = async (userId: string, currentRole: string, targetRole: string) => {
    if (currentRole === targetRole) return;
    setActionLoading(userId);
    try {
      const updates: { role: string; canAccessCash?: boolean } = { role: targetRole };
      if (targetRole === 'admin') {
        updates.canAccessCash = true;
      }
      const updated = await api.updateUserPermissions(userId, updates);
      setUsers(prev => prev.map(u => u._id === userId ? { ...u, role: updated.role, canAccessCash: updated.canAccessCash } : u));
    } catch (err) {
      showToast(messageOf(err, 'Failed to update user role'), 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCashToggle = async (userId: string, newValue: boolean) => {
    setActionLoading(userId);
    try {
      const updated = await api.updateUserPermissions(userId, { canAccessCash: newValue });
      setUsers(prev => prev.map(u => u._id === userId ? { ...u, canAccessCash: updated.canAccessCash } : u));
    } catch (err) {
      showToast(messageOf(err, 'Failed to toggle cash access'), 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeleteUser = (userId: string, userName: string) => {
    confirm({
      title: 'Delete user',
      description: `Are you sure you want to delete user "${userName}"? This cannot be undone.`,
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        setActionLoading(userId);
        try {
          await api.deleteUser(userId);
          setUsers(prev => prev.filter(u => u._id !== userId));
        } catch (err) {
          showToast(messageOf(err, 'Failed to delete user'), 'error');
        } finally {
          setActionLoading(null);
        }
      }
    });
  };

  const handleCreateUser = async () => {
    if (!newName.trim() || !newEmail.trim() || !newPassword.trim()) {
      setModalError('All fields are required.');
      return;
    }
    setModalSubmitting(true);
    setModalError('');
    try {
      await api.register({
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        password: newPassword,
        role: newUserRole,
        canAccessCash: newCanAccessCash,
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewUserRole('agent');
      setNewCanAccessCash(false);
      setIsUserModalOpen(false);
      fetchUsers();
    } catch (err) {
      setModalError(messageOf(err, 'Failed to create user.'));
    } finally {
      setModalSubmitting(false);
    }
  };

  // --- Permission Handlers ---
  const handleRoleSelect = (role: string) => {
    setSelectedRole(role);
    const config = roleConfigs.find(r => r.role === role);
    if (config) {
      setEditPermissions(new Set(config.permissions));
      setEditMfaPermissions(new Set(config.mfaPermissions || []));
    }
  };

  const handleTogglePermission = (perm: string) => {
    setEditPermissions(prev => {
      const next = new Set(prev);
      if (next.has(perm)) {
        next.delete(perm);
        // Remove MFA if permission is removed
        setEditMfaPermissions(mfaPrev => {
          const mfaNext = new Set(mfaPrev);
          mfaNext.delete(perm);
          return mfaNext;
        });
      } else {
        next.add(perm);
      }
      return next;
    });
  };

  const handleToggleMfaPermission = (perm: string) => {
    setEditMfaPermissions(prev => {
      const next = new Set(prev);
      if (next.has(perm)) {
        next.delete(perm);
      } else {
        // Ensure regular permission is added if MFA is turned on
        setEditPermissions(permPrev => {
          const permNext = new Set(permPrev);
          permNext.add(perm);
          return permNext;
        });
        next.add(perm);
      }
      return next;
    });
  };

  const handleSelectAllGroup = (perms: string[], enable: boolean) => {
    setEditPermissions(prev => {
      const next = new Set(prev);
      perms.forEach(p => {
        if (enable) next.add(p);
        else next.delete(p);
      });
      return next;
    });
  };

  const handleSavePermissions = async () => {
    setPermSaving(true);
    try {
      const updated = await api.updateRolePermissions(selectedRole, Array.from(editPermissions), Array.from(editMfaPermissions));
      setRoleConfigs(prev => prev.map(r => r.role === selectedRole ? updated : r));
      showToast('Permissions updated successfully!', 'success');
    } catch (err) {
      showToast(messageOf(err, 'Failed to save permissions'), 'error');
    } finally {
      setPermSaving(false);
    }
  };

  const handleResetPermissions = () => {
    confirm({
      title: 'Reset permissions',
      description: `Reset "${selectedRole}" permissions to defaults?`,
      destructive: true,
      iconName: 'refresh',
      onConfirm: async () => {
        setPermSaving(true);
        try {
          const updated = await api.resetRolePermissions(selectedRole);
          setRoleConfigs(prev => prev.map(r => r.role === selectedRole ? updated : r));
          setEditPermissions(new Set(updated.permissions));
          showToast('Permissions reset to defaults.', 'success');
        } catch (err) {
          showToast(messageOf(err, 'Failed to reset permissions'), 'error');
        } finally {
          setPermSaving(false);
        }
      }
    });
  };

  // --- Create Role ---
  const handleCreateRole = async () => {
    if (!newRoleName.trim()) {
      setRoleModalError('Role name is required.');
      return;
    }
    setRoleModalSubmitting(true);
    setRoleModalError('');
    try {
      const created = await api.createRole({
        role: newRoleName.trim(),
        label: newRoleLabel.trim() || undefined,
        description: newRoleDesc.trim() || undefined,
      });
      setRoleConfigs(prev => [...prev, created]);
      setNewRoleName('');
      setNewRoleLabel('');
      setNewRoleDesc('');
      setIsRoleModalOpen(false);
      setSelectedRole(created.role);
      setEditPermissions(new Set(created.permissions));
    } catch (err) {
      setRoleModalError(messageOf(err, 'Failed to create role.'));
    } finally {
      setRoleModalSubmitting(false);
    }
  };

  const handleDeleteRole = (role: string) => {
    confirm({
      title: 'Delete role',
      description: `Delete role "${role}"? Users with this role will be reassigned to "agent". This cannot be undone.`,
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        setDeletingRole(true);
        try {
          await api.deleteRole(role);
          setRoleConfigs(prev => prev.filter(r => r.role !== role));
          if (selectedRole === role) {
            const next = roleConfigs.find(r => r.role !== role);
            setSelectedRole(next ? next.role : 'agent');
            setEditPermissions(new Set(next ? next.permissions : []));
          }
        } catch (err) {
          showToast(messageOf(err, 'Failed to delete role'), 'error');
        } finally {
          setDeletingRole(false);
        }
      }
    });
  };

  const filteredGrouped = searchPerm.trim()
    ? Object.fromEntries(
        Object.entries(groupedPermissions).map(([res, perms]) => [
          res,
          perms.filter(p => p.toLowerCase().includes(searchPerm.toLowerCase()))
        ]).filter(([_, perms]) => perms.length > 0)
      )
    : groupedPermissions;

  const availableRoles = roleConfigs.map(r => r.role);

  if (loading && activeTab === 'users') {
    return (
      <View style={styles.loadingContainer}>
        <WorkspaceLoading />
        <Text style={styles.loadingText}>Loading access controls...</Text>
      </View>
    );
  }

  return (
    <Screen>
      <PageHeader
        title="Role-Based access control"
        subtitle="Manage users, roles, and fine-grained permissions."
      />
      <WorkspaceTabs
        tabs={tabs}
        value={tabs.some(tab => tab.id === activeTab) ? activeTab : tabs[0]?.id ?? activeTab}
        onChange={setActiveTab}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {activeTab === 'users' && canViewUsers && (
          <UserDirectoryCard
            users={users}
            availableRoles={availableRoles}
            actionLoading={actionLoading}
            isDesktop={isDesktop}
            canCreate={canCreateUser}
            canEdit={canEditUser}
            canDelete={canDeleteUser}
            onAddUser={() => { setModalError(''); setIsUserModalOpen(true); }}
            onRoleChange={handleRoleChange}
            onCashToggle={handleCashToggle}
            onDeleteUser={handleDeleteUser}
          />
        )}

        {activeTab === 'workspaces' && canManageRbac && (
          <WorkspaceProfilePanel roles={roleConfigs} onChanged={fetchPermissions} />
        )}

        {activeTab === 'permissions' && canManageRbac && (
          <View>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitleText}>Granular role permissions</Text>
                <View style={styles.rowGapSm}>
                  <WorkspaceButton
                    label={isDesktop ? 'New role' : undefined}
                    accessibilityLabel="New role"
                    icon="add-outline"
                    size={isDesktop ? 'sm' : 'icon'}
                    onPress={() => { setRoleModalError(''); setIsRoleModalOpen(true); }}
                  />
                </View>
              </View>
              <Text style={styles.permHint}>
                Configure exactly what each role can access. Changes take effect immediately for all users with that role.
              </Text>
              <View style={styles.roleSelectorRow}>
                {roleConfigs.map(config => {
                  const role = config.role;
                  const isSelected = selectedRole === role;
                  const roleColor = getRoleColor(role, colors);
                  return (
                    <TouchableOpacity
                      key={role}
                      style={[styles.roleSelectorBtn, isSelected && { backgroundColor: colors.bg.secondary, borderColor: roleColor, borderWidth: 2 }]}
                      onPress={() => handleRoleSelect(role)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: isSelected }}
                    >
                      <View style={styles.roleActions}>
                        <Text style={[styles.roleSelectorText, { color: isSelected ? roleColor : colors.text.secondary }, isSelected && { ...Typography.bodyStrong }]}>
                          {config.label || role.toUpperCase()}
                        </Text>
                        {config.isCustom && (
                          <TouchableOpacity
                            onPress={() => handleDeleteRole(role)}
                            disabled={deletingRole}
                            style={styles.paddingXxs}
                            accessibilityLabel={`Delete the ${role} role`}
                          >
                            <Ionicons name="close-circle-outline" size={14} color={colors.text.muted} />
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={[styles.roleSelectorCount, { color: isSelected ? roleColor : colors.text.muted }]}>
                        {config.permissions?.length || 0} perms
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.permSearchBar}>
              <Ionicons name="search-outline" size={18} color={colors.text.muted} />
              <TextInput
                style={styles.permSearchInput}
                placeholder="Search permissions..."
                accessibilityLabel="Search permissions"
                placeholderTextColor={colors.text.muted}
                value={searchPerm}
                onChangeText={setSearchPerm}
              />
              <Text style={styles.captionMuted}>
                {editPermissions.size} / {allPermissions.length} selected
              </Text>
            </View>

            <PermissionMatrix
              grouped={Object.entries(filteredGrouped)}
              editPermissions={editPermissions}
              editMfaPermissions={editMfaPermissions}
              loading={permLoading}
              onToggle={handleTogglePermission}
              onToggleMfa={handleToggleMfaPermission}
              onSelectAll={handleSelectAllGroup}
            />

            <View style={styles.permActions}>
              <WorkspaceButton
                label="Reset to defaults"
                onPress={handleResetPermissions}
                variant="tint"
                color={colors.danger}
                icon="refresh-outline"
                disabled={permSaving || !BUILTIN_ROLES.includes(selectedRole)}
              />
              <WorkspaceButton
                label={`Save Permissions for ${selectedRole.toUpperCase()}`}
                onPress={handleSavePermissions}
                variant="primary"
                icon="cloud-upload-outline"
                loading={permSaving}
                style={styles.savePermButton}
              />
            </View>
          </View>
        )}
      </ScrollView>

      <RegisterUserModal
        visible={isUserModalOpen}
        onClose={() => setIsUserModalOpen(false)}
        busy={modalSubmitting}
        error={modalError}
        availableRoles={availableRoles}
        draft={{ name: newName, email: newEmail, password: newPassword, role: newUserRole, canAccessCash: newCanAccessCash }}
        onChange={patch => {
          if (patch.name !== undefined) setNewName(patch.name);
          if (patch.email !== undefined) setNewEmail(patch.email);
          if (patch.password !== undefined) setNewPassword(patch.password);
          if (patch.role !== undefined) setNewUserRole(patch.role);
          if (patch.canAccessCash !== undefined) setNewCanAccessCash(patch.canAccessCash);
        }}
        onSubmit={handleCreateUser}
      />

      <CreateRoleModal
        visible={isRoleModalOpen}
        onClose={() => setIsRoleModalOpen(false)}
        busy={roleModalSubmitting}
        error={roleModalError}
        draft={{ name: newRoleName, label: newRoleLabel, description: newRoleDesc }}
        onChange={patch => {
          if (patch.name !== undefined) setNewRoleName(patch.name);
          if (patch.label !== undefined) setNewRoleLabel(patch.label);
          if (patch.description !== undefined) setNewRoleDesc(patch.description);
        }}
        onSubmit={handleCreateRole}
      />
    </Screen>
  );
}
