import React from 'react';
import { AppText as Text } from '../../../../components/AppText';
import type { RawMaterial, Vendor } from '../../../../utils/api';
import type { ProductVariant } from './types';
import { FormField } from '../../../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { View, ScrollView, Platform } from 'react-native';
import { LightColors, Spacing } from '../../../../constants/theme';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { formatNumber, formatPercent } from '../../../../utils/format';
import { InputShell } from '../../../../components/InputShell';
import { FieldLayout } from '../../../../constants/layout';
import type { BomIngredientRow, BomStageRow, FormulaStandard, ProductVariantRow } from '../../productFormPayload';
import type { ProductStyles } from '../../productsStyles';

interface Props {
  bomDefaultJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  bomDefaultJobWorkerId: string;
  bomDefaultPackagingMode: 'packed_by_vendor' | 'self_packed';
  bomDefaultProductionType: 'in_house' | 'job_work';
  bomIngredients: BomIngredientRow[];
  bomIsActive: boolean;
  bomNotes: string;
  bomOverhead: string;
  bomStages: BomStageRow[];
  colors: typeof LightColors;
  formulaStd: FormulaStandard;
  formulationBasis: string;
  formulationMaterials: RawMaterial[];
  getSizeUnit: () => string;
  handleAddIngredientRow: (itemType?: BomIngredientRow['itemType']) => void;
  handleAddStageRow: () => void;
  handleAddVariantPackagingRow: (variantIndex: number) => void;
  handleIngredientChange: (index: number, field: keyof BomIngredientRow, value: string) => void;
  handleRemoveIngredientRow: (index: number) => void;
  handleRemoveStageRow: (index: number) => void;
  handleRemoveVariantPackagingRow: (variantIndex: number, packagingIndex: number) => void;
  handleStageChange: (index: number, field: keyof BomStageRow, value: string) => void;
  handleVariantPackagingChange: (variantIndex: number, packagingIndex: number, field: keyof ProductVariantRow['packaging'][number], value: string) => void;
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
  styles: ProductStyles;
  totalFormulaQty: number;
  variantsList: ProductVariant[];
  vendors: Vendor[];}

