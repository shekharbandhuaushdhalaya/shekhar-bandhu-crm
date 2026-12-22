import { formatDate, formatNumber } from '../../../utils/format';
import { AppModal } from './../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import { ResponsiveSelect } from './../../../components/ResponsiveSelect';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { RawMaterial, BillOfMaterials, Vendor, ManufacturingUnit, Product } from '../../../utils/api';
import { FormField } from '../../../components/FormField';
import { withAlpha } from '../../../constants/theme';
import { rowKey } from '../../../utils/listKey';

interface PlannedYield { productId: string; plannedQty: string; size: string; enabled: boolean; }

interface Props {
  visible: boolean;
  products: Product[];
  vendors: Vendor[];
  manufacturingUnits: ManufacturingUnit[];
  boms: BillOfMaterials[];
  materials: RawMaterial[];
  prodProductId: string; setProdProductId: (v: string) => void;
  prodBomId: string; setProdBomId: (v: string) => void;
  prodPlannedQty: string; setProdPlannedQty: (v: string) => void;
  prodBatchNo: string; setProdBatchNo: (v: string) => void;
  prodExpiryMonths: string; setProdExpiryMonths: (v: string) => void;
  prodProductionType: 'in_house' | 'job_work'; setProdProductionType: (v: 'in_house' | 'job_work') => void;
  prodJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none'; setProdJobWorkMode: (v: 'raw_materials_supplied' | 'direct_purchase' | 'none') => void;
  prodPackagingMode: 'packed_by_vendor' | 'self_packed'; setProdPackagingMode: (v: 'packed_by_vendor' | 'self_packed') => void;
  prodJobWorkerId: string; setProdJobWorkerId: (v: string) => void;
  prodJobWorkerName: string; setProdJobWorkerName: (v: string) => void;
  prodJobWorkerChallanRef: string; setProdJobWorkerChallanRef: (v: string) => void;
  prodManufacturingUnitId: string; setProdManufacturingUnitId: (v: string) => void;
  prodError: string;
  formulaConversionError?: string;
  computedTotalQty: number;
  prodPlannedYields: PlannedYield[];
  setProdPlannedYields: (v: PlannedYield[]) => void;
  previewIngredients: { name: string; qtyNeeded: number; unit: string; available: number; ratioLabel: string; itemType: 'formulation' | 'packaging' }[];
  onClose: () => void;
  onLaunch: () => void;
}

