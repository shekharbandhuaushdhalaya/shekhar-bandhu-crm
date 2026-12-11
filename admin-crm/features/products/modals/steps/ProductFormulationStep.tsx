import React from 'react';
import { AppText as Text } from '../../../../components/AppText';
import type { RawMaterial, Vendor } from '../../../../utils/api';
import type { ProductVariant } from './types';
import { FormField } from '../../../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { View, ScrollView, Platform } from 'react-native';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';

interface Props {
  bomDefaultJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  bomDefaultJobWorkerId: string;
  bomDefaultPackagingMode: 'packed_by_vendor' | 'self_packed';
  bomDefaultProductionType: 'in_house' | 'job_work';
  bomIngredients: { rawMaterialId: string; qtyRequired: string; itemType: 'formulation' | 'packaging'; stageName?: string }[];
  bomIsActive: boolean;
  bomNotes: string;
  bomOverhead: string;
  bomStages: { name: string; targetDurationDays: string }[];
  colors: any;
  formulaStd: any;
  formulationBasis: string;
  formulationMaterials: RawMaterial[];
  getSizeUnit: (...args: any[]) => any;
  handleAddIngredientRow: (...args: any[]) => any;
  handleAddStageRow: (...args: any[]) => any;
  handleAddVariantPackagingRow: (...args: any[]) => any;
  handleIngredientChange: (...args: any[]) => any;
  handleRemoveIngredientRow: (...args: any[]) => any;
  handleRemoveStageRow: (...args: any[]) => any;
  handleRemoveVariantPackagingRow: (...args: any[]) => any;
  handleStageChange: (...args: any[]) => any;
  handleVariantPackagingChange: (...args: any[]) => any;
  ingredientSearch: Record<number, string>;
  materials: RawMaterial[];
  openIngredientRow: number | null;
  setBomDefaultJobWorkMode: React.Dispatch<React.SetStateAction<'raw_materials_supplied' | 'direct_purchase' | 'none'>>;
  setBomDefaultJobWorkerId: React.Dispatch<React.SetStateAction<string>>;
  setBomDefaultPackagingMode: React.Dispatch<React.SetStateAction<'packed_by_vendor' | 'self_packed'>>;
  setBomDefaultProductionType: React.Dispatch<React.SetStateAction<'in_house' | 'job_work'>>;
  setBomIsActive: React.Dispatch<React.SetStateAction<boolean>>;
  setBomNotes: React.Dispatch<React.SetStateAction<string>>;
  setBomOverhead: React.Dispatch<React.SetStateAction<string>>;
  setFormulationBasis: React.Dispatch<React.SetStateAction<string>>;
  setIngredientSearch: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  setOpenIngredientRow: React.Dispatch<React.SetStateAction<number | null>>;
  showErrors: boolean;
  styles: any;
  totalFormulaQty: any;
  variantsList: ProductVariant[];
  vendors: Vendor[];}

export default function ProductFormulationStep({
bomDefaultJobWorkMode, bomDefaultJobWorkerId, bomDefaultPackagingMode, bomDefaultProductionType, bomIngredients, bomIsActive, bomNotes, bomOverhead, bomStages, colors, formulaStd, formulationBasis, formulationMaterials, getSizeUnit, handleAddIngredientRow, handleAddStageRow, handleAddVariantPackagingRow, handleIngredientChange, handleRemoveIngredientRow, handleRemoveStageRow, handleRemoveVariantPackagingRow, handleStageChange, handleVariantPackagingChange, ingredientSearch, materials, openIngredientRow, setBomDefaultJobWorkMode, setBomDefaultJobWorkerId, setBomDefaultPackagingMode, setBomDefaultProductionType, setBomIsActive, setBomNotes, setBomOverhead, setFormulationBasis, setIngredientSearch, setOpenIngredientRow, showErrors, styles, totalFormulaQty, variantsList, vendors
}: Props) {
  return (
  <>
    <View style={[styles.formSectionHeader, { marginTop: Spacing.loose }]}><Text style={styles.formSectionTitle}>Recipe Formulation & Process Stages</Text></View>

    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>Overhead Cost per Batch Run (₹)</Text>
      <View style={styles.formInput}>
<Ionicons name="calculator-outline" size={16} color={colors.text.muted} />
<TextInput
  style={styles.formInputText}
  placeholder="e.g. 1500"
  placeholderTextColor={colors.text.muted}
  value={bomOverhead}
  onChangeText={setBomOverhead}
  keyboardType="numeric"
/>
      </View>
    </View>

    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: Spacing.compact }}>
      <Text style={styles.formLabel}>Formulation Status</Text>
      <View style={{ flexDirection: 'row', gap: Spacing.tight }}>
