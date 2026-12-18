import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { CustomDatePicker } from '../../../../components/CustomDatePicker';
import { api, Invoice, RawMaterial } from '../../../../utils/api';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Money } from '../../../../components/Money';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Typography, withAlpha, Bold, Semibold } from '../../../../constants/theme';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { rowTotal } from '../../../../utils/invoiceLineModel';
import { useAddPurchaseInvoiceForm, type PurchaseInvoicePickers } from './useAddPurchaseInvoiceForm';
import { InputShell } from '../../../../components/InputShell';
import { SearchableSelect } from '../../../../components/SearchableSelect';
import { FormField } from '../../../../components/FormField';
import { FieldLayout } from '../../../../constants/layout';
import { useCallback } from 'react';
import { unwrapList } from '../../../../utils/api/core';
import { useRetainedQuery } from '../../../../utils/useRetainedQuery';
import { InlineAlert } from '../../../../components/InlineAlert';

type AddInvoiceModalProps = {
  visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null;
};

export default function AddInvoiceModal(props: AddInvoiceModalProps) {
  // A fresh open, or a different invoice, mounts a fresh form: the fields are seeded from
  // the invoice instead of being overwritten by an effect after the first paint.
  if (!props.visible) return null;
  return <PurchaseInvoiceLoader key={props.invoiceToEdit?._id ?? 'new'} {...props} />;
}

function PurchaseInvoiceLoader({ onClose, onSaved, invoiceToEdit }: AddInvoiceModalProps) {
  const pickers = useRetainedQuery(
    'purchase-invoice:pickers',
    useCallback(async () => {
      const [v, p, w, rm, mfg] = await Promise.all([
        api.getVendors(),
        api.getProducts(),
        api.getWarehouses(),
        api.getRawMaterials().catch(() => []),
        api.getManufacturingUnits().catch(() => []),
      ]);
      return {
        vendors: unwrapList(v),
        products: unwrapList(p),
        warehouses: w,
        rawMaterials: unwrapList<RawMaterial>(rm),
        manufacturingUnits: mfg,
      };
    }, []),
    'Could not load purchase invoice setup data. Close and retry.',
  );
  const title = invoiceToEdit ? 'Edit purchase invoice' : 'New purchase invoice';
  if (!pickers.data) {
    return (
      <AppModal visible onClose={onClose} title={title} size="full" loading={pickers.loading}>
        {pickers.error ? <InlineAlert message={pickers.error} /> : null}
      </AppModal>
    );
  }
  return <PurchaseInvoiceForm onClose={onClose} onSaved={onSaved} invoiceToEdit={invoiceToEdit} pickers={pickers.data} />;
}

