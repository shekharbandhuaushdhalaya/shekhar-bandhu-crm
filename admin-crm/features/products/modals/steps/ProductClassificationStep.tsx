import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { LightColors, Spacing } from '../../../../constants/theme';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { InputShell } from '../../../../components/InputShell';
import { FormField } from '../../../../components/FormField';
import type { ProductStyles } from '../../productsStyles';

interface Props {
  benefits: string;
  colors: typeof LightColors;
  description: string;
  disease: string;
  ingredients: string;
  setBenefits: React.Dispatch<React.SetStateAction<string>>;
  setDescription: React.Dispatch<React.SetStateAction<string>>;
  setDisease: React.Dispatch<React.SetStateAction<string>>;
  setSuggestedDosage: React.Dispatch<React.SetStateAction<string>>;
  styles: ProductStyles;
  suggestedDosage: string;
}

export default function ProductClassificationStep({
benefits, colors, description, disease, ingredients, setBenefits, setDescription, setDisease, setSuggestedDosage, styles, suggestedDosage
}: Props) {
  return (
  <>
    <FormField label="Description (website detail popup)">
      <InputShell multiline containerStyle={{ minHeight: 80 }} placeholder="Enter therapeutic profile, benefits, dosage..." placeholderTextColor={colors.text.muted} value={description} onChangeText={setDescription} />
    </FormField>

    <FormField label="Health benefits (website detail)">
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
    </FormField>

    <FormField label="Suggested dosage (website detail)">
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
    </FormField>

    <FormField label="Used for (disease indications)">
      <InputShell icon="medical-outline" placeholder="e.g. Constipation, Piles, Indigestion" placeholderTextColor={colors.text.muted} value={disease} onChangeText={setDisease} />
    </FormField>

    <FormField label="Key ingredients (auto-calculated from BOM)">
      <InputShell containerStyle={{ height: 60, backgroundColor: colors.bg.secondary, alignItems: 'flex-start', paddingTop: Spacing.sm }} placeholder="Will be auto-calculated from BOM recipe" placeholderTextColor={colors.text.muted} value={ingredients} editable={false} multiline />
    </FormField>

  </>
  );
}