<TouchableOpacity
  onPress={() => setBomIsActive(true)}
  style={{ paddingHorizontal: Spacing.compact, paddingVertical: 5, borderRadius: Radius.sm, backgroundColor: bomIsActive ? colors.success : colors.bg.secondary, borderWidth: 1, borderColor: bomIsActive ? colors.success : colors.border }}
>
  <Text style={{ ...Typography.caption, color: bomIsActive ? colors.onPrimary : colors.text.secondary }}>Active</Text>
</TouchableOpacity>
<TouchableOpacity
  onPress={() => setBomIsActive(false)}
  style={{ paddingHorizontal: Spacing.compact, paddingVertical: 5, borderRadius: Radius.sm, backgroundColor: !bomIsActive ? colors.danger : colors.bg.secondary, borderWidth: 1, borderColor: !bomIsActive ? colors.danger : colors.border }}
>
  <Text style={{ ...Typography.caption, color: !bomIsActive ? colors.onPrimary : colors.text.secondary }}>Inactive</Text>
</TouchableOpacity>
      </View>
    </View>

    <FormField label="Default Production Execution Route" required error={showErrors && !bomDefaultProductionType ? 'Production Route is required' : undefined}>
      <View style={styles.formInput}>
{Platform.OS === 'web' ? (
  <select
    value={bomDefaultProductionType}
    onChange={(e: any) => setBomDefaultProductionType(e.target.value)}
    style={{ ...Typography.body, flex: 1, padding: Spacing.sm, borderWidth: 0, outlineWidth: 0, backgroundColor: 'transparent', color: colors.text.primary }}
  >
    <option value="in_house">In-House Manufacturing</option>
    <option value="job_work">Third-Party Job Work (Outsourced)</option>
  </select>
) : (
  <TextInput style={styles.formInputText} value={bomDefaultProductionType} onChangeText={(val: any) => setBomDefaultProductionType(val)} />
)}
      </View>
    </FormField>

    {bomDefaultProductionType === 'job_work' && (
      <>
<FormField label="Default Job Worker Vendor" required error={showErrors && !bomDefaultJobWorkerId ? 'Job Worker Vendor is required' : undefined}>
  <View style={styles.formInput}>
    {Platform.OS === 'web' ? (
      <select
        value={bomDefaultJobWorkerId}
        onChange={(e: any) => setBomDefaultJobWorkerId(e.target.value)}
        style={{ ...Typography.body, flex: 1, padding: Spacing.sm, borderWidth: 0, outlineWidth: 0, backgroundColor: 'transparent', color: colors.text.primary }}
      >
        <option value="">-- Choose Default Contract Manufacturer --</option>
        {vendors.map(v => (
          <option key={v._id} value={v._id}>{v.company || v.name} {v.manufacturingLicenseNo ? `(Lic: ${v.manufacturingLicenseNo})` : ''}</option>
        ))}
      </select>
    ) : (
      <TextInput style={styles.formInputText} value={bomDefaultJobWorkerId} onChangeText={setBomDefaultJobWorkerId} />
    )}
  </View>
</FormField>

<FormField label="Default Job Work Mode" required error={showErrors && !bomDefaultJobWorkMode ? 'Job Work Mode is required' : undefined}>
  <View style={styles.formInput}>
    {Platform.OS === 'web' ? (
      <select
        value={bomDefaultJobWorkMode}
        onChange={(e: any) => setBomDefaultJobWorkMode(e.target.value)}
        style={{ ...Typography.body, flex: 1, padding: Spacing.sm, borderWidth: 0, outlineWidth: 0, backgroundColor: 'transparent', color: colors.text.primary }}
      >
        <option value="raw_materials_supplied">Raw Materials Supplied (We Provide Ingredients)</option>
        <option value="direct_purchase">Direct Purchase of Finished Bulk (Vendor Raw Materials)</option>
      </select>
    ) : (
      <TextInput style={styles.formInputText} value={bomDefaultJobWorkMode} onChangeText={(val: any) => setBomDefaultJobWorkMode(val)} />
    )}
  </View>
</FormField>

<FormField label="Default Packaging & Labeling" required error={showErrors && !bomDefaultPackagingMode ? 'Packaging Mode is required' : undefined}>
  <View style={styles.formInput}>
    {Platform.OS === 'web' ? (
      <select
        value={bomDefaultPackagingMode}
        onChange={(e: any) => setBomDefaultPackagingMode(e.target.value)}
        style={{ ...Typography.body, flex: 1, padding: Spacing.sm, borderWidth: 0, outlineWidth: 0, backgroundColor: 'transparent', color: colors.text.primary }}
      >
        <option value="self_packed">Self-Packed (Deduct Bottles/Labels/Caps from our Stock)</option>
        <option value="packed_by_vendor">Packed by Vendor (Finished Goods Received fully Boxed)</option>
      </select>
    ) : (
      <TextInput style={styles.formInputText} value={bomDefaultPackagingMode} onChangeText={(val: any) => setBomDefaultPackagingMode(val)} />
    )}
  </View>
</FormField>
      </>
    )}

    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.comfortable, marginBottom: Spacing.xs }}> Step 1: Manufacturing Process Stages:</Text>
    <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.snug }}>
      Define each stage first (e.g. Kwath, Fermentation, Filtration). Then you can assign each ingredient to the stage where it is added in Step 2.
    </Text>
    {bomStages.map((item, idx) => (
      <View key={`stage-${idx}`} style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.sm }}>
<View style={[styles.formInput, { flex: 2, height: 42 }]}>
  <TextInput
    style={styles.formInputText}
    placeholder="e.g. Kwath (Boiling), Fermentation"
    placeholderTextColor={colors.text.muted}
    value={item.name}
    onChangeText={(val) => handleStageChange(idx, 'name', val)}
  />
</View>
<View style={[styles.formInput, { flex: 1, height: 42 }]}>
  <TextInput
    style={styles.formInputText}
    placeholder="Days"
    placeholderTextColor={colors.text.muted}
    value={item.targetDurationDays}
    onChangeText={(val) => handleStageChange(idx, 'targetDurationDays', val)}
    keyboardType="numeric"
  />
</View>
<TouchableOpacity onPress={() => handleRemoveStageRow(idx)}>
  <Ionicons name="remove-circle" size={22} color={colors.danger} />
</TouchableOpacity>
      </View>
    ))}
    <WorkspaceButton label="Add Stage" icon="add-circle-outline" onPress={handleAddStageRow} variant="secondary" style={{ alignSelf: 'flex-start', marginBottom: Spacing.comfortable }} />

    <View style={{ backgroundColor: colors.primary + '10', borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.primary + '30', padding: Spacing.compact, marginBottom: Spacing.compact }}>
      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginBottom: Spacing.xs }}>
 Formulation Standard
      </Text>
      <Text style={{ ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.snug }}>
