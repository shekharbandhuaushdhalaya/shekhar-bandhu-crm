import type { ApiClient } from '../client';
import { createMutationKey } from '../core';

/** The interface language a person reads. Two for now: English and Hindi. */
export type UiLanguage = 'en' | 'hi';

/**
 * The display choices a person owns. `simpleHome` swaps the dashboard for the
 * large-button home; it can only be turned on from the API, because the phone user
 * the pilot is for cannot be expected to find a setting first.
 */
export interface UserPreferences {
  simpleHome: boolean;
  uiLanguage: UiLanguage;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = { simpleHome: false, uiLanguage: 'en' };

export interface PreferencesPatch {
  simpleHome?: boolean;
  uiLanguage?: UiLanguage;
  /** The person the owner is turning the simple home on for. Omit to change your own. */
  userId?: string;
  reason?: string;
}

/** A user who has never chosen anything, or a server that answered with a partial
 *  document, resolves to the safe pair: the full dashboard, in English. */
export function normalizeUserPreferences(value: Partial<UserPreferences> | null | undefined): UserPreferences {
  return {
    simpleHome: value?.simpleHome === true,
    uiLanguage: value?.uiLanguage === 'hi' ? 'hi' : 'en',
  };
}

export async function getMyPreferences(client: ApiClient): Promise<UserPreferences> {
  return normalizeUserPreferences(await client.requestJson<Partial<UserPreferences>>('/auth/me/preferences'));
}

export async function updateMyPreferences(client: ApiClient, patch: PreferencesPatch): Promise<UserPreferences> {
  return normalizeUserPreferences(await client.requestJson<Partial<UserPreferences>>('/auth/me/preferences', {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey('preferences-update') },
    body: JSON.stringify(patch),
  }));
}
