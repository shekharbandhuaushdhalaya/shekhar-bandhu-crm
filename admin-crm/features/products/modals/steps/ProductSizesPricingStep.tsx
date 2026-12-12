import React from 'react';
import type { ProductVariant } from './types';
import { AppText as Text } from '../../../../components/AppText';
import { FormField } from '../../../../components/FormField';
import { HelpTooltip } from '../../../../components/HelpTooltip';
import { Ionicons } from '@expo/vector-icons';
import { View, Platform } from 'react-native';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';

interface Props {
  colors: any;
  getSizeUnit: (...args: any[]) => any;
  gstRate: string;
  hsnCode: string;
  setGstRate: React.Dispatch<React.SetStateAction<string>>;
  setHsnCode: React.Dispatch<React.SetStateAction<string>>;
  setVariantsList: React.Dispatch<React.SetStateAction<ProductVariant[]>>;
  showErrors: boolean;
  styles: any;
  variantsList: ProductVariant[];
}

export default function ProductSizesPricingStep({
colors, getSizeUnit, gstRate, hsnCode, setGstRate, setHsnCode, setVariantsList, showErrors, styles, variantsList
}: Props) {
  return (
  <>
    <View style={[styles.formSectionHeader, { marginTop: Spacing.compact }]}><Text style={styles.formSectionTitle}>Product Sizes & Pricing</Text></View>
    <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginBottom: Spacing.compact, marginTop: -4 }}>
      Define the sizes/packaging units for this formulation. At least one size is required.
    </Text>
    {showErrors && variantsList.filter(v => v.size.trim() && v.price.trim()).length === 0 && (
      <Text style={{ ...Typography.caption, color: colors.danger, marginTop: -6, marginBottom: Spacing.snug }}>
Add at least one size with a B2B price before continuing.
      </Text>
    )}

    {variantsList.map((variant, index) => (
      <View key={index} style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.sm, flexWrap: 'wrap' }}>
<View style={[styles.formInput, { flex: 1, minWidth: 90 }]}>
  <Text style={{ ...Typography.caption, color: colors.text.muted, marginRight: Spacing.xs }}>Size:</Text>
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
  <Text style={{ ...Typography.caption, color: colors.text.muted, marginLeft: Spacing.xxs }}>{getSizeUnit()}</Text>
</View>

<View style={[styles.formInput, { flex: 1.2, minWidth: 100 }]}>
  <Text style={{ ...Typography.caption, color: colors.text.muted, marginRight: Spacing.xs }}>B2B ₹:</Text>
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
</View>

<View style={[styles.formInput, { flex: 1.2, minWidth: 100 }]}>
  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.xs }}>
    <Text style={{ ...Typography.caption, color: colors.text.muted }}>MRP ₹:</Text>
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
</View>

{variantsList.length > 1 && (
  <TouchableOpacity
    onPress={() => {
      const list = [...variantsList];
      list.splice(index, 1);
      setVariantsList(list);
    }}
    style={{ width: 34, height: 34, borderRadius: Radius.sm, backgroundColor: colors.danger + '15', justifyContent: 'center', alignItems: 'center' }}
  >
    <Ionicons name="trash-outline" size={18} color={colors.danger} />
  </TouchableOpacity>
)}
      </View>
    ))}

    <WorkspaceButton label="Add Size Variant" icon="add-circle-outline" onPress={() => setVariantsList([...variantsList, { size: '', price: '', mrp: '', packaging: [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }] }])} style={{ alignSelf: 'flex-start', marginTop: Spacing.tight, marginBottom: Spacing.md }} />

    <FormField label="HSN Code" required error={showErrors && !hsnCode.trim() ? 'HSN Code is required' : undefined} helpTooltip={{ title: 'HSN Code', description: 'Harmonized System of Nomenclature (HSN) is a 6-8 digit code that classifies goods for GST tax purposes. For pharma/ayurvedic products, this is typically 3004XXXX. It is mandatory on all GST invoices.' }}>
      <View style={styles.formInput}>
<Ionicons name="finger-print" size={16} color={colors.text.muted} />
<TextInput style={styles.formInputText} placeholder="e.g. 30049011" placeholderTextColor={colors.text.muted} value={hsnCode} onChangeText={setHsnCode} />
      </View>
    </FormField>

    <FormField label="Tax Slab (GST Rate)" required error={showErrors && !gstRate ? 'Tax Slab is required' : undefined} helpTooltip={{ title: 'GST Tax Slab', description: 'Goods and Services Tax (GST) rate applicable on this product.\n\n• 0% — Exempt items\n• 5% — Ayurvedic classical formulations & herbs\n• 12% — Ayurvedic proprietary medicines\n• 18% — Cosmetics & general health products\n\nGST is split as: CGST + SGST for intra-state sales, and IGST for inter-state sales.' }}>
      <View style={styles.formInput}>
<Ionicons name="cash-outline" size={16} color={colors.text.muted} />
{Platform.OS === 'web' ? (
  <select
    value={gstRate}
    onChange={(e: any) => setGstRate(e.target.value)}
    style={{ ...Typography.body, flex: 1, padding: Spacing.sm, borderWidth: 0, outlineWidth: 0, backgroundColor: 'transparent', color: colors.text.primary }}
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
      </View>
    </FormField>

  </>
  );
}
