import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { CustomDatePicker } from '../../../../components/CustomDatePicker';
import { Invoice, Vendor } from '../../../../utils/api';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Radius, Typography, Shadows } from '../../../../constants/theme';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { formatNumber } from '../../../../utils/format';
import { rowTotal } from '../../../../utils/invoiceLineModel';
import { useAddPurchaseInvoiceForm } from './useAddPurchaseInvoiceForm';

export default function AddInvoiceModal({ visible, onClose, onSaved, invoiceToEdit }: { visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null }) {
  const {
    invoiceNo,
    setInvoiceNo,
    date,
    setDate,
    supplierName,
    setSupplierName,
    status,
    setStatus,
    mode,
    setMode,
    freightAmount,
    setFreightAmount,
    cartageAmount,
    setCartageAmount,
    transport,
    setTransport,
    vehicleNo,
    setVehicleNo,
    ewayBillNo,
    setEwayBillNo,
    internalFreightExpense,
    setInternalFreightExpense,
    showTermsDropdown,
    setShowTermsDropdown,
    vendors,
    showVendorDropdown,
    setShowVendorDropdown,
    setWarehouseId,
    unitSearch,
    setUnitSearch,
    showWarehouseDropdown,
    setShowWarehouseDropdown,
    showDatePicker,
    rows,
    setRows,
    colors,
    showToast,
    computedCGST,
    computedSGST,
    computedIGST,
    computedTotal,
    styles,
    filteredVendors,
    filteredUnits,
    handleSelectVendor,
    addRow,
    removeRow,
    updateRowProductSearch,
    selectableItems,
    materialTypeLabel,
    handleSelectRowItem,
    isIntraState,
    itemsBaseTotal,
    freightVal,
    cartageVal,
    totalBase,
    totalGstAmount,
    handleSave,
  } = useAddPurchaseInvoiceForm({ visible, onClose, onSaved, invoiceToEdit });

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={invoiceToEdit ? 'Edit Purchase Invoice' : 'New Purchase Invoice'}
      subtitle={invoiceToEdit ? invoiceNo : undefined}
      size="full"
      keyboardAvoiding
      bodyStyle={{ padding: Spacing.lg }}
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: 'Save invoice', primary: true, onPress: handleSave },
      ]}
    >
      {(showWarehouseDropdown || showVendorDropdown || showTermsDropdown || rows.some(r => r.showProductDropdown || r.showGstDropdown)) && (
        <Pressable
          style={[
            StyleSheet.absoluteFill,
            { zIndex: showWarehouseDropdown ? 1019 : (showVendorDropdown ? 1009 : (showTermsDropdown ? 1005 : 999)) }
          ]}
          onPress={() => {
            setShowWarehouseDropdown(false);
            setShowVendorDropdown(false);
            setShowTermsDropdown(false);
            setRows(prev => prev.map(r => ({ ...r, showProductDropdown: false, showGstDropdown: false })));
          }}
        />
      )}

      {/* 1. Supplier Name & Destination Unit in 1 Row */}
      <View style={{ flexDirection: 'row', gap: Spacing.compact, marginBottom: Spacing.md, zIndex: (showVendorDropdown || showWarehouseDropdown) ? 3000 : 100 }}>
        {/* Supplier Name */}
        <View style={[styles.formGroup, { flex: 1, zIndex: showVendorDropdown ? 3005 : 100, marginBottom: 0 }]}>
          <Text style={styles.formLabel}>Supplier Name *</Text>
          <View style={styles.customSearchSelectContainer}>
            <View style={styles.formInput}>
              <Ionicons name="person" size={16} color={colors.text.muted} />
              <TextInput
                style={styles.formInputText}
                placeholder="Search and select supplier..."
                placeholderTextColor={colors.text.muted}
                value={supplierName}
                onChangeText={(val) => {
                  setSupplierName(val);
                  setShowVendorDropdown(true);
                }}
                onFocus={() => setShowVendorDropdown(true)}
              />
              {supplierName ? (
                <TouchableOpacity onPress={() => { setSupplierName(''); setShowVendorDropdown(true); }}>
                  <Ionicons name="close-circle" size={18} color={colors.text.muted} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {showVendorDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }} keyboardShouldPersistTaps="handled">
                {filteredVendors.map(v => {
                  const vName = v.company || v.name;
                  const isNonGst = !v.gstin || !v.gstin.trim() || (v as any).recordTracking === 'cash_ledger';
                  return (
                    <TouchableOpacity
                      key={v._id}
                      style={styles.customSelectItem}
                      onPress={() => handleSelectVendor(v)}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={styles.customSelectItemText}>{vName}</Text>
                        {isNonGst ? (
                          <View style={{ backgroundColor: colors.warning + '18', paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.warning }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.warning }}> Non-GST</Text>
                          </View>
                        ) : (
                          <View style={{ backgroundColor: colors.success + '18', paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.success }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.success }}> GST Vendor</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.customSelectItemSubtext}>
                        {v.gstin ? `GSTIN: ${v.gstin}` : 'Non-GST Supplier'}
                        {v.state ? ` | State: ${v.state}` : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {filteredVendors.length === 0 && (
                  <View style={{ padding: Spacing.compact }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' }}>
                      No suppliers found (typing custom name)
                    </Text>
                  </View>
                )}
                <TouchableOpacity
                  style={[styles.customSelectItem, { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary }]}
                  onPress={() => setShowVendorDropdown(false)}
                >
                  <Text style={[styles.customSelectItemText, { color: colors.primary, textAlign: 'center' }]}>
                     Use typed custom name
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </View>

        {/* Destination Manufacturing Unit */}
        <View style={[styles.formGroup, { flex: 1, zIndex: showWarehouseDropdown ? 3005 : 100, marginBottom: 0 }]}>
          <Text style={styles.formLabel}>Destination Manufacturing Unit *</Text>
          <View style={styles.customSearchSelectContainer}>
            <View style={styles.formInput}>
              <Ionicons name="business" size={16} color={colors.text.muted} />
              <TextInput
                style={styles.formInputText}
                placeholder="Search and select manufacturing unit..."
                placeholderTextColor={colors.text.muted}
                value={unitSearch}
                onChangeText={(val) => {
                  setUnitSearch(val);
                  setShowWarehouseDropdown(true);
                }}
                onFocus={() => setShowWarehouseDropdown(true)}
              />
              {unitSearch ? (
                <TouchableOpacity onPress={() => { setUnitSearch(''); setWarehouseId(''); setShowWarehouseDropdown(true); }}>
                  <Ionicons name="close-circle" size={18} color={colors.text.muted} />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => setShowWarehouseDropdown(!showWarehouseDropdown)}>
                  <Ionicons name={showWarehouseDropdown ? "chevron-up" : "chevron-down"} size={18} color={colors.text.muted} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {showWarehouseDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }} keyboardShouldPersistTaps="handled">
                {filteredUnits.map(m => (
                  <TouchableOpacity
                    key={m._id}
                    style={styles.customSelectItem}
                    onPress={() => {
                      setWarehouseId(m._id);
                      setUnitSearch(m.name);
                      setShowWarehouseDropdown(false);
                    }}
                  >
                    <Text style={[styles.customSelectItemText, { color: colors.primary, fontWeight: '600' }]}> {m.name}</Text>
                    <Text style={styles.customSelectItemSubtext}>{m.city ? `${m.city}, ${m.state || ''}` : 'Factory Unit'}</Text>
                  </TouchableOpacity>
                ))}
                {filteredUnits.length === 0 && (
                  <View style={{ padding: Spacing.compact }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' }}>
                      No matching manufacturing units found
                    </Text>
                  </View>
                )}
              </ScrollView>
            </View>
          )}
        </View>
      </View>

      {/* 2. Ledger Mode, Invoice Number, Date in 1 Row */}
      <View style={{ flexDirection: 'row', gap: Spacing.compact, marginBottom: Spacing.md, zIndex: showDatePicker ? 3100 : 10 }}>
        {/* Billing Mode Switch */}
        {(() => {
          const selectedVend = vendors.find(v => (v.company || v.name).toLowerCase() === supplierName.trim().toLowerCase() || (v.displayName || v.registeredName || '').toLowerCase() === supplierName.trim().toLowerCase());
          const isNonGstVendor = selectedVend ? (!selectedVend.gstin || !selectedVend.gstin.trim() || (selectedVend as any).recordTracking === 'cash_ledger') : false;

          return (
            <View style={[styles.formGroup, { flex: 1.2, marginBottom: 0 }]}>
              <Text style={styles.formLabel}>Ledger Purchase Mode *</Text>
              <View style={[styles.modeSelector, { marginTop: 0, marginBottom: 0 }]}>
                <TouchableOpacity
                  style={[
                    styles.modeBtn,
                    mode === 'regular' && { backgroundColor: colors.primary + '18', borderColor: colors.primary },
                    isNonGstVendor && { opacity: 0.5, backgroundColor: colors.bg.secondary }
                  ]}
                  onPress={() => {
                    if (isNonGstVendor) {
                      showToast(`"Regular GST Purchase" cannot be selected because ${selectedVend?.company || selectedVend?.name || 'this vendor'} is not registered for GST (no GSTIN provided). Non-GST / Cash Purchase will be used.`, 'error');
                      setMode('cash');
                      return;
                    }
                    setMode('regular');
                  }}
                >
                  <Text style={[styles.modeBtnText, { ...Typography.caption }, mode === 'regular' && { color: colors.primary, fontWeight: '600' }, isNonGstVendor && { color: colors.text.muted }]} numberOfLines={1}>
                     Regular GST {isNonGstVendor ? '(Off)' : ''}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modeBtn,
                    mode === 'cash' && { backgroundColor: colors.warning + '18', borderColor: colors.warning }
                  ]}
                  onPress={() => setMode('cash')}
                >
                  <Text style={[styles.modeBtnText, { ...Typography.caption }, mode === 'cash' && { color: colors.warning, fontWeight: '600' }]} numberOfLines={1}>
                     Non-GST / Cash
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })()}

        {/* Invoice / Bill Ref No */}
        <View style={[styles.formGroup, { flex: 1, marginBottom: 0 }]}>
          <Text style={styles.formLabel}>{mode === 'regular' ? 'Invoice Number *' : 'Ref / Bill Number'}</Text>
          <View style={styles.formInput}>
            <Ionicons name="barcode" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder={mode === 'regular' ? "e.g. INV-PURCH-8012" : "e.g. CASH-BILL-01"} placeholderTextColor={colors.text.muted} value={invoiceNo} onChangeText={setInvoiceNo} />
          </View>
        </View>

        {/* Purchase Date */}
        <View style={[styles.formGroup, { flex: 1, marginBottom: 0 }]}>
          <Text style={styles.formLabel}>Purchase Date *</Text>
          <CustomDatePicker
            value={date}
            onChange={setDate}
            placeholder="Select Date"
          />
        </View>
      </View>

      {/* Items Breakdown Table Card */}
      <View style={{
        backgroundColor: colors.bg.card,
        borderRadius: Radius.lg,
        borderWidth: 1,
        borderColor: colors.border,
        padding: Spacing.md,
        marginBottom: Spacing.md,
        ...Shadows.floating,
        zIndex: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? 2500 : 50
      }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.compact, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
            <Ionicons name="cube-outline" size={18} color={colors.primary} />
            <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>Items Breakdown *</Text>
          </View>
          <View style={{ backgroundColor: colors.primary + '12', paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.primary + '25' }}>
            <Text style={{ ...Typography.caption, color: colors.primary }}>{rows.length} {rows.length === 1 ? 'Line Item' : 'Line Items'}</Text>
          </View>
        </View>

        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={true} 
          style={{ 
            width: '100%', 
            zIndex: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? 2600 : 1
          }}
          contentContainerStyle={{ minHeight: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? Math.max(350, rows.length * 55 + 180) : 220, flexGrow: 1 }}
        >
          <View style={{ width: '100%', minWidth: 1050, minHeight: 220 }}>
            {/* Header Row */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: Spacing.snug,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              paddingVertical: Spacing.snug,
              paddingHorizontal: Spacing.sm,
              backgroundColor: colors.bg.secondary,
              borderRadius: Radius.md,
              marginBottom: Spacing.sm
            }}>
              <Text style={{ ...Typography.caption, flex: 1, fontWeight: '600', color: colors.text.muted }}>Material / Packaging *</Text>
              <Text style={{ ...Typography.caption, width: 110, fontWeight: '600', color: colors.text.muted, textAlign: 'center' }}>Qty / Unit *</Text>
              <Text style={{ ...Typography.caption, width: 95, fontWeight: '600', color: colors.text.muted, textAlign: 'right' }}>Rate (₹)</Text>
              <Text style={{ ...Typography.caption, width: 100, fontWeight: '600', color: colors.text.muted }}>Batch No</Text>
              <Text style={{ ...Typography.caption, width: 44, fontWeight: '600', color: colors.text.muted, textAlign: 'center' }}>Exp</Text>
              {mode === 'regular' && (
                <Text style={{ ...Typography.caption, width: 75, fontWeight: '600', color: colors.text.muted, textAlign: 'center' }}>GST Rate</Text>
              )}
              <Text style={{ ...Typography.caption, width: 120, fontWeight: '600', color: colors.text.muted, textAlign: 'right' }}>Line Total (₹)</Text>
              <View style={{ width: 36 }} />
            </View>

            {/* Rows */}
            {rows.map((row, index) => {
              const totals = rowTotal(row.boxes, row.rate, row.gstRate, mode === 'regular');
              const lineLabel = row.productSearch || `line ${index + 1}`;

              const selectedOtherRawMaterialIds = rows
                .filter(r => r.id !== row.id && r.rawMaterialId)
                .map(r => r.rawMaterialId);

              const rowFilteredItems = selectableItems.filter(item => {
                if (selectedOtherRawMaterialIds.includes(item.id)) return false;
                if (row.productSearch) {
                  return (
                    item.name.toLowerCase().includes(row.productSearch.toLowerCase()) ||
                    item.sku.toLowerCase().includes(row.productSearch.toLowerCase())
                  );
                }
                return true;
              });

              return (
                <View key={row.id} style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: Spacing.snug,
                  paddingVertical: Spacing.sm,
                  paddingHorizontal: Spacing.sm,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border + '60',
                  backgroundColor: index % 2 === 0 ? 'transparent' : colors.bg.secondary + '40',
                  borderRadius: Radius.sm,
                  zIndex: (row.showProductDropdown || row.showGstDropdown) ? 5000 : 100 - index
                }}>
                  {/* Raw Material search */}
                  <View style={{ flex: 1, position: 'relative', zIndex: row.showProductDropdown ? 5005 : 1 }}>
                    <TextInput
                      style={[styles.tableInput, { fontWeight: '600' }]}
                      placeholder="Search material, packaging, SKU..."
                      placeholderTextColor={colors.text.muted}
                      value={row.productSearch}
                      onChangeText={(text) => updateRowProductSearch(row.id, text)}
                      onFocus={() => {
                        setRows(prev => prev.map(r => r.id === row.id ? { ...r, showProductDropdown: true } : { ...r, showProductDropdown: false }));
                      }}
                    />
                    {row.showProductDropdown && (
                      <View style={styles.rowDropdown}>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }} keyboardShouldPersistTaps="handled">
                          {rowFilteredItems.map(item => (
                            <TouchableOpacity
                              key={`rm-${item.id}`}
                              style={styles.rowDropdownItem}
                              onPress={() => handleSelectRowItem(row.id, item)}
                            >
                              <Text style={styles.rowDropdownItemText}>
                                {materialTypeLabel(item.materialType)}  {item.name}
                              </Text>
                              <Text style={styles.rowDropdownItemSubtext}>
                                SKU: {item.sku || 'N/A'} | Unit: {item.unit || 'units'}
                                {item.rawMaterial?.packagingType ? ` | ${String(item.rawMaterial.packagingType).replace(/_/g, ' ')}` : ''}
                              </Text>
                            </TouchableOpacity>
                          ))}
                          {rowFilteredItems.length === 0 && (
                            <View style={{ padding: Spacing.snug }}>
                              <Text style={{ ...Typography.caption, color: colors.text.muted, textAlign: 'center' }}>No materials or packaging found in Manufacturing Material Master</Text>
                            </View>
                          )}
                          <TouchableOpacity
                            style={[styles.rowDropdownItem, { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary }]}
                            onPress={() => setRows(prev => prev.map(r => r.id === row.id ? { ...r, showProductDropdown: false } : r))}
                          >
                            <Text style={{ ...Typography.caption, color: colors.primary, textAlign: 'center', fontWeight: 'bold' }}>Close</Text>
                          </TouchableOpacity>
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Qty (Unit) */}
                  <View style={{ width: 110, position: 'relative', justifyContent: 'center' }}>
                    <TextInput
                      style={[styles.tableInput, { width: '100%', textAlign: 'center', fontWeight: '600', paddingRight: row.unit ? 42 : 8 }]}
                      placeholder="0"
                      placeholderTextColor={colors.text.muted}
                      accessibilityLabel={`Quantity for ${lineLabel}`}
                      keyboardType="numeric"
                      value={row.boxes}
                      onChangeText={(text) => {
                        let sanitized = text;
                        if (row.unit && (row.unit.toLowerCase().startsWith('pc') || row.unit.toLowerCase().startsWith('unit'))) {
                          sanitized = text.replace(/[^0-9]/g, '');
                        } else {
                          sanitized = text.replace(/[^0-9.]/g, '');
                          const parts = sanitized.split('.');
                          if (parts.length > 2) {
                            sanitized = parts[0] + '.' + parts.slice(1).join('');
                          }
                        }
                        setRows(prev => prev.map(r => r.id === row.id ? { ...r, boxes: sanitized } : r));
                      }}
                    />
                    {row.unit ? (
                      <View style={{ position: 'absolute', right: 5, backgroundColor: colors.primary + '18', paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.primary + '30' }}>
                        <Text style={{ ...Typography.eyebrow, color: colors.primary }}>{row.unit}</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Rate */}
                  <TextInput
                    style={[styles.tableInput, { width: 95, textAlign: 'right', fontWeight: '600' }]}
                    placeholder="0.00"
                    placeholderTextColor={colors.text.muted}
                    accessibilityLabel={`Rate for ${lineLabel}`}
                    keyboardType="numeric"
                    value={row.rate}
                    onChangeText={(text) => {
                      setRows(prev => prev.map(r => r.id === row.id ? { ...r, rate: text } : r));
                    }}
                  />

                  {/* Batch No */}
                  <TextInput
                    style={[styles.tableInput, { width: 100, fontWeight: '600' }]}
                    placeholder="e.g. B-09"
                    placeholderTextColor={colors.text.muted}
                    accessibilityLabel={`Batch number for ${lineLabel}`}
                    value={row.batchNo}
                    onChangeText={(text) => {
                      setRows(prev => prev.map(r => r.id === row.id ? { ...r, batchNo: text } : r));
                    }}
                  />

                  {/* Expiry Date Icon Only */}
                  <View style={{ width: 44, justifyContent: 'center', alignItems: 'center' }}>
                    <CustomDatePicker
                      value={row.expiryDate}
                      onChange={(date) => {
                        setRows(prev => prev.map(r => r.id === row.id ? { ...r, expiryDate: date } : r));
                      }}
                      placeholder="EXP Date"
                      compact
                      iconOnly
                    />
                  </View>

                  {/* GST (Only in Regular mode) */}
                  {mode === 'regular' && (
                    <View style={{ width: 75, position: 'relative' }}>
                      <TouchableOpacity
                        style={[styles.tableInputBtn, { width: '100%', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: Spacing.xs, backgroundColor: colors.primary + '0a', borderColor: colors.primary + '30' }]}
                        onPress={() => {
                          setRows(prev => prev.map(r => r.id === row.id ? { ...r, showGstDropdown: !r.showGstDropdown, showProductDropdown: false } : { ...r, showGstDropdown: false }));
                        }}
                      >
                        <Text style={[styles.tableInputBtnText, { color: colors.primary, fontWeight: '600' }]}>{row.gstRate}%</Text>
                        <Ionicons name={row.showGstDropdown ? "chevron-up" : "chevron-down"} size={12} color={colors.primary} />
                      </TouchableOpacity>

                      {row.showGstDropdown && (
                        <View style={styles.rowGstDropdown}>
                          {[0, 5, 12, 18, 28].map(rateVal => (
                            <TouchableOpacity
                              key={rateVal}
                              style={[styles.rowGstDropdownItem, row.gstRate === rateVal && { backgroundColor: colors.primary + '18' }]}
                              onPress={() => {
                                setRows(prev => prev.map(r => r.id === row.id ? { ...r, gstRate: rateVal, showGstDropdown: false } : r));
                              }}
                            >
                              <Text style={[styles.rowGstDropdownItemText, row.gstRate === rateVal && { color: colors.primary, fontWeight: 'bold' }]}>
                                {rateVal}%
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  )}

                  {/* Row Subtotal */}
                  <View style={{ width: 120, justifyContent: 'center', alignItems: 'flex-end', paddingRight: Spacing.xs }}>
                     <Text style={[styles.tableRowSubtotal, { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }]} numberOfLines={1}>
                       ₹{formatNumber(totals.total, { minDecimals: 2, maxDecimals: 2 })}
                     </Text>
                  </View>

                  {/* Delete button */}
                  <TouchableOpacity
                    style={{ width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.danger + '12', alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => removeRow(row.id)}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        </ScrollView>

        <WorkspaceButton label="Add Raw Material Line" icon="add-circle" onPress={addRow} variant="secondary" style={{ marginTop: Spacing.airy, marginBottom: Spacing.snug }} />
      </View>

      {/* Freight & Logistics Details */}
      <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.airy, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, marginTop: Spacing.snug, marginBottom: Spacing.snug }}>
        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.compact }}>
          Freight & Logistics Notes
        </Text>

        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.sm }}>
          Charges Added in Vendor's Bill (Taxable)
        </Text>
        <View style={{ flexDirection: 'row', gap: Spacing.compact, marginBottom: Spacing.airy }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.formLabel}>Freight / Forwarding</Text>
            <View style={styles.formInput}>
              <TextInput style={styles.formInputText} placeholder="0.00" keyboardType="numeric" value={freightAmount} onChangeText={setFreightAmount} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.formLabel}>Cartage / Loading</Text>
            <View style={styles.formInput}>
              <TextInput style={styles.formInputText} placeholder="0.00" keyboardType="numeric" value={cartageAmount} onChangeText={setCartageAmount} />
            </View>
          </View>
        </View>

        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.sm, marginTop: Spacing.xs }}>
          External Transport Details
        </Text>
        <View style={{ flexDirection: 'row', gap: Spacing.compact, marginBottom: Spacing.compact }}>
          <View style={{ flex: 1.5 }}>
            <Text style={styles.formLabel}>Transporter Name</Text>
            <View style={styles.formInput}>
              <TextInput style={styles.formInputText} placeholder="Transport Name" value={transport} onChangeText={setTransport} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.formLabel}>Vehicle No.</Text>
            <View style={styles.formInput}>
              <TextInput style={styles.formInputText} placeholder="UP65..." value={vehicleNo} onChangeText={setVehicleNo} />
            </View>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: Spacing.compact }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.formLabel}>E-way Bill / GR No.</Text>
            <View style={styles.formInput}>
              <TextInput style={styles.formInputText} placeholder="Doc No." value={ewayBillNo} onChangeText={setEwayBillNo} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.formLabel}>Freight Expense (Paid us)</Text>
            <View style={styles.formInput}>
              <TextInput style={styles.formInputText} placeholder="0.00" keyboardType="numeric" value={internalFreightExpense} onChangeText={setInternalFreightExpense} />
            </View>
          </View>
        </View>
      </View>

      {/* Totals Summary */}
      {totalBase > 0 && (
        <View style={styles.gstCalculationPreview}>
          <Text style={styles.previewTitle}>Invoice Summary:</Text>
          <InvoiceTotals
            rows={[
              { label: 'Items Base Total', value: `₹${formatNumber(itemsBaseTotal, { minDecimals: 2, maxDecimals: 2 })}` },
              ...(freightVal > 0
                ? [{ label: 'Vendor Freight Added', value: `₹${formatNumber(freightVal, { minDecimals: 2, maxDecimals: 2 })}` }]
                : []),
              ...(cartageVal > 0
                ? [{ label: 'Vendor Cartage Added', value: `₹${formatNumber(cartageVal, { minDecimals: 2, maxDecimals: 2 })}` }]
                : []),
              ...(totalGstAmount > 0
                ? isIntraState
                  ? [
                      { label: 'CGST (State Intra)', value: `₹${formatNumber(computedCGST, { minDecimals: 2, maxDecimals: 2 })}`, tone: 'muted' as const },
                      { label: 'SGST (State Intra)', value: `₹${formatNumber(computedSGST, { minDecimals: 2, maxDecimals: 2 })}`, tone: 'muted' as const },
                    ]
                  : [{ label: 'IGST (Inter State)', value: `₹${formatNumber(computedIGST, { minDecimals: 2, maxDecimals: 2 })}`, tone: 'muted' as const }]
                : []),
            ]}
            totalLabel="Grand Total"
            totalValue={`₹${formatNumber(computedTotal, { minDecimals: 2, maxDecimals: 2 })}`}
          />
        </View>
      )}

      {/* Status */}
      <Text style={[styles.formLabel, { marginTop: Spacing.md }]}>Payment Status</Text>
      <View style={styles.statusSelector}>
        {['pending', 'paid'].map(s => (
          <TouchableOpacity key={s} style={[styles.statusBtn, status === s && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => setStatus(s)}>
            <Text style={[styles.statusBtnText, status === s && { color: colors.onPrimary }]}>{s.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </AppModal>
  );
}
