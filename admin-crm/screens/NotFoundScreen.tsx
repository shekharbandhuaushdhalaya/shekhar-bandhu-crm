import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { EmptyState } from '../components/WorkspacePrimitives';
import { Screen } from '../components/Screen';
import { useStyles } from '../utils/themeContext';
import { LightColors, Spacing } from '../constants/theme';

/**
 * The screen for a URL that matches nothing. Without this file expo-router answers an
 * unknown path with its own development page, and a static export ships that page to
 * production. A mistyped link is a normal thing to do; it should look like the app and
 * offer a way back, not look like a stack trace.
 */
export default function NotFoundRoute() {
  const styles = useStyles(createStyles);
  const router = useRouter();
  return (
    <Screen padding="normal">
      <View style={styles.centre}>
        <EmptyState
          icon="compass-outline"
          title="This page does not exist"
          message="The address may have a typo, or the screen may have moved. Nothing was lost."
          actionLabel="Go to the dashboard"
          onAction={() => router.replace('/')}
        />
      </View>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.huge, backgroundColor: colors.bg.primary },
});
