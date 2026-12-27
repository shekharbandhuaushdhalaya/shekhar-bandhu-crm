import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../components/AppText';
import { WorkspaceButton } from '../components/WorkspaceButton';
import { LightColors, Spacing, Typography } from '../constants/theme';
import { api } from './api';
import * as appEvents from './appEvents';
import { useAuth } from './auth';
import { createPermissionStore, PermissionContext, usePermission } from './permissions';
import { useStyles } from './themeContext';

/**
 * Reads the signed-in user's rights once and shares them with every screen.
 *
 * Each caller of usePermission() used to fetch its own copy: 79 components, one
 * request each, against a shared office IP and a 300-a-minute limit. A rate-limited
 * answer then looked like "no rights" and hid pages the user could open.
 */
export function PermissionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const store = useMemo(() => createPermissionStore({ fetchPermissions: () => api.getMyPermissions() }), []);
  const scope = user ? `${user.id}|${user.firmId ?? ''}` : '';

  useEffect(() => {
    store.setScope(scope);
  }, [store, scope]);

  // A role edit changes what the current user may open, and the socket event is the
  // only signal that reaches this tab.
  useEffect(() => {
    const subscription = appEvents.on(appEvents.socketEventKey('rbac_updated'), () => {
      void store.refresh();
    });
    return () => subscription.remove();
  }, [store]);

  const styles = useStyles(createStyles);

  return (
    <PermissionContext.Provider value={store}>
      <View style={styles.container}>
        {children}
        <PermissionFailureBanner />
      </View>
    </PermissionContext.Provider>
  );
}

function PermissionFailureBanner() {
  const { status, retry } = usePermission();
  const styles = useStyles(createStyles);
  if (status !== 'error') return null;
  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.bannerText}>We couldn't load your access.</Text>
      <WorkspaceButton label="Retry" size="sm" variant="secondary" onPress={() => { void retry(); }} />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: { flex: 1 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.warning,
    backgroundColor: colors.bg.card,
  },
  bannerText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, flexShrink: 1 },
});
