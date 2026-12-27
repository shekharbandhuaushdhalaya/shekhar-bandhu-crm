import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../constants/theme';
import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemeContext } from '../utils/themeContext';
import type { ThemeContextValue } from '../utils/themeContext';
import { logger } from '../utils/logger';


interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  // A class boundary cannot call hooks; contextType is how it reads the theme.
  static contextType = ThemeContext;
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Keep a sanitized diagnostic in the host logs until a remote crash
    // reporting provider is configured. Avoid logging the error message or
    // stack here because they can contain request data or other user content.
    logger.report(error, {
      label: '[ErrorBoundary] unhandled render error',
      extra: { name: error.name, componentStack: errorInfo.componentStack || '' },
    });
    this.props.onError?.(error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      const colors = (this.context as ThemeContextValue | undefined)?.colors ?? LightColors;
      const styles = createStyles(colors);
      return (
        <View style={styles.container}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.danger} />
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.message}>{__DEV__ ? (this.state.error?.message || 'An unexpected error occurred.') : 'An unexpected error occurred. Please try again. If the problem continues, contact your administrator.'}</Text>
          <TouchableOpacity style={styles.button} onPress={this.handleReset}>
            <Ionicons name="refresh-outline" size={16} color={colors.onPrimary} style={styles.buttonIcon} />
            <Text style={styles.buttonText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  buttonIcon: { marginRight: Spacing.sm },
  container: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    padding: Spacing.xxl, backgroundColor: colors.bg.primary, gap: Spacing.md
  },
  title: { ...Typography.h2, ...Semibold, color: colors.text.primary },
  message: { ...Typography.body, color: colors.text.secondary, textAlign: 'center', maxWidth: 300 },
  button: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.primary, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md,
    borderRadius: Radius.sm, marginTop: Spacing.sm
  },
  buttonText: { ...Typography.body, color: colors.onPrimary, ...Typography.bodyStrong }
});