export default function ProductFormulationStep({
bomDefaultJobWorkMode, bomDefaultJobWorkerId, bomDefaultPackagingMode, bomDefaultProductionType, bomIngredients, bomIsActive, bomNotes, bomOverhead, bomStages, colors, formulaStd, formulationBasis, formulationMaterials, getSizeUnit, handleAddIngredientRow, handleAddStageRow, handleAddVariantPackagingRow, handleIngredientChange, handleRemoveIngredientRow, handleRemoveStageRow, handleRemoveVariantPackagingRow, handleStageChange, handleVariantPackagingChange, ingredientSearch, materials, openIngredientRow, setBomDefaultJobWorkMode, setBomDefaultJobWorkerId, setBomDefaultPackagingMode, setBomDefaultProductionType, setBomIsActive, setBomNotes, setBomOverhead, setFormulationBasis, setIngredientSearch, setOpenIngredientRow, showErrors, styles, totalFormulaQty, variantsList, vendors
}: Props) {
  return (
  <>
    <View style={[styles.formSectionHeader, { marginTop: Spacing.xl }]}><Text style={styles.formSectionTitle}>Recipe Formulation & Process Stages</Text></View>

    <FormField label="Overhead Cost per Batch Run (₹)">
      <InputShell icon="calculator-outline" placeholder="e.g. 1500" placeholderTextColor={colors.text.muted} value={bomOverhead} onChangeText={setBomOverhead} keyboardType="numeric" />
    </FormField>

    <View style={styles.statusRow}>
      <Text style={styles.groupLabel}>Formulation Status</Text>
      <View style={styles.statusToggleGroup}>
<TouchableOpacity
  onPress={() => setBomIsActive(true)}
  style={[styles.bomToggle, { backgroundColor: bomIsActive ? colors.success : colors.bg.secondary, borderColor: bomIsActive ? colors.success : colors.border }]}
>
  <Text style={[styles.bomToggleText, { color: bomIsActive ? colors.onPrimary : colors.text.secondary }]}>Active</Text>
</TouchableOpacity>
<TouchableOpacity
  onPress={() => setBomIsActive(false)}
  style={[styles.bomToggle, { backgroundColor: !bomIsActive ? colors.danger : colors.bg.secondary, borderColor: !bomIsActive ? colors.danger : colors.border }]}
>
  <Text style={[styles.bomToggleText, { color: !bomIsActive ? colors.onPrimary : colors.text.secondary }]}>Inactive</Text>
</TouchableOpacity>
      </View>
    </View>

    <FormField label="Default Production Execution Route" required error={showErrors && !bomDefaultProductionType ? 'Production Route is required' : undefined}>
      <InputShell>
        {Platform.OS === 'web' ? (
          <select
            value={bomDefaultProductionType}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setBomDefaultProductionType(e.target.value as 'in_house' | 'job_work')}
            style={styles.borderlessInput}
          >
            <option value="in_house">In-House Manufacturing</option>
            <option value="job_work">Third-Party Job Work (Outsourced)</option>
          </select>
        ) : (
          <TextInput style={styles.formInputText} value={bomDefaultProductionType} onChangeText={(val) => setBomDefaultProductionType(val as 'in_house' | 'job_work')} />
        )}
      </InputShell>
    </FormField>

    {bomDefaultProductionType === 'job_work' && (
      <>
<FormField label="Default Job Worker Vendor" required error={showErrors && !bomDefaultJobWorkerId ? 'Job Worker Vendor is required' : undefined}>
  <InputShell>
    {Platform.OS === 'web' ? (
          <select
            value={bomDefaultJobWorkerId}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setBomDefaultJobWorkerId(e.target.value)}
            style={styles.borderlessInput}
          >
            <option value="">-- Choose Default Contract Manufacturer --</option>
            {vendors.map(v => (
              <option key={v._id} value={v._id}>{v.company || v.name} {v.manufacturingLicenseNo ? `(Lic: ${v.manufacturingLicenseNo})` : ''}</option>
            ))}
          </select>
        ) : (
          <TextInput style={styles.formInputText} value={bomDefaultJobWorkerId} onChangeText={setBomDefaultJobWorkerId} />
        )}
  </InputShell>
</FormField>

<FormField label="Default Job Work Mode" required error={showErrors && !bomDefaultJobWorkMode ? 'Job Work Mode is required' : undefined}>
  <InputShell>
    {Platform.OS === 'web' ? (
          <select
            value={bomDefaultJobWorkMode}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setBomDefaultJobWorkMode(e.target.value as 'raw_materials_supplied' | 'direct_purchase' | 'none')}
            style={styles.borderlessInput}
          >
            <option value="raw_materials_supplied">Raw Materials Supplied (We Provide Ingredients)</option>
            <option value="direct_purchase">Direct Purchase of Finished Bulk (Vendor Raw Materials)</option>
          </select>
        ) : (
          <TextInput style={styles.formInputText} value={bomDefaultJobWorkMode} onChangeText={(val) => setBomDefaultJobWorkMode(val as 'raw_materials_supplied' | 'direct_purchase' | 'none')} />
        )}
  </InputShell>
</FormField>

<FormField label="Default Packaging & Labeling" required error={showErrors && !bomDefaultPackagingMode ? 'Packaging Mode is required' : undefined}>
  <InputShell>
    {Platform.OS === 'web' ? (
          <select
            value={bomDefaultPackagingMode}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setBomDefaultPackagingMode(e.target.value as 'packed_by_vendor' | 'self_packed')}
            style={styles.borderlessInput}
          >
            <option value="self_packed">Self-Packed (Deduct Bottles/Labels/Caps from our Stock)</option>
            <option value="packed_by_vendor">Packed by Vendor (Finished Goods Received fully Boxed)</option>
          </select>
        ) : (
          <TextInput style={styles.formInputText} value={bomDefaultPackagingMode} onChangeText={(val) => setBomDefaultPackagingMode(val as 'packed_by_vendor' | 'self_packed')} />
        )}
  </InputShell>
</FormField>
      </>
    )}

    <Text style={styles.sectionHeading}> Step 1: Manufacturing Process Stages:</Text>
    <Text style={styles.sectionHint}>
      Define each stage first (e.g. Kwath, Fermentation, Filtration). Then you can assign each ingredient to the stage where it is added in Step 2.
    </Text>
    {bomStages.map((item, idx) => (
      <View key={`stage-${idx}`} style={styles.inlineRow}>
<InputShell containerStyle={{ flex: 2 }} placeholder="e.g. Kwath (Boiling), Fermentation" placeholderTextColor={colors.text.muted} value={item.name} onChangeText={(val) => handleStageChange(idx, 'name', val)} />
<InputShell containerStyle={{ flex: 1 }} placeholder="Days" placeholderTextColor={colors.text.muted} value={item.targetDurationDays} onChangeText={(val) => handleStageChange(idx, 'targetDurationDays', val)} keyboardType="numeric" />
<TouchableOpacity onPress={() => handleRemoveStageRow(idx)}>
  <Ionicons name="remove-circle" size={22} color={colors.danger} />
</TouchableOpacity>
      </View>
    ))}
    <WorkspaceButton label="Add Stage" icon="add-circle-outline" onPress={handleAddStageRow} variant="secondary" style={styles.addStageButton} />

    <View style={styles.formulaBasisPanel}>
      <Text style={styles.panelTitle}>
 Formulation Standard
      </Text>
      <Text style={styles.panelHint}>
