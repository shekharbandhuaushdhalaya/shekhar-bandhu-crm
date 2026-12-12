import React from 'react';
import { AppText as Text } from '../../../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { Spacing } from '../../../../constants/theme';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { View } from 'react-native';
import { InputShell } from '../../../../components/InputShell';

interface Props {
  benefits: string;
  colors: any;
  description: string;
  disease: string;
  ingredients: string;
  setBenefits: React.Dispatch<React.SetStateAction<string>>;
  setDescription: React.Dispatch<React.SetStateAction<string>>;
  setDisease: React.Dispatch<React.SetStateAction<string>>;
  setSuggestedDosage: React.Dispatch<React.SetStateAction<string>>;
  styles: any;
  suggestedDosage: string;
}

export default function ProductClassificationStep({
benefits, colors, description, disease, ingredients, setBenefits, setDescription, setDisease, setSuggestedDosage, styles, suggestedDosage
}: Props) {
  return (
  <>
    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>Description (Website Detail Popup)</Text>
      <InputShell multiline containerStyle={{ minHeight: 80 }} placeholder="Enter therapeutic profile, benefits, dosage..." placeholderTextColor={colors.text.muted} value={description} onChangeText={setDescription} />
    </View>

    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>Health Benefits (Website Detail)</Text>
      <InputShell multiline containerStyle={{ minHeight: 60 }}>
        <Ionicons name="sparkles-outline" size={16} color={colors.text.muted} style={styles.stepSpacingTop} />
        <TextInput
          style={[styles.formInputText, { height: '100%', textAlignVertical: 'top' }]}
          placeholder="e.g. Improves digestion, cleanses gut, boosts vitality"
          placeholderTextColor={colors.text.muted}
          value={benefits}
          onChangeText={setBenefits}
          multiline
        />
      </InputShell>
    </View>

    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>Suggested Dosage (Website Detail)</Text>
      <InputShell multiline containerStyle={{ minHeight: 60 }}>
        <Ionicons name="restaurant-outline" size={16} color={colors.text.muted} style={styles.stepSpacingTop} />
        <TextInput
          style={[styles.formInputText, { height: '100%', textAlignVertical: 'top' }]}
          placeholder="e.g. 15-30ml twice daily with equal lukewarm water after meals"
          placeholderTextColor={colors.text.muted}
          value={suggestedDosage}
          onChangeText={setSuggestedDosage}
          multiline
        />
      </InputShell>
    </View>

    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>Used For (Disease Indications)</Text>
      <InputShell icon="medical-outline" placeholder="e.g. Constipation, Piles, Indigestion" placeholderTextColor={colors.text.muted} value={disease} onChangeText={setDisease} />
    </View>

    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>Key Ingredients (Auto-Calculated from BOM)</Text>
      <InputShell containerStyle={{ height: 60, backgroundColor: colors.bg.secondary, alignItems: 'flex-start', paddingTop: Spacing.sm }} placeholder="Will be auto-calculated from BOM recipe" placeholderTextColor={colors.text.muted} value={ingredients} editable={false} multiline />
    </View>

  </>
  );
}
