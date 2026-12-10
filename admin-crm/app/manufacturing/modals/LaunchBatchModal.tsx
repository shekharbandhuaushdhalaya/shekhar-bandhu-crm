import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import { ResponsiveSelect } from './../../../components/ResponsiveSelect';
import React from 'react';
import { View, Modal, ScrollView, Pressable, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { RawMaterial, BillOfMaterials, Vendor, ManufacturingUnit } from '../../../utils/api';
import { FormField } from '../../../components/FormField';
import { Radius, Spacing } from '../../../constants/theme';

interface PlannedYield { productId: string; plannedQty: string; size: string; enabled: boolean; }

interface Props {
  visible: boolean;
  products: any[];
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
  visible, products, vendors, manufacturingUnits, boms, materials,
  prodProductId, setProdProductId, prodBomId, setProdBomId,
  prodPlannedQty, setProdPlannedQty,
  prodBatchNo, setProdBatchNo, prodExpiryMonths, setProdExpiryMonths, prodProductionType, setProdProductionType,
  prodJobWorkMode, setProdJobWorkMode, prodPackagingMode, setProdPackagingMode,
  prodJobWorkerId, setProdJobWorkerId, prodJobWorkerName, setProdJobWorkerName,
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
      return ` (≈ ${(totalVolumeMl / 1000).toFixed(1)} L)`;
    }
    return ` (≈ ${totalVolumeMl.toFixed(0)} ml)`;
  })();

  // Recipes available for the selected product
  const productRecipes = boms.filter(b => {
    const bPid = b.productId && typeof b.productId === 'object' ? (b.productId as any)._id : b.productId;
    return bPid === prodProductId;
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Launch Production Batch</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={20} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          {prodError ? <Text style={styles.modalError}>{prodError}</Text> : null}
          <ScrollView style={styles.modalForm} keyboardShouldPersistTaps="handled">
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
                  const bPid = b.productId && typeof b.productId === 'object' ? (b.productId as any)._id : b.productId;
                  return bPid === val;
                });
                const activeBom = productBoms.find(b => b.isDefault) || productBoms[0];
                setProdBomId(activeBom ? activeBom._id : '');
                if (activeBom) {
                  setProdProductionType((activeBom as any).defaultProductionType || 'in_house');
                  setProdJobWorkMode((activeBom as any).defaultJobWorkMode || 'none');
                  setProdPackagingMode((activeBom as any).defaultPackagingMode || 'self_packed');
                  const jwId = (activeBom as any).defaultJobWorkerId ? ((activeBom as any).defaultJobWorkerId._id || (activeBom as any).defaultJobWorkerId) : '';
                  setProdJobWorkerId(jwId);
                  const matchV = vendors.find(v => v._id === jwId);
                  setProdJobWorkerName(matchV ? ((matchV as any).company || matchV.name) : '');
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
                    label: `${b.recipeName || 'Standard Recipe'}${b.isDefault ? ' · Default' : ''}${b.isActive === false ? ' · Inactive' : ''}`
                  }))}
                  onChange={setProdBomId}
                />
              </>
            )}

            {productRecipes.length === 1 && (
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginBottom: 12, marginTop: -4 }}>
                 Recipe: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{productRecipes[0].recipeName || 'Standard Recipe'}</Text>
              </Text>
            )}

            {/* Size Variants — Multi-size batch planning */}
            {prodPlannedYields.length > 0 && (
              <View style={{ marginBottom: 12, padding: 10, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>
                   Size Variants (Multi-Size Batch)
                </Text>
                <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.sm }}>
                  Enable the sizes you want to produce in this batch and enter quantities for each.
                </Text>
                {prodPlannedYields.map((yieldItem, idx) => {
                  const childProduct = products.find(p => p._id === yieldItem.productId);
                  return (
                    <View key={yieldItem.productId} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: 6 }}>
                      <TouchableOpacity
                        onPress={() => {
                          const updated = [...prodPlannedYields];
                          updated[idx] = { ...updated[idx], enabled: !updated[idx].enabled };
                          if (updated[idx].enabled && !updated[idx].plannedQty) updated[idx].plannedQty = '100';
                          if (!updated[idx].enabled) updated[idx].plannedQty = '';
                          setProdPlannedYields(updated);
                        }}
                        style={{ width: 22, height: 22, borderRadius: Radius.xs, borderWidth: 1.5, borderColor: yieldItem.enabled ? colors.primary : colors.border, backgroundColor: yieldItem.enabled ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}
                      >
                        {yieldItem.enabled && <Ionicons name="checkmark" size={14} color="#fff" />}
                      </TouchableOpacity>
                      <Text style={{ ...Typography.bodySm, flex: 1, color: colors.text.primary }}>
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
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 6, borderTopWidth: 0.5, borderTopColor: colors.border, marginTop: Spacing.xs }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>
                    Total: {computedTotalQty} units{computedVolumeLabel}
                  </Text>
                </View>
              </View>
            )}

            <Text style={styles.inputLabel}>Manufacturing Unit *</Text>
            <View style={styles.pickerWrapper}>
              {Platform.OS === 'web' ? (
                <select
                  value={prodManufacturingUnitId}
                  onChange={(e: any) => setProdManufacturingUnitId(e.target.value)}
                  style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
                >
                  <option value="">-- Select Manufacturing Unit --</option>
                  {manufacturingUnits.map(m => <option key={m._id} value={m._id}>{m.name} ({(m as any).city || 'Default'})</option>)}
                </select>
              ) : (
                <TextInput style={styles.input} placeholder="Manufacturing Unit ID" value={prodManufacturingUnitId} onChangeText={setProdManufacturingUnitId} />
              )}
            </View>

            <Text style={styles.inputLabel}>Production Execution Type *</Text>
            <View style={styles.pickerWrapper}>
              {Platform.OS === 'web' ? (
                <select
                  value={prodProductionType}
                  onChange={(e: any) => {
                    const val = e.target.value;
                    setProdProductionType(val);
                    if (val === 'in_house') setProdJobWorkMode('none');
                    else setProdJobWorkMode('raw_materials_supplied');
                  }}
                  style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
                >
                  <option value="in_house">In-House Manufacturing</option>
                  <option value="job_work">Third-Party Job Work (Outsourced)</option>
                </select>
              ) : (
                <TextInput style={styles.input} placeholder="in_house or job_work" value={prodProductionType} onChangeText={(val: any) => setProdProductionType(val)} />
              )}
            </View>

            {prodProductionType === 'job_work' && (
              <>
                <Text style={styles.inputLabel}>Job Worker (Contract Manufacturer) *</Text>
                <View style={styles.pickerWrapper}>
                  {Platform.OS === 'web' ? (
                    <select
                      value={prodJobWorkerId}
                      onChange={(e: any) => {
                        const val = e.target.value;
                        setProdJobWorkerId(val);
                        const matchingV = vendors.find(v => v._id === val);
                        setProdJobWorkerName(matchingV ? ((matchingV as any).company || matchingV.name) : '');
                      }}
                      style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
                    >
                      <option value="">-- Choose Job Worker Vendor --</option>
                      {vendors.map(v => (
                        <option key={v._id} value={v._id}>{(v as any).company || v.name} {(v as any).manufacturingLicenseNo ? `(Lic: ${(v as any).manufacturingLicenseNo})` : ''}</option>
                      ))}
                    </select>
                  ) : (
                    <TextInput style={styles.input} placeholder="Job Worker ID" value={prodJobWorkerId} onChangeText={setProdJobWorkerId} />
                  )}
                </View>

                <Text style={styles.inputLabel}>Job Work Mode *</Text>
                <View style={styles.pickerWrapper}>
                  {Platform.OS === 'web' ? (
                    <select
                      value={prodJobWorkMode}
                      onChange={(e: any) => setProdJobWorkMode(e.target.value)}
                      style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
                    >
                      <option value="raw_materials_supplied">Raw Materials Supplied (We Provide Ingredients)</option>
                      <option value="direct_purchase">Direct Purchase of Finished Bulk (Vendor Raw Materials)</option>
                    </select>
                  ) : (
                    <TextInput style={styles.input} placeholder="raw_materials_supplied or direct_purchase" value={prodJobWorkMode} onChangeText={(val: any) => setProdJobWorkMode(val)} />
                  )}
                </View>

                {prodJobWorkMode === 'raw_materials_supplied' && (
                  <>
                    <FormField label="Outward Delivery Challan Reference No. (Form 15/Rule 55)">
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
                  {Platform.OS === 'web' ? (
                    <select
                      value={prodPackagingMode}
                      onChange={(e: any) => setProdPackagingMode(e.target.value)}
                      style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}
                    >
                      <option value="self_packed">Self-Packed (Deduct Bottles/Labels/Caps from our Stock)</option>
                      <option value="packed_by_vendor">Packed by Vendor (Finished Goods Received fully Boxed)</option>
                    </select>
                  ) : (
                    <TextInput style={styles.input} placeholder="self_packed or packed_by_vendor" value={prodPackagingMode} onChangeText={(val: any) => setProdPackagingMode(val)} />
                  )}
                </View>
              </>
            )}

            {prodPlannedYields.length > 0 ? (
              <>
                <Text style={styles.inputLabel}>Total Planned Yield {computedVolumeLabel || '(units)'}</Text>
                <View style={[styles.input, { justifyContent: 'center', backgroundColor: colors.bg.secondary }]}>
                  <Text style={{ ...Typography.body, fontWeight: '600', color: colors.primary }}>{computedTotalQty}</Text>
                </View>
              </>
            ) : (
              <>
                <FormField label={`Planned Yield Quantity (${getYieldUnitLabel()})`} required>
                  <TextInput style={styles.input} placeholder={`Planned output quantity (e.g. 500)`} placeholderTextColor={colors.text.muted} value={prodPlannedQty} onChangeText={setProdPlannedQty} keyboardType="numeric" />
                </FormField>
              </>
            )}

            <FormField label="Finished Goods Production Batch No." required>
              <TextInput style={styles.input} placeholder="e.g. ABH-JUL26-01" placeholderTextColor={colors.text.muted} value={prodBatchNo} onChangeText={setProdBatchNo} />
            </FormField>

            <Text style={styles.inputLabel}>Shelf Life / Expiry *</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: Spacing.xs }}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="e.g. 36"
                placeholderTextColor={colors.text.muted}
                value={prodExpiryMonths}
                onChangeText={setProdExpiryMonths}
                keyboardType="numeric"
              />
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary, minWidth: 50 }}>months</Text>
            </View>
            {computedExpiryDate ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12, paddingHorizontal: 2 }}>
                <Ionicons name="calendar-outline" size={13} color={colors.success} />
                <Text style={{ ...Typography.bodySm, color: colors.success, fontWeight: '600' }}>
                  Expires: {computedExpiryDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  <Text style={{ fontWeight: '400', color: colors.text.secondary }}>  (MFG date auto-set at batch completion)</Text>
                </Text>
              </View>
            ) : (
              <Text style={{ ...Typography.caption, color: colors.text.muted, marginBottom: 12 }}>Enter shelf life in months to auto-calculate expiry date</Text>
            )}

            {!isDirectPurchaseJobWork && (
              <Text style={styles.warningDisclaimer}>
                 Starting this batch will automatically deduct the corresponding raw material quantities from active stock batches (FIFO). If stocks are insufficient, the launch will be blocked.
              </Text>
            )}
            {isDirectPurchaseJobWork && prodPackagingMode === 'packed_by_vendor' && (
              <Text style={[styles.warningDisclaimer, { color: colors.primary, borderColor: colors.primary + '30', backgroundColor: colors.primary + '08' }]}>
                ℹ Under Direct Purchase Job Work, raw material stock deductions are skipped since ingredients are provided and processed by the third-party vendor.
              </Text>
            )}
            {isDirectPurchaseJobWork && prodPackagingMode === 'self_packed' && (
              <Text style={styles.warningDisclaimer}>
                 Under Direct Purchase Job Work, raw material ingredients are provided by the vendor, but packaging materials (bottles, caps, labels) will be deducted from your stock since packaging is self-packed.
              </Text>
            )}

            {formulaConversionError ? (
              <Text style={[styles.warningDisclaimer, { color: colors.danger, borderColor: colors.danger + '40' }]}>
                {formulaConversionError} Batch launch is blocked until the product size and BOM basis are compatible.
              </Text>
            ) : null}

            {previewIngredients.length > 0 && (
              <View style={{ marginTop: Spacing.md, padding: 12, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>
                   Auto-Deduction Ingredients Preview:
                </Text>
                {previewIngredients.map((item, idx) => {
                  const isShortage = item.available < item.qtyNeeded;
                  return (
                    <View key={idx} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: idx === previewIngredients.length - 1 ? 0 : 0.5, borderBottomColor: colors.border }}>
                      <View style={{ flex: 1, marginRight: Spacing.sm }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>
                          {item.itemType === 'packaging' ? '' : ''} {item.name}{' '}
                          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>
                            ({item.ratioLabel})
                          </Text>
                        </Text>
                        <Text style={{ ...Typography.eyebrow, color: isShortage ? colors.danger : colors.text.secondary, marginTop: 2 }}>
                          Available in Unit: {item.available.toFixed(2)} {item.unit}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: isShortage ? colors.danger : colors.text.primary }}>
                          {item.qtyNeeded.toFixed(2)} {item.unit}
                        </Text>
                        {isShortage && (
                          <View style={{ backgroundColor: colors.danger + '15', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, marginTop: Spacing.xs }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.danger, fontWeight: '600' }}>Shortage</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>
          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.submitBtn} onPress={onLaunch} disabled={Boolean(formulaConversionError)}>
              <Text style={styles.submitBtnText}>Launch Batch</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
