import { useToast } from '../../utils/ToastContext';
import { WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { PageHeader } from '../../components/PageHeader';
import WorkspaceProfilePanel from '../../components/WorkspaceProfilePanel';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, useWindowDimensions, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../utils/themeContext';
import { api, RolePermissionConfig } from '../../utils/api';
import { useConfirm } from '../../utils/ConfirmContext';
import { withAlpha, Semibold } from '../../constants/theme';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { UserDirectoryCard } from './rbac/UserDirectoryCard';
import { PermissionMatrix } from './rbac/PermissionMatrix';
import { RegisterUserModal } from './rbac/RegisterUserModal';
import { CreateRoleModal } from './rbac/CreateRoleModal';
import { createRbacStyles, getRoleColor, BUILTIN_ROLES } from './rbac/rbacStyles';
import type { UserItem } from './rbac/types';

type TabType = 'users' | 'permissions' | 'workspaces';

export default function RbacScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createRbacStyles);
  const { confirm } = useConfirm();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [activeTab, setActiveTab] = useState<TabType>('users');

  // --- User Management State ---
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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
  const [permLoading, setPermLoading] = useState(false);
  const [permSaving, setPermSaving] = useState(false);
  const [allPermissions, setAllPermissions] = useState<string[]>([]);
  const [groupedPermissions, setGroupedPermissions] = useState<Record<string, string[]>>({});
  const [roleConfigs, setRoleConfigs] = useState<RolePermissionConfig[]>([]);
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

  // --- Fetch Users ---
  const fetchUsers = useCallback(async () => {
    try {
      const data = await api.getUsers();
      setUsers(data);
    } catch (err: any) {
      console.error('Failed to fetch users:', err);
      showToast(err.message || 'Failed to load users. Please retry.', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  // --- Fetch Permissions ---
  const fetchPermissions = useCallback(async () => {
    try {
      setPermLoading(true);
      const data = await api.getRBACPermissions();
      setAllPermissions(data.allPermissions);
      setGroupedPermissions(data.grouped);
      setRoleConfigs(data.roles);
      const config = data.roles.find(r => r.role === selectedRole);
      if (config) {
        setEditPermissions(new Set(config.permissions));
        setEditMfaPermissions(new Set(config.mfaPermissions || []));
      }
    } catch (err: any) {
      console.error('Failed to fetch permissions:', err);
      showToast(err.message || 'Failed to load role permissions. Please retry.', 'error');
    } finally {
      setPermLoading(false);
    }
  }, [selectedRole, showToast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers, showToast]);

  useEffect(() => {
    if (activeTab === 'permissions') {
      fetchPermissions();
    }
  }, [activeTab, fetchPermissions]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    if (activeTab === 'users') {
      await fetchUsers();
    } else {
      await fetchPermissions();
    }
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
    } catch (err: any) {
      showToast(err.message || 'Failed to update user role', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCashToggle = async (userId: string, newValue: boolean) => {
    setActionLoading(userId);
    try {
      const updated = await api.updateUserPermissions(userId, { canAccessCash: newValue });
      setUsers(prev => prev.map(u => u._id === userId ? { ...u, canAccessCash: updated.canAccessCash } : u));
    } catch (err: any) {
      showToast(err.message || 'Failed to toggle cash access', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeleteUser = (userId: string, userName: string) => {
    confirm({
      title: 'Delete User',
      description: `Are you sure you want to delete user "${userName}"? This cannot be undone.`,
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        setActionLoading(userId);
        try {
          await api.deleteUser(userId);
          setUsers(prev => prev.filter(u => u._id !== userId));
        } catch (err: any) {
          showToast(err.message || 'Failed to delete user', 'error');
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
    } catch (err: any) {
      setModalError(err.message || 'Failed to create user.');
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
    } catch (err: any) {
      showToast(err.message || 'Failed to save permissions', 'error');
    } finally {
      setPermSaving(false);
    }
  };

  const handleResetPermissions = () => {
    confirm({
      title: 'Reset Permissions',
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
        } catch (err: any) {
          showToast(err.message || 'Failed to reset permissions', 'error');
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
    } catch (err: any) {
      setRoleModalError(err.message || 'Failed to create role.');
    } finally {
      setRoleModalSubmitting(false);
    }
  };

  const handleDeleteRole = (role: string) => {
    confirm({
      title: 'Delete Role',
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
        } catch (err: any) {
          showToast(err.message || 'Failed to delete role', 'error');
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
        <Text style={styles.loadingText}>Loading Access Controls...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <PageHeader
        title="Role-Based Access Control"
        subtitle="Manage users, roles, and fine-grained permissions."
      />
      <WorkspaceTabs
        tabs={[
          { id: 'users', label: 'Users', icon: 'people-outline' },
          { id: 'permissions', label: 'Role Permissions', icon: 'shield-checkmark-outline' },
          { id: 'workspaces', label: 'Workspaces', icon: 'grid-outline' },
        ] as { id: TabType; label: string; icon: any }[]}
        value={activeTab}
        onChange={setActiveTab}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {activeTab === 'users' && (
          <UserDirectoryCard
            users={users}
            availableRoles={availableRoles}
            actionLoading={actionLoading}
            isDesktop={isDesktop}
            onAddUser={() => { setModalError(''); setIsUserModalOpen(true); }}
            onRoleChange={handleRoleChange}
            onCashToggle={handleCashToggle}
            onDeleteUser={handleDeleteUser}
          />
        )}

        {activeTab === 'workspaces' && (
          <WorkspaceProfilePanel roles={roleConfigs} onChanged={fetchPermissions} />
        )}

        {activeTab === 'permissions' && (
          <View>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitleText}>Granular Role Permissions</Text>
                <View style={styles.rowGapSm}>
                  <WorkspaceButton
                    label={isDesktop ? 'New Role' : undefined}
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
                      style={[styles.roleSelectorBtn, isSelected && { backgroundColor: withAlpha(roleColor, 0.082), borderColor: roleColor, borderWidth: 2 }]}
                      onPress={() => handleRoleSelect(role)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: isSelected }}
                    >
                      <View style={styles.rowCenterGapXs}>
                        <Text style={[styles.roleSelectorText, { color: isSelected ? roleColor : colors.text.secondary }, isSelected && { ...Semibold }]}>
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
                placeholderTextColor={colors.text.muted}
                value={searchPerm}
                onChangeText={setSearchPerm}
              />
              <Text style={styles.eyebrowMuted}>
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
                label="Reset to Defaults"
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
    </View>
  );
}
