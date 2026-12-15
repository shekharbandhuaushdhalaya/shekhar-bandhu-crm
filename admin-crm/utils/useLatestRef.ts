import { useEffect, useRef } from 'react';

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
  // Written after commit, not during render: render must stay a pure function of
  // props and state. The initial value is the first render's, which is what a
  // mount-only effect reads.
  useEffect(() => { ref.current = value; });
  return ref;
}
