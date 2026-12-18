import { useFocusEffect } from 'expo-router';
import { View, StyleSheet } from 'react-native';
import { useCallback } from 'react';
import { PageHeader as ScreenHeader } from '../components/PageHeader';
import { WorkspaceButton } from '../components/WorkspaceButton';
import { Panel } from '../components/WorkspacePrimitives';
import { Spacing, Typography } from '../constants/theme';
import { AppText as Text } from '../components/AppText';
import { useStyles } from '../utils/themeContext';
import * as appEvents from '../utils/appEvents';
import { Screen } from '../components/Screen';

/** Mobile entry point for the complete navigation drawer. */
export default function MoreScreen() {
  const styles = useStyles(createStyles);

  useFocusEffect(useCallback(() => {
    appEvents.emit('open_sidebar');
  }, []));

  return (
    <Screen>
      <ScreenHeader title="More" subtitle="Open the full CRM workspace navigation." />
      <View style={styles.content}>
        <Panel title="Workspace navigation" subtitle="All destinations remain available from the drawer.">
          <WorkspaceButton
            label="Open navigation"
            icon="menu-outline"
            variant="primary"
            onPress={() => appEvents.emit('open_sidebar')}
          />
          <Text style={styles.hint}>Use the menu to reach customers, inventory, finance, reports and administration.</Text>
        </Panel>
      </View>
    </Screen>
  );
}

const createStyles = (colors: typeof import('../constants/theme').LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg },
  hint: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.lg },
});
