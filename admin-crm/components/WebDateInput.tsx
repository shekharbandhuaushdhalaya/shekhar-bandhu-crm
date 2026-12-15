import React, { useState } from 'react';
import type { CSSProperties } from 'react';
import { useTheme } from '../utils/themeContext';
import { focusRing, suppressFocusRing } from '../utils/focusRing';

type WebDateInputProps = {
  value: string;
  onChange: (value: string) => void;
  /** Layout and ink only; the border and background belong to the shell. */
  style?: CSSProperties;
  accessibilityLabel?: string;
};

/**
 * The web `<input type="date">`. It is a DOM node rather than a React Native
 * component, so it cannot be an `AppTextInput`; it draws the same ring on the
 * same rule instead, and keeps the value/onChange contract of the native
 * `TextInput` branch beside it.
 */
export function WebDateInput({ value, onChange, style, accessibilityLabel }: WebDateInputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  return React.createElement('input', {
    type: 'date',
    value,
    'aria-label': accessibilityLabel,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    style: { border: 'none', background: 'transparent', ...style, ...suppressFocusRing, ...(focused ? focusRing(colors.primary) : null) },
  });
}
