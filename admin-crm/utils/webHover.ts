/**
 * Hover is a web affordance; React Native's Pressable type does not carry the mouse events
 * react-native-web accepts, so they are attached only where they exist.
 */

import { Platform } from 'react-native';

type HoverSetter = (hovered: boolean) => void;

export function hoverHandlers(setHovered: HoverSetter): { onMouseEnter?: () => void; onMouseLeave?: () => void } {
  if (Platform.OS !== 'web') return {};
  return {
    onMouseEnter: () => setHovered(true),
    onMouseLeave: () => setHovered(false),
  };
}
