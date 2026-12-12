import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';
import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';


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
    console.error('[ErrorBoundary] Unhandled render error', {
      name: error.name,
      componentStack: errorInfo.componentStack || '',
    });
    this.props.onError?.(error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <View style={styles.container}>
          <Ionicons name="alert-circle-outline" size={48} color={LightColors.danger} />
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.message}>{__DEV__ ? (this.state.error?.message || 'An unexpected error occurred.') : 'An unexpected error occurred. Please try again. If the problem continues, contact your administrator.'}</Text>
          <TouchableOpacity style={styles.button} onPress={this.handleReset}>
            <Ionicons name="refresh-outline" size={16} color={LightColors.onPrimary} style={styles.buttonIcon} />
            <Text style={styles.buttonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  buttonIcon: { marginRight: Spacing.tight },
  container: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    padding: Spacing.lg, backgroundColor: LightColors.bg.primary, gap: 12
  },
  title: { ...Typography.h2, fontWeight: '600', color: LightColors.text.primary },
  message: { ...Typography.bodySm, color: LightColors.text.secondary, textAlign: 'center', maxWidth: 300 },
  button: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: LightColors.primary, paddingHorizontal: 20, paddingVertical: 10,
    borderRadius: Radius.sm, marginTop: Spacing.sm
  },
  buttonText: { ...Typography.body, color: LightColors.onPrimary, fontWeight: '600' }
});
