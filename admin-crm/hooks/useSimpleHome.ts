import { useCallback, useEffect, useState } from 'react';
import {
  api,
  DEFAULT_USER_PREFERENCES,
  getMyPreferences,
  updateMyPreferences,
  type PreferencesPatch,
  type UserPreferences,
} from '../utils/api';
import { homeModeFor, type HomeMode } from '../constants/roleHome';

/**
 * Reads the caller's display choices once and offers a save. A failed read keeps the
 * safe pair (the full workspace, in English): a home that cannot say what it knows
 * tells nobody's secret.
 */
export function useSimpleHome() {
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_USER_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMyPreferences(api)
      .then(next => { if (!cancelled) setPreferences(next); })
      .catch(() => { /* the safe pair is already in state */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const save = useCallback(async (patch: PreferencesPatch) => {
    setSaving(true);
    try {
      const next = await updateMyPreferences(api, patch);
      setPreferences(next);
      return next;
    } finally {
      setSaving(false);
    }
  }, []);

  const mode: HomeMode = homeModeFor(preferences);
  const language = preferences.uiLanguage;

  return { preferences, mode, language, loading, saving, save };
}
