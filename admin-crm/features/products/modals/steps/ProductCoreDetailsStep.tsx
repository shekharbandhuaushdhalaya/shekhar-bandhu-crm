import { Spacing } from '../../../../constants/theme';

import { AppText as Text } from '../../../../components/AppText';
import { FormField } from '../../../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { View, Alert } from 'react-native';

interface Props {
  colors: any;
  minReorder: string;
  name: string;
  setMinReorder: (value: string) => void;
  setName: (value: string) => void;
  showErrors: boolean;
  sku: string;
  styles: any;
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
    <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Core Product Specifications</Text></View>

    <FormField label="Ayurvedic Formulation Name" required error={showErrors && !name.trim() ? 'Ayurvedic Formulation Name is required' : undefined}>
      <TextInput
style={styles.formInputText}
placeholder="e.g. Ashwagandha Churna"
placeholderTextColor={colors.text.muted}
value={name}
onChangeText={setName}
autoFocus={true}
      />
    </FormField>

    <FormField label="Product SKU / Code (Auto-Generated)">
      <View style={styles.inputWithAddon}>
<View style={styles.inputAddon}><Text style={styles.inputAddonText}>SKU</Text></View>
<TextInput
  style={[styles.formInputText, { flex: 1, backgroundColor: colors.bg.primary, color: colors.text.muted }]}
  value={sku}
  editable={false}
/>
      </View>
    </FormField>

    <View style={{ flexDirection: 'row', gap: Spacing.compact }}>
      <View style={[styles.formGroup, { flex: 1 }]}>
<Text style={styles.formLabel}>Minimum Alert Level</Text>
<View style={styles.formInput}>
  <Ionicons name="alert-circle-outline" size={16} color={colors.text.muted} />
  <TextInput
    style={styles.formInputText}
    placeholder="e.g. 15"
    placeholderTextColor={colors.text.muted}
    value={minReorder}
    onChangeText={setMinReorder}
    keyboardType="numeric"
  />
</View>
      </View>
    </View>

  </>
  );
}
