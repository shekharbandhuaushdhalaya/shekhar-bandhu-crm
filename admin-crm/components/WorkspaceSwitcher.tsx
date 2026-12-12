import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRef, useState } from 'react';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { usePermission } from '../utils/permissions';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Shadows, Spacing, Typography } from '../constants/theme';
import { APP_NAV_GROUPS, getRouteTitle } from '../constants/routes';

/**
 * Page title with a menu of the other pages in the same workspace.
 * Replaces the full-width tab strip so every page keeps one primary
 * navigation surface: the sidebar.
 */
export default function WorkspaceSwitcher() {
  const pathname = usePathname();
  const router = useRouter();
  const { colors } = useTheme();
  const { can } = usePermission();
  const styles = useStyles(createStyles);
  const triggerRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);

  const group = APP_NAV_GROUPS.find(candidate =>
    candidate.items.some(item => pathname === item.path || pathname.startsWith(`${item.path}/`))
  );
  const items = group ? group.items.filter(item => !item.permission || can(item.permission)) : [];
  const activePath = group?.routePaths.find(path => pathname === path || pathname.startsWith(`${path}/`)) ?? pathname;
  const title = items.find(item => item.path === activePath)?.title ?? getRouteTitle(pathname);

  const openMenu = () => {
    triggerRef.current?.measureInWindow((x, y, _width, height) => {
      setAnchor({ top: y + height + 6, left: x });
    });
  };

  if (!group || items.length < 2) {
    return (
      <View ref={triggerRef}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
      </View>
    );
  }

  return (
    <View ref={triggerRef}>
      <TouchableOpacity
        style={styles.trigger}
        onPress={() => (anchor ? setAnchor(null) : openMenu())}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${title}. Switch page within ${group.label}`}
        accessibilityState={{ expanded: !!anchor }}
      >
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <Ionicons name="chevron-down" size={15} color={colors.text.muted} />
      </TouchableOpacity>

      <Modal transparent visible={!!anchor} animationType="fade" onRequestClose={() => setAnchor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setAnchor(null)} accessibilityLabel="Close page menu" />
        {anchor ? (
          <View style={[styles.panel, { top: anchor.top, left: anchor.left }]}>
            <Text style={styles.panelLabel}>{group.label.toUpperCase()}</Text>
            <ScrollView bounces={false} style={styles.maxHeight420}>
              {items.map(item => {
                const isActive = item.path === activePath;
                return (
                  <TouchableOpacity
                    key={`${item.path}-${item.params?.tab ?? ''}`}
                    style={[styles.panelItem, isActive && styles.panelItemActive]}
                    onPress={() => {
                      setAnchor(null);
                      if (item.params) router.push({ pathname: item.path, params: item.params } as any);
                      else router.push(item.path as any);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={item.title}
                  >
                    <Ionicons
                      name={(item.icon || 'ellipse-outline') as keyof typeof Ionicons.glyphMap}
                      size={16}
                      color={isActive ? colors.primary : colors.text.secondary}
                    />
                    <Text style={[styles.panelItemText, isActive && styles.panelItemTextActive]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {isActive ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  title: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 2,
    borderRadius: Radius.md,
  },
  backdrop: { flex: 1 },
  panel: {
    position: 'absolute',
    minWidth: 268,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.card,
    ...Shadows.card,
  },
  panelLabel: { ...Typography.eyebrow, color: colors.text.muted, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: 6 },
  panelItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
    paddingHorizontal: Spacing.lg,
    marginHorizontal: Spacing.xs,
    borderRadius: Radius.sm,
  },
  panelItemActive: { backgroundColor: colors.primaryLight },
  panelItemText: { ...Typography.bodySm, color: colors.text.secondary, flex: 1 },
  panelItemTextActive: { color: colors.text.primary, fontWeight: '600' },
  maxHeight420: { maxHeight: 420 }
});
