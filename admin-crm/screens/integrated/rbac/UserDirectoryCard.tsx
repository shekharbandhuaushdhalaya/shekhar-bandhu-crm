import { View, Switch, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { StatusPill, EmptyState } from '../../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { withAlpha, Typography } from '../../../constants/theme';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createRbacStyles, formatTimeAgo, getRoleColor } from './rbacStyles';
import { useNow } from '../../../utils/useNow';
import type { UserItem } from './types';

const ONLINE_WINDOW_MS = 5 * 60 * 1000;

type UserDirectoryCardProps = {
  users: UserItem[];
  availableRoles: string[];
  /** Id of the user whose action is in flight; the row shows a spinner over it. */
  actionLoading: string | null;
  isDesktop: boolean;
  /** Hidden, not disabled: a control a role cannot use should not appear at all. */
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onAddUser: () => void;
  onRoleChange: (userId: string, currentRole: string, targetRole: string) => void;
  onCashToggle: (userId: string, value: boolean) => void;
  onDeleteUser: (userId: string, name: string) => void;
};

export function UserDirectoryCard({
  users,
  availableRoles,
  actionLoading,
  isDesktop,
  canCreate,
  canEdit,
  canDelete,
  onAddUser,
  onRoleChange,
  onCashToggle,
  onDeleteUser,
}: UserDirectoryCardProps) {
  const styles = useStyles(createRbacStyles);
  const { colors } = useTheme();
  const now = useNow(30_000);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitleText}>System user directory</Text>
        {canCreate && (
          <WorkspaceButton
            label={isDesktop ? 'Add user' : undefined}
            accessibilityLabel="Add user"
            icon="person-add-outline"
            size={isDesktop ? 'sm' : 'icon'}
            onPress={onAddUser}
          />
        )}
      </View>

      {users.map(item => {
        const roleColor = getRoleColor(item.role, colors);
        const isOnline = item.lastActive
          ? now - new Date(item.lastActive).getTime() < ONLINE_WINDOW_MS
          : false;

        return (
          <View key={item._id} style={styles.userRow}>
            <View style={styles.userInfoCol}>
              <View style={[styles.avatar, { borderColor: roleColor }]}>
                <Text style={[styles.avatarText, { color: roleColor }]}>
                  {item.name.charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.flexFill}>
                <View style={styles.nameRow}>
                  <Text style={styles.userName}>{item.name}</Text>
                  <StatusPill label={<>{item.role.toUpperCase()}</>} textStyle={[styles.roleBadgeText, { color: roleColor }]} />
                </View>
                <Text style={styles.userEmail}>{item.email}</Text>
                <View style={styles.marginTopTight}>
                  <View style={styles.directoryCardHeader}>
                    <View style={[styles.onlineDot, isOnline && styles.onlineDotOn]} />
                    <Text style={[styles.onlineLabel, isOnline && styles.onlineLabelOn]}>
                      {isOnline ? 'Online' : 'Offline'}
                    </Text>
                    {item.lastActive && (
                      <Text style={styles.captionMuted}> • Active {formatTimeAgo(item.lastActive)}</Text>
                    )}
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.actionsCol}>
              {canEdit && (
                <View style={styles.roleGroup}>
                  {availableRoles.map(roleOption => {
                    const isSelected = item.role === roleOption;
                    const optionColor = getRoleColor(roleOption, colors);
                    return (
                      <TouchableOpacity
                        key={roleOption}
                        style={[styles.roleOptionBtn, isSelected && { backgroundColor: colors.bg.secondary, borderColor: optionColor }]}
                        onPress={() => onRoleChange(item._id, item.role, roleOption)}
                        disabled={actionLoading === item._id}
                      >
                        <Text style={[styles.roleOptionText, isSelected && { color: optionColor, ...Typography.bodyStrong }]}>
                          {roleOption.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {canEdit && (
                <View style={styles.cashToggleGroup}>
                  <Ionicons name={item.canAccessCash ? 'cash-outline' : 'lock-closed-outline'} size={14} color={item.canAccessCash ? colors.success : colors.text.muted} />
                  <Text style={[styles.cashToggleLabel, item.canAccessCash && { color: colors.success, ...Typography.bodyStrong }]}>Cash</Text>
                  <Switch
                    value={item.canAccessCash}
                    onValueChange={val => onCashToggle(item._id, val)}
                    disabled={actionLoading === item._id || item.role === 'admin'}
                    trackColor={{ false: colors.border, true: withAlpha(colors.success, 0.251) }}
                    thumbColor={item.canAccessCash ? colors.success : colors.text.muted}
                  />
                </View>
              )}

              {canDelete && (
                <TouchableOpacity style={styles.deleteBtn} onPress={() => onDeleteUser(item._id, item.name)} disabled={actionLoading === item._id} accessibilityRole="button" accessibilityLabel={`Delete ${item.name}`}>
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>

            {actionLoading === item._id && (
              <View style={styles.rowOverlay}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            )}
          </View>
        );
      })}

      {users.length === 0 && (
        <EmptyState title={<>No users registered in system</>} />
      )}
    </View>
  );
}