Enter ingredient quantities for this batch size. The system scales automatically to the actual production quantity.
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, flexWrap: 'wrap' }}>
<Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }}>1 Batch =</Text>
<View style={[styles.formInput, { width: 140, height: 42, flexDirection: 'row', alignItems: 'center' }]}>
  <TextInput
    style={[styles.formInputText, { ...Typography.h3, flex: 1, fontWeight: '600' }]}
    value={formulationBasis}
    onChangeText={setFormulationBasis}
    keyboardType="numeric"
    placeholder="e.g. 10"
    placeholderTextColor={colors.text.muted}
  />
  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginRight: Spacing.sm }}>
    {formulaStd.unit}
  </Text>
</View>
{formulationBasis ? (
  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, flexShrink: 1 }}>
    → Formula per {formulationBasis} {formulaStd.unit}
  </Text>
) : (
  <Text style={{ ...Typography.bodySm, color: colors.text.muted, flexShrink: 1 }}>
    ← Enter batch size
  </Text>
)}
      </View>
    </View>

    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.xs, marginBottom: Spacing.sm }}>
      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}> Step 2: Formulation Ingredients:</Text>
      <View style={{
backgroundColor: colors.primary + '15',
paddingHorizontal: Spacing.sm,
paddingVertical: 3,
borderRadius: Radius.sm,
borderWidth: 1,
borderColor: colors.primary + '40'
      }}>
