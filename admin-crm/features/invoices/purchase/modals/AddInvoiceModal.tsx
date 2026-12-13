import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { CustomDatePicker } from '../../../../components/CustomDatePicker';
import { Invoice } from '../../../../utils/api';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Typography, withAlpha } from '../../../../constants/theme';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { formatMoney } from '../../../../utils/format';
import { rowTotal } from '../../../../utils/invoiceLineModel';
import { useAddPurchaseInvoiceForm } from './useAddPurchaseInvoiceForm';
import { InputShell } from '../../../../components/InputShell';
import { FormField } from '../../../../components/FormField';
import { FieldLayout } from '../../../../constants/layout';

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
      bodyStyle={{ padding: Spacing.xxl }}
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
      <View style={[styles.supplierRow, { zIndex: (showVendorDropdown || showWarehouseDropdown) ? 3000 : 100 }]}>
        {/* Supplier Name */}
        <FormField label="Supplier Name" required tight layer={showVendorDropdown ? 3005 : 100} style={FieldLayout.grow}>
          <View style={styles.customSearchSelectContainer}>
            <InputShell icon="person" placeholder="Search and select supplier..." placeholderTextColor={colors.text.muted} value={supplierName} onChangeText={(val) => { setSupplierName(val); setShowVendorDropdown(true); }} onFocus={() => setShowVendorDropdown(true)} right={supplierName ? (
                <TouchableOpacity onPress={() => { setSupplierName(''); setShowVendorDropdown(true); }}>
                  <Ionicons name="close-circle" size={18} color={colors.text.muted} />
                </TouchableOpacity>
              ) : null} />
          </View>

          {showVendorDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={styles.dropdownScroll} keyboardShouldPersistTaps="handled">
                {filteredVendors.map(v => {
                  const vName = v.company || v.name;
                  const isNonGst = !v.gstin || !v.gstin.trim() || (v as any).recordTracking === 'cash_ledger';
                  return (
                    <TouchableOpacity
                      key={v._id}
                      style={styles.customSelectItem}
                      onPress={() => handleSelectVendor(v)}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={styles.customSelectItemText}>{vName}</Text>
                        {isNonGst ? (
                          <View style={styles.warningChip}>
                            <Text style={styles.warningChipText}> Non-GST</Text>
                          </View>
                        ) : (
                          <View style={styles.successChip}>
                            <Text style={styles.successChipText}> GST Vendor</Text>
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
                  <View style={styles.emptyOptionBox}>
                    <Text style={styles.emptyOptionText}>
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
        </FormField>

        {/* Destination Manufacturing Unit */}
        <FormField label="Destination Manufacturing Unit" required tight layer={showWarehouseDropdown ? 3005 : 100} style={FieldLayout.grow}>
          <View style={styles.customSearchSelectContainer}>
            <InputShell icon="business" placeholder="Search and select manufacturing unit..." placeholderTextColor={colors.text.muted} value={unitSearch} onChangeText={(val) => { setUnitSearch(val); setShowWarehouseDropdown(true); }} onFocus={() => setShowWarehouseDropdown(true)} right={unitSearch ? (
                <TouchableOpacity onPress={() => { setUnitSearch(''); setWarehouseId(''); setShowWarehouseDropdown(true); }}>
                  <Ionicons name="close-circle" size={18} color={colors.text.muted} />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => setShowWarehouseDropdown(!showWarehouseDropdown)}>
                  <Ionicons name={showWarehouseDropdown ? "chevron-up" : "chevron-down"} size={18} color={colors.text.muted} />
                </TouchableOpacity>
              )} />
          </View>

          {showWarehouseDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={styles.dropdownScroll} keyboardShouldPersistTaps="handled">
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
                  <View style={styles.emptyOptionBox}>
                    <Text style={styles.emptyOptionText}>
                      No matching manufacturing units found
                    </Text>
                  </View>
                )}
              </ScrollView>
            </View>
          )}
        </FormField>
      </View>

      {/* 2. Ledger Mode, Invoice Number, Date in 1 Row */}
      <View style={[styles.supplierRow, { zIndex: showDatePicker ? 3100 : 10 }]}>
        {/* Billing Mode Switch */}
        {(() => {
          const selectedVend = vendors.find(v => (v.company || v.name).toLowerCase() === supplierName.trim().toLowerCase() || (v.displayName || v.registeredName || '').toLowerCase() === supplierName.trim().toLowerCase());
          const isNonGstVendor = selectedVend ? (!selectedVend.gstin || !selectedVend.gstin.trim() || (selectedVend as any).recordTracking === 'cash_ledger') : false;

          return (
            <FormField label="Ledger Purchase Mode" required tight style={FieldLayout.growWide}>
              <View style={[styles.modeSelector, { marginTop: 0, marginBottom: 0 }]}>
                <TouchableOpacity
                  style={[
                    styles.modeBtn,
                    mode === 'regular' && { backgroundColor: withAlpha(colors.primary, 0.094), borderColor: colors.primary },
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
                    mode === 'cash' && { backgroundColor: withAlpha(colors.warning, 0.094), borderColor: colors.warning }
                  ]}
                  onPress={() => setMode('cash')}
                >
                  <Text style={[styles.modeBtnText, { ...Typography.caption }, mode === 'cash' && { color: colors.warning, fontWeight: '600' }]} numberOfLines={1}>
                     Non-GST / Cash
                  </Text>
                </TouchableOpacity>
              </View>
            </FormField>
          );
        })()}

        {/* Invoice / Bill Ref No */}
        <FormField
          label={mode === 'regular' ? 'Invoice Number' : 'Ref / Bill Number'}
          required={mode === 'regular'}
          tight
          style={styles.fill}
        >
          <InputShell icon="barcode" placeholder={mode === 'regular' ? "e.g. INV-PURCH-8012" : "e.g. CASH-BILL-01"} placeholderTextColor={colors.text.muted} value={invoiceNo} onChangeText={setInvoiceNo} />
        </FormField>

        {/* Purchase Date */}
        <FormField label="Purchase Date" required tight style={FieldLayout.grow}>
          <CustomDatePicker
            value={date}
            onChange={setDate}
            placeholder="Select Date"
          />
        </FormField>
      </View>

      {/* Items Breakdown Table Card */}
      <View style={[styles.itemsCard, { zIndex: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? 2500 : 50 }]}>
        <View style={styles.tableCardHeader}>
          <View style={styles.tableCardTitleRow}>
            <Ionicons name="cube-outline" size={18} color={colors.primary} />
            <Text style={styles.tableCardTitle}>Items Breakdown *</Text>
          </View>
          <View style={styles.lineCountChip}>
            <Text style={styles.primaryCaption}>{rows.length} {rows.length === 1 ? 'Line Item' : 'Line Items'}</Text>
          </View>
        </View>

        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={true} 
          style={[styles.itemsScroll, { zIndex: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? 2600 : 1 }]}
          contentContainerStyle={{ minHeight: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? Math.max(350, rows.length * 55 + 180) : 220, flexGrow: 1 }}
        >
          <View style={styles.printTable}>
            {/* Header Row */}
            <View style={styles.printHeaderRow}>
              <Text style={styles.colProduct}>Material / Packaging *</Text>
              <Text style={styles.colWide110Center}>Qty / Unit *</Text>
              <Text style={styles.colWide95Right}>Rate (₹)</Text>
              <Text style={styles.colWide100}>Batch No</Text>
              <Text style={styles.colNarrow44Center}>Exp</Text>
              {mode === 'regular' && (
                <Text style={styles.colWide75Center}>GST Rate</Text>
              )}
              <Text style={styles.colWide120Right}>Line Total (₹)</Text>
              <View style={styles.colNarrow} />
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
                <View
                  key={row.id}
                  style={[
                    styles.itemRow,
                    index % 2 === 0 ? styles.itemRowEven : styles.itemRowOdd,
                    { zIndex: (row.showProductDropdown || row.showGstDropdown) ? 5000 : 100 - index },
                  ]}
                >
                  {/* Raw Material search */}
                  <View style={[styles.itemNameCell, { zIndex: row.showProductDropdown ? 5005 : 1 }]}>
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
                        <ScrollView nestedScrollEnabled style={styles.dropdownScroll} keyboardShouldPersistTaps="handled">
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
                            <View style={styles.suggestionEmptyBox}>
                              <Text style={styles.suggestionEmptyText}>No materials or packaging found in Manufacturing Material Master</Text>
                            </View>
                          )}
                          <TouchableOpacity
                            style={[styles.rowDropdownItem, { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary }]}
                            onPress={() => setRows(prev => prev.map(r => r.id === row.id ? { ...r, showProductDropdown: false } : r))}
                          >
                            <Text style={styles.suggestionAddText}>Close</Text>
                          </TouchableOpacity>
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Qty (Unit) */}
                  <View style={styles.colUnit}>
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
                      <View style={styles.unitBadge}>
                        <Text style={styles.primaryEyebrow}>{row.unit}</Text>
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
                  <View style={styles.colIcon}>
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
                    <View style={styles.colTax}>
                      <TouchableOpacity
                        style={[styles.tableInputBtn, { width: '100%', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: Spacing.xs, backgroundColor: withAlpha(colors.primary, 0.039), borderColor: withAlpha(colors.primary, 0.188) }]}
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
                              style={[styles.rowGstDropdownItem, row.gstRate === rateVal && { backgroundColor: withAlpha(colors.primary, 0.094) }]}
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
                  <View style={styles.lineTotalCell}>
                     <Text style={[styles.tableRowSubtotal, { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }]} numberOfLines={1}>
                       {formatMoney(totals.total)}
                     </Text>
                  </View>

                  {/* Delete button */}
                  <TouchableOpacity
                    style={styles.removeLineButton}
                    onPress={() => removeRow(row.id)}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        </ScrollView>

        <WorkspaceButton label="Add Raw Material Line" icon="add-circle" onPress={addRow} variant="secondary" style={styles.sectionSpacer} />
      </View>

      {/* Freight & Logistics Details */}
      <View style={styles.freightPanel}>
        <Text style={styles.panelTitle}>
          Freight & Logistics Notes
        </Text>

        <Text style={styles.fieldLabelStrong}>
          Charges Added in Vendor's Bill (Taxable)
        </Text>
        <View style={styles.fieldRowWide}>
          <FormField label="Freight / Forwarding" tight style={styles.fill}>
            <InputShell placeholder="0.00" keyboardType="numeric" value={freightAmount} onChangeText={setFreightAmount} />
          </FormField>
          <FormField label="Cartage / Loading" tight style={styles.fill}>
            <InputShell placeholder="0.00" keyboardType="numeric" value={cartageAmount} onChangeText={setCartageAmount} />
          </FormField>
        </View>

        <Text style={styles.fieldLabelSpaced}>
          External Transport Details
        </Text>
        <View style={styles.fieldRow}>
          <FormField label="Transporter Name" tight style={styles.cellWide}>
            <InputShell placeholder="Transport Name" value={transport} onChangeText={setTransport} />
          </FormField>
          <FormField label="Vehicle No." tight style={styles.fill}>
            <InputShell placeholder="UP65..." value={vehicleNo} onChangeText={setVehicleNo} />
          </FormField>
        </View>

        <View style={styles.formRow}>
          <FormField label="E-way Bill / GR No." tight style={styles.fill}>
            <InputShell placeholder="Doc No." value={ewayBillNo} onChangeText={setEwayBillNo} />
          </FormField>
          <FormField label="Freight Expense (Paid us)" tight style={styles.fill}>
            <InputShell placeholder="0.00" keyboardType="numeric" value={internalFreightExpense} onChangeText={setInternalFreightExpense} />
          </FormField>
        </View>
      </View>

      {/* Totals Summary */}
      {totalBase > 0 && (
        <View style={styles.gstCalculationPreview}>
          <Text style={styles.previewTitle}>Invoice Summary:</Text>
          <InvoiceTotals
            rows={[
              { label: 'Items Base Total', value: `${formatMoney(itemsBaseTotal)}` },
              ...(freightVal > 0
                ? [{ label: 'Vendor Freight Added', value: `${formatMoney(freightVal)}` }]
                : []),
              ...(cartageVal > 0
                ? [{ label: 'Vendor Cartage Added', value: `${formatMoney(cartageVal)}` }]
                : []),
              ...(totalGstAmount > 0
                ? isIntraState
                  ? [
                      { label: 'CGST (State Intra)', value: `${formatMoney(computedCGST)}`, tone: 'muted' as const },
                      { label: 'SGST (State Intra)', value: `${formatMoney(computedSGST)}`, tone: 'muted' as const },
                    ]
                  : [{ label: 'IGST (Inter State)', value: `${formatMoney(computedIGST)}`, tone: 'muted' as const }]
                : []),
            ]}
            totalLabel="Grand Total"
            totalValue={`${formatMoney(computedTotal)}`}
          />
        </View>
      )}

      {/* Status */}
      <Text style={[styles.groupLabel, { marginTop: Spacing.lg }]}>Payment Status</Text>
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
