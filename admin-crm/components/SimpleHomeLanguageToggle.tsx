import React from 'react';
import { FilterChipGroup } from './FilterChip';
import type { UiLanguage } from '../utils/api';

const OPTIONS = [
  { id: 'en' as const, label: 'English' },
  { id: 'hi' as const, label: 'हिंदी' },
];

/**
 * The two languages, side by side, with the current one filled. A person who cannot
 * read the screen must be able to change the screen without opening a menu, so the
 * labels are endonyms and the control is the shared chip.
 */
export function SimpleHomeLanguageToggle({ value, onChange, disabled = false }: {
  value: UiLanguage;
  onChange: (next: UiLanguage) => void;
  disabled?: boolean;
}) {
  return (
    <FilterChipGroup
      options={disabled ? OPTIONS.map(option => ({ ...option, disabled: true })) : OPTIONS}
      selectedIds={[value]}
      onSelect={onChange}
      accessibilityLabel="Language"
    />
  );
}
