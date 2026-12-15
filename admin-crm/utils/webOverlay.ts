import { Platform, type ViewStyle } from 'react-native';

/**
 * A backdrop that covers the browser viewport rather than the scrolling container.
 * React Native's style union stops at `static`, so the web-only `fixed` needs one
 * assertion; native builds get the z-index alone and keep the default positioning.
 */
export const webFixedOverlay = (zIndex: number): ViewStyle =>
  Platform.OS === 'web' ? { position: 'fixed' as ViewStyle['position'], zIndex } : { zIndex };