export default function LaunchBatchModal({
  visible, products, vendors, manufacturingUnits, boms, 
  prodProductId, setProdProductId, prodBomId, setProdBomId,
  prodPlannedQty, setProdPlannedQty,
  prodBatchNo, setProdBatchNo, prodExpiryMonths, setProdExpiryMonths, prodProductionType, setProdProductionType,
  prodJobWorkMode, setProdJobWorkMode, prodPackagingMode, setProdPackagingMode,
  prodJobWorkerId, setProdJobWorkerId, setProdJobWorkerName,
  prodJobWorkerChallanRef, setProdJobWorkerChallanRef,
  prodManufacturingUnitId, setProdManufacturingUnitId,
  prodError, formulaConversionError = '', computedTotalQty, prodPlannedYields, setProdPlannedYields,
  previewIngredients, onClose, onLaunch
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  // Auto-calculate expiry date from shelf-life months
  const computedExpiryDate = (() => {
    const months = parseInt(prodExpiryMonths, 10);
    if (!months || months <= 0) return null;
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    return d;
  })();

  const isDirectPurchaseJobWork = prodProductionType === 'job_work' && prodJobWorkMode === 'direct_purchase';

  const selectedProduct = products.find(p => p._id === prodProductId);
  const getYieldUnitLabel = () => {
    if (!selectedProduct) return 'units';
    const s = (selectedProduct.shape || '').toLowerCase().trim();
    if (s === 'liquid') return 'Liters (L)';
    if (s === 'tablet') return 'Tablets (pcs)';
    if (s === 'capsule') return 'Capsules (pcs)';
    if (s === 'powder' || s === 'paste') return 'Kilograms (Kg)';
    return 'units';
  };

  const parseSizeMl = (sizeStr: string): number => {
    const s = (sizeStr || '').toLowerCase().trim();
    const numMatch = s.match(/([\d.]+)/);
    if (!numMatch) return 0;
    const numVal = parseFloat(numMatch[1]);
    if (isNaN(numVal) || numVal <= 0) return 0;
    if (s.includes('l') && !s.includes('ml')) return numVal * 1000;
    return numVal;
  };

  // When multi-size yields are active, compute total volume from size strings (e.g., "450 ml", "1 L")
  const computedVolumeLabel = (() => {
    const activeYields = prodPlannedYields.filter(y => y.enabled && Number(y.plannedQty) > 0);
    if (activeYields.length === 0) return '';
    let totalVolumeMl = 0;
    for (const y of activeYields) {
      const qty = Number(y.plannedQty) || 0;
      totalVolumeMl += parseSizeMl(y.size) * qty;
    }
    if (totalVolumeMl <= 0) return '';
    if (totalVolumeMl >= 1000) {
      return ` (≈ ${formatNumber(totalVolumeMl / 1000, { minDecimals: 1, maxDecimals: 1 })} L)`;
    }
    return ` (≈ ${formatNumber(totalVolumeMl, { maxDecimals: 0 })} ml)`;
  })();

  // Recipes available for the selected product
  const productRecipes = boms.filter(b => {
    const bPid = typeof b.productId === 'object' ? b.productId._id : b.productId;
    return bPid === prodProductId;
  });

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Launch production batch"
      size="md"
      bodyPadding="compact"
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: 'Launch batch', onPress: onLaunch, primary: true, disabled: Boolean(formulaConversionError) },
      ]}
    >
          {prodError ? <Text style={styles.modalError}>{prodError}</Text> : null}
          {prodError.includes('manufacturing warehouse') ? (
            <Text style={styles.captionMuted}>
              Open Manufacturing → Units, press “Create production house” on this unit, then choose the product again.
            </Text>
          ) : null}
            <>
            <Text style={styles.inputLabel}>Select Finished Goods Product *</Text>
            <ResponsiveSelect
              value={prodProductId}
              placeholder="Choose finished goods product"
              searchPlaceholder="Search products by name or SKU..."
              searchable
              style={styles.pickerWrapper}
              options={products.filter(p => !p.parentId).map(p => ({
                value: p._id,
                label: p.sku ? `${p.name} · ${p.sku}` : p.name,
                description: p.size || p.category || ''
              }))}
              onChange={(val) => {
                setProdProductId(val);
                const productBoms = boms.filter(b => {
                  const bPid = typeof b.productId === 'object' ? b.productId._id : b.productId;
                  return bPid === val;
                });
                const activeBom = productBoms.find(b => b.isDefault) || productBoms[0];
                setProdBomId(activeBom ? activeBom._id : '');
                if (activeBom) {
                  setProdProductionType(activeBom.defaultProductionType || 'in_house');
                  setProdJobWorkMode(activeBom.defaultJobWorkMode || 'none');
                  setProdPackagingMode(activeBom.defaultPackagingMode || 'self_packed');
                  const jwId = activeBom.defaultJobWorkerId || '';
                  setProdJobWorkerId(jwId);
                  const matchV = vendors.find(v => v._id === jwId);
                  setProdJobWorkerName(matchV ? (matchV.company || matchV.name) : '');
                } else {
                  setProdProductionType('in_house');
                  setProdJobWorkMode('none');
                  setProdPackagingMode('self_packed');
                  setProdJobWorkerId('');
                  setProdJobWorkerName('');
                }
              }}
            />

            {productRecipes.length > 1 && (
              <>
                <Text style={styles.inputLabel}>Select Recipe *</Text>
                <ResponsiveSelect
                  value={prodBomId}
                  placeholder="Choose recipe"
                  searchPlaceholder="Search recipes..."
                  searchable
                  style={styles.pickerWrapper}
                  options={productRecipes.map(b => ({
                    value: b._id,
                    label: `${b.recipeName || 'Standard recipe'}${b.isDefault ? ' · Default' : ''}${b.isActive === false ? ' · Inactive' : ''}`
                  }))}
                  onChange={setProdBomId}
                />
              </>
            )}

            {productRecipes.length === 1 && (
              <Text style={styles.hintText}>
                 Recipe: <Text style={styles.strongPrimaryInline}>{productRecipes[0].recipeName || 'Standard Recipe'}</Text>
              </Text>
            )}

            {/* Size Variants — Multi-size batch planning */}
            {prodPlannedYields.length > 0 && (
              <View style={styles.sectionCard}>
                <Text style={styles.batchSectionTitle}>
                   Size Variants (Multi-Size Batch)
                </Text>
                <Text style={styles.sectionEyebrow}>
                  Enable the sizes you want to produce in this batch and enter quantities for each.
                </Text>
                {prodPlannedYields.map((yieldItem, idx) => {
                  const childProduct = products.find(p => p._id === yieldItem.productId);
                  return (
                    <View key={yieldItem.productId} style={styles.optionRow}>
                      <TouchableOpacity
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: yieldItem.enabled }}
                        accessibilityLabel={`Produce ${childProduct?.size || yieldItem.size || 'this size'}`}
                        onPress={() => {
                          const updated = [...prodPlannedYields];
                          updated[idx] = { ...updated[idx], enabled: !updated[idx].enabled };
                          if (updated[idx].enabled && !updated[idx].plannedQty) updated[idx].plannedQty = '100';
                          if (!updated[idx].enabled) updated[idx].plannedQty = '';
                          setProdPlannedYields(updated);
                        }}
                        style={[styles.checkBox, yieldItem.enabled && styles.checkBoxOn]}
                      >
                        {yieldItem.enabled && <Ionicons name="checkmark" size={14} color={colors.onPrimary} />}
                      </TouchableOpacity>
                      <Text style={styles.optionLabel}>
                        {childProduct?.size || yieldItem.size || 'Size'}
                      </Text>
                      <TextInput
                        style={[styles.input, { flex: 1, marginBottom: 0, opacity: yieldItem.enabled ? 1 : 0.4 }]}
                        placeholder="Qty"
                        placeholderTextColor={colors.text.muted}
                        value={yieldItem.plannedQty}
                        onChangeText={(v) => {
                          const updated = [...prodPlannedYields];
                          updated[idx] = { ...updated[idx], plannedQty: v };
                          setProdPlannedYields(updated);
                        }}
                        keyboardType="numeric"
                        editable={yieldItem.enabled}
                      />
                    </View>
                  );
                })}
                <View style={styles.sectionFooter}>
                  <Text style={styles.primaryStrong}>
                    Total: {computedTotalQty} units{computedVolumeLabel}
                  </Text>
                </View>
              </View>
            )}

            <Text style={styles.inputLabel}>Manufacturing Unit *</Text>
            <View style={styles.pickerWrapper}>
              <ResponsiveSelect
                value={prodManufacturingUnitId}
                onChange={setProdManufacturingUnitId}
                options={manufacturingUnits.map(m => ({ value: m._id, label: `${m.name} (${m.city || 'Default'})` }))}
                placeholder="Select manufacturing unit"
                searchable
              />
            </View>

            <Text style={styles.inputLabel}>Production Execution Type *</Text>
            <View style={styles.pickerWrapper}>
              <ResponsiveSelect
                value={prodProductionType}
                onChange={(val) => {
                  const next = val as 'in_house' | 'job_work';
                  setProdProductionType(next);
                  setProdJobWorkMode(next === 'in_house' ? 'none' : 'raw_materials_supplied');
                }}
                options={[
                  { value: 'in_house', label: 'In-House manufacturing' },
                  { value: 'job_work', label: 'Third-Party job work (outsourced)' },
                ]}
              />
            </View>

            {prodProductionType === 'job_work' && (
              <>
                <Text style={styles.inputLabel}>Job Worker (Contract Manufacturer) *</Text>
                <View style={styles.pickerWrapper}>
                  <ResponsiveSelect
                    value={prodJobWorkerId}
                    onChange={(val) => {
                      setProdJobWorkerId(val);
                      const vendor = vendors.find(v => v._id === val);
                      setProdJobWorkerName(vendor ? (vendor.company || vendor.name) : '');
                    }}
                    options={vendors.map(v => ({
                      value: v._id,
                      label: `${v.company || v.name}${v.manufacturingLicenseNo ? ` (Lic: ${v.manufacturingLicenseNo})` : ''}`,
                    }))}
                    placeholder="Choose job worker vendor"
                    searchable
                  />
                </View>

                <Text style={styles.inputLabel}>Job Work Mode *</Text>
                <View style={styles.pickerWrapper}>
                  <ResponsiveSelect
                    value={prodJobWorkMode}
                    onChange={(val) => setProdJobWorkMode(val as 'raw_materials_supplied' | 'direct_purchase' | 'none')}
                    options={[
                      { value: 'raw_materials_supplied', label: 'Raw materials supplied (we provide ingredients)' },
                      { value: 'direct_purchase', label: 'Direct purchase of finished bulk (vendor raw materials)' },
                    ]}
                  />
                </View>

                {prodJobWorkMode === 'raw_materials_supplied' && (
                  <>
                    <FormField label="Outward delivery challan reference No. (form 15/Rule 55)">
                      <TextInput
                        style={styles.input}
                        placeholder="e.g. CH-2026-045 / Outward Jobwork reference"
                        placeholderTextColor={colors.text.muted}
                        value={prodJobWorkerChallanRef}
                        onChangeText={setProdJobWorkerChallanRef}
                      />
                    </FormField>
                  </>
                )}

                <Text style={styles.inputLabel}>Packaging & Labeling *</Text>
                <View style={styles.pickerWrapper}>
                  <ResponsiveSelect
                    value={prodPackagingMode}
                    onChange={(val) => setProdPackagingMode(val as 'packed_by_vendor' | 'self_packed')}
                    options={[
                      { value: 'self_packed', label: 'Self-Packed (deduct bottles/labels/caps from our stock)' },
                      { value: 'packed_by_vendor', label: 'Packed by vendor (finished goods received fully boxed)' },
                    ]}
                  />
                </View>
              </>
            )}

            {prodPlannedYields.length > 0 ? (
              <>
                <Text style={styles.inputLabel}>Total Planned Yield {computedVolumeLabel || '(units)'}</Text>
                <View style={[styles.input, { justifyContent: 'center', backgroundColor: colors.bg.secondary }]}>
                  <Text style={styles.primaryTitle}>{computedTotalQty}</Text>
                </View>
              </>
            ) : (
              <>
                <FormField label={`Planned Yield Quantity (${getYieldUnitLabel()})`} required>
                  <TextInput style={styles.input} placeholder={`Planned output quantity (e.g. 500)`} placeholderTextColor={colors.text.muted} value={prodPlannedQty} onChangeText={setProdPlannedQty} keyboardType="numeric" />
                </FormField>
              </>
            )}

            <FormField label="Finished goods production batch no." required>
              <TextInput style={styles.input} placeholder="e.g. ABH-JUL26-01" placeholderTextColor={colors.text.muted} value={prodBatchNo} onChangeText={setProdBatchNo} />
            </FormField>

            <Text style={styles.inputLabel}>Shelf Life / Expiry *</Text>
            <View style={styles.inlineRowSpaced}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="e.g. 36"
                placeholderTextColor={colors.text.muted}
                value={prodExpiryMonths}
                onChangeText={setProdExpiryMonths}
                keyboardType="numeric"
              />
              <Text style={styles.secondaryLabel}>months</Text>
            </View>
            {computedExpiryDate ? (
              <View style={styles.metaRow}>
                <Ionicons name="calendar-outline" size={13} color={colors.success} />
                <Text style={styles.successStrong}>
                  Expires: {formatDate(computedExpiryDate, 'day')}
                  <Text style={styles.secondaryInline}>  (MFG date auto-set at batch completion)</Text>
                </Text>
              </View>
            ) : (
              <Text style={styles.mutedCaption}>Enter shelf life in months to auto-calculate expiry date</Text>
            )}

            {!isDirectPurchaseJobWork && (
              <Text style={styles.warningDisclaimer}>
                 Starting this batch will automatically deduct the corresponding raw material quantities from active stock batches (FIFO). If stocks are insufficient, the launch will be blocked.
              </Text>
            )}
            {isDirectPurchaseJobWork && prodPackagingMode === 'packed_by_vendor' && (
              <Text style={[styles.warningDisclaimer, { color: colors.primary, borderColor: withAlpha(colors.primary, 0.188), backgroundColor: colors.bg.secondary }]}>
                ℹ Under Direct Purchase Job Work, raw material stock deductions are skipped since ingredients are provided and processed by the third-party vendor.
              </Text>
            )}
            {isDirectPurchaseJobWork && prodPackagingMode === 'self_packed' && (
              <Text style={styles.warningDisclaimer}>
                 Under Direct Purchase Job Work, raw material ingredients are provided by the vendor, but packaging materials (bottles, caps, labels) will be deducted from your stock since packaging is self-packed.
              </Text>
            )}

            {formulaConversionError ? (
              <Text style={[styles.warningDisclaimer, { color: colors.danger, borderColor: withAlpha(colors.danger, 0.251) }]}>
                {formulaConversionError} Batch launch is blocked until the product size and BOM basis are compatible.
              </Text>
            ) : null}

            {previewIngredients.length > 0 && (
              <View style={styles.previewCard}>
                <Text style={styles.batchSectionTitle}>
                   Auto-Deduction Ingredients Preview:
                </Text>
                {previewIngredients.map((item, idx) => {
                  const isShortage = item.available < item.qtyNeeded;
                  return (
                    <View key={rowKey(item, idx)} style={[styles.previewRow, idx === previewIngredients.length - 1 && styles.previewRowLast]}>
                      <View style={styles.previewName}>
                        <Text style={styles.bodyPrimary}>
                          {item.itemType === 'packaging' ? '' : ''} {item.name}{' '}
                          <Text style={styles.mutedEyebrow}>
                            ({item.ratioLabel})
                          </Text>
                        </Text>
                        <Text style={[styles.previewEyebrow, isShortage && styles.previewEyebrowShort]}>
                          Available in Unit: {formatNumber(item.available, { minDecimals: 2, maxDecimals: 2 })} {item.unit}
                        </Text>
                      </View>
                      <View style={styles.amountCell}>
                        <Text style={[styles.bodyStrong, isShortage && styles.previewValueShort]}>
                          {formatNumber(item.qtyNeeded, { minDecimals: 2, maxDecimals: 2 })} {item.unit}
                        </Text>
                        {isShortage && (
                          <View style={styles.shortageChip}>
                            <Text style={styles.dangerEyebrowStrong}>Shortage</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
            </>
    </AppModal>
  );
}
