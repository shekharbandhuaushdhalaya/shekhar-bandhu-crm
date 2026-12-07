import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import { Typography } from './../constants/theme';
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
          <Ionicons name="alert-circle-outline" size={48} color="#ef4444" />
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.message}>{__DEV__ ? (this.state.error?.message || 'An unexpected error occurred.') : 'An unexpected error occurred. Please try again. If the problem continues, contact your administrator.'}</Text>
          <TouchableOpacity style={styles.button} onPress={this.handleReset}>
            <Ionicons name="refresh-outline" size={16} color="#fff" style={{ marginRight: 6 }} />
            <Text style={styles.buttonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    padding: 24, backgroundColor: '#F7F9F7', gap: 12
  },
  title: { ...Typography.h2, fontWeight: '800', color: '#26332D' },
  message: { ...Typography.bodySm, color: '#617068', textAlign: 'center', maxWidth: 300 },
  button: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#58796C', paddingHorizontal: 20, paddingVertical: 10,
    borderRadius: 8, marginTop: 8
  },
  buttonText: { ...Typography.body, color: '#fff', fontWeight: '700' }
});
