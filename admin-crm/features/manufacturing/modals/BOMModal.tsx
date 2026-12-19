import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { ToggleChip } from '../../../components/ToggleChip';
import { Product, RawMaterial, Vendor } from '../../../utils/api';
import { AppModal } from '../../../components/AppModal';
import { FormField } from '../../../components/FormField';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { Spacing } from '../../../constants/theme';
import { rowKey } from '../../../utils/listKey';

interface Ingredient { rawMaterialId: string; qtyRequired: string; stageName?: string; itemType?: 'formulation' | 'packaging'; }
interface Stage { name: string; targetDurationDays: string; }

interface Props {
  visible: boolean;
  editingBomId: string | null;
  selectedProdId: string; setSelectedProdId: (v: string) => void;
  bomYield: string; setBomYield: (v: string) => void;
  bomIngredients: Ingredient[];
  bomError: string;
  bomIsActive: boolean; setBomIsActive: (v: boolean) => void;
  bomIsDefault: boolean; setBomIsDefault: (v: boolean) => void;
  bomRecipeName: string; setBomRecipeName: (v: string) => void;
  bomNotes: string; setBomNotes: (v: string) => void;
  bomOverhead: string; setBomOverhead: (v: string) => void;
  bomDefaultProductionType: 'in_house' | 'job_work';
  setBomDefaultProductionType: (v: 'in_house' | 'job_work') => void;
  bomDefaultJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  setBomDefaultJobWorkMode: (v: 'raw_materials_supplied' | 'direct_purchase' | 'none') => void;
  bomDefaultPackagingMode: 'packed_by_vendor' | 'self_packed';
  setBomDefaultPackagingMode: (v: 'packed_by_vendor' | 'self_packed') => void;
  bomDefaultJobWorkerId: string; setBomDefaultJobWorkerId: (v: string) => void;
  bomStages: Stage[];
  products: Product[];
  materials: RawMaterial[];
  vendors: Vendor[];
  onClose: () => void;
  onSave: () => void;
  onAddIngredient: () => void;
  onRemoveIngredient: (i: number) => void;
  onIngredientChange: (i: number, key: 'rawMaterialId' | 'qtyRequired' | 'stageName' | 'itemType', val: string) => void;
  onAddStage: () => void;
  onRemoveStage: (i: number) => void;
  onStageChange: (i: number, key: 'name' | 'targetDurationDays', val: string) => void;
}

