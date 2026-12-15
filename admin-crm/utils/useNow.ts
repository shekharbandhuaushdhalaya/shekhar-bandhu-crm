import { useEffect, useState } from 'react';

/**
 * A render-safe clock.
 *
 * `Date.now()` during render makes the output depend on something that is not a
 * prop or a piece of state, so two renders of identical inputs disagree. This keeps
 * the value in state and advances it on a timer, which also makes relative labels
 * ("5m ago", "online") age on their own instead of waiting for a data refresh.
 */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
