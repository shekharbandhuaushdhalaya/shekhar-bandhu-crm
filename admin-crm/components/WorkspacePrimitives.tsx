import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { Surface } from './Surface';
import { AppText as Text } from './AppText';
import { WorkspaceButton } from './WorkspaceButton';
import { Skeleton } from './Skeleton';
export { WorkspaceButton } from './WorkspaceButton';
export { Surface } from './Surface';
export { WorkspaceTransition } from './WorkspaceTransition';
import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, ViewStyle, StyleProp, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme, useStyles } from '../utils/themeContext';
import { useReducedMotionPreference } from '../utils/useReducedMotionPreference';
import { Layout, LightColors, Motion, NumericText, Radius, Spacing, withAlpha, Typography, Medium, Semibold } from '../constants/theme';
import { getStatusTone, StatusTone } from '../utils/status';
import { rowKey } from '../utils/listKey';



function selectedIcon(icon: keyof typeof Ionicons.glyphMap, active: boolean): keyof typeof Ionicons.glyphMap {
  const filled = icon.toString().replace(/-outline$/, '') as keyof typeof Ionicons.glyphMap;
  return active && filled in Ionicons.glyphMap ? filled : icon;
}


export function WorkspaceBreadcrumbs({ items }: { items: { label: string; onPress?: () => void }[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.breadcrumbTrail}>
      {items.map((item, index) => (
        <React.Fragment key={rowKey(item, index)}>
          {index > 0 && <Ionicons name="chevron-forward" size={14} color={colors.text.muted} style={styles.marginHorizontal6} />}
          <TouchableOpacity style={styles.minHeight44Center} onPress={item.onPress} disabled={!item.onPress} accessibilityRole={item.onPress ? 'link' : 'text'} accessibilityLabel={item.label}>
            <Text style={[styles.crumbText, item.onPress ? styles.crumbTextLink : styles.crumbTextCurrent]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        </React.Fragment>
      ))}
    </View>
  );
}

interface WorkspaceTabsProps<T extends string> {
  tabs: { id: T; label: string; icon?: keyof typeof Ionicons.glyphMap; badge?: number }[];
  value: T;
  onChange: (id: T) => void;
  accessibilityLabel?: string;
  /** `underline` marks the section being read inside a page; `pill` is a row of destinations. */
  variant?: 'underline' | 'pill';
  /** Rendered after the last tab, inside the same scroll area. */
  trailing?: ReactNode;
}

export function WorkspaceTabs<T extends string>({ tabs, value, onChange, accessibilityLabel = 'Workspace navigation', variant = 'underline', trailing }: WorkspaceTabsProps<T>) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const pill = variant === 'pill';
  const scrollRef = useRef<ScrollView>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [tabLayouts, setTabLayouts] = useState<Record<string, { x: number; width: number }>>({});
  // The indicator slides between measured tabs. Until the active tab has been laid out
  // (first paint, or a tab added later) the per-tab border is the indicator instead, so the
  // selected state is never missing.
  const activeLayout = tabLayouts[value];
  const indicatorX = useSharedValue(0);
  const indicatorWidth = useSharedValue(0);
  const reducedMotion = useReducedMotionPreference();
  useEffect(() => {
    if (!activeLayout) return;
    const animate = reducedMotion ? 0 : Motion.fast;
    indicatorX.value = withTiming(activeLayout.x, { duration: animate, easing: Easing.out(Easing.cubic) });
    indicatorWidth.value = withTiming(activeLayout.width, { duration: animate, easing: Easing.out(Easing.cubic) });
  }, [activeLayout, reducedMotion, indicatorX, indicatorWidth]);
  const indicatorStyle = useAnimatedStyle(() => ({
    width: indicatorWidth.value,
    transform: [{ translateX: indicatorX.value }],
  }));
  const maxOffset = Math.max(0, contentWidth - viewportWidth);
  const canScrollLeft = scrollOffset > 2;
  const canScrollRight = scrollOffset < maxOffset - 2;
  const updateMetrics = useCallback((offset: number) => {
    setScrollOffset(Math.max(0, Math.min(offset, maxOffset)));
  }, [maxOffset]);
  const scrollByPage = (direction: -1 | 1) => {
    const distance = Math.max(180, viewportWidth * 0.7);
    const nextOffset = Math.max(0, Math.min(scrollOffset + direction * distance, maxOffset));
    scrollRef.current?.scrollTo({ x: nextOffset, animated: true });
    updateMetrics(nextOffset);
  };

  return (
    <View style={styles.rowCenterWidth100}>
      {canScrollLeft ? (
        <TouchableOpacity
          onPress={() => scrollByPage(-1)}
          style={styles.scrollButtonRight}
          accessibilityRole="button"
          accessibilityLabel="Scroll navigation tabs left"
        >
          <Ionicons name="chevron-back" size={18} color={colors.text.secondary} />
        </TouchableOpacity>
      ) : null}
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.tabsScrollView, { flex: 1, minWidth: 0 }]}
        contentContainerStyle={pill ? styles.pillRow : styles.tabs}
        accessibilityRole="tablist"
        accessibilityLabel={accessibilityLabel}
        onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={(width) => setContentWidth(width)}
        onScroll={(event) => setScrollOffset(event.nativeEvent.contentOffset.x)}
        scrollEventThrottle={16}
      >
        {tabs.map((tab) => {
          const active = tab.id === value;
          return (
            <TouchableOpacity key={tab.id} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: active }} style={pill
              ? [styles.tab, styles.pillTab, active && styles.pillTabActive]
              : [styles.tab, active && !activeLayout && styles.tabActive]} onPress={() => onChange(tab.id)} activeOpacity={0.75}
              onLayout={event => {
                const { x, width } = event.nativeEvent.layout;
                setTabLayouts(previous => (previous[tab.id]?.x === x && previous[tab.id]?.width === width
                  ? previous
                  : { ...previous, [tab.id]: { x, width } }));
              }}>
              {tab.icon ? <Ionicons name={selectedIcon(tab.icon, active)} size={16} color={active ? (pill ? colors.onPrimary : colors.primary) : colors.text.muted} /> : null}
              <Text style={pill ? [styles.pillText, active && styles.pillTextActive] : [styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
              {typeof tab.badge === 'number' && tab.badge > 0 ? (
                <View style={[styles.tabBadge, active && styles.tabBadgeActive]}><Text style={[styles.tabBadgeText, active && styles.tabBadgeTextActive]}>{tab.badge}</Text></View>
              ) : null}
            </TouchableOpacity>
          );
        })}
        {trailing}
        {!pill && activeLayout ? (
          <Animated.View style={[styles.tabIndicator, { backgroundColor: colors.primary, pointerEvents: 'none' }, indicatorStyle]} />
        ) : null}
      </ScrollView>
      {canScrollRight ? (
        <TouchableOpacity
          onPress={() => scrollByPage(1)}
          style={styles.scrollButtonLeft}
          accessibilityRole="button"
          accessibilityLabel="Scroll navigation tabs right"
        >
          <Ionicons name="chevron-forward" size={18} color={colors.text.secondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** Keeps a workspace's tabs in the same content column as the panels below them,
 *  on the page background, the way every other workspace presents its tabs. */
export function WorkspaceTabBar({ children }: { children: ReactNode }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.tabBar}>{children}</View>
  );
}

export { FilterChip } from './FilterChip';

export function MetricTile({ label, value, icon, tone = 'primary', helper, loading = false, onPress, quiet = false, flat = false, accessibilityLabel }: { loading?: boolean; label: string; value: string; icon?: keyof typeof Ionicons.glyphMap; tone?: 'primary'|'success'|'warning'|'info'|'danger'; helper?: string; onPress?: () => void; quiet?: boolean; flat?: boolean; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const topStyle = [styles.metricTop, flat && styles.metricTopFlat];
  const toneColor = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : tone === 'info' ? colors.info : tone === 'danger' ? colors.danger : colors.primary;
  const content = (
    <>
      <View style={topStyle}>
        <Text style={styles.metricLabel}>{label}</Text>
        {icon ? <View style={[styles.metricIcon, quiet && styles.metricIconQuiet, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(toneColor, 0.09) }]}><Ionicons name={icon} size={quiet ? 13 : 15} color={toneColor} /></View> : null}
      </View>
      <View style={styles.mtSm}>{loading ? <Skeleton width="65%" height={quiet ? 20 : 32} /> : <Text style={[styles.metricValue, quiet && styles.metricValueQuiet]} numberOfLines={1}>{value}</Text>}</View>
      {helper ? <Text style={[styles.metricHelper, quiet && styles.metricHelperQuiet]}>{helper}</Text> : null}
    </>
  );
  const tileStyle = [styles.metric, quiet && styles.metricQuiet, flat && styles.metricFlat];
  const labelText = accessibilityLabel ?? (loading ? `${label}: loading` : `${label}: ${value}`);
  return onPress ? (
    <TouchableOpacity style={tileStyle} onPress={onPress} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={labelText} accessibilityState={{ busy: loading }}>
      {content}
    </TouchableOpacity>
  ) : (
    <View style={tileStyle} accessibilityRole="text" accessibilityLabel={labelText}>{content}</View>
  );
}

export function Panel({ title, subtitle, action, children, style }: { title?: string; subtitle?: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles(createStyles);
  return (
    <Surface style={[styles.panel, style]}>
      {(title || subtitle || action) ? (
        <View style={styles.panelHeader}>
          <View style={styles.flexFill}>
            {title ? <Text style={styles.panelTitle}>{title}</Text> : null}
            {subtitle ? <Text style={styles.panelSubtitle}>{subtitle}</Text> : null}
          </View>
          {action}
        </View>
      ) : null}
      {children}
    </Surface>
  );
}

export function EmptyState({ icon = 'file-tray-outline', title, message, actionLabel, onAction, compact = false }: { icon?: keyof typeof Ionicons.glyphMap; title: ReactNode; message?: ReactNode; actionLabel?: string; onAction?: () => void; compact?: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  if (compact) {
    return (
      <View style={styles.emptyCompact}>
        <Ionicons name={icon} size={16} color={colors.text.muted} />
        <Text style={styles.emptyCompactText}>{title}</Text>
      </View>
    );
  }
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Ionicons name={icon} size={22} color={colors.text.muted} /></View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {message ? <Text style={styles.emptyMessage}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <WorkspaceButton label={actionLabel} onPress={onAction} style={styles.emptyStateAction} />
      ) : null}
    </View>
  );
}

export function WorkspaceLoading({ title = 'Loading workspace…', message = 'Fetching the latest business data.' }: { title?: string; message?: string }) {
  const styles = useStyles(createStyles);
  return <View style={styles.stateCard} accessibilityRole="progressbar" accessibilityLabel={title} accessibilityState={{ busy: true }}>
    <View style={styles.loadingPanel}>
      <View style={styles.rowGapMd}>
        {[0, 1, 2].map(i => <View key={rowKey(i, i)} style={styles.fillGapSm}><Skeleton width="65%" height={12} /><Skeleton width="85%" height={28} /></View>)}
      </View>
      {[0, 1, 2].map(i => <Skeleton key={rowKey(i, i)} width={i === 2 ? '70%' : '100%'} height={14} />)}
    </View>
    <Text style={styles.stateTitle}>{title}</Text>
    <Text style={styles.stateMessage}>{message}</Text>
  </View>;
}

export function WorkspaceError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.stateCard} accessibilityRole="alert" accessibilityLabel={`Unable to load this workspace. ${message}`}>
      <View style={styles.emptyIcon}><Ionicons name="alert-circle-outline" size={22} color={colors.danger} /></View>
      <Text style={styles.stateTitle}>Unable to load this workspace</Text>
      <Text style={styles.stateMessage}>{message}</Text>
      {onRetry ? <WorkspaceButton label="Try again" onPress={onRetry} style={styles.marginTopMd} /> : null}
    </View>
  );
}

