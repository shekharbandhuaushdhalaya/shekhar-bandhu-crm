import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';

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
              <TouchableOpacity
                style={[styles.btnCenter, { marginTop: Spacing.xxl }]}
                onPress={onGoToStock}
              >
                <Text style={styles.bodySmColorOnPrimaryFontWeight600}>Go to Stock Tab</Text>
              </TouchableOpacity>
            </View>
  );
}