Enter ingredient quantities for this batch size. The system scales automatically to the actual production quantity.
      </Text>
      <View style={styles.basisChips}>
<Text style={styles.bodyStrongSecondary}>1 Batch =</Text>
<InputShell containerStyle={{ width: 140 }} value={formulationBasis} onChangeText={setFormulationBasis} keyboardType="numeric" placeholder="e.g. 10" placeholderTextColor={colors.text.muted} right={<><Text style={styles.primaryStrongRight}>
    {formulaStd.unit}
  </Text></>} />
{formulationBasis ? (
  <Text style={styles.primaryStrongShrink}>
    → Formula per {formulationBasis} {formulaStd.unit}
  </Text>
) : (
  <Text style={styles.mutedShrink}>
    ← Enter batch size
  </Text>
)}
      </View>
    </View>

    <View style={styles.rowHeader}>
      <Text style={styles.bodyStrongText}> Step 2: Formulation Ingredients:</Text>
      <View style={styles.totalChip}>
<Text style={styles.primaryCaption}>
  Total: {formatNumber(totalFormulaQty, { minDecimals: 3, maxDecimals: 3 })} {formulaStd.unit}
</Text>
      </View>
    </View>
    <Text style={styles.tableHint}>
      Enter each ingredient quantity {formulaStd.label}. When a batch is launched, amounts are scaled automatically to the actual planned yield.
    </Text>
    {bomStages.filter(s => s.name.trim()).length === 0 && (
      <View style={styles.warningNote}>
<Ionicons name="information-circle-outline" size={16} color={colors.warning} />
<Text style={styles.warningText}>
  Add your process stages above first — then you can assign each ingredient to its stage.
</Text>
      </View>
    )}

    <View style={styles.tableHeaderRow2}>
      <Text style={styles.colHeaderWide}>Ingredient</Text>
      <Text style={styles.colHeaderNarrow}>QTY / {formulationBasis || 1}</Text>
      {bomStages.filter(s => s.name.trim()).length > 0 && (
<Text style={styles.colHeaderMedium}>STAGE</Text>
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
<View key={`ing-${idx}`} style={styles.rowActions}>
  <View style={[styles.ingredientNameCell, { zIndex: openIngredientRow === idx ? 20 : 1 }]}>
    <InputShell containerStyle={{ height: 42 }} placeholder="Search and select ingredient..." placeholderTextColor={colors.text.muted} value={ingredientQuery} onFocus={() => setOpenIngredientRow(idx)} onChangeText={(val) => { setIngredientSearch(prev => ({ ...prev, [idx]: val })); if (item.rawMaterialId) handleIngredientChange(idx, 'rawMaterialId', ''); setOpenIngredientRow(idx); }} accessibilityLabel="Search formulation ingredients" right={item.rawMaterialId ? (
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
      )} />
    {openIngredientRow === idx && (
      <View style={styles.suggestionPanel}>
        <ScrollView keyboardShouldPersistTaps="always" nestedScrollEnabled>
          {matchingMaterials.length > 0 ? matchingMaterials.map(rm => (
            <TouchableOpacity
              key={rm._id}
              style={styles.suggestionRow}
              onPress={() => {
                handleIngredientChange(idx, 'rawMaterialId', rm._id);
                setIngredientSearch(prev => ({ ...prev, [idx]: rm.name }));
                setOpenIngredientRow(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Select ${rm.name}`}
            >
              <Text style={styles.suggestionName} numberOfLines={1}>{rm.name}</Text>
              <Text style={styles.mutedCaption} numberOfLines={1}>{[rm.sku, rm.category, rm.unit].filter(Boolean).join(' • ')}</Text>
            </TouchableOpacity>
          )) : (
            <Text style={styles.suggestionEmpty}>No matching ingredients found.</Text>
          )}
        </ScrollView>
      </View>
    )}
  </View>
  <InputShell containerStyle={{ flex: 1.2 }} placeholder={rmUnit ? `Qty (${rmUnit})` : 'Qty'} placeholderTextColor={colors.text.muted} value={item.qtyRequired} onChangeText={(val) => handleIngredientChange(idx, 'qtyRequired', val)} keyboardType="numeric" right={rmUnit ? (
      <Text style={styles.rowIndex}>{rmUnit}</Text>
    ) : (() => {
      const val = parseFloat(item.qtyRequired) || 0;
      const pct = formatPercent(val * 100);
      return (
        <Text style={styles.rowBadge}>
          {pct}%
        </Text>
      );
    })()} />
  {bomStages.filter(s => s.name.trim()).length > 0 && (
    <InputShell containerStyle={{ flex: 1.5 }}>
      {Platform.OS === 'web' ? (
              <select
                value={item.stageName || ''}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleIngredientChange(idx, 'stageName', e.target.value)}
                style={styles.transparentInput}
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
                value={item.stageName || ''}
                onChangeText={(val) => handleIngredientChange(idx, 'stageName', val)}
              />
            )}
    </InputShell>
  )}
  <TouchableOpacity onPress={() => handleRemoveIngredientRow(idx)}>
    <Ionicons name="remove-circle" size={22} color={colors.danger} />
  </TouchableOpacity>
</View>
      );
    })}

    <WorkspaceButton label="Add Formulation Raw Material" icon="add-circle-outline" onPress={() => handleAddIngredientRow('formulation')} variant="secondary" style={styles.addIngredientButton} />

    <Text style={styles.subHeading}> Packaging Materials per Size Variant (Per-Unit Pcs):</Text>
    <Text style={styles.subHint}>
      Define container, cap, label, or boxes required for each specific size variant of this formulation.
    </Text>

    {variantsList.map((variant, vIdx) => {
      const sizeDisplay = variant.size ? `${variant.size} ${getSizeUnit()}` : 'Default Size';
      const pkgList = variant.packaging || [];
      const packagingMaterials = materials.filter(rm => rm.category === 'Packaging' || rm.category === 'General');

      return (
<View key={`var-pkg-${vIdx}`} style={styles.jobWorkBlock}>
  <Text style={styles.blockTitle}>
    Size Variant: {sizeDisplay}
  </Text>

  {pkgList.map((pkg, pIdx) => (
    <View key={`pkg-${vIdx}-${pIdx}`} style={styles.rowActions}>
      <InputShell containerStyle={{ flex: 2 }}>
        {Platform.OS === 'web' ? (
                  <select
                    value={pkg.rawMaterialId}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleVariantPackagingChange(vIdx, pIdx, 'rawMaterialId', e.target.value)}
                    style={styles.transparentInput}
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
      </InputShell>
      <InputShell containerStyle={{ flex: 1.2 }} placeholder="Qty" placeholderTextColor={colors.text.muted} value={pkg.qtyRequired} onChangeText={(val) => handleVariantPackagingChange(vIdx, pIdx, 'qtyRequired', val)} keyboardType="numeric" right={<><Text style={styles.stageBadge}>Pcs/unit</Text></>} />
      {bomStages.filter(s => s.name.trim()).length > 0 && (
        <InputShell containerStyle={{ flex: 1.2 }}>
          {Platform.OS === 'web' ? (
                      <select
                        value={pkg.stageName || ''}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleVariantPackagingChange(vIdx, pIdx, 'stageName', e.target.value)}
                        style={styles.transparentInput}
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
        </InputShell>
      )}
      <TouchableOpacity onPress={() => handleRemoveVariantPackagingRow(vIdx, pIdx)} accessibilityRole="button" accessibilityLabel="Remove packaging material" style={styles.removeRowButton}>
        <Ionicons name="remove-circle" size={22} color={colors.danger} />
      </TouchableOpacity>
    </View>
  ))}

  <WorkspaceButton label="Add Packaging Material" icon="add-circle-outline" onPress={() => handleAddVariantPackagingRow(vIdx)} variant="secondary" style={styles.alignStart} />
</View>
      );
    })}

    <FormField label="Manufacturing SOP & Operational Notes" style={FieldLayout.spaced}>
      <InputShell multiline containerStyle={{ minHeight: 90 }} placeholder="Instructions for processing, boiling time, temperature settings, blending sequence..." placeholderTextColor={colors.text.muted} value={bomNotes} onChangeText={setBomNotes} />
    </FormField>

  </>
  );
}
