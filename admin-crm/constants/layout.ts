import { StyleSheet } from 'react-native';
import { Spacing } from './theme';

/**
 * Row shims for a field that shares a line with its neighbours. `FormField`
 * already owns the vertical rhythm, so these only carry the horizontal share
 * and the occasional offset — the values that used to be inline objects at
 * every call site.
 */
export const FieldLayout = StyleSheet.create({
  grow: { flex: 1 },
  growWide: { flex: 1.2 },
  growGapLeft: { flex: 1, marginLeft: Spacing.md },
  spaced: { marginTop: Spacing.md },
});
