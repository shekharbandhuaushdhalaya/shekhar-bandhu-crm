import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { WorkspaceButton } from './WorkspaceButton';
import * as appEvents from '../utils/appEvents';
import { socketEventKey } from '../utils/appEventNames';
import { ALERT_EVENTS, alertForEvent, type AlertTone, type RealtimeAlert } from '../utils/realtimeAlerts';
import { usePermission } from '../utils/permissions';
import { useStyles, useTheme } from '../utils/themeContext';
import type { LightColors } from '../constants/theme';
import { Radius, Spacing, Typography } from '../constants/theme';

/** Three is enough to notice and few enough to clear; the oldest falls off the end. */
const MAX_VISIBLE = 3;

const ICONS: Record<AlertTone, keyof typeof Ionicons.glyphMap> = {
  danger: 'alert-circle',
  warning: 'warning',
  success: 'checkmark-circle',
};

/**
 * A banner per serious socket event, floating over the shell.
 *
 * It never covers the page and never takes a press meant for it: the layer ignores touches
 * and only the banner itself accepts them. A reader without the screen's permission never
 * sees the banner at all, so the event cannot tell them about a page they cannot open.
 */
export function RealtimeAlertHost() {
  const [alerts, setAlerts] = useState<RealtimeAlert[]>([]);
  const perm = usePermission();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width } = useWindowDimensions();
  // The mobile tab bar is 56 tall and owns the bottom strip; a banner on top of it would
  // take the tab presses.
  const isDesktop = width >= 768;

  const toneColor = (tone: AlertTone) => (
    tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.success
  );

  useEffect(() => {
    const subscriptions = ALERT_EVENTS.map((event) => appEvents.on(socketEventKey(event), (payload) => {
      const alert = alertForEvent(event, payload);
      if (!alert) return;
      setAlerts((current) => (
        current.some((entry) => entry.key === alert.key)
          ? current
          : [...current, alert].slice(-MAX_VISIBLE)
      ));
    }));
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  const dismiss = useCallback((key: string) => {
    setAlerts((current) => current.filter((entry) => entry.key !== key));
  }, []);

  const open = useCallback((alert: RealtimeAlert) => {
    dismiss(alert.key);
    if (alert.params) router.push({ pathname: alert.path, params: alert.params });
    else router.push(alert.path);
  }, [dismiss, router]);

  const visible = alerts.filter((alert) => perm.can(alert.permission));
  if (visible.length === 0) return null;

  return (
    <View style={[styles.layer, isDesktop ? styles.layerDesktop : styles.layerMobile]} pointerEvents="box-none">
      {visible.map((alert) => (
        <View
          key={alert.key}
          style={styles.banner}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Ionicons name={ICONS[alert.tone]} size={20} color={toneColor(alert.tone)} style={styles.icon} />
          <View style={styles.body}>
            <Text style={styles.title} numberOfLines={1}>{alert.title}</Text>
            <Text style={styles.detail} numberOfLines={2}>{alert.body}</Text>
          </View>
          <WorkspaceButton label={alert.actionLabel} size="sm" variant="secondary" onPress={() => open(alert)} />
          <TouchableOpacity
            onPress={() => dismiss(alert.key)}
            style={styles.dismiss}
            accessibilityRole="button"
            accessibilityLabel={`Dismiss ${alert.title}`}
            hitSlop={8}
          >
            <Ionicons name="close" size={16} color={colors.text.muted} />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: Spacing.sm,
    zIndex: 40,
  },
  layerDesktop: { bottom: Spacing.lg },
  layerMobile: { bottom: Spacing.huge + Spacing.xl },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    width: '100%',
    maxWidth: 640,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.card,
  },
  icon: { marginTop: 2 },
  body: { flex: 1, gap: 2 },
  title: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  detail: { ...Typography.caption, color: colors.text.secondary },
  dismiss: { marginLeft: Spacing.xs, padding: 2 },
});

export default RealtimeAlertHost;