export default function BOMModal({
  visible, editingBomId, selectedProdId, setSelectedProdId, bomYield, setBomYield,
  bomIngredients, bomError, bomIsActive, setBomIsActive, bomIsDefault, setBomIsDefault,
  bomRecipeName, setBomRecipeName, bomNotes, setBomNotes,
  bomOverhead, setBomOverhead, bomDefaultProductionType, setBomDefaultProductionType,
  bomDefaultJobWorkMode, setBomDefaultJobWorkMode, 
  bomDefaultJobWorkerId, setBomDefaultJobWorkerId, bomStages,
  products, materials, vendors,
  onClose, onSave, onAddIngredient, onRemoveIngredient, onIngredientChange,
  onAddStage, onRemoveStage, onStageChange
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={editingBomId ? 'Edit Recipe / BOM' : 'Configure Recipe / BOM'}
      bodyPadding="compact"
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: editingBomId ? 'Save changes' : 'Save recipe', onPress: onSave, primary: true },
      ]}
    >
          {bomError ? <Text style={styles.modalError}>{bomError}</Text> : null}
          <>

            <Text style={styles.inputLabel}>Finished Goods Product *</Text>
            <View style={styles.pickerWrapper}>
              <ResponsiveSelect
                value={selectedProdId}
                onChange={setSelectedProdId}
                options={products.map(p => ({ value: p._id, label: `${p.name} (${p.size || 'Standard'})` }))}
                placeholder="Choose finished goods product"
                searchable
              />
            </View>

            <FormField label="Recipe name" required>
              <TextInput
                style={styles.input}
                placeholder="e.g. Standard Recipe, Sugar-Free Formula"
                placeholderTextColor={colors.text.muted}
                value={bomRecipeName}
                onChangeText={setBomRecipeName}
              />
            </FormField>

            <FormField label="Standard batch yield size (units)" required>
              <TextInput style={styles.input} placeholder="e.g. 100" placeholderTextColor={colors.text.muted} value={bomYield} onChangeText={setBomYield} keyboardType="numeric" />
            </FormField>

            <Text style={styles.inputLabel}>Default production type</Text>
            <View style={styles.pickerWrapper}>
              <ResponsiveSelect
                value={bomDefaultProductionType}
                onChange={(v) => {
                  setBomDefaultProductionType(v === 'job_work' ? 'job_work' : 'in_house');
                  if (v === 'in_house') setBomDefaultJobWorkMode('none');
                }}
                options={[
                  { value: 'in_house', label: 'In-House manufacturing' },
                  { value: 'job_work', label: 'Third-Party job work (outsourced)' },
                ]}
              />
            </View>

            {bomDefaultProductionType === 'job_work' && (
              <>
                <Text style={styles.inputLabel}>Default job work mode</Text>
                <View style={styles.pickerWrapper}>
                  <ResponsiveSelect
                    value={bomDefaultJobWorkMode}
                    onChange={(v) => setBomDefaultJobWorkMode(v === 'direct_purchase' ? 'direct_purchase' : 'raw_materials_supplied')}
                    options={[
                      { value: 'raw_materials_supplied', label: 'Raw materials supplied' },
                      { value: 'direct_purchase', label: 'Direct purchase of finished bulk' },
                    ]}
                  />
                </View>

                <Text style={styles.inputLabel}>Default Preferred Job Worker (Vendor)</Text>
                <View style={styles.pickerWrapper}>
                  <ResponsiveSelect
                    value={bomDefaultJobWorkerId}
                    onChange={setBomDefaultJobWorkerId}
                    options={[
                      { value: '', label: 'No preferred vendor' },
                      ...vendors.map(v => ({
                        value: v._id,
                        label: `${v.company || v.name}${v.manufacturingLicenseNo ? ` (Lic: ${v.manufacturingLicenseNo})` : ''}`,
                      })),
                    ]}
                    placeholder="No preferred vendor"
                    searchable
                  />
                </View>
              </>
            )}

            {/* ── STEP 1: Manufacturing Stages (define these FIRST) ── */}
            <Text style={styles.formIngredientsTitle}> Step 1: Define Manufacturing Process Stages</Text>
            <Text style={styles.tableHint}>
              Define each production stage (e.g. Kwath, Fermentation, Filtration). You can then assign each ingredient to the stage where it is added.
            </Text>
            {/* Column headers for stages */}
            <View style={styles.tableHeaderRow}>
              <Text style={styles.colHeaderWide}>STAGE NAME</Text>
              <Text style={styles.colHeaderNarrow}>DAYS</Text>
              <View style={styles.rowNumber} />
            </View>
            {bomStages.map((stage, idx) => (
              <View key={rowKey(stage, idx)} style={styles.bomIngredientInputRow}>
                <TextInput
                  style={[styles.input, { flex: 2, marginBottom: 0 }]}
                  placeholder="e.g. Kwath (Boiling)"
                  placeholderTextColor={colors.text.muted}
                  value={stage.name}
                  onChangeText={(v) => onStageChange(idx, 'name', v)}
                />
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  placeholder="Days"
                  placeholderTextColor={colors.text.muted}
                  value={stage.targetDurationDays}
                  onChangeText={(v) => onStageChange(idx, 'targetDurationDays', v)}
                  keyboardType="numeric"
                />
                <TouchableOpacity style={styles.removeRowBtn} onPress={() => onRemoveStage(idx)} accessibilityRole="button" accessibilityLabel="Remove stage">
                  <Ionicons name="remove-circle" size={20} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
            <WorkspaceButton label="Add process stage" icon="add" onPress={onAddStage} variant="secondary" />

            {/* ── STEP 2: Ingredients mapped to stages ── */}
            <Text style={[styles.formIngredientsTitle, { marginTop: Spacing.lg }]}> Step 2: Formulation Ingredients *</Text>
            <Text style={styles.tableHint}>
              Enter each ingredient and the quantity per 100 output units. Then select which process stage it is added in. Unassigned ingredients are deducted at batch start.
            </Text>
            {bomStages.filter(s => s.name.trim()).length === 0 && (
              <View style={styles.warningNote}>
                <Ionicons name="information-circle-outline" size={16} color={colors.warning} />
                <Text style={styles.warningText}>
                  Add your process stages above first — then you can assign each ingredient to its stage.
                </Text>
              </View>
            )}
            {/* Column headers for ingredients */}
            <View style={styles.tableHeaderRow}>
              <Text style={styles.colHeaderWide}>INGREDIENT</Text>
              <Text style={styles.colHeaderNarrow}>QTY/100</Text>
              <Text style={styles.colHeaderNarrow}>TYPE</Text>
              <Text style={styles.colHeaderMedium}>USED IN STAGE</Text>
              <View style={styles.rowNumber} />
            </View>
            {bomIngredients.map((ing, idx) => (
              <View key={rowKey(ing, idx)} style={styles.bomIngredientInputRow}>
                <View style={[styles.pickerWrapper, { flex: 2, marginBottom: 0 }]}>
                  <ResponsiveSelect
                    value={ing.rawMaterialId}
                    onChange={(v) => onIngredientChange(idx, 'rawMaterialId', v)}
                    options={materials.map(m => ({ value: m._id, label: `${m.name} (${m.unit})` }))}
                    placeholder="Choose ingredient"
                    searchable
                  />
                </View>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  placeholder="Qty / 100 units"
                  placeholderTextColor={colors.text.muted}
                  value={ing.qtyRequired}
                  onChangeText={(v) => onIngredientChange(idx, 'qtyRequired', v)}
                  keyboardType="numeric"
                />
                <View style={[styles.pickerWrapper, { flex: 1, marginBottom: 0 }]}>
                  <ResponsiveSelect
                    value={ing.itemType || 'formulation'}
                    onChange={(v) => onIngredientChange(idx, 'itemType', v === 'packaging' ? 'packaging' : 'formulation')}
                    options={[
                      { value: 'formulation', label: 'Ingredient' },
                      { value: 'packaging', label: 'Packaging' },
                    ]}
                  />
                </View>
                <View style={[styles.pickerWrapper, { flex: 1.5, marginBottom: 0 }]}>
                  <ResponsiveSelect
                    value={ing.stageName || ''}
                    onChange={(v) => onIngredientChange(idx, 'stageName', v)}
                    options={[
                      { value: '', label: 'At batch start' },
                      ...bomStages.filter(s => s.name.trim()).map(s => ({ value: s.name, label: s.name })),
                    ]}
                  />
                </View>
                <TouchableOpacity style={styles.removeRowBtn} onPress={() => onRemoveIngredient(idx)} accessibilityRole="button" accessibilityLabel="Remove ingredient">
                  <Ionicons name="remove-circle" size={20} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))}
            <WorkspaceButton label="Add ingredient row" icon="add" onPress={onAddIngredient} variant="secondary" />

            <FormField label="Overhead / fixed process cost (₹)">
              <TextInput style={styles.input} placeholder="e.g. 500" placeholderTextColor={colors.text.muted} value={bomOverhead} onChangeText={setBomOverhead} keyboardType="numeric" />
            </FormField>

            <FormField label="Production notes (optional)">
              <TextInput
                style={[styles.input, { height: 80, paddingVertical: Spacing.sm }]}
                placeholder="Internal notes about this formulation..."
                placeholderTextColor={colors.text.muted}
                value={bomNotes}
                onChangeText={setBomNotes}
                multiline
                numberOfLines={3}
              />
            </FormField>

            <View style={styles.toolbar}>
              <Text style={styles.inputLabel}>Mark as Active Recipe</Text>
              <ToggleChip
                active={bomIsActive}
                onPress={() => setBomIsActive(!bomIsActive)}
                tone="success"
                icon={{ on: 'checkmark-circle', off: 'ellipse-outline' }}
                label={bomIsActive ? 'Active' : 'Inactive'}
              />
            </View>

            <View style={styles.defaultRecipeRow}>
              <Text style={styles.inputLabel}>Set as Default Recipe</Text>
              <ToggleChip
                active={bomIsDefault}
                onPress={() => setBomIsDefault(!bomIsDefault)}
                icon={{ on: 'star', off: 'star-outline' }}
                label={bomIsDefault ? 'Default' : 'Not default'}
              />
            </View>
      </>
    </AppModal>
  );
}