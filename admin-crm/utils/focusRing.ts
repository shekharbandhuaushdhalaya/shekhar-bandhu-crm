import { Platform, type ViewStyle } from 'react-native';

/**
 * The one keyboard focus indicator.
 *
 * Web draws it as an outline outside the box, so the control never resizes as
 * focus moves; native thickens the border, which the pressables already do.
 * Every focusable control applies this and nothing else, so tabbing through a
 * form shows the same ring on a text field, a select and a button instead of a
 * thin border tint on one and a 2px ring on the next.
 */
export function focusRing(color: string): ViewStyle {
  return Platform.OS === 'web'
    ? ({ outlineStyle: 'solid', outlineWidth: 2, outlineColor: color, outlineOffset: 2 } as ViewStyle)
    : { borderWidth: 2, borderColor: color };
}

/**
 * Cancels the platform's own focus ring on a control that draws `focusRing`
 * itself. The literal lives here so `no-outline-none` can allow one file and
 * fail everywhere else — a control that suppresses the ring without drawing one
 * is the bug the rule exists for.
 */
export const suppressFocusRing: ViewStyle =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as ViewStyle) : {};
