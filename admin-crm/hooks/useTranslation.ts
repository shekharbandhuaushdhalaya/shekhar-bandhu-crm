import { useCallback } from 'react';
import { translate, DEFAULT_LANGUAGE, type TranslationKey } from '../utils/i18n';
import type { UiLanguage } from '../utils/api/domains/preferences';

/**
 * The language is passed in rather than read here: the stored preference is already in state on
 * the screens that show chrome (see `useSimpleHome`), and a hook that fetched it would put a
 * preferences request behind every label.
 */
export function useTranslation(language: UiLanguage = DEFAULT_LANGUAGE) {
  const t = useCallback((key: TranslationKey | string) => translate(key, language), [language]);
  return { t, language };
}