function PurchaseInvoiceForm({ onClose, onSaved, invoiceToEdit, pickers }: Omit<AddInvoiceModalProps, 'visible'> & {
  pickers: PurchaseInvoicePickers;
}) {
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
  } = useAddPurchaseInvoiceForm({ onClose, onSaved, invoiceToEdit, pickers });

  return (
    <AppModal
      visible
      onClose={onClose}
      title={invoiceToEdit ? 'Edit purchase invoice' : 'New purchase invoice'}
      subtitle={invoiceToEdit ? invoiceNo : undefined}
      size="full"
      keyboardAvoiding
      bodyPadding="normal"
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
        <FormField label="Supplier name" required tight layer={showVendorDropdown ? 3005 : 100} style={FieldLayout.grow}>
          <SearchableSelect
            icon="person"
            options={filteredVendors.map(v => {
              const isNonGst = !v.gstin || !v.gstin.trim() || v.recordTracking === 'cash_ledger';
              return {
                value: v._id,
                label: v.company || v.name,
                sublabel: `${v.gstin ? `GSTIN: ${v.gstin}` : 'Non-GST Supplier'}${v.state ? ` | State: ${v.state}` : ''}`,
                badge: isNonGst ? { label: 'Non-GST', tone: 'warning' as const } : { label: 'GST vendor', tone: 'success' as const },
              };
            })}
            query={supplierName}
            onQueryChange={setSupplierName}
            onSelect={option => {
              const chosen = filteredVendors.find(v => v._id === option.value);
              if (chosen) handleSelectVendor(chosen);
            }}
            onClear={() => setSupplierName('')}
            open={showVendorDropdown}
            onToggleOpen={setShowVendorDropdown}
            placeholder="Search and select supplier..."
            emptyTitle="No suppliers found (typing custom name)"
            maxHeight={240}
            footer={{ label: 'Use typed custom name', onPress: () => setShowVendorDropdown(false) }}
            accessibilityLabel="Supplier name"
          />
        </FormField>

        {/* Destination Manufacturing Unit */}
        <FormField label="Destination manufacturing unit" required tight layer={showWarehouseDropdown ? 3005 : 100} style={FieldLayout.grow}>
          <SearchableSelect
            icon="business"
            options={filteredUnits.map(m => ({
              value: m._id,
              label: m.name,
              sublabel: m.city ? `${m.city}, ${m.state || ''}` : 'Factory Unit',
            }))}
            query={unitSearch}
            onQueryChange={val => {
              setUnitSearch(val);
              setShowWarehouseDropdown(true);
            }}
            onSelect={option => {
              const chosen = filteredUnits.find(m => m._id === option.value);
              if (!chosen) return;
              setWarehouseId(chosen._id);
              setUnitSearch(chosen.name);
            }}
            trailing={(
              <TouchableOpacity
                onPress={() => setShowWarehouseDropdown(!showWarehouseDropdown)}
                accessibilityRole="button"
                accessibilityLabel={showWarehouseDropdown ? 'Close unit list' : 'Open unit list'}
              >
                <Ionicons name={showWarehouseDropdown ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text.muted} />
              </TouchableOpacity>
            )}
            open={showWarehouseDropdown}
            onToggleOpen={setShowWarehouseDropdown}
            placeholder="Search and select manufacturing unit..."
            emptyTitle="No matching manufacturing units found"
            maxHeight={240}
            accessibilityLabel="Destination manufacturing unit"
          />
        </FormField>
      </View>

      {/* 2. Ledger Mode, Invoice Number, Date in 1 Row */}
      <View style={[styles.supplierRow, { zIndex: showDatePicker ? 3100 : 10 }]}>
        {/* Billing Mode Switch */}
        {(() => {
          const selectedVend = vendors.find(v => (v.company || v.name).toLowerCase() === supplierName.trim().toLowerCase() || (v.displayName || v.registeredName || '').toLowerCase() === supplierName.trim().toLowerCase());
          const isNonGstVendor = selectedVend ? (!selectedVend.gstin || !selectedVend.gstin.trim() || selectedVend.recordTracking === 'cash_ledger') : false;

          return (
            <FormField label="Ledger purchase mode" required tight style={FieldLayout.growWide}>
              <View style={[styles.modeSelector, { marginTop: 0, marginBottom: 0 }]}>
                <TouchableOpacity
                  style={[
                    styles.modeBtn,
                    mode === 'regular' && { backgroundColor: colors.bg.secondary, borderColor: colors.primary },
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
 <Text style={[styles.modeBtnText, { ...Typography.caption }, mode === 'regular' && { color: colors.primary }, isNonGstVendor && { color: colors.text.muted }]} numberOfLines={1}>
                     Regular GST {isNonGstVendor ? '(Off)' : ''}
                  </Text>
                </TouchableOpacity>
                <WorkspaceButton label="Non-GST / cash" onPress={() => setMode('cash')} variant="secondary" />
              </View>
            </FormField>
          );
        })()}

        {/* Invoice / Bill Ref No */}
        <FormField
          label={mode === 'regular' ? 'Invoice number' : 'Ref / Bill Number'}
          required={mode === 'regular'}
          tight
          style={styles.fill}
        >
          <InputShell icon="barcode" placeholder={mode === 'regular' ? "e.g. INV-PURCH-8012" : "e.g. CASH-BILL-01"} placeholderTextColor={colors.text.muted} value={invoiceNo} onChangeText={setInvoiceNo} />
        </FormField>

        {/* Purchase Date */}
        <FormField label="Purchase date" required tight style={FieldLayout.grow}>
          <CustomDatePicker
            value={date}
            onChange={setDate}
            placeholder="Select date"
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
              <Text style={styles.colWide100}>Batch no</Text>
              <Text style={styles.colNarrow44Center}>Exp</Text>
              {mode === 'regular' && (
                <Text style={styles.colWide75Center}>GST rate</Text>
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
                      style={[styles.tableInput, { ...Semibold }]}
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
                      style={[styles.tableInput, { width: '100%', textAlign: 'center', ...Semibold, paddingRight: row.unit ? 42 : 8 }]}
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
                    style={[styles.tableInput, { width: 95, textAlign: 'right', ...Semibold }]}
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
                    style={[styles.tableInput, { width: 100, ...Semibold }]}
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
                      placeholder="EXP date"
                      compact
                      iconOnly
                    />
                  </View>

                  {/* GST (Only in Regular mode) */}
                  {mode === 'regular' && (
                    <View style={styles.colTax}>
                      <TouchableOpacity
                        style={[styles.tableInputBtn, { width: '100%', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: Spacing.xs, backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.188) }]}
                        onPress={() => {
                          setRows(prev => prev.map(r => r.id === row.id ? { ...r, showGstDropdown: !r.showGstDropdown, showProductDropdown: false } : { ...r, showGstDropdown: false }));
                        }}
                      >
                        <Text style={[styles.tableInputBtnText, { color: colors.primary, ...Semibold }]}>{row.gstRate}%</Text>
                        <Ionicons name={row.showGstDropdown ? "chevron-up" : "chevron-down"} size={12} color={colors.primary} />
                      </TouchableOpacity>

                      {row.showGstDropdown && (
                        <View style={styles.rowGstDropdown}>
                          {[0, 5, 12, 18, 28].map(rateVal => (
                            <TouchableOpacity
                              key={rateVal}
                              style={[styles.rowGstDropdownItem, row.gstRate === rateVal && { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251) }]}
                              onPress={() => {
                                setRows(prev => prev.map(r => r.id === row.id ? { ...r, gstRate: rateVal, showGstDropdown: false } : r));
                              }}
                            >
                              <Text style={[styles.rowGstDropdownItemText, row.gstRate === rateVal && { color: colors.primary, ...Bold }]}>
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
                     <Money
                       value={totals.total}
                       numberOfLines={1}
                       style={[styles.tableRowSubtotal, { ...Typography.bodySm, ...Semibold, color: colors.text.primary }]}
                     />
                  </View>

                  {/* Delete button */}
                  <TouchableOpacity
                    style={styles.removeLineButton}
                    onPress={() => removeRow(row.id)} accessibilityRole="button" accessibilityLabel="Remove line item">
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        </ScrollView>

        <WorkspaceButton label="Add raw material line" icon="add-circle" onPress={addRow} variant="secondary" style={styles.sectionSpacer} />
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
          <FormField label="Freight / forwarding" tight style={styles.fill}>
            <InputShell placeholder="0.00" keyboardType="numeric" value={freightAmount} onChangeText={setFreightAmount} />
          </FormField>
          <FormField label="Cartage / loading" tight style={styles.fill}>
            <InputShell placeholder="0.00" keyboardType="numeric" value={cartageAmount} onChangeText={setCartageAmount} />
          </FormField>
        </View>

        <Text style={styles.fieldLabelSpaced}>
          External Transport Details
        </Text>
        <View style={styles.fieldRow}>
          <FormField label="Transporter name" tight style={styles.cellWide}>
            <InputShell placeholder="Transport name" value={transport} onChangeText={setTransport} />
          </FormField>
          <FormField label="Vehicle no." tight style={styles.fill}>
            <InputShell placeholder="UP65..." value={vehicleNo} onChangeText={setVehicleNo} />
          </FormField>
        </View>

        <View style={styles.formRow}>
          <FormField label="E-way bill / GR No." tight style={styles.fill}>
            <InputShell placeholder="Doc No." value={ewayBillNo} onChangeText={setEwayBillNo} />
          </FormField>
          <FormField label="Freight expense (paid us)" tight style={styles.fill}>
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
              { label: 'Items base total', value: itemsBaseTotal },
              ...(freightVal > 0
                ? [{ label: 'Vendor freight added', value: freightVal }]
                : []),
              ...(cartageVal > 0
                ? [{ label: 'Vendor cartage added', value: cartageVal }]
                : []),
              ...(totalGstAmount > 0
                ? isIntraState
                  ? [
                      { label: 'CGST (state intra)', value: computedCGST, tone: 'muted' as const },
                      { label: 'SGST (state intra)', value: computedSGST, tone: 'muted' as const },
                    ]
                  : [{ label: 'IGST (inter state)', value: computedIGST, tone: 'muted' as const }]
                : []),
            ]}
            totalLabel="Grand Total"
            totalValue={computedTotal}
          />
        </View>
      )}

      {/* Status */}
      <Text style={[styles.groupLabel, { marginTop: Spacing.lg }]}>Payment status</Text>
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
