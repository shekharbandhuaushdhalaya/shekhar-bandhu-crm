import React from 'react';

import { AppText as Text } from '../../../../components/AppText';
import { FormField } from '../../../../components/FormField';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { View } from 'react-native';
import { LightColors } from '../../../../constants/theme';
import { InputShell } from '../../../../components/InputShell';
import { FieldLayout } from '../../../../constants/layout';
import type { ProductStyles } from '../../productsStyles';

interface Props {
  colors: typeof LightColors;
  minReorder: string;
  name: string;
  setMinReorder: (value: string) => void;
  setName: (value: string) => void;
  showErrors: boolean;
  sku: string;
  styles: ProductStyles;
}

export default function ProductCoreDetailsStep({
  colors,
  minReorder,
  name,
  setMinReorder,
  setName,
  showErrors,
  sku,
  styles
}: Props) {
  return (
  <>
    <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Core product specifications</Text></View>

    <FormField label="Ayurvedic formulation name" required error={showErrors && !name.trim() ? 'Ayurvedic Formulation Name is required' : undefined}>
      <TextInput
style={styles.formInputText}
placeholder="e.g. Ashwagandha Churna"
placeholderTextColor={colors.text.muted}
value={name}
onChangeText={setName}
autoFocus={true}
      />
    </FormField>

    <FormField label="Product SKU / code (auto-generated)">
      <View style={styles.inputWithAddon}>
<View style={styles.inputAddon}><Text style={styles.inputAddonText}>SKU</Text></View>
<TextInput
  style={[styles.formInputText, { flex: 1, backgroundColor: colors.bg.primary, color: colors.text.muted }]}
  value={sku}
  editable={false}
/>
      </View>
    </FormField>

    <View style={styles.coreDetailsRow}>
      <FormField label="Minimum alert level" style={FieldLayout.grow}>
<InputShell icon="alert-circle-outline" placeholder="e.g. 15" placeholderTextColor={colors.text.muted} value={minReorder} onChangeText={setMinReorder} keyboardType="numeric" />
      </FormField>
    </View>

  </>
  );
}
