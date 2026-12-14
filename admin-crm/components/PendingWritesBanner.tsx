import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { Spacing, Radius, Typography, withAlpha, Semibold } from '../constants/theme';
import { useTheme } from '../utils/themeContext';
import { useOfflineWrites } from '../utils/useOfflineWrites';
import { useToast } from '../utils/ToastContext';

/**
 * Shows writes the device is holding because the server could not be reached,
 * and gives the operator the only reliable place to replay them.
 */
export function PendingWritesBanner() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { pending, syncing, sync } = useOfflineWrites();

  if (pending.length === 0) return null;

  const handleSync = async () => {
    const result = await sync().catch(() => null);
    if (!result) {
      showToast('Still offline — the queued writes stay on this device.', 'warning');
      return;
    }
    if (result.discarded.length > 0) {
      showToast(`${result.sent} synced, ${result.discarded.length} rejected: ${result.discarded[0].error}`, 'error');
      return;
    }
    showToast(result.pending.length === 0 ? 'All queued writes synced.' : `${result.sent} synced, ${result.pending.length} still waiting.`, result.pending.length === 0 ? 'success' : 'warning');
  };

  return (
    <View style={[styles.banner, { borderColor: colors.warning, backgroundColor: withAlpha(colors.warning, 0.063) }]}>
      <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
      <Text style={[styles.message, { color: colors.text.primary }]}>
        {pending.length} write{pending.length === 1 ? '' : 's'} waiting to sync
        {pending[0]?.label ? ` · ${pending[0].label}` : ''}
      </Text>
      <TouchableOpacity
        onPress={handleSync}
        disabled={syncing}
        accessibilityRole="button"
        accessibilityLabel="Sync queued writes now"
        hitSlop={8}
      >
        <Text style={[styles.action, { color: syncing ? colors.text.muted : colors.primary }]}>
          {syncing ? 'Syncing…' : 'Sync now'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    borderWidth: 1,
    marginBottom: Spacing.sm,
  },
  message: { ...Typography.bodySm, flex: 1 },
  action: { ...Typography.bodySm, ...Semibold },
});