export type QuickActionItem = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
};

export function QuickActionGrid({ items, accessibilityLabel = 'Quick actions' }: {
  items: QuickActionItem[];
  accessibilityLabel?: string;
}) {
  const styles = useStyles(createStyles);
  return (
    <View accessibilityLabel={accessibilityLabel} style={styles.chipRow}>
      {items.map((item) => (
        <WorkspaceButton
          key={item.label}
          label={item.label}
          icon={item.icon}
          onPress={item.onPress}
          variant="ghost"
        />
      ))}
    </View>
  );
}

export function StatusPill({ label, status, tone, color, style, textStyle, accessibilityLabel }: { textStyle?: StyleProp<TextStyle>; label: ReactNode; status?: string; tone?: StatusTone; color?: string; style?: StyleProp<ViewStyle>; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const resolvedTone = tone ?? (status ? getStatusTone(status) : 'neutral');
  const fg = color || StyleSheet.flatten(textStyle)?.color || (resolvedTone === 'neutral' ? colors.text.secondary : colors[resolvedTone]);
  return <View accessible={!!accessibilityLabel} accessibilityRole="text" accessibilityLabel={accessibilityLabel} style={[styles.statusPill, style]}>
    <View style={[styles.statusDot, { backgroundColor: fg }]} />
    <Text style={[styles.statusText, { color: fg }]}>{label}</Text>
  </View>;
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  // ScrollView defaults to flexGrow:1 on web when no `style` is given, which lets
  // this tab strip stretch to fill the container's remaining height (with its
  // short content then pinned to the bottom by `tabs.alignItems: 'flex-end'`
  // below) — producing a large blank gap above the tabs. Pin it to its content
  // height instead.
  tabsScrollView: { flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: Spacing.lg, paddingBottom: 0, gap: 6, minHeight: 44, alignItems: 'center' },
  tab: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.primary },
  // A pill is a destination: a hairline when it is somewhere else, solid when it is the
  // page being read. The underline variant keeps the indicator for sections on one page.
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.sm },
  pillTab: { minHeight: 44, minWidth: 0, paddingHorizontal: Spacing.lg, borderRadius: Radius.pill, borderWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  pillTabActive: { backgroundColor: colors.text.primary, borderColor: colors.text.primary },
  pillText: { ...Typography.body, ...Medium, color: colors.text.secondary },
  pillTextActive: { color: colors.onPrimary, ...Typography.bodyStrong },
  tabIndicator: { position: 'absolute', left: 0, bottom: 0, height: 2, borderRadius: Radius.pill },
  tabText: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary },
  tabTextActive: { color: colors.text.primary, ...Typography.bodyStrong },
  tabBadge: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.secondary },
  tabBadgeActive: { backgroundColor: colors.primaryLight },
  tabBadgeText: { ...Typography.caption, color: colors.text.muted },
  tabBadgeTextActive: { color: colors.primary },
  metric: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 155, minHeight: 124, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingVertical: Spacing.lg, paddingHorizontal: Spacing.lg },
  metricTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm, minHeight: 28 },
  metricLabel: { ...Typography.caption, color: colors.text.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  metricIcon: { width: 28, height: 28, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  metricIconQuiet: { width: 24, height: 24 },
  metricValue: { ...Typography.metric, ...NumericText, color: colors.text.primary },
  metricValueQuiet: { ...Typography.h1, ...NumericText, color: colors.text.primary },
  metricHelper: { ...Typography.caption, color: colors.text.muted, marginTop: 6, ...Medium },
  metricHelperQuiet: { marginTop: 2 },
  metricQuiet: { minHeight: 96, maxWidth: 520, paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg },
  // Inside a Panel the panel is already the card, so the tile drops its own chrome.
  metricFlat: { backgroundColor: 'transparent', borderWidth: 0, minHeight: 0, flexBasis: 200, alignSelf: 'flex-start', paddingVertical: Spacing.xs, paddingHorizontal: 0 },
  metricTopFlat: { justifyContent: 'flex-start', minHeight: 0 },
  panel: { padding: Spacing.xl },
  panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.md, marginBottom: Spacing.lg },
  panelTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary },
  panelSubtitle: { ...Typography.caption, color: colors.text.secondary, marginTop: 2 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxl, paddingHorizontal: Spacing.xl, minHeight: 180 },
  emptyCompact: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg, paddingHorizontal: Spacing.lg },
  emptyCompactText: { ...Typography.caption, color: colors.text.muted, flex: 1 },
  emptyIcon: { width: 40, height: 40, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.secondary, marginBottom: Spacing.md },
  emptyTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, textAlign: 'center' },
  emptyMessage: { ...Typography.caption, color: colors.text.muted, textAlign: 'center', maxWidth: 360, marginTop: Spacing.xs },
  stateCard: { margin: Spacing.xxl, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.xxl, alignItems: 'center', justifyContent: 'center', minHeight: 180 },
  stateTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary, marginTop: Spacing.sm, textAlign: 'center' },
  stateMessage: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center', maxWidth: 420 },
  statusPill: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.pill, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1 },
  statusDot: { width: 6, height: 6, borderRadius: Radius.sm },
  statusText: { ...Typography.caption },
  crumbText: { ...Typography.body },
  crumbTextLink: { ...Medium, color: colors.text.secondary },
  crumbTextCurrent: { ...Typography.bodyStrong, color: colors.text.primary },
  breadcrumbTrail: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: Spacing.lg },
  marginHorizontal6: { marginHorizontal: 6 },
    tabBar: { width: '100%', maxWidth: Layout.contentMaxWidth, alignSelf: 'center', paddingHorizontal: Spacing.xxl, paddingTop: Spacing.md },
  rowCenterWidth100: { flexDirection: 'row', alignItems: 'center', width: '100%' },
  scrollButtonRight: { width: 44, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border, backgroundColor: colors.bg.secondary },
  scrollButtonLeft: { width: 44, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: colors.border, backgroundColor: colors.bg.secondary },
  mtSm: { marginTop: Spacing.sm },
    emptyStateAction: { marginTop: Spacing.lg, minHeight: 44 },
  loadingPanel: { width: '100%', maxWidth: 680, gap: Spacing.lg },
  rowGapMd: { flexDirection: 'row', gap: Spacing.lg },
  fillGapSm: { flex: 1, gap: Spacing.sm },
    });
