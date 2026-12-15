import React from 'react';
import type { ProductVariant } from './types';
import { AppText as Text } from '../../../../components/AppText';
import { FormField } from '../../../../components/FormField';
import { HelpTooltip } from '../../../../components/HelpTooltip';
import { Ionicons } from '@expo/vector-icons';
import { View, Platform } from 'react-native';
import { LightColors, Spacing } from '../../../../constants/theme';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { InputShell } from '../../../../components/InputShell';
import { rowKey } from '../../../../utils/listKey';
import type { ProductStyles } from '../../productsStyles';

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
      <HelpTooltip title="Maximum Retail Price (MRP)" description="The highest price at which this product can be sold to the end consumer, inclusive of all taxes." />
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

    <WorkspaceButton label="Add Size Variant" icon="add-circle-outline" onPress={() => setVariantsList([...variantsList, { size: '', price: '', mrp: '', packaging: [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }] }])} style={styles.addVariantButton} />

    <FormField label="HSN Code" required error={showErrors && !hsnCode.trim() ? 'HSN Code is required' : undefined} helpTooltip={{ title: 'HSN Code', description: 'Harmonized System of Nomenclature (HSN) is a 6-8 digit code that classifies goods for GST tax purposes. For pharma/ayurvedic products, this is typically 3004XXXX. It is mandatory on all GST invoices.' }}>
      <InputShell icon="finger-print" placeholder="e.g. 30049011" placeholderTextColor={colors.text.muted} value={hsnCode} onChangeText={setHsnCode} />
    </FormField>

    <FormField label="Tax Slab (GST Rate)" required error={showErrors && !gstRate ? 'Tax Slab is required' : undefined} helpTooltip={{ title: 'GST Tax Slab', description: 'Goods and Services Tax (GST) rate applicable on this product.\n\n• 0% — Exempt items\n• 5% — Ayurvedic classical formulations & herbs\n• 12% — Ayurvedic proprietary medicines\n• 18% — Cosmetics & general health products\n\nGST is split as: CGST + SGST for intra-state sales, and IGST for inter-state sales.' }}>
      <InputShell icon="cash-outline">
        {Platform.OS === 'web' ? (
          <select
            value={gstRate}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setGstRate(e.target.value)}
            style={styles.gstSelect}
          >
            <option value="0">0% (Exempt)</option>
            <option value="5">5% (Ayurvedic Classical / Herbs)</option>
            <option value="12">12% (Patent Medicines)</option>
            <option value="18">18% (Proprietary / Cosmetics)</option>
            <option value="28">28% (Luxuries)</option>
          </select>
        ) : (
          <TextInput
            style={styles.formInputText}
            placeholder="e.g. 12"
            placeholderTextColor={colors.text.muted}
            value={gstRate}
            onChangeText={setGstRate}
            keyboardType="numeric"
          />
        )}
      </InputShell>
    </FormField>

  </>
  );
}
