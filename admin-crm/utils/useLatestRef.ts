import { useRef } from 'react';

/**
 * The latest render's value in a stable ref.
 *
 * For effects that must read a value without re-running when it changes: a
 * mount-only load, or a rebuild keyed on one field whose other inputs the user
 * edits. Adding the value to the dep array instead would re-fire the effect on
 * every keystroke.
 */
export function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
