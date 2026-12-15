import React, { useState } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../utils/themeContext';
import { ControlHeight, Radius, Spacing, Typography } from '../constants/theme';
import { fontForStyle } from './AppText';
import { PressableOpacity } from './PressableOpacity';
import { focusRing } from '../utils/focusRing';

export type InputIcon = keyof typeof Ionicons.glyphMap;

export interface InputShellProps extends Omit<TextInputProps, 'style'> {
  icon?: InputIcon;
  /** Trailing slot for a unit label, a clear button or a picker chevron. */
  right?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  invalid?: boolean;
  /** Renders the field as a filled, muted control the user cannot edit. */
  readOnly?: boolean;
  /** Supply a control instead of a TextInput — a picker, a select, a chip row. */
  children?: React.ReactNode;
  /** Turns the row into a select trigger: the whole shell becomes the tap target. */
  onPress?: () => void;
  accessibilityLabel?: string;
}

/** The bordered row every form control sits in: icon, control, optional suffix. */
export function InputShell({
  icon,
  right,
  containerStyle,
  inputStyle,
  invalid,
  readOnly,
  children,
  onPress,
  accessibilityLabel,
  onFocus,
  onBlur,
  multiline,
  placeholderTextColor,
  ...props
}: InputShellProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = invalid ? colors.danger : colors.border;
  const ring = focused && !readOnly ? focusRing(invalid ? colors.danger : colors.primary) : null;
  const fontFamily = fontForStyle(StyleSheet.flatten([styles.input, inputStyle]) as TextStyle);
  const iconColor = focused || invalid ? colors.text.secondary : colors.text.muted;

  const shellStyle = [
    styles.shell,
    { backgroundColor: readOnly ? colors.bg.secondary : colors.bg.card, borderColor },
    multiline && styles.shellMultiline,
    containerStyle,
    ring,
  ];

  const content = (
    <>
      {icon ? <Ionicons name={icon} size={16} color={iconColor} /> : null}
      {children ?? (
        <TextInput
          {...props}
          multiline={multiline}
          editable={readOnly ? false : props.editable}
          placeholderTextColor={placeholderTextColor || colors.text.muted}
          style={[
            styles.input,
            { color: readOnly ? colors.text.muted : colors.text.primary, fontFamily },
            multiline && styles.inputMultiline,
            Platform.OS === 'web' ? (styles.webInput as TextStyle) : null,
            inputStyle,
          ]}
          onFocus={event => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={event => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
      )}
      {right}
    </>
  );

  if (onPress) {
    return (
      <PressableOpacity onPress={onPress} accessibilityLabel={accessibilityLabel} style={shellStyle}>
        {content}
      </PressableOpacity>
    );
  }

  return <View style={shellStyle}>{content}</View>;
}

const styles = StyleSheet.create({
  shell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.lg,
    minHeight: ControlHeight.input,
  },
  shellMultiline: { alignItems: 'flex-start', paddingVertical: Spacing.md },
  input: { ...Typography.body, flex: 1, paddingVertical: 0 },
  inputMultiline: { textAlignVertical: 'top' },
  webInput: { outlineStyle: 'none' } as unknown as TextStyle,
});
