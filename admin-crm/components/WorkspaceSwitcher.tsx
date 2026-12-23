import { memo, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppModal } from './AppModal';
import { AppText as Text } from './AppText';
import { usePermission } from '../utils/permissions';
import { useWorkspaceProfile } from '../utils/useWorkspaceProfile';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Medium, Semibold } from '../constants/theme';
import { routePillsFor, type RoutePill } from '../utils/workspaceRoutePills';

/**
 * Switches pages inside the current workspace: one row of pills under the header.
 *
 * This used to be a caret on the page title, so the pages of a workspace had to be
 * opened before they could be read. The row shows where you can go without a click,
 * scrolls sideways when the workspace is wide, and folds its tail into "More" on a
 * phone. It stays the only surface for this question: the sidebar picks the
 * workspace, this row picks the page inside it.
 */
export const WorkspaceSwitcher = memo(function WorkspaceSwitcher() {
  const pathname = usePathname();
  const router = useRouter();
  const { can } = usePermission();
  const { profile } = useWorkspaceProfile();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width } = useWindowDimensions();
  const [moreOpen, setMoreOpen] = useState(false);

  // Four pills and "More" is what a phone fits before the row becomes a swipe hunt.
  const maxVisible = width < 520 ? 4 : Number.POSITIVE_INFINITY;
  const bar = useMemo(
    () => routePillsFor(pathname, { can, profile }, maxVisible),
    [pathname, can, profile, maxVisible],
  );
  if (!bar) return null;

  const go = (pill: RoutePill) => {
    setMoreOpen(false);
    if (pill.params) router.push({ pathname: pill.path, params: pill.params });
    else router.push(pill.path);
  };

  return (
    <View style={styles.bar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.pillRow}
        accessibilityRole="tablist"
        accessibilityLabel={`${bar.groupLabel} pages`}
      >
        {bar.visible.map(pill => {
          const active = pill === bar.active;
          return (
            <TouchableOpacity
              key={`${pill.path}-${pill.params?.tab ?? ''}`}
              style={[styles.pill, active && styles.pillActive]}
              onPress={() => go(pill)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityLabel={pill.title}
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]} numberOfLines={1}>
                {pill.title}
              </Text>
            </TouchableOpacity>
          );
        })}
        {bar.overflow.length > 0 ? (
          <TouchableOpacity
            style={[styles.pill, styles.morePill]}
            onPress={() => setMoreOpen(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`More ${bar.groupLabel} pages`}
            accessibilityState={{ expanded: moreOpen }}
          >
            <Text style={styles.pillText}>More</Text>
            <Ionicons name="chevron-down" size={15} color={colors.text.secondary} />
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <AppModal visible={moreOpen} onClose={() => setMoreOpen(false)} title={bar.groupLabel} size="sm" bodyPadding="compact">
        {[...bar.visible, ...bar.overflow].map(pill => {
          const active = pill === bar.active;
          return (
            <TouchableOpacity
              key={`more-${pill.path}-${pill.params?.tab ?? ''}`}
              style={[styles.sheetItem, active && styles.sheetItemActive]}
              onPress={() => go(pill)}
              activeOpacity={0.75}
              accessibilityRole="tab"
              accessibilityLabel={pill.title}
              accessibilityState={{ selected: active }}
            >
              <Ionicons
                name={(active ? pill.activeIcon : pill.icon) as keyof typeof Ionicons.glyphMap}
                size={16}
                color={active ? colors.text.primary : colors.text.secondary}
              />
              <Text style={[styles.sheetItemText, active && styles.sheetItemTextActive]} numberOfLines={1}>
                {pill.title}
              </Text>
              {active ? <Ionicons name="checkmark" size={16} color={colors.text.primary} /> : null}
            </TouchableOpacity>
          );
        })}
      </AppModal>
    </View>
  );
});

export default WorkspaceSwitcher;

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  bar: { width: '100%', borderBottomWidth: 1, borderBottomColor: colors.border },
  scroll: { width: '100%' },
  // Named for its contents, not for being a row: a strip of pills is not a list row and
  // does not take the 12-point rhythm the density rule asks of one.
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.sm },
  // A pill is a destination: a hairline when it is somewhere else, solid when it is the
  // page being read. The sidebar marks the workspace with a rail; this row fills the pill.
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: { backgroundColor: colors.text.primary, borderColor: colors.text.primary },
  pillText: { ...Typography.body, ...Medium, color: colors.text.secondary },
  pillTextActive: { color: colors.bg.secondary, ...Semibold },
  morePill: { borderStyle: 'dashed' },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
  },
  sheetItemActive: { backgroundColor: colors.bg.cardHover },
  sheetItemText: { ...Typography.body, color: colors.text.secondary, flex: 1 },
  sheetItemTextActive: { color: colors.text.primary, ...Semibold },
});
