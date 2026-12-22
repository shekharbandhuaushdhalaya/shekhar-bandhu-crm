import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { EmptyState } from './WorkspacePrimitives';
import { LightColors, Spacing } from '../constants/theme';
import type { AccessDenial } from '../utils/permissions';
import { useStyles } from '../utils/themeContext';

/**
 * Shown in place of a page whose route the registry guards and the user's role does
 * not allow, so the destination explains itself instead of rendering blank.
 */
export function RouteAccessDenied({ denial }: { denial: AccessDenial }) {
  const router = useRouter();
  const styles = useStyles(createStyles);
  return (
    <View style={styles.container}>
      <EmptyState
        icon="lock-closed-outline"
        title={`You don't have access to ${denial.title}`}
        message={`Ask an administrator to give you ${denial.permissionLabel}.`}
        actionLabel="Home"
        onAction={() => router.replace('/')}
      />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xxl,
    backgroundColor: colors.bg.primary,
  },
});
