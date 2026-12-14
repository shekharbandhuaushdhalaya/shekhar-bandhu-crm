import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { WorkspaceButton } from '../../../components/WorkspaceButton';

export default function LedgerTab({ onGoToStock }: { onGoToStock: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
            <View style={styles.panelCard}>
              <Ionicons name="list" size={48} color={colors.text.muted} />
              <Text style={styles.h3ColorPrimaryMarginTopMd}>Stock Ledger</Text>
              <Text style={styles.emptyCaption}>
                To view the ledger for a specific item, go to the Stock tab and click the "Ledger" button next to it.
              </Text>
              <WorkspaceButton label="Go to Stock Tab" onPress={onGoToStock} variant="primary" />
            </View>
  );
}
