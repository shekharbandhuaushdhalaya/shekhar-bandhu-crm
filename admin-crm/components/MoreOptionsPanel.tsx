import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from './AppText';
import { PressableOpacity } from './PressableOpacity';
import { useStyles, useTheme } from '../utils/themeContext';
import { createStyles } from '../constants/moreOptionsPanelStyles';

export type MoreOptionsPanelProps = {
  /** What the collapsed section holds, e.g. "Transport & e-way bill". */
  label: string;
  /** True when the caller wants it open; a panel that holds a value must never be closed. */
  expanded: boolean;
  onToggle: () => void;
  /** How many of the fields inside already carry a value. Shown while collapsed. */
  filledCount?: number;
  children: React.ReactNode;
};

/**
 * Optional fields collapsed behind one row. The row is a 44-point control that says whether it is
 * open, so a keyboard or screen-reader user reaches the same fields as a mouse user.
 *
 * Callers pass `expanded` rather than letting the panel own it: a panel holding a value the user
 * typed earlier must render open, and only the caller knows that.
 */
export function MoreOptionsPanel({ label, expanded, onToggle, filledCount = 0, children }: MoreOptionsPanelProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const summary = filledCount > 0 ? `${filledCount} set` : 'Optional';

  return (
    <View style={styles.panel}>
      <PressableOpacity
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${summary}`}
        accessibilityState={{ expanded }}
        style={styles.header}
      >
        <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.text.secondary} />
        <Text style={styles.label}>{label}</Text>
        <Text style={[styles.summary, filledCount > 0 && styles.summaryFilled]}>{summary}</Text>
      </PressableOpacity>
      {expanded ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}
