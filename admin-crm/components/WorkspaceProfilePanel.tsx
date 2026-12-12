import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppTextInput } from './AppTextInput';
import { FormField } from './FormField';
import { StatusPill } from './WorkspacePrimitives';
import { api, type RolePermissionConfig } from '../utils/api';
import { useToast } from '../utils/ToastContext';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';

const PROFILES = ['office', 'mr', 'factory', 'accounts'] as const;
const PROFILE_LABELS: Record<(typeof PROFILES)[number], string> = {
  office: 'Office',
  mr: 'MR',
  factory: 'Factory',
  accounts: 'Accounts',
};

type Props = { roles: RolePermissionConfig[]; onChanged?: () => void };

export default function WorkspaceProfilePanel({ roles, onChanged }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const [enabled, setEnabled] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const rollout = await api.getWorkspaceRollout();
      setEnabled(rollout.enabled === true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load workspace rollout', 'error');
    }
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);

  const reasonReady = reason.trim().length >= 3;

  const toggleRollout = async () => {
    if (!reasonReady) {
      showToast('Add a short reason before changing the flag.', 'error');
      return;
    }
    setBusy('flag');
    try {
      const next = await api.setWorkspaceRollout({ enabled: !enabled, reason: reason.trim() });
      setEnabled(next.enabled);
      showToast(`Workspaces ${next.enabled ? 'enabled' : 'disabled'}.`, 'success');
      onChanged?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change the flag', 'error');
    } finally {
      setBusy(null);
    }
  };

  const setProfile = async (role: string, workspaceProfile: string) => {
    if (!reasonReady) {
      showToast('Add a short reason before changing a profile.', 'error');
      return;
    }
    setBusy(role);
    try {
      await api.setRoleWorkspaceProfile(role, { workspaceProfile, reason: reason.trim() });
      showToast(`${role} now uses the ${workspaceProfile} workspace.`, 'success');
      onChanged?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change the profile', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.flexFill}>
          <Text style={styles.title}>Role workspaces</Text>
          <Text style={styles.subtitle}>
            Choose which workspace each role lands in. Office keeps today's layout for everyone.
          </Text>
        </View>
        <StatusPill label={enabled ? 'On' : 'Off'} tone={enabled ? 'success' : 'neutral'} />
      </View>

      <FormField label="Reason" description="Stored in the audit log for every change below." required>
        <AppTextInput
          value={reason}
          onChangeText={setReason}
          placeholder="e.g. MR pilot starts Monday"
          accessibilityLabel="Reason for workspace change"
        />
      </FormField>

      <TouchableOpacity
        style={[styles.toggle, enabled && styles.toggleOn, busy === 'flag' && styles.disabled]}
        onPress={toggleRollout}
        disabled={busy === 'flag'}
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled }}
      >
        <Ionicons name={enabled ? 'toggle' : 'toggle-outline'} size={22} color={enabled ? colors.onPrimary : colors.text.secondary} />
        <Text style={[styles.toggleLabel, enabled && { color: colors.onPrimary }]}>
          {enabled ? 'Workspaces enabled for this firm' : 'Enable workspaces for this firm'}
        </Text>
      </TouchableOpacity>

      {roles.map(role => (
        <View key={role.role} style={styles.roleRow}>
          <View style={styles.roleHeading}>
            <Text style={styles.roleName}>{role.label || role.role}</Text>
            <Text style={styles.roleMeta}>{role.role}</Text>
          </View>
          <View style={styles.chips}>
            {PROFILES.map(profile => {
              const active = (role.workspaceProfile || 'office') === profile;
              return (
                <TouchableOpacity
                  key={profile}
                  onPress={() => setProfile(role.role, profile)}
                  disabled={busy === role.role}
                  style={[styles.chip, active && styles.chipActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipLabel, active && { color: colors.onPrimary }]}>
                    {PROFILE_LABELS[profile]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xxl,
    gap: Spacing.lg,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.lg },
  title: { ...Typography.h2, color: colors.text.primary },
  subtitle: { ...Typography.bodySm, color: colors.text.secondary, marginTop: 2 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 52,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: Spacing.lg,
    backgroundColor: colors.bg.secondary,
  },
  toggleOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleLabel: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  disabled: { opacity: 0.6 },
  roleRow: { gap: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  roleHeading: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  roleName: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  roleMeta: { ...Typography.caption, color: colors.text.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    minHeight: 40,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  flexFill: { flex: 1 }
});
