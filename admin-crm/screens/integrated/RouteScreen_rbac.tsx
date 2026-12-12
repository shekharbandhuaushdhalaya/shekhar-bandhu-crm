import { useToast } from '../../utils/ToastContext';
import { WorkspaceLoading, StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { PageHeader } from '../../components/PageHeader';
import WorkspaceProfilePanel from '../../components/WorkspaceProfilePanel';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { FormField } from '../../components/FormField';
import { useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, ScrollView, Switch, ActivityIndicator, useWindowDimensions, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../utils/themeContext';
import { api, RolePermissionConfig } from '../../utils/api';
import { useConfirm } from '../../utils/ConfirmContext';
import { Spacing, Radius, Shadows, LightColors, Typography, withAlpha } from '../../constants/theme';
import { AppModal } from '../../components/AppModal';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';

type UserItem = {
  _id: string;
  name: string;
  email: string;
  role: string;
  canAccessCash: boolean;
  lastActive?: string;
  ipAddress?: string;
  deviceInfo?: string;
};

type TabType = 'users' | 'permissions' | 'workspaces';

function formatTimeAgo(dateStr: string) {
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (isNaN(diffMs)) return 'unknown';
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHr = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr / 24);
    if (diffSec < 60) return 'just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${diffDay}d ago`;
  } catch (_) {
    return 'unknown';
  }
}

const BUILTIN_ROLES = ['admin', 'manager', 'agent'];

function getRoleColor(role: string, colors: typeof LightColors): string {
  if (role === 'admin') return colors.danger;
  if (role === 'manager') return colors.warning;
  if (role === 'agent') return colors.success;
  return colors.info;
}

