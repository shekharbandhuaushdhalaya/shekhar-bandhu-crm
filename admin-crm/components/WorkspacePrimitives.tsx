import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { WorkspaceButton } from './WorkspaceButton';
import { Skeleton } from './Skeleton';
export { WorkspaceButton } from './WorkspaceButton';
export { WorkspaceTransition } from './WorkspaceTransition';
import React, { ReactNode, useCallback, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, ViewStyle, StyleProp, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Spacing, withAlpha, Typography } from '../constants/theme';
import { getStatusTone, StatusTone } from '../utils/status';



export function selectedIcon(icon: keyof typeof Ionicons.glyphMap, active: boolean): keyof typeof Ionicons.glyphMap {
  const filled = icon.toString().replace(/-outline$/, '') as keyof typeof Ionicons.glyphMap;
  return active && filled in Ionicons.glyphMap ? filled : icon;
}


export function WorkspaceBreadcrumbs({ items }: { items: { label: string; onPress?: () => void }[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.rowCenterFlexWrapWrapMarginBottomMd}>
      {items.map((item, index) => (
        <React.Fragment key={index}>
          {index > 0 && <Ionicons name="chevron-forward" size={14} color={colors.text.muted} style={styles.marginHorizontal6} />}
          <TouchableOpacity style={styles.minHeight44Center} onPress={item.onPress} disabled={!item.onPress} accessibilityRole={item.onPress ? 'link' : 'text'} accessibilityLabel={item.label}>
            <Text style={{ ...Typography.bodySm, fontWeight: item.onPress ? '500' : '600', color: item.onPress ? colors.text.secondary : colors.text.primary }}>
              {item.label}
            </Text>
          </TouchableOpacity>
        </React.Fragment>
      ))}
    </View>
  );
}

export function WorkspaceTabs<T extends string>({ tabs, value, onChange, accessibilityLabel = 'Workspace navigation' }: { tabs: { id: T; label: string; icon?: keyof typeof Ionicons.glyphMap; badge?: number }[]; value: T; onChange: (id: T) => void; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const scrollRef = useRef<ScrollView>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [scrollOffset, setScrollOffset] = useState(0);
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
        contentContainerStyle={styles.tabs}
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
            <TouchableOpacity key={tab.id} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: active }} style={[styles.tab, active && styles.tabActive]} onPress={() => onChange(tab.id)} activeOpacity={0.75}>
              {tab.icon ? <Ionicons name={selectedIcon(tab.icon, active)} size={16} color={active ? colors.primary : colors.text.muted} /> : null}
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
              {typeof tab.badge === 'number' && tab.badge > 0 ? (
                <View style={[styles.tabBadge, active && styles.tabBadgeActive]}><Text style={[styles.tabBadgeText, active && styles.tabBadgeTextActive]}>{tab.badge}</Text></View>
              ) : null}
            </TouchableOpacity>
          );
        })}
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

export function FilterChip({ label, selected, onPress, accessibilityLabel }: { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string }) {
  const styles = useStyles(createStyles);
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function MetricTile({ label, value, icon, tone = 'primary', helper, loading = false, onPress }: { loading?: boolean; label: string; value: string; icon?: keyof typeof Ionicons.glyphMap; tone?: 'primary'|'success'|'warning'|'info'|'purple'|'danger'; helper?: string; onPress?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const toneColor = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : tone === 'info' ? colors.info : tone === 'purple' ? colors.purple : tone === 'danger' ? colors.danger : colors.primary;
  const content = (
    <>
      <View style={styles.metricTop}>
        <Text style={styles.metricLabel}>{label}</Text>
        {icon ? <View style={[styles.metricIcon, { backgroundColor: withAlpha(toneColor, 0.09) }]}><Ionicons name={icon} size={15} color={toneColor} /></View> : null}
      </View>
      <View style={styles.mtSm}>{loading ? <Skeleton width="65%" height={30} /> : <Text style={styles.metricValue} numberOfLines={1}>{value}</Text>}</View>
      {helper ? <Text style={styles.metricHelper}>{helper}</Text> : null}
    </>
  );
  return onPress ? (
    <TouchableOpacity style={styles.metric} onPress={onPress} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} accessibilityState={{ busy: loading }}>
      {content}
    </TouchableOpacity>
  ) : (
    <View style={styles.metric}>{content}</View>
  );
}

export function Panel({ title, subtitle, action, children, style }: { title?: string; subtitle?: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles(createStyles);
  return (
    <View style={[styles.panel, style]}>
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
    </View>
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
        <WorkspaceButton label={actionLabel} onPress={onAction} style={styles.marginTopMdMinHeight44} />
      ) : null}
    </View>
  );
}

