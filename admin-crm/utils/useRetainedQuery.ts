import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useLatestRef } from './useLatestRef';
import { api } from './api';
import { messageOf } from './errorMessage';
import { readRetained, writeRetained } from './retainedQuery';

type Snapshot<T> = { key: string; data: T | null; error: string; loading: boolean };

export type RetainedQuery<T> = {
  data: T | null;
  error: string;
  /** Nothing to show yet; render a skeleton. A refetch with data on screen is not loading. */
  loading: boolean;
  reload: () => Promise<void>;
  /** Replace the painted value without a request, for optimistic edits. */
  patch: (value: T) => void;
};

/**
 * A focus-driven query that keeps its last answer. `key` names the question, so a changed
 * key (another period, another filter) starts empty instead of showing the previous answer.
 */
export function useRetainedQuery<T>(key: string, load: () => Promise<T>, fallbackMessage: string): RetainedQuery<T> {
  const seed = readRetained<T>(key, api.cacheEpoch());
  const [snapshot, setSnapshot] = useState<Snapshot<T>>({ key, data: seed, error: '', loading: seed === null });
  const requestRef = useRef(0);
  // The request is read through a ref so an inline loader cannot re-arm the focus effect
  // on every render; `key` is what makes a different question.
  const loadRef = useLatestRef(load);

  // A new key is a different question, so the old answer must not stand in for it.
  // This is the adjust-state-during-render pattern React documents; not an effect.
  if (snapshot.key !== key) {
    const nextSeed = readRetained<T>(key, api.cacheEpoch());
    setSnapshot({ key, data: nextSeed, error: '', loading: nextSeed === null });
  }

  const run = useCallback(async () => {
    const requestId = ++requestRef.current;
    try {
      const value = await loadRef.current();
      if (requestId !== requestRef.current) return;
      writeRetained(key, value, api.cacheEpoch());
      // A response that arrives after the key moved on belongs to a question nobody
      // is asking any more, so it may fill the retention cache but never the screen.
      setSnapshot(current => (current.key === key ? { key, data: value, error: '', loading: false } : current));
    } catch (err) {
      if (requestId !== requestRef.current) return;
      const message = messageOf(err, fallbackMessage);
      setSnapshot(current => (current.key === key ? { ...current, error: message, loading: false } : current));
    }
  }, [key, loadRef, fallbackMessage]);

  useFocusEffect(useCallback(() => { void run(); }, [run]));

  const patch = useCallback((value: T) => {
    writeRetained(key, value, api.cacheEpoch());
    setSnapshot(current => ({ ...current, data: value }));
  }, [key]);

  const reload = useCallback(() => run(), [run]);

  return { data: snapshot.data, error: snapshot.error, loading: snapshot.loading, reload, patch };
}