export default function RbacScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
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
  const [deleteConfirmRole, setDeleteConfirmRole] = useState<string | null>(null);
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
  }, []);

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
  }, [selectedRole]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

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
        setDeleteConfirmRole(role);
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
          setDeleteConfirmRole(null);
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
      {/* Tab Bar */}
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
        {/* ================================================================ */}
        {/* TAB: USERS */}
        {/* ================================================================ */}
        {activeTab === 'users' && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitleText}>System User Directory</Text>
              <TouchableOpacity
                style={[styles.addButton, !isDesktop && { width: 32, height: 32, borderRadius: Radius.lg }]}
                onPress={() => { setModalError(''); setIsUserModalOpen(true); }}
                activeOpacity={0.8}
              >
                <Ionicons name="person-add-outline" size={15} color={colors.onPrimary} />
                {isDesktop && <Text style={styles.addButtonText}>Add User</Text>}
              </TouchableOpacity>
            </View>

            {users.map(item => (
              <View key={item._id} style={styles.userRow}>
                <View style={styles.userInfoCol}>
                  <View style={[styles.avatar, { borderColor: getRoleColor(item.role, colors) }]}>
                    <Text style={[styles.avatarText, { color: getRoleColor(item.role, colors) }]}>
                      {item.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.flexFill}>
                    <View style={styles.nameRow}>
                      <Text style={styles.userName}>{item.name}</Text>
                      <StatusPill  label={<>{item.role.toUpperCase()}</>} textStyle={[styles.roleBadgeText, { color: getRoleColor(item.role, colors) }]} />
                    </View>
                    <Text style={styles.userEmail}>{item.email}</Text>
                    {(() => {
                      const isOnline = item.lastActive
                        ? new Date().getTime() - new Date(item.lastActive).getTime() < 5 * 60 * 1000
                        : false;
                      return (
                        <View style={styles.marginTopTight}>
                          <View style={styles.rowCenterGapTightMarginBottomXxs}>
                            <View style={[styles.onlineDot, isOnline && styles.onlineDotOn]} />
                            <Text style={[styles.onlineLabel, isOnline && styles.onlineLabelOn]}>
                              {isOnline ? 'Online' : 'Offline'}
                            </Text>
                            {item.lastActive && (
                              <Text style={styles.eyebrowMuted}> • Active {formatTimeAgo(item.lastActive)}</Text>
                            )}
                          </View>
                        </View>
                      );
                    })()}
                  </View>
                </View>

                <View style={styles.actionsCol}>
                  <View style={styles.roleGroup}>
                    {availableRoles.map(roleOption => {
                      const isSelected = item.role === roleOption;
                      return (
                        <TouchableOpacity
                          key={roleOption}
                          style={[styles.roleOptionBtn, isSelected && { backgroundColor: withAlpha(getRoleColor(roleOption, colors), 0.125), borderColor: getRoleColor(roleOption, colors) }]}
                          onPress={() => handleRoleChange(item._id, item.role, roleOption)}
                          disabled={actionLoading === item._id}
                        >
                          <Text style={[styles.roleOptionText, isSelected && { color: getRoleColor(roleOption, colors), fontWeight: '600' }]}>
                            {roleOption.toUpperCase()}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.cashToggleGroup}>
                    <Ionicons name={item.canAccessCash ? 'cash-outline' : 'lock-closed-outline'} size={14} color={item.canAccessCash ? colors.success : colors.text.muted} />
                    <Text style={[styles.cashToggleLabel, item.canAccessCash && { color: colors.success, fontWeight: '600' }]}>Cash</Text>
                    <Switch
                      value={item.canAccessCash}
                      onValueChange={(val) => handleCashToggle(item._id, val)}
                      disabled={actionLoading === item._id || item.role === 'admin'}
                      trackColor={{ false: colors.border, true: withAlpha(colors.success, 0.251) }}
                      thumbColor={item.canAccessCash ? colors.success : colors.text.muted}
                    />
                  </View>

                  <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDeleteUser(item._id, item.name)} disabled={actionLoading === item._id}>
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>

                {actionLoading === item._id && (
                  <View style={styles.rowOverlay}>
                    <ActivityIndicator size="small" color={colors.primary} />
                  </View>
                )}
              </View>
            ))}

            {users.length === 0 && (
              <EmptyState title={<>No users registered in system</>}  />
            )}
          </View>
        )}

        {/* ================================================================ */}
        {/* TAB: PERMISSIONS */}
        {/* ================================================================ */}
        {activeTab === 'workspaces' && (
          <WorkspaceProfilePanel roles={roleConfigs} onChanged={fetchPermissions} />
        )}

        {activeTab === 'permissions' && (
          <View>
            {/* Role Selector */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitleText}>Granular Role Permissions</Text>
                <View style={styles.rowGapSm}>
                  <TouchableOpacity
                    style={[styles.addButton, !isDesktop && { width: 32, height: 32, borderRadius: Radius.lg }]}
                    onPress={() => { setRoleModalError(''); setIsRoleModalOpen(true); }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="add-outline" size={15} color={colors.onPrimary} />
                    {isDesktop && <Text style={styles.addButtonText}>New Role</Text>}
                  </TouchableOpacity>
                </View>
              </View>
              <Text style={styles.captionColorMutedMarginBottomCompact}>
                Configure exactly what each role can access. Changes take effect immediately for all users with that role.
              </Text>
              <View style={styles.roleSelectorRow}>
                {roleConfigs.map(config => {
                  const role = config.role;
                  return (
                    <TouchableOpacity
                      key={role}
                      style={[
                        styles.roleSelectorBtn,
                        selectedRole === role && { backgroundColor: withAlpha(getRoleColor(role, colors), 0.082), borderColor: getRoleColor(role, colors), borderWidth: 2 }
                      ]}
                      onPress={() => handleRoleSelect(role)}
                    >
                      <View style={styles.rowCenterGapXs}>
                        <Text style={[
                          styles.roleSelectorText,
                          { color: selectedRole === role ? getRoleColor(role, colors) : colors.text.secondary },
                          selectedRole === role && { fontWeight: '600' }
                        ]}>
                          {config.label || role.toUpperCase()}
                        </Text>
                        {config.isCustom && (
                          <TouchableOpacity
                            onPress={() => handleDeleteRole(role)}
                            disabled={deletingRole}
                            style={styles.paddingXxs}
                          >
                            <Ionicons name="close-circle-outline" size={14} color={colors.text.muted} />
                          </TouchableOpacity>
                        )}
                      </View>
                      <Text style={[styles.roleSelectorCount, { color: selectedRole === role ? getRoleColor(role, colors) : colors.text.muted }]}>
                        {config.permissions?.length || 0} perms
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Search */}
            <View style={styles.cardRowCenterGapCompactBackgroundColorCardBorderRadiusPillBorderWidth1BorderColorBorderPaddingHorizontalMdPaddingVerticalXsMarginTopComfortableMarginBottomMd}>
              <Ionicons name="search-outline" size={18} color={colors.text.muted} />
              <TextInput
                style={styles.bodyFillColorPrimaryPaddingVerticalSnug}
                  placeholder="Search permissions..."
                  placeholderTextColor={colors.text.muted}
                  value={searchPerm}
                  onChangeText={setSearchPerm}
                />
                <Text style={styles.eyebrowMuted}>
                  {editPermissions.size} / {allPermissions.length} selected
                </Text>
              </View>

            {/* Permission Matrix */}
            {permLoading ? (
              <View style={styles.centerPaddingXl}>
                <WorkspaceLoading />
              </View>
            ) : (
              <View style={styles.tableContainer}>
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.thText, { flex: 1.2 }]}>Resource Module</Text>
                  <Text style={[styles.thText, { flex: 2.5 }]}>Specific Actions</Text>
                  <Text style={[styles.thText, { width: 60, textAlign: 'center' }]}>All</Text>
                </View>
                {Object.entries(filteredGrouped).map(([resource, perms]) => {
                  const permissionList = perms as string[];
                  const allEnabled = permissionList.every(p => editPermissions.has(p));
                  return (
                    <View key={resource} style={styles.tableRow}>
                      <View style={styles.flex12CenterPaddingRightSnug}>
                        <Text style={styles.tdResourceLabel}>{resource}</Text>
                        <Text style={styles.tdCount}>{permissionList.filter(p => editPermissions.has(p)).length} / {permissionList.length} selected</Text>
                      </View>
                      
                      <View style={styles.flex25RowFlexWrapWrapGapCompactCenter}>
                        {permissionList.map(perm => {
                          const action = perm.split(':')[1];
                          const enabled = editPermissions.has(perm);
                          const mfaEnabled = editMfaPermissions.has(perm);
                          return (
                            <View key={perm} style={[styles.permRow, enabled && styles.permRowEnabled]}>
                              <TouchableOpacity
                                style={[styles.tdCheckboxBtn, { paddingHorizontal: Spacing.sm }]}
                                onPress={() => handleTogglePermission(perm)}
                              >
                                <Ionicons name={enabled ? 'checkbox' : 'square-outline'} size={18} color={enabled ? colors.primary : colors.text.muted} />
                                <Text style={[styles.tdActionText, enabled && { color: colors.primary, fontWeight: '600' }]}>{action}</Text>
                              </TouchableOpacity>
                              
                              <TouchableOpacity 
                                style={styles.paddingXs} 
                                onPress={() => handleToggleMfaPermission(perm)}
                              >
                                <Ionicons 
                                  name={mfaEnabled ? 'lock-closed' : 'lock-open-outline'} 
                                  size={14} 
                                  color={mfaEnabled ? colors.warning : colors.border} 
                                />
                              </TouchableOpacity>
                            </View>
                          );
                        })}
                      </View>
                      
                      <View style={styles.width60CenterCenter}>
                        <Switch 
                          value={allEnabled}
                          onValueChange={(val) => handleSelectAllGroup(permissionList, val)}
                          trackColor={{ false: colors.border, true: withAlpha(colors.primary, 0.314) }}
                          thumbColor={allEnabled ? colors.primary : colors.text.muted}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Action Buttons */}
            <View style={styles.rowGapCompactMarginTopComfortableMarginBottomXl}>
              <TouchableOpacity
                style={[styles.savePermBtn, { backgroundColor: withAlpha(colors.danger, 0.082), borderColor: colors.danger }]}
                onPress={handleResetPermissions}
                disabled={permSaving || BUILTIN_ROLES.includes(selectedRole) === false}
              >
                <Ionicons name="refresh-outline" size={16} color={colors.danger} />
                <Text style={styles.bodySmColorDangerFontWeight600}>Reset to Defaults</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.savePermBtn, { backgroundColor: colors.primary, borderColor: colors.primary, flex: 1 }]}
                onPress={handleSavePermissions}
                disabled={permSaving}
              >
                {permSaving ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={16} color={colors.onPrimary} />
                    <Text style={styles.bodySmColorOnPrimaryFontWeight600}>Save Permissions for {selectedRole.toUpperCase()}</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Register User Modal */}
      <AppModal
        visible={isUserModalOpen}
        onClose={() => setIsUserModalOpen(false)}
        title="Register New User"
        size="md"
        loading={modalSubmitting}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setIsUserModalOpen(false) },
          { label: 'Create Account', variant: 'primary', onPress: handleCreateUser, loading: modalSubmitting },
        ]}
      >
            {modalError ? (
              <View style={styles.errorAlert}>
                <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
                <Text style={styles.errorAlertText}>{modalError}</Text>
              </View>
            ) : null}
        <View style={styles.modalForm}>
              <FormField label="Full Name" required>
                <TextInput style={styles.input} placeholder="Enter user name" placeholderTextColor={colors.text.muted} value={newName} onChangeText={setNewName} />
              </FormField>
              
              <FormField label="Email Address" required>
                <TextInput style={styles.input} placeholder="Enter email address" placeholderTextColor={colors.text.muted} keyboardType="email-address" autoCapitalize="none" value={newEmail} onChangeText={setNewEmail} />
              </FormField>
              
              <FormField label="Initial Password" required>
                <TextInput style={styles.input} placeholder="Enter account password" placeholderTextColor={colors.text.muted} secureTextEntry value={newPassword} onChangeText={setNewPassword} />
              </FormField>
              
              <FormField label="Assign System Role" required>
                <View style={styles.modalRoleGroup}>
                {availableRoles.map(role => {
                  const isSel = newUserRole === role;
                  return (
                    <TouchableOpacity
                      key={role}
                      style={[styles.modalRoleBtn, isSel && { borderColor: getRoleColor(role, colors), backgroundColor: withAlpha(getRoleColor(role, colors), 0.063) }]}
                      onPress={() => { setNewUserRole(role); if (role === 'admin') setNewCanAccessCash(true); }}
                    >
                      <View style={[styles.radioDot, isSel && { backgroundColor: getRoleColor(role, colors) }]} />
                      <Text style={[styles.modalRoleText, isSel && { color: getRoleColor(role, colors), fontWeight: '600' }]}>{role.toUpperCase()}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              </FormField>
              
              <View style={styles.modalCashAccessRow}>
                <View style={styles.fillPaddingRightSnug}>
                  <Text style={styles.modalCashLabel}>Grant Cash Access</Text>
                  <Text style={styles.modalCashDesc}>Allows view/edit actions for cash transactions and ledger tabs.</Text>
                </View>
                <Switch value={newCanAccessCash} onValueChange={setNewCanAccessCash} disabled={newUserRole === 'admin'}
                  trackColor={{ false: colors.border, true: withAlpha(colors.success, 0.251) }} thumbColor={newCanAccessCash ? colors.success : colors.text.muted} />
              </View>
        </View>
      </AppModal>

      {/* Create Role Modal */}
      <AppModal
        visible={isRoleModalOpen}
        onClose={() => setIsRoleModalOpen(false)}
        title="Create Custom Role"
        size="md"
        loading={roleModalSubmitting}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setIsRoleModalOpen(false) },
          { label: 'Create Role', variant: 'primary', onPress: handleCreateRole, loading: roleModalSubmitting },
        ]}
      >
            {roleModalError ? (
              <View style={styles.errorAlert}>
                <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
                <Text style={styles.errorAlertText}>{roleModalError}</Text>
              </View>
            ) : null}
        <View style={styles.modalForm}>
              <FormField 
                label="Role Name" 
                required 
                description='Will be normalized to lowercase with underscores (e.g. "Sales Manager" → "sales_manager")'
              >
                <TextInput style={styles.input} placeholder="e.g. supervisor, accountant" placeholderTextColor={colors.text.muted} value={newRoleName} onChangeText={setNewRoleName} autoCapitalize="none" />
              </FormField>
              
              <FormField label="Display Label" description="Optional display name">
                <TextInput style={styles.input} placeholder="e.g. Sales Manager" placeholderTextColor={colors.text.muted} value={newRoleLabel} onChangeText={setNewRoleLabel} />
              </FormField>
              
              <FormField label="Description" description="Optional role description">
                <TextInput style={styles.input} placeholder="Describe what this role can do..." placeholderTextColor={colors.text.muted} value={newRoleDesc} onChangeText={setNewRoleDesc} />
              </FormField>
        </View>
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg.primary },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary },
    loadingText: { ...Typography.body, marginTop: Spacing.md, color: colors.text.secondary, fontWeight: '600' },
    addButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, paddingHorizontal: Spacing.md, minHeight: 44, paddingVertical: Spacing.sm, borderRadius: Radius.md, gap: Spacing.xs },
    addButtonText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
    scrollContent: { padding: Spacing.lg },
    card: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: Spacing.md },
    cardTitleText: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
    userRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.lg, position: 'relative', gap: Spacing.md },
    userInfoCol: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minWidth: 260, flex: 1 },
    avatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.02)' },
    avatarText: { ...Typography.h3, fontWeight: '600' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: 3 },
    userName: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
    roleBadge: { borderWidth: 1, borderRadius: Radius.xs, paddingHorizontal: Spacing.sm, paddingVertical: 1.5 },
    roleBadgeText: { ...Typography.eyebrow },
    userEmail: { ...Typography.bodySm, color: colors.text.secondary },
    actionsCol: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.xl },
    roleGroup: { flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden', flexWrap: 'wrap' },
    roleOptionBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRightWidth: 1, borderRightColor: colors.border, backgroundColor: 'rgba(0,0,0,0.01)' },
    roleOptionText: { ...Typography.eyebrow, color: colors.text.muted },
    cashToggleGroup: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    cashToggleLabel: { ...Typography.caption, color: colors.text.secondary },
    deleteBtn: { padding: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.125), backgroundColor: withAlpha(colors.danger, 0.031) },
    rowOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255,255,255,0.6)', justifyContent: 'center', alignItems: 'center', borderRadius: Radius.md },
    emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxxl, gap: Spacing.md },
    emptyText: { ...Typography.bodySm, color: colors.text.muted, fontWeight: '600' },
    helpText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: -12, marginBottom: Spacing.lg },

    // --- Permission Styles ---
    roleSelectorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
    roleSelectorBtn: { 
      flexDirection: 'column', alignItems: 'flex-start', paddingVertical: Spacing.lg, paddingHorizontal: Spacing.lg, 
      borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, 
      minWidth: 140, ...Shadows.card, },
    roleSelectorText: { ...Typography.bodySm, fontWeight: '600', marginBottom: Spacing.xs },
    roleSelectorCount: { ...Typography.caption },
    
    // --- Table Permission Styles ---
    tableContainer: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
    tableHeaderRow: { flexDirection: 'row', backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
    thText: { ...Typography.caption, color: colors.text.secondary },
    tableRow: { flexDirection: 'row', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.primary },
    tdResourceLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, textTransform: 'capitalize', marginBottom: Spacing.xs },
    tdCount: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
    tdCheckboxBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minWidth: 70, paddingVertical: Spacing.xs },
    tdActionText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, textTransform: 'capitalize' },
    
    savePermBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg, borderRadius: Radius.lg, borderWidth: 1 },

    // --- Modal Styles ---
    modalForm: { padding: Spacing.xxl },
    inputLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.sm },
    input: { ...Typography.bodySm, backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.lg },
    modalRoleGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.xl },
    modalRoleBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, borderWidth: 1.5, borderColor: colors.border, borderRadius: Radius.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg },
    modalRoleText: { ...Typography.eyebrow, color: colors.text.secondary },
    radioDot: { width: 8, height: 8, borderRadius: Radius.xs, backgroundColor: 'rgba(0,0,0,0.1)' },
    modalCashAccessRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
    modalCashLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs },
    modalCashDesc: { ...Typography.caption, color: colors.text.muted },
    errorAlert: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: withAlpha(colors.danger, 0.063), borderWidth: 1, borderColor: withAlpha(colors.danger, 0.188), borderRadius: Radius.md, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, padding: Spacing.md },
    errorAlertText: { ...Typography.bodySm, color: colors.danger, fontWeight: '600', flex: 1 },
  flexFill: { flex: 1 },
  marginTopTight: { marginTop: Spacing.sm },
  rowCenterGapTightMarginBottomXxs: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs },
  eyebrowMuted: { ...Typography.eyebrow, color: colors.text.muted },
  rowGapSm: { flexDirection: 'row', gap: Spacing.sm },
  captionColorMutedMarginBottomCompact: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.md },
  rowCenterGapXs: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  paddingXxs: { padding: Spacing.xs },
  cardRowCenterGapCompactBackgroundColorCardBorderRadiusPillBorderWidth1BorderColorBorderPaddingHorizontalMdPaddingVerticalXsMarginTopComfortableMarginBottomMd: {
              flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: colors.bg.card, 
              borderRadius: Radius.pill, borderWidth: 1, borderColor: colors.border, 
              paddingHorizontal: Spacing.lg, paddingVertical: Spacing.xs, marginTop: Spacing.xl, marginBottom: Spacing.lg,
              ...Shadows.card, },
  bodyFillColorPrimaryPaddingVerticalSnug: { ...Typography.body, flex: 1, color: colors.text.primary, paddingVertical: Spacing.md },
  centerPaddingXl: { alignItems: 'center', padding: Spacing.xxxl },
  flex12CenterPaddingRightSnug: { flex: 1.2, justifyContent: 'center', paddingRight: Spacing.md },
  flex25RowFlexWrapWrapGapCompactCenter: { flex: 2.5, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, alignItems: 'center' },
  paddingXs: { padding: Spacing.xs },
  width60CenterCenter: { width: 60, alignItems: 'center', justifyContent: 'center' },
  rowGapCompactMarginTopComfortableMarginBottomXl: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl, marginBottom: Spacing.xxxl },
  bodySmColorDangerFontWeight600: { ...Typography.bodySm, color: colors.danger, fontWeight: '600' },
  bodySmColorOnPrimaryFontWeight600: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  fillPaddingRightSnug: { flex: 1, paddingRight: Spacing.md },

  onlineDot: { width: 6, height: 6, borderRadius: Radius.xs, backgroundColor: colors.text.muted },
  onlineDotOn: { backgroundColor: colors.success },
  onlineLabel: { ...Typography.caption, color: colors.text.muted, fontWeight: '400' },
  onlineLabelOn: { color: colors.success, fontWeight: '600' },
  permRow: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.sm, paddingRight: Spacing.xs },
  permRowEnabled: { backgroundColor: withAlpha(colors.primary, 0.063) },
});