<Text style={{ ...Typography.caption, color: colors.primary }}>
  Total: {totalFormulaQty.toFixed(3)} {formulaStd.unit}
</Text>
      </View>
    </View>
    <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginTop: -4, marginBottom: Spacing.sm }}>
      Enter each ingredient quantity {formulaStd.label}. When a batch is launched, amounts are scaled automatically to the actual planned yield.
    </Text>
    {bomStages.filter(s => s.name.trim()).length === 0 && (
      <View style={{ backgroundColor: colors.warning + '18', borderWidth: 1, borderColor: colors.warning + '40', borderRadius: Radius.sm, padding: Spacing.snug, marginBottom: Spacing.snug, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
<Ionicons name="information-circle-outline" size={16} color={colors.warning} />
<Text style={{ ...Typography.caption, color: colors.warning, flex: 1 }}>
  Add your process stages above first — then you can assign each ingredient to its stage.
</Text>
      </View>
    )}

    <View style={{ flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.xxs, marginBottom: Spacing.xs }}>
      <Text style={{ ...Typography.eyebrow, flex: 2, fontWeight: '600', color: colors.text.muted }}>Ingredient</Text>
      <Text style={{ ...Typography.eyebrow, flex: 1.2, fontWeight: '600', color: colors.text.muted }}>QTY / {formulationBasis || 1}</Text>
      {bomStages.filter(s => s.name.trim()).length > 0 && (
<Text style={{ ...Typography.eyebrow, flex: 1.5, fontWeight: '600', color: colors.text.muted }}>STAGE</Text>
      )}
    </View>
    {bomIngredients.map((item, idx) => {
      if (item.itemType === 'packaging') return null;
      const selectedRM = materials.find(rm => rm._id === item.rawMaterialId);
      const rmUnit = selectedRM?.unit || '';
      const ingredientQuery = ingredientSearch[idx] ?? selectedRM?.name ?? '';
      const matchingMaterials = formulationMaterials.filter(rm => {
const query = ingredientQuery.trim().toLowerCase();
if (!query || query === (selectedRM?.name || '').toLowerCase()) return true;
return [rm.name, rm.sku, rm.category, rm.botanicalName]
  .some(value => String(value || '').toLowerCase().includes(query));
      }).slice(0, 40);
      return (
<View key={`ing-${idx}`} style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.sm, flexWrap: 'wrap' }}>
  <View style={{ flex: 2, minWidth: 180, zIndex: openIngredientRow === idx ? 20 : 1 }}>
    <View style={[styles.formInput, { height: 42 }]}>
      <TextInput
        style={[styles.formInputText, { minWidth: 0 }]}
        placeholder="Search and select ingredient..."
        placeholderTextColor={colors.text.muted}
        value={ingredientQuery}
        onFocus={() => setOpenIngredientRow(idx)}
        onChangeText={(val) => {
          setIngredientSearch(prev => ({ ...prev, [idx]: val }));
          if (item.rawMaterialId) handleIngredientChange(idx, 'rawMaterialId', '');
          setOpenIngredientRow(idx);
        }}
        accessibilityLabel="Search formulation ingredients"
      />
      {item.rawMaterialId ? (
        <TouchableOpacity
          onPress={() => {
            handleIngredientChange(idx, 'rawMaterialId', '');
            setIngredientSearch(prev => ({ ...prev, [idx]: '' }));
            setOpenIngredientRow(idx);
          }}
          accessibilityRole="button"
          accessibilityLabel="Clear selected ingredient"
        >
          <Ionicons name="close-circle" size={18} color={colors.text.muted} />
        </TouchableOpacity>
      ) : (
        <Ionicons name="search" size={16} color={colors.text.muted} />
      )}
    </View>
    {openIngredientRow === idx && (
      <View style={{ position: 'absolute', top: 44, left: 0, right: 0, maxHeight: 210, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, zIndex: 30, elevation: 8, overflow: 'hidden' }}>
        <ScrollView keyboardShouldPersistTaps="always" nestedScrollEnabled>
          {matchingMaterials.length > 0 ? matchingMaterials.map(rm => (
            <TouchableOpacity
              key={rm._id}
              style={{ paddingHorizontal: Spacing.snug, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}
              onPress={() => {
                handleIngredientChange(idx, 'rawMaterialId', rm._id);
                setIngredientSearch(prev => ({ ...prev, [idx]: rm.name }));
                setOpenIngredientRow(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Select ${rm.name}`}
            >
              <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>{rm.name}</Text>
              <Text style={{ ...Typography.caption, color: colors.text.muted }} numberOfLines={1}>{[rm.sku, rm.category, rm.unit].filter(Boolean).join(' • ')}</Text>
            </TouchableOpacity>
          )) : (
            <Text style={{ ...Typography.caption, color: colors.text.muted, padding: Spacing.compact }}>No matching ingredients found.</Text>
          )}
        </ScrollView>
      </View>
    )}
  </View>
  <View style={[styles.formInput, { flex: 1.2, height: 42, flexDirection: 'row', alignItems: 'center' }]}>
    <TextInput
      style={[styles.formInputText, { flex: 1 }]}
      placeholder={rmUnit ? `Qty (${rmUnit})` : 'Qty'}
      placeholderTextColor={colors.text.muted}
      value={item.qtyRequired}
      onChangeText={(val) => handleIngredientChange(idx, 'qtyRequired', val)}
      keyboardType="numeric"
    />
    {rmUnit ? (
      <Text style={{ ...Typography.caption, color: colors.primary, marginRight: Spacing.tight, fontWeight: '600', minWidth: 24, textAlign: 'right' }}>{rmUnit}</Text>
    ) : (() => {
      const val = parseFloat(item.qtyRequired) || 0;
      const pct = (val * 100).toFixed(1);
      return (
        <Text style={{ ...Typography.eyebrow, color: colors.primary, marginRight: Spacing.sm, fontWeight: '600' }}>
          {pct}%
        </Text>
      );
    })()}
  </View>
  {bomStages.filter(s => s.name.trim()).length > 0 && (
    <View style={[styles.formInput, { flex: 1.5, height: 42 }]}>
      {Platform.OS === 'web' ? (
        <select
          value={(item as any).stageName || ''}
          onChange={(e: any) => handleIngredientChange(idx, 'stageName', e.target.value)}
          style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
        >
          <option value="">-- At batch start --</option>
          {bomStages.filter(s => s.name.trim()).map((s, si) => (
            <option key={si} value={s.name}>{s.name}</option>
          ))}
        </select>
      ) : (
        <TextInput
          style={styles.formInputText}
          placeholder="Stage"
          placeholderTextColor={colors.text.muted}
          value={(item as any).stageName || ''}
          onChangeText={(val) => handleIngredientChange(idx, 'stageName', val)}
        />
      )}
    </View>
  )}
  <TouchableOpacity onPress={() => handleRemoveIngredientRow(idx)}>
    <Ionicons name="remove-circle" size={22} color={colors.danger} />
  </TouchableOpacity>
</View>
      );
    })}

    <WorkspaceButton label="Add Formulation Raw Material" icon="add-circle-outline" onPress={() => handleAddIngredientRow('formulation')} variant="secondary" style={{ alignSelf: 'flex-start', marginBottom: Spacing.md }} />

    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.md, marginBottom: Spacing.xs }}> Packaging Materials per Size Variant (Per-Unit Pcs):</Text>
    <Text style={{ ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.compact }}>
      Define container, cap, label, or boxes required for each specific size variant of this formulation.
    </Text>

    {variantsList.map((variant, vIdx) => {
      const sizeDisplay = variant.size ? `${variant.size} ${getSizeUnit()}` : 'Default Size';
      const pkgList = variant.packaging || [];
      const packagingMaterials = materials.filter(rm => rm.category === 'Packaging' || rm.category === 'General');

      return (
<View key={`var-pkg-${vIdx}`} style={{ marginBottom: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 0, backgroundColor: 'transparent' }}>
  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginBottom: Spacing.sm }}>
    Size Variant: {sizeDisplay}
  </Text>

  {pkgList.map((pkg, pIdx) => (
    <View key={`pkg-${vIdx}-${pIdx}`} style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.sm, flexWrap: 'wrap' }}>
      <View style={[styles.formInput, { flex: 2, height: 42 }]}>
        {Platform.OS === 'web' ? (
          <select
            value={pkg.rawMaterialId}
            onChange={(e: any) => handleVariantPackagingChange(vIdx, pIdx, 'rawMaterialId', e.target.value)}
            style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
          >
            <option value="">-- Select Packaging Material --</option>
            {packagingMaterials.map(rm => (
              <option key={rm._id} value={rm._id}> {rm.name}</option>
            ))}
          </select>
        ) : (
          <TextInput
            style={styles.formInputText}
            placeholder="Material ID"
            placeholderTextColor={colors.text.muted}
            value={pkg.rawMaterialId}
            onChangeText={(val) => handleVariantPackagingChange(vIdx, pIdx, 'rawMaterialId', val)}
          />
        )}
      </View>
      <View style={[styles.formInput, { flex: 1.2, height: 42, flexDirection: 'row', alignItems: 'center' }]}>
        <TextInput
          style={[styles.formInputText, { flex: 1 }]}
          placeholder="Qty"
          placeholderTextColor={colors.text.muted}
          value={pkg.qtyRequired}
          onChangeText={(val) => handleVariantPackagingChange(vIdx, pIdx, 'qtyRequired', val)}
          keyboardType="numeric"
        />
        <Text style={{ ...Typography.eyebrow, color: colors.primary, marginRight: Spacing.tight, fontWeight: '600' }}>Pcs/unit</Text>
      </View>
      {bomStages.filter(s => s.name.trim()).length > 0 && (
        <View style={[styles.formInput, { flex: 1.2, height: 42 }]}>
          {Platform.OS === 'web' ? (
            <select
              value={pkg.stageName || ''}
              onChange={(e: any) => handleVariantPackagingChange(vIdx, pIdx, 'stageName', e.target.value)}
              style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
            >
              <option value="">-- At batch start --</option>
              {bomStages.filter(s => s.name.trim()).map((s, si) => (
                <option key={si} value={s.name}>{s.name}</option>
              ))}
            </select>
          ) : (
            <TextInput
              style={styles.formInputText}
              placeholder="Stage"
              placeholderTextColor={colors.text.muted}
              value={pkg.stageName || ''}
              onChangeText={(val) => handleVariantPackagingChange(vIdx, pIdx, 'stageName', val)}
            />
          )}
        </View>
      )}
      <TouchableOpacity onPress={() => handleRemoveVariantPackagingRow(vIdx, pIdx)} accessibilityRole="button" accessibilityLabel="Remove packaging material" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="remove-circle" size={22} color={colors.danger} />
      </TouchableOpacity>
    </View>
  ))}

  <WorkspaceButton label="Add Packaging Material" icon="add-circle-outline" onPress={() => handleAddVariantPackagingRow(vIdx)} variant="secondary" style={{ alignSelf: 'flex-start' }} />
</View>
      );
    })}

    <View style={[styles.formGroup, { marginTop: Spacing.compact }]}>
      <Text style={styles.formLabel}>Manufacturing SOP & Operational Notes</Text>
      <View style={[styles.formInput, { height: 90, alignItems: 'flex-start', paddingTop: Spacing.sm }]}>
<TextInput
  style={[styles.formInputText, { height: '100%', textAlignVertical: 'top' }]}
  placeholder="Instructions for processing, boiling time, temperature settings, blending sequence..."
  placeholderTextColor={colors.text.muted}
  value={bomNotes}
  onChangeText={setBomNotes}
  multiline
/>
      </View>
    </View>

  </>
  );
}
