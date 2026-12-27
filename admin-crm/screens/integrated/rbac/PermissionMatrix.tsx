import { View, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { TableHeader } from '../../../components/TableHeader';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { WorkspaceLoading } from '../../../components/WorkspacePrimitives';
import { Spacing, withAlpha, Typography } from '../../../constants/theme';
import { DetailRow } from '../../../components/DetailTable';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createRbacStyles } from './rbacStyles';

type PermissionMatrixProps = {
  grouped: [string, string[]][];
  editPermissions: Set<string>;
  editMfaPermissions: Set<string>;
  loading: boolean;
  onToggle: (permission: string) => void;
  onToggleMfa: (permission: string) => void;
  onSelectAll: (permissions: string[], enable: boolean) => void;
};

export function PermissionMatrix({
  grouped,
  editPermissions,
  editMfaPermissions,
  loading,
  onToggle,
  onToggleMfa,
  onSelectAll,
}: PermissionMatrixProps) {
  const styles = useStyles(createRbacStyles);
  const { colors } = useTheme();

  if (loading) {
    return (
      <View style={styles.centerPaddingXl}>
        <WorkspaceLoading />
      </View>
    );
  }

  return (
    <View style={styles.tableContainer}>
      <TableHeader
        style={styles.tableHeaderRow}
        textStyle={styles.thText}
        cellStyle={{ paddingHorizontal: 0 }}
        columns={[
          { key: 'resource', title: 'Resource module', flex: 1.2 },
          { key: 'actions', title: 'Specific actions', flex: 2.5 },
          { key: 'all', title: 'All', width: 60, align: 'center' },
        ]}
      />
      {grouped.map(([resource, permissionList]) => {
        const allEnabled = permissionList.every(p => editPermissions.has(p));
        const selectedCount = permissionList.filter(p => editPermissions.has(p)).length;

        return (
          <DetailRow key={resource} style={styles.tableRow}>
            <View style={styles.matrixLabelColumn}>
              <Text style={styles.tdResourceLabel}>{resource}</Text>
              <Text style={styles.tdCount}>{selectedCount} / {permissionList.length} selected</Text>
            </View>

            <View style={styles.permissionChipRow}>
              {permissionList.map(perm => {
                const action = perm.split(':')[1];
                const enabled = editPermissions.has(perm);
                const mfaEnabled = editMfaPermissions.has(perm);
                return (
                  <View key={perm} style={[styles.permRow, enabled && styles.permRowEnabled]}>
                    <TouchableOpacity
                      style={[styles.tdCheckboxBtn, { paddingHorizontal: Spacing.sm }]}
                      onPress={() => onToggle(perm)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: enabled }}
                    >
                      <Ionicons name={enabled ? 'checkbox' : 'square-outline'} size={18} color={enabled ? colors.primary : colors.text.muted} />
                      <Text style={[styles.tdActionText, enabled && { color: colors.primary, ...Typography.bodyStrong }]}>{action}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.paddingXs}
                      onPress={() => onToggleMfa(perm)}
                      accessibilityLabel={`Require MFA for ${action}`}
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
                onValueChange={val => onSelectAll(permissionList, val)}
                trackColor={{ false: colors.border, true: withAlpha(colors.primary, 0.314) }}
                thumbColor={allEnabled ? colors.primary : colors.text.muted}
              />
            </View>
          </DetailRow>
        );
      })}
    </View>
  );
}
