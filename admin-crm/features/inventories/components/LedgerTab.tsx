import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';

export default function LedgerTab({ onGoToStock }: { onGoToStock: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
            <View style={{ flex: 1, marginTop: Spacing.md, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="list" size={48} color={colors.text.muted} />
              <Text style={{ ...Typography.h3, color: colors.text.primary, marginTop: Spacing.md }}>Stock Ledger</Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.sm, textAlign: 'center', maxWidth: 400 }}>
                To view the ledger for a specific item, go to the Stock tab and click the "Ledger" button next to it.
              </Text>
              <TouchableOpacity
                style={[styles.btnCenter, { marginTop: Spacing.lg }]}
                onPress={onGoToStock}
              >
                <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' }}>Go to Stock Tab</Text>
              </TouchableOpacity>
            </View>
  );
}
