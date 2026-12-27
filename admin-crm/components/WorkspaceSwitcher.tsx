import { memo, useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppModal } from './AppModal';
import { AppText as Text } from './AppText';
import { usePermission } from '../utils/permissions';
import { useWorkspaceProfile } from '../utils/useWorkspaceProfile';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Medium } from '../constants/theme';
import { routePillsFor, type RoutePill } from '../utils/workspaceRoutePills';
import { WorkspaceTabs } from './WorkspacePrimitives';

/**
 * Switches pages inside the current workspace: one row of pills under the header.
 *
 * This used to be a caret on the page title, so the pages of a workspace had to be
 * opened before they could be read. The row shows where you can go without a click and
 * folds its tail into "More" on a phone. It stays the only surface for this question:
 * the sidebar picks the workspace, this row picks the page inside it. The row itself is
 * the shared `WorkspaceTabs` in its pill variant, so a page and a destination never
 * disagree about what "selected" looks like.
 */
const pillKey = (pill: RoutePill): string =>
  `${pill.path}${pill.params?.tab ? `?tab=${pill.params.tab}` : ''}`;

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

  const activeKey = bar.active ? pillKey(bar.active) : '';

  return (
    <View style={styles.bar}>
      <WorkspaceTabs
        variant="pill"
        tabs={bar.visible.map(pill => ({ id: pillKey(pill), label: pill.title }))}
        value={activeKey}
        onChange={(key) => {
          const pill = bar.visible.find(candidate => pillKey(candidate) === key);
          if (pill) go(pill);
        }}
        accessibilityLabel={`${bar.groupLabel} pages`}
        trailing={bar.overflow.length > 0 ? (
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
      />

      <AppModal visible={moreOpen} onClose={() => setMoreOpen(false)} title={bar.groupLabel} size="sm" bodyPadding="compact">
        {[...bar.visible, ...bar.overflow].map(pill => {
          const active = pill === bar.active;
          return (
            <TouchableOpacity
              key={`more-${pillKey(pill)}`}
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
  // The destinations are the shared row's pills; only the overflow control is drawn here.
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  morePill: { borderStyle: 'dashed' },
  pillText: { ...Typography.body, ...Medium, color: colors.text.secondary },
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
  sheetItemTextActive: { color: colors.text.primary, ...Typography.bodyStrong },
});
