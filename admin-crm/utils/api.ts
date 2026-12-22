// Public API surface: transport helpers, generated domain types and the shared client.
export * from './api/types';

export {
  API_BASE,
  ApiError,
  createMutationKey,
  getApiBaseUrl,
  getImageUrl,
  isApiError,
  setApiBaseUrl,
} from './api/core';
export { ApiClient } from './api/client';
export { LIST_PAGE_LIMIT, rowsFrom, type PagedPayload } from './api/rows';
export type {
  ConsentChannel,
  ConsentPartyType,
  ConsentRecord,
  ConsentUpdate,
  MarketingStatus,
  ServiceStatus,
  SmsTemplate,
  SmsTemplateCategory,
  SmsTemplateStatus,
} from './api/domains/consent';
export type {
  TaskFilter,
  TaskInput,
  TaskPage,
  TaskParty,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from './api/domains/tasks';

export {
  DEFAULT_USER_PREFERENCES,
  getMyPreferences,
  normalizeUserPreferences,
  updateMyPreferences,
} from './api/domains/preferences';
export type { PreferencesPatch, UiLanguage, UserPreferences } from './api/domains/preferences';

import './api/registry';
import { ApiClient } from './api/client';

export const api = new ApiClient();
