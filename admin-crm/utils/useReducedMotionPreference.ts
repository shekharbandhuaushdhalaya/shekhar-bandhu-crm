import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

const QUERY = '(prefers-reduced-motion: reduce)';

let cached = false;
let started = false;
const listeners = new Set<() => void>();

function publish(next: boolean) {
  if (cached === next) return;
  cached = next;
  for (const listener of listeners) listener();
}

function start() {
  if (started) return;
  started = true;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const media = window.matchMedia(QUERY);
    cached = media.matches;
    media.addEventListener('change', event => publish(event.matches));
    return;
  }

  // Native exposes the setting asynchronously, so the first paint assumes motion is allowed and
  // corrects itself when the promise settles. A wrong guess only costs one animation.
  AccessibilityInfo.isReduceMotionEnabled().then(publish).catch(() => {});
  AccessibilityInfo.addEventListener('reduceMotionChanged', publish);
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => cached;

/** True when the operating system asks applications to avoid animation. */
export function useReducedMotionPreference(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
