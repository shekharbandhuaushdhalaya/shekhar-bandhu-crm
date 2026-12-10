import { FormField } from '../../../components/FormField';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import React from 'react';
import { View, Modal, ScrollView, Pressable, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { BatchProduction, Warehouse } from '../../../utils/api';
import { Radius, Spacing } from '../../../constants/theme';

interface QcYield { productId: string; actualYieldQty: string; packing: string; }

interface Props {
  visible: boolean;
  selectedBatchRun: BatchProduction | null;
  warehouses: Warehouse[];
  products: any[];
  qcYieldQty: string; setQcYieldQty: (v: string) => void;
  qcPacking: string; setQcPacking: (v: string) => void;
  qcWasteQty: string; setQcWasteQty: (v: string) => void;
  qcWasteReason: string; setQcWasteReason: (v: string) => void;
  qcNotes: string; setQcNotes: (v: string) => void;
  qcJobWorkerCertificateRef: string; setQcJobWorkerCertificateRef: (v: string) => void;
  qcCoaDocumentRef: string; setQcCoaDocumentRef: (v: string) => void;
  qcJobWorkCharges: string; setQcJobWorkCharges: (v: string) => void;
  qcWarehouseId: string; setQcWarehouseId: (v: string) => void;
  qcError: string;
  qcEnableSplit: boolean; setQcEnableSplit: (v: boolean) => void;
  qcYields: QcYield[];
  onClose: () => void;
  onComplete: () => void;
  onAddQcYieldRow: () => void;
  onRemoveQcYieldRow: (i: number) => void;
  onQcYieldChange: (i: number, key: 'productId' | 'actualYieldQty' | 'packing', val: string) => void;
}

export default function QCSignoffModal({
  visible, selectedBatchRun, warehouses, products,
  qcYieldQty, setQcYieldQty, qcPacking, setQcPacking,
  qcWasteQty, setQcWasteQty, qcWasteReason, setQcWasteReason,
  qcNotes, setQcNotes,
  qcJobWorkerCertificateRef, setQcJobWorkerCertificateRef,
  qcCoaDocumentRef, setQcCoaDocumentRef, qcJobWorkCharges, setQcJobWorkCharges,
  qcWarehouseId, setQcWarehouseId, qcError,
  qcEnableSplit, setQcEnableSplit, qcYields,
  onClose, onComplete, onAddQcYieldRow, onRemoveQcYieldRow, onQcYieldChange
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  // Only show products that were planned at batch launch (from plannedYields)
  const plannedProductIds = selectedBatchRun && (selectedBatchRun as any).plannedYields?.length > 0
    ? (selectedBatchRun as any).plannedYields.map((y: any) =>
        typeof y.productId === 'object' ? (y.productId as any)._id || y.productId : y.productId
      )
    : null;
  const splitProducts = plannedProductIds
    ? products.filter(p => plannedProductIds.includes(p._id))
    : products;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Manufacturing Completion</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={20} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          {qcError ? <Text style={styles.modalError}>{qcError}</Text> : null}
          <ScrollView style={styles.modalForm} keyboardShouldPersistTaps="handled">
            <Text style={styles.warningDisclaimer}>This step records manufacturing output and creates a controlled production-transfer Challan. Finished-product QC testing, independent QA disposition and market release are separate steps after completion.</Text>

            <FormField label="Actual Output Yield Size (units) *">
              <TextInput style={styles.input} placeholder="e.g. 498" placeholderTextColor={colors.text.muted} value={qcYieldQty} onChangeText={setQcYieldQty} keyboardType="numeric" />
            </FormField>

            {/* Planned Sizes summary (multi-size batches) */}
            {selectedBatchRun && (selectedBatchRun as any).plannedYields?.length > 0 && (
              <View style={{ backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, padding: 10, marginBottom: 10 }}>
                <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.primary, marginBottom: 6 }}>Planned Sizes at Launch:</Text>
                <View style={{ gap: Spacing.xs }}>
                  {((selectedBatchRun as any).plannedYields as any[]).map((py: any, idx: number) => {
                    const prodId = typeof py.productId === 'object' ? (py.productId as any)._id : py.productId;
                    const prod = products.find(p => p._id === prodId);
                    return (
                      <View key={idx} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: Spacing.xs }}>
                        <Text style={{ ...Typography.caption, color: colors.text.secondary }}>{prod ? `${prod.name} (${prod.size || 'Std'})` : prodId}</Text>
                        <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.primary }}>{py.plannedQty} units</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Split Yield Toggle (Only for multi-size variant batches) */}
            {selectedBatchRun && (selectedBatchRun as any).plannedYields?.length > 1 && (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 12 }}>
                  <Text style={[styles.inputLabel, { marginBottom: 0 }]}>Split Yield into Multiple Sizes / Packages?</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[{ val: true, label: 'Yes' }, { val: false, label: 'No' }].map(({ val, label }) => (
                      <TouchableOpacity
                        key={label}
                        onPress={() => setQcEnableSplit(val)}
                        style={{
                          minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1,
                          backgroundColor: qcEnableSplit === val ? (val ? colors.primary : colors.text.muted) : colors.bg.secondary,
                          borderColor: qcEnableSplit === val ? (val ? colors.primary : colors.text.muted) : colors.border
                        }}
                      >
                        <Text style={{ ...Typography.caption, fontWeight: '600', color: qcEnableSplit === val ? '#fff' : colors.text.secondary }}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {qcEnableSplit && (
                  <View style={{ marginBottom: Spacing.md }}>
                    <Text style={[styles.formIngredientsTitle, { ...Typography.bodySm, marginBottom: Spacing.sm }]}>Split Quantities across Products:</Text>
                    {qcYields.map((item, idx) => (
                      <View key={idx} style={[styles.bomIngredientInputRow, { gap: 6 }]}>
                        <View style={[styles.pickerWrapper, { flex: 2, marginBottom: 0 }]}>
                          {Platform.OS === 'web' ? (
                            <select value={item.productId} onChange={(e: any) => onQcYieldChange(idx, 'productId', e.target.value)} style={{ ...Typography.caption, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}>
                              <option value="">-- Choose Product/Size --</option>
                              {splitProducts.map(p => <option key={p._id} value={p._id}>{p.name} ({p.size || 'Std'})</option>)}
                            </select>
                          ) : (
                            <TextInput style={styles.input} placeholder="Product ID" value={item.productId} onChangeText={(val) => onQcYieldChange(idx, 'productId', val)} />
                          )}
                        </View>
                        <TextInput style={[styles.input, { flex: 1.2, marginBottom: 0 }]} placeholder="Qty (pcs)" placeholderTextColor={colors.text.muted} value={item.actualYieldQty} onChangeText={(val) => onQcYieldChange(idx, 'actualYieldQty', val)} keyboardType="numeric" />
                        <TouchableOpacity style={styles.removeRowBtn} onPress={() => onRemoveQcYieldRow(idx)}>
                          <Ionicons name="remove-circle" size={20} color={colors.danger} />
                        </TouchableOpacity>
                      </View>
                    ))}
                    <TouchableOpacity style={[styles.addIngredientRowBtn, { marginTop: Spacing.sm }]} onPress={onAddQcYieldRow}>
                      <Ionicons name="add" size={16} color={colors.primary} />
                      <Text style={styles.addIngredientRowBtnText}>Add Split Package</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}

            <FormField label="Target Storage Warehouse (Finished Goods) *">
            <View style={styles.pickerWrapper}>
              {Platform.OS === 'web' ? (
                <select value={qcWarehouseId} onChange={(e: any) => setQcWarehouseId(e.target.value)} style={{ ...Typography.bodySm, flex: 1, padding: Spacing.sm, backgroundColor: 'transparent', border: 'none', color: colors.text.primary }}>
                  <option value="">-- Choose Warehouse --</option>
                  {warehouses.map(w => <option key={w._id} value={w._id}>{w.name} ({(w as any).city || 'Default'})</option>)}
                </select>
              ) : (
                <TextInput style={styles.input} placeholder="Warehouse ID" value={qcWarehouseId} onChangeText={setQcWarehouseId} />
              )}
            </View>
            </FormField>

            <FormField label="Waste / Shrinkage Quantity">
              <TextInput style={styles.input} placeholder="e.g. 2 (leave empty to auto-calculate)" placeholderTextColor={colors.text.muted} value={qcWasteQty} onChangeText={setQcWasteQty} keyboardType="numeric" />
            </FormField>

            <FormField label="Waste / Variance Reason">
              <TextInput style={styles.input} placeholder="e.g. Drying loss, spillage, QC rejects" placeholderTextColor={colors.text.muted} value={qcWasteReason} onChangeText={setQcWasteReason} />
            </FormField>

            {selectedBatchRun && selectedBatchRun.productionType === 'job_work' && (
              <View style={{ backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, padding: 12, marginVertical: 14 }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>Job-work completion references</Text>
                <FormField label="Job Worker Batch Certificate No. *">
                  <TextInput style={styles.input} placeholder="e.g. JW-CERT-88762" placeholderTextColor={colors.text.muted} value={qcJobWorkerCertificateRef} onChangeText={setQcJobWorkerCertificateRef} />
                </FormField>
                <FormField label="Certificate of Analysis (CoA) document reference">
                  <TextInput style={styles.input} placeholder="Document reference" placeholderTextColor={colors.text.muted} value={qcCoaDocumentRef} onChangeText={setQcCoaDocumentRef} />
                </FormField>
                <FormField label="Job-work processing service charges (₹)">
                  <TextInput style={styles.input} placeholder="e.g. 5000" placeholderTextColor={colors.text.muted} value={qcJobWorkCharges} onChangeText={setQcJobWorkCharges} keyboardType="numeric" />
                </FormField>
              </View>
            )}

            <FormField label="Manufacturing completion notes">
              <TextInput style={[styles.input, { height: 80, paddingVertical: Spacing.sm }]} placeholder="Enter quality verification notes..." placeholderTextColor={colors.text.muted} value={qcNotes} onChangeText={setQcNotes} multiline numberOfLines={3} />
            </FormField>

            <Text style={styles.warningDisclaimer}>
               Completion does not approve QC or release stock for sale. Finished goods remain market-blocked until independent QC and QA release are complete.
            </Text>
          </ScrollView>
          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.submitBtn} onPress={onComplete}>
              <Text style={styles.submitBtnText}>Complete Batch & Create Transfer</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