export function WorkspaceLoading({ title = 'Loading workspace…', message = 'Fetching the latest business data.' }: { title?: string; message?: string }) {
  const styles = useStyles(createStyles);
  return <View style={styles.stateCard} accessibilityRole="progressbar" accessibilityLabel={title} accessibilityState={{ busy: true }}>
    <View style={styles.width100MaxWidth680GapMd}>
      <View style={styles.rowGapMd}>
        {[0, 1, 2].map(i => <View key={i} style={styles.fillGapSm}><Skeleton width="65%" height={12} /><Skeleton width="85%" height={28} /></View>)}
      </View>
      {[0, 1, 2].map(i => <Skeleton key={i} width={i === 2 ? '70%' : '100%'} height={14} />)}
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
    <View accessibilityLabel={accessibilityLabel} style={styles.rowFlexWrapWrapGapSm}>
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
  return <View accessible={!!accessibilityLabel} accessibilityRole="text" accessibilityLabel={accessibilityLabel} style={[styles.statusPill, style, { backgroundColor: withAlpha(String(fg), 0.06), flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
    <View style={{ width: 6, height: 6, borderRadius: Radius.xs, backgroundColor: fg }} />
    <Text style={[styles.statusText, { color: fg }]}>{label}</Text>
  </View>;
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 20, paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.md },
  headerCopy: { flex: 1, maxWidth: 760 },
  eyebrow: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: 5 },
  title: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  subtitle: { ...Typography.bodySm, color: colors.text.secondary, marginTop: 5, maxWidth: 680 },
  headerActions: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', justifyContent: 'flex-end' },
  action: { minHeight: 44, paddingHorizontal: 14, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1 },
  actionPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionSecondary: { backgroundColor: colors.bg.card, borderColor: colors.border },
  actionText: { ...Typography.bodySm, fontWeight: '600' },
  actionTextPrimary: { color: colors.onPrimary },
  actionTextSecondary: { color: colors.primary },
  // ScrollView defaults to flexGrow:1 on web when no `style` is given, which lets
  // this tab strip stretch to fill the container's remaining height (with its
  // short content then pinned to the bottom by `tabs.alignItems: 'flex-end'`
  // below) — producing a large blank gap above the tabs. Pin it to its content
  // height instead.
  tabsScrollView: { flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: Spacing.md, paddingBottom: 0, gap: 6, minHeight: 44, alignItems: 'center' },
  tab: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  tabTextActive: { color: colors.text.primary, fontWeight: '600' },
  tabBadge: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.secondary },
  tabBadgeActive: { backgroundColor: colors.primaryLight },
  tabBadgeText: { ...Typography.caption, color: colors.text.muted },
  tabBadgeTextActive: { color: colors.primary },
  metric: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 155, minHeight: 132, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: 18, paddingHorizontal: 18 },
  metricTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, minHeight: 32 },
  metricLabel: { ...Typography.eyebrow, color: colors.text.muted, textTransform: 'uppercase', letterSpacing: 0.7 },
  metricIcon: { width: 26, height: 26, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  metricValue: { ...Typography.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.8, color: colors.text.primary, fontVariant: ['tabular-nums'] },
  metricHelper: { ...Typography.caption, color: colors.text.muted, marginTop: 6, fontWeight: '500' },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.compact, borderRadius: Radius.sm, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },
  chipTextSelected: { color: colors.onPrimary },
  panel: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: 20 },
  panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: Spacing.md },
  panelTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  panelSubtitle: { ...Typography.caption, color: colors.text.secondary, marginTop: 2 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 36, paddingHorizontal: 20, minHeight: 180 },
  emptyCompact: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md },
  emptyCompactText: { ...Typography.caption, color: colors.text.muted, flex: 1 },
  emptyIcon: { width: 38, height: 38, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.secondary, marginBottom: 10 },
  emptyTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, textAlign: 'center' },
  emptyMessage: { ...Typography.caption, color: colors.text.muted, textAlign: 'center', maxWidth: 360, marginTop: Spacing.xs },
  stateCard: { margin: Spacing.lg, backgroundColor: colors.bg.card, borderWidth: 0, borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center', justifyContent: 'center', minHeight: 180 },
  stateTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary, marginTop: 10, textAlign: 'center' },
  stateMessage: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center', maxWidth: 420 },
  retryButton: { marginTop: 14, minHeight: 44, paddingHorizontal: 14, borderRadius: Radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  retryText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  statusPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: Radius.md, alignSelf: 'flex-start' },
  statusText: { ...Typography.caption },
  rowCenterFlexWrapWrapMarginBottomMd: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: Spacing.md },
  marginHorizontal6: { marginHorizontal: 6 },
  minHeight44Center: { minHeight: 44, justifyContent: 'center' },
  rowCenterWidth100: { flexDirection: 'row', alignItems: 'center', width: '100%' },
  scrollButtonRight: { width: 36, minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: colors.border, backgroundColor: colors.bg.secondary },
  scrollButtonLeft: { width: 36, minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: colors.border, backgroundColor: colors.bg.secondary },
  mtSm: { marginTop: Spacing.sm },
  flexFill: { flex: 1 },
  marginTopMdMinHeight44: { marginTop: Spacing.md, minHeight: 44 },
  width100MaxWidth680GapMd: { width: '100%', maxWidth: 680, gap: Spacing.md },
  rowGapMd: { flexDirection: 'row', gap: Spacing.md },
  fillGapSm: { flex: 1, gap: Spacing.sm },
  marginTopMd: { marginTop: Spacing.md },
  rowFlexWrapWrapGapSm: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }
});
