import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../constants/theme';

export default function FactoryScan() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [code, setCode] = useState('');

  const submit = () => {
    const trimmed = code.trim();
    router.push({ pathname: '/factory', params: trimmed ? { search: trimmed } : {} });
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.iconWrap}>
        <Ionicons name="scan-outline" size={40} color={colors.primary} />
      </View>
      <Text style={styles.title}>Scan or type a batch</Text>
      <Text style={styles.hint}>Point the camera at the batch QR, or type the batch number below.</Text>

      <FormField label="Batch number" description="Letters and numbers from the batch label.">
        <AppTextInput
          value={code}
          onChangeText={setCode}
          placeholder="Batch number"
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={submit}
          style={styles.minHeight56}
          accessibilityLabel="Batch number"
        />
      </FormField>

      <TouchableOpacity style={styles.button} onPress={submit} accessibilityRole="button">
        <Text style={styles.buttonText}>Find batch</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.xxl, gap: Spacing.lg, alignItems: 'stretch' },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: Radius.lg,
    backgroundColor: colors.bg.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: { ...Typography.h2, color: colors.text.primary, textAlign: 'center' },
  hint: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center', marginBottom: Spacing.sm },
  button: {
    minHeight: 56,
    borderRadius: Radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { ...Typography.body, ...Semibold, color: colors.onPrimary },
  minHeight56: { minHeight: 56 }
});
