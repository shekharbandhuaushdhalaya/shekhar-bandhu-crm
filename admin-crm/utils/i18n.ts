import type { UiLanguage } from './api/domains/preferences';

/**
 * Shared chrome, in both languages. Screen bodies are not here yet: they migrate as their screens
 * are touched, and `untranslatedKeys` keeps that list visible instead of silent.
 *
 * A key that is missing an entry falls back to English, and a key that is not in the dictionary at
 * all renders as the key itself — a visible `home.greting` in review beats an empty label in
 * production.
 */
export const DEFAULT_LANGUAGE: UiLanguage = 'en';

export const LANGUAGES: ReadonlyArray<{ id: UiLanguage; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिंदी' },
];

type Entry = Partial<Record<UiLanguage, string>>;

export const DICTIONARY = {
  'common.language': { en: 'Language', hi: 'भाषा' },
  'common.save': { en: 'Save', hi: 'सेव करें' },
  'common.cancel': { en: 'Cancel', hi: 'रद्द करें' },
  'common.retry': { en: 'Try again', hi: 'फिर कोशिश करें' },
  'common.loading': { en: 'Loading…', hi: 'लोड हो रहा है…' },
  'empty.nothingYet': { en: 'Nothing here yet', hi: 'अभी यहाँ कुछ नहीं है' },
  'home.greeting': { en: 'Hello', hi: 'नमस्ते' },
  'home.ask': { en: 'What would you like to do?', hi: 'आज क्या करना है?' },
  'home.openWorkspace': { en: 'Open the full workspace', hi: 'पूरा सिस्टम खोलें' },
} satisfies Record<string, Entry>;

export type TranslationKey = keyof typeof DICTIONARY;

type Dictionary = Record<string, Entry>;

export function translate(
  key: string,
  language: UiLanguage = DEFAULT_LANGUAGE,
  dictionary: Dictionary = DICTIONARY,
): string {
  const entry = dictionary[key];
  if (!entry) return key;
  return entry[language] || entry[DEFAULT_LANGUAGE] || key;
}

/** Keys with no entry in `language`. A half-translated dictionary is a list, not a suspicion. */
export function untranslatedKeys(language: UiLanguage, dictionary: Dictionary = DICTIONARY): string[] {
  return Object.keys(dictionary).filter((key) => !dictionary[key][language]).sort();
}
