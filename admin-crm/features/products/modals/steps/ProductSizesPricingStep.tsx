import React from 'react';
import type { ProductVariant } from './types';
import { AppText as Text } from '../../../../components/AppText';
import { FormField } from '../../../../components/FormField';
import { HelpTooltip } from '../../../../components/HelpTooltip';
import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { LightColors, Spacing } from '../../../../constants/theme';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { InputShell } from '../../../../components/InputShell';
import { ResponsiveSelect, type SelectOption } from '../../../../components/ResponsiveSelect';
import { rowKey } from '../../../../utils/listKey';
import type { ProductStyles } from '../../productsStyles';

const GST_SLABS: SelectOption[] = [
  { value: '0', label: '0% (Exempt)' },
  { value: '5', label: '5% (Ayurvedic classical / herbs)' },
  { value: '12', label: '12% (Patent medicines)' },
  { value: '18', label: '18% (Proprietary / cosmetics)' },
  { value: '28', label: '28% (Luxuries)' },
];

interface Props {
  colors: typeof LightColors;
  getSizeUnit: () => string;
  gstRate: string;
  hsnCode: string;
  setGstRate: React.Dispatch<React.SetStateAction<string>>;
  setHsnCode: React.Dispatch<React.SetStateAction<string>>;
  setVariantsList: React.Dispatch<React.SetStateAction<ProductVariant[]>>;
  showErrors: boolean;
  styles: ProductStyles;
  variantsList: ProductVariant[];
}

export default function ProductSizesPricingStep({
colors, getSizeUnit, gstRate, hsnCode, setGstRate, setHsnCode, setVariantsList, showErrors, styles, variantsList
}: Props) {
  return (
  <>
    <View style={[styles.formSectionHeader, { marginTop: Spacing.md }]}><Text style={styles.formSectionTitle}>Product Sizes & Pricing</Text></View>
    <Text style={styles.sizesIntro}>
      Define the sizes/packaging units for this formulation. At least one size is required.
    </Text>
    {showErrors && variantsList.filter(v => v.size.trim() && v.price.trim()).length === 0 && (
      <Text style={styles.sizesError}>
Add at least one size with a B2B price before continuing.
      </Text>
    )}

    {variantsList.map((variant, index) => (
      <View key={rowKey(variant, index)} style={styles.sizeVariantRow}>
<InputShell containerStyle={{ flex: 1, minWidth: 90 }}>
  <Text style={styles.affixLabel}>Size:</Text>
    <TextInput
      style={styles.formInputText}
      placeholder={`e.g. 250`}
      placeholderTextColor={colors.text.muted}
      value={variant.size}
      onChangeText={(val) => {
        const list = [...variantsList];
        list[index].size = val;
        setVariantsList(list);
      }}
      keyboardType="numeric"
    />
    <Text style={styles.affixSuffix}>{getSizeUnit()}</Text>
</InputShell>

<InputShell containerStyle={{ flex: 1.2, minWidth: 100 }}>
  <Text style={styles.affixLabel}>B2B ₹:</Text>
    <TextInput
      style={styles.formInputText}
      placeholder="Price"
      placeholderTextColor={colors.text.muted}
      value={variant.price}
      onChangeText={(val) => {
        const list = [...variantsList];
        list[index].price = val;
        setVariantsList(list);
      }}
      keyboardType="numeric"
    />
</InputShell>

<InputShell containerStyle={{ flex: 1.2, minWidth: 100 }}>
  <View style={styles.mrpLabelRow}>
      <Text style={styles.mrpLabel}>MRP ₹:</Text>
      <HelpTooltip title="Maximum retail price (MRP)" description="The highest price at which this product can be sold to the end consumer, inclusive of all taxes." />
    </View>
    <TextInput
      style={styles.formInputText}
      placeholder="MRP"
      placeholderTextColor={colors.text.muted}
      value={variant.mrp}
      onChangeText={(val) => {
        const list = [...variantsList];
        list[index].mrp = val;
        setVariantsList(list);
      }}
      keyboardType="numeric"
    />
</InputShell>

{variantsList.length > 1 && (
  <TouchableOpacity
    accessibilityRole="button"
    accessibilityLabel="Remove size"
    onPress={() => {
      const list = [...variantsList];
      list.splice(index, 1);
      setVariantsList(list);
    }}
    style={styles.removeVariant}
  >
    <Ionicons name="trash-outline" size={18} color={colors.danger} />
  </TouchableOpacity>
)}
      </View>
    ))}

    <WorkspaceButton label="Add size variant" icon="add-circle-outline" onPress={() => setVariantsList([...variantsList, { size: '', price: '', mrp: '', packaging: [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }] }])} style={styles.addVariantButton} />

    <FormField label="HSN code" required error={showErrors && !hsnCode.trim() ? 'HSN Code is required' : undefined} helpTooltip={{ title: 'HSN code', description: 'Harmonized System of Nomenclature (HSN) is a 6-8 digit code that classifies goods for GST tax purposes. For pharma/ayurvedic products, this is typically 3004XXXX. It is mandatory on all GST invoices.' }}>
      <InputShell icon="finger-print" placeholder="e.g. 30049011" placeholderTextColor={colors.text.muted} value={hsnCode} onChangeText={setHsnCode} />
    </FormField>

    <FormField label="Tax slab (GST rate)" required error={showErrors && !gstRate ? 'Tax Slab is required' : undefined} helpTooltip={{ title: 'GST tax slab', description: 'Goods and Services Tax (GST) rate applicable on this product.\n\n• 0% — Exempt items\n• 5% — Ayurvedic classical formulations & herbs\n• 12% — Ayurvedic proprietary medicines\n• 18% — Cosmetics & general health products\n\nGST is split as: CGST + SGST for intra-state sales, and IGST for inter-state sales.' }}>
      <InputShell icon="cash-outline">
        <ResponsiveSelect
          value={gstRate}
          onChange={setGstRate}
          options={GST_SLABS}
          placeholder="Select GST slab"
        />
      </InputShell>
    </FormField>

  </>
  );
}
