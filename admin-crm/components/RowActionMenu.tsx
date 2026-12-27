import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from './AppModal';
import { AppText as Text } from './AppText';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';
import { useStyles, useTheme } from '../utils/themeContext';

export type RowAction = {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  /** A destructive verb reads in danger and sits last. */
  danger?: boolean;
  /** One line under the label, e.g. why the action is unavailable. */
  hint?: string;
  disabled?: boolean;
};

type Props = {
  /** Names the row in the sheet title, e.g. "Order SO-1042". */
  title: string;
  subtitle?: string;
  actions: RowAction[];
  /** The trigger's name, e.g. "Actions for SO-1042". */
  accessibilityLabel: string;
};

/**
 * The secondary verbs of one table row. The trigger is the only control in the cell, so a
 * row reads as one action plus a menu instead of three coloured pills of equal weight.
 */
export function RowActionMenu({ title, subtitle, actions, accessibilityLabel }: Props) {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <>
      <TouchableOpacity
        style={styles.trigger}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: open }}
      >
        <Ionicons name="ellipsis-horizontal" size={16} color={colors.text.secondary} />
      </TouchableOpacity>

      <AppModal visible={open} onClose={() => setOpen(false)} title={title} subtitle={subtitle} size="sm" bodyPadding="none">
        <View style={styles.list}>
          {actions.map((action, index) => (
            <TouchableOpacity
              key={action.key}
              style={[styles.row, index > 0 && styles.rowDivided]}
              disabled={action.disabled}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              accessibilityState={{ disabled: action.disabled }}
              onPress={() => {
                setOpen(false);
                action.onPress();
              }}
            >
              {action.icon ? (
                <Ionicons
                  name={action.icon}
                  size={18}
                  color={action.disabled ? colors.text.muted : action.danger ? colors.danger : colors.text.secondary}
                />
              ) : null}
              <View style={styles.labels}>
                <Text style={[styles.label, action.danger && { color: colors.danger }, action.disabled && { color: colors.text.muted }]}>
                  {action.label}
                </Text>
                {action.hint ? <Text style={styles.hint}>{action.hint}</Text> : null}
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </AppModal>
    </>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  trigger: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md },
  list: { paddingVertical: Spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 48, paddingHorizontal: Spacing.xl },
  rowDivided: { borderTopWidth: 1, borderTopColor: colors.border },
  labels: { flex: 1, gap: 2 },
  label: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  hint: { ...Typography.caption, color: colors.text.muted },
});
