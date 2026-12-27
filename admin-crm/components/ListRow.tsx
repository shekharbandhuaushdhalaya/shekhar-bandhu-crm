import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { Skeleton } from './Skeleton';
import { PressableOpacity } from './PressableOpacity';
import { LightColors, Spacing, Typography } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

export type ListRowProps = {
  title: ReactNode;
  /** The one line under the title: what the row is, not what it can do. */
  meta?: ReactNode;
  /** A second meta line, for rows that carry a decision and its author. */
  detail?: ReactNode;
  leading?: ReactNode;
  /** Status, amount or a single action. Secondary verbs belong in a RowActionMenu. */
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Renders the chevron; `children` show only while `expanded`. Without it, `children` always show. */
  expandable?: boolean;
  expanded?: boolean;
  /** The last row of a group draws no divider. */
  last?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * One list row: title, meta, trailing. Every register and list in the app uses this so the
 * height, divider and title/meta contrast are decided once. Three type sizes reach a screen —
 * panel title, row title, meta — which is why the row owns both text roles rather than
 * leaving callers to pick a Typography entry.
 */
export function ListRow({
  title, meta, detail, leading, trailing, onPress, accessibilityLabel, accessibilityHint,
  expandable = false, expanded = false, last = false, children, style,
}: ListRowProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  const head = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        {detail ? <Text style={styles.meta}>{detail}</Text> : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {expandable && onPress ? (
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.muted} />
      ) : null}
    </>
  );

  return (
    <View style={[styles.row, !last && styles.divided, style]}>
      {onPress ? (
        <PressableOpacity
          style={styles.head}
          onPress={onPress}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityState={expandable ? { expanded } : undefined}
        >
          {head}
        </PressableOpacity>
      ) : (
        <View style={styles.head} accessibilityLabel={accessibilityLabel}>{head}</View>
      )}
      {(expandable ? expanded : true) && children ? <View style={styles.expanded}>{children}</View> : null}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  row: { paddingVertical: Spacing.md, gap: Spacing.sm },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  leading: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  title: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  meta: { ...Typography.caption, color: colors.text.secondary },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  expanded: { paddingTop: Spacing.xs, paddingLeft: Spacing.lg },
});

/**
 * The loading state of a list: the same rows, at the same height, with the text boxed out. A
 * spinner in the panel body collapses the height the rows will take, so the content jumps when
 * the data lands; placeholder rows keep the layout still.
 */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  const styles = useStyles(createStyles);
  return (
    <View accessibilityLabel="Loading list" accessibilityState={{ busy: true }}>
      {Array.from({ length: rows }).map((_, index) => (
        <View key={index} style={[styles.row, index < rows - 1 && styles.divided]}>
          <Skeleton width="55%" height={14} />
          <Skeleton width="80%" height={10} />
        </View>
      ))}
    </View>
  );
}
