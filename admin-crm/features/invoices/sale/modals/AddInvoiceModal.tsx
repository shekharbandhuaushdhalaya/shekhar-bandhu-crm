import React, { useState } from 'react';
import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { Invoice } from '../../../../utils/api';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Money } from '../../../../components/Money';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing } from '../../../../constants/theme';
import { View, StyleSheet, Platform, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { lineSubtotal, withDiscountPercent, withMrp, withNetRate } from '../../../../utils/invoiceLineModel';
import { router } from 'expo-router';
import { useAddSaleInvoiceForm } from './useAddSaleInvoiceForm';
import { InputShell } from '../../../../components/InputShell';
import { SearchableSelect } from '../../../../components/SearchableSelect';
import { FormField } from '../../../../components/FormField';
import { FieldLayout } from '../../../../constants/layout';
import { InvoiceTermsOverride } from './InvoiceTermsOverride';
import { rowKey } from '../../../../utils/listKey';
import { WebDateInput } from '../../../../components/WebDateInput';
import { InlineAlert } from '../../../../components/InlineAlert';
import { MoreOptionsPanel } from '../../../../components/MoreOptionsPanel';

type AddInvoiceModalProps = {
  visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null;
};

export default function AddInvoiceModal(props: AddInvoiceModalProps) {
  // A fresh open, or a different invoice, mounts a fresh form: the fields are seeded from
  // the invoice instead of being overwritten by an effect after the first paint.
  if (!props.visible) return null;
  return <SaleInvoiceForm key={props.invoiceToEdit?._id ?? 'new'} {...props} />;
}

function SaleInvoiceForm({ onClose, onSaved, invoiceToEdit }: AddInvoiceModalProps) {
  const {
    invoiceNo,
    customerName,
    setPartyName,
    partyAddress,
    setPartyAddress,
    date,
    setDate,
    dueDate,
    paymentTermsDays,
    showTermsDropdown,
    setShowTermsDropdown,
    shippingAddress,
    setShippingAddress,
    transport,
    setTransport,
    vehicleNo,
    setVehicleNo,
    ewayBillNo,
    setEwayBillNo,
    irn,
    setIrn,
    warehouseId,
    handleWarehouseChange,
    pickersError,
    inventoryError,
    showWarehouseDropdown,
    setShowWarehouseDropdown,
    warehouses,
    warehouseInventory,
    internalFreightExpense,
    setInternalFreightExpense,
    overridePaymentTerms,
    setOverridePaymentTerms,
    
    showCustomerDropdown,
    setShowCustomerDropdown,
    activeItemDropdownIdx,
    setActiveItemDropdownIdx,
    itemSearchText,
    setItemSearchText,
    items,
    setItems,
    colors,
    totalBase,
    cgst,
    sgst,
    igst,
    nettTotal,
    styles,
    mode,
    filteredCustomers,
    handleSelectCustomer,
    handlePaymentTermsChange,
    handleItemNameChange,
    handleItemFocus,
    getInventoryEntryDisplayName,
    getFilteredInventoryEntries,
    handleSelectInventoryEntry,
    handleSave,
    addItemRow,
    removeItemRow,
    isIntraState,
    totalMrpValue,
    totalDiscountSaved,
  } = useAddSaleInvoiceForm({ onClose, onSaved, invoiceToEdit });

  // Transport and e-way details are optional and rarely filled. They stay collapsed unless one
  // already carries a value: a closed panel must never hide something the user typed.
  const transportFilled = [transport, vehicleNo, ewayBillNo, irn, internalFreightExpense]
    .filter(value => String(value ?? '').trim() !== '').length;
  const [transportOpen, setTransportOpen] = useState(false);
  const showTransport = transportOpen || transportFilled > 0;

  // Sale invoices are intentionally derived from posted Sale Challans. Keep
  // the edit modal for legacy corrections, but remove the unsafe standalone
  // create form from the production workflow.
  if (!invoiceToEdit) {
    return (
      <AppModal
        visible
        onClose={onClose}
        title="Create sale invoice"
        size="sm"
        footer={[{ label: 'Open sales workspace', primary: true, onPress: () => { onClose(); router.push('/sales-workspace?tab=challans'); } }]}
      >
        <View style={styles.emptyState}>
          <Ionicons name="document-text-outline" size={48} color={colors.primary} />
          <Text style={styles.emptyTitle}>Create from a posted Sale Challan</Text>
          <Text style={styles.emptyBody}>
            Stock and billing must stay linked. Prepare and finalize the Sale Challan in Sales Workspace, then convert it to an invoice.
          </Text>
        </View>
      </AppModal>
    );
  }

  return (
    <AppModal
      visible
      onClose={onClose}
      title={invoiceToEdit ? 'Edit sale invoice' : 'New sale invoice'}
      subtitle={invoiceToEdit ? invoiceNo : undefined}
      size="full"
      keyboardAvoiding
      bodyPadding="normal"
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: 'Save invoice', primary: true, onPress: handleSave },
      ]}
    >      {(showWarehouseDropdown || showCustomerDropdown || showTermsDropdown || activeItemDropdownIdx !== null) && (
        <Pressable
          style={[
            StyleSheet.absoluteFill,
            { zIndex: showWarehouseDropdown ? 1019 : (showCustomerDropdown ? 1009 : (showTermsDropdown ? 1005 : 999)) }
          ]}
          onPress={() => {
            setShowWarehouseDropdown(false);
            setShowCustomerDropdown(false);
            setShowTermsDropdown(false);
            setActiveItemDropdownIdx(null);
          }}
        />
      )}
      {pickersError ? <InlineAlert message={pickersError} /> : null}
      {inventoryError ? <InlineAlert message={inventoryError} /> : null}
      <View style={styles.formRow}>
        <FormField label="Invoice number" style={FieldLayout.grow}>
          <InputShell icon="barcode-outline" readOnly value={invoiceToEdit ? invoiceNo : "Auto-generated on Save"} editable={false} />
        </FormField>

        <FormField label="Date" style={FieldLayout.grow}>
          <InputShell icon="calendar-outline">
            {Platform.OS === 'web' ? <WebDateInput
                          value={date}
                          onChange={setDate}
                          accessibilityLabel="Invoice date"
                          style={styles.formDateInput}
                        /> : (
                          <TextInput
                            style={styles.formInputText}
                            placeholder="YYYY-MM-DD"
                            accessibilityLabel="Invoice date"
                            value={date}
                            onChangeText={setDate}
                          />
                        )}
          </InputShell>
        </FormField>
      </View>

      <InvoiceTermsOverride
        enabled={overridePaymentTerms}
        onToggleEnabled={setOverridePaymentTerms}
        paymentTermsDays={paymentTermsDays}
        onChangeTerms={handlePaymentTermsChange}
        dueDate={dueDate}
        dropdownOpen={showTermsDropdown}
        onToggleDropdown={setShowTermsDropdown}
      />

      {/* Source Warehouse Selection */}
      <FormField label="Source warehouse" required layer={1020}>
        <SearchableSelect
          icon="business-outline"
          value={warehouseId}
          onSelect={option => handleWarehouseChange(option.value)}
          open={showWarehouseDropdown}
          onToggleOpen={setShowWarehouseDropdown}
          placeholder="Select source warehouse..."
          accessibilityLabel="Source Warehouse"
          options={warehouses.map(w => ({
            value: w._id,
            label: w.name,
            sublabel: [w.city, w.state].filter(Boolean).join(', ') || undefined,
          }))}
        />
      </FormField>

      {/* Party Name Customer Search Input Selector */}
      <FormField label="Party name (customer)" required layer={1010}>
        <SearchableSelect
          icon="person-outline"
          options={filteredCustomers.map(c => ({
            value: c._id,
            label: c.company || c.name,
            sublabel: `${c.gstin ? `GSTIN: ${c.gstin}` : 'Cash / Unregistered'}${c.phone ? ` | Phone: ${c.phone}` : ''}`,
          }))}
          query={customerName}
          onQueryChange={val => setPartyName(val)}
          onSelect={option => {
            const chosen = filteredCustomers.find(c => c._id === option.value);
            if (chosen) handleSelectCustomer(chosen);
          }}
          onClear={() => setPartyName('')}
          open={showCustomerDropdown}
          onToggleOpen={setShowCustomerDropdown}
          placeholder="Search and select customer..."
          emptyTitle="No customers found (typing custom name)"
          maxHeight={260}
          footer={{ label: 'Use typed custom name', onPress: () => setShowCustomerDropdown(false) }}
          accessibilityLabel="Customer"
        />
      </FormField>

      {/* Billing Address Input */}
      <FormField label="Billing address (party address)">
        <InputShell icon="location-outline" placeholder="Enter billing address..." placeholderTextColor={colors.text.muted} accessibilityLabel="Billing address" value={partyAddress} onChangeText={setPartyAddress} multiline />
      </FormField>

      {/* Shipping Address Input */}
      <FormField label="Shipping address">
        <InputShell icon="bus-outline" placeholder="Enter shipping address..." placeholderTextColor={colors.text.muted} accessibilityLabel="Shipping address" value={shippingAddress} onChangeText={setShippingAddress} multiline />
      </FormField>

      <MoreOptionsPanel
        label="Transport & e-way bill"
        expanded={showTransport}
        onToggle={() => setTransportOpen(open => !open)}
        filledCount={transportFilled}
      >
        <View style={styles.transportRow}>
          <FormField label="Transport" style={FieldLayout.grow}>
            <InputShell icon="bus-outline" placeholder="Transport name..." placeholderTextColor={colors.text.muted} accessibilityLabel="Transport name" value={transport} onChangeText={setTransport} />
          </FormField>
          <FormField label="Vehicle no." style={FieldLayout.grow}>
            <InputShell icon="car-outline" placeholder="UP65..." placeholderTextColor={colors.text.muted} accessibilityLabel="Vehicle number" value={vehicleNo} onChangeText={setVehicleNo} />
          </FormField>
        </View>
        <View style={styles.transportRow}>
          <FormField label="E-Way bill no." style={FieldLayout.grow}>
            <InputShell icon="document-text-outline" placeholder="E-way bill..." placeholderTextColor={colors.text.muted} accessibilityLabel="E-Way Bill number" value={ewayBillNo} onChangeText={setEwayBillNo} keyboardType="numeric" />
          </FormField>
          <FormField label="IRN" style={FieldLayout.grow}>
            <InputShell icon="qr-code-outline" placeholder="IRN..." placeholderTextColor={colors.text.muted} accessibilityLabel="Invoice reference number (IRN)" value={irn} onChangeText={setIrn} />
          </FormField>
        </View>
        <View style={styles.transportRow}>
          <FormField label="Internal freight exp." style={FieldLayout.grow}>
            <InputShell icon="cube" placeholder="Paid by us..." placeholderTextColor={colors.text.muted} accessibilityLabel="Internal freight expense" value={internalFreightExpense} onChangeText={setInternalFreightExpense} keyboardType="numeric" />
          </FormField>
          <View style={[styles.formGroup, { flex: 1 }]} />
        </View>
      </MoreOptionsPanel>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Invoice items</Text>
        <WorkspaceButton label="Add item" icon="add" onPress={addItemRow} variant="secondary" />
      </View>

      {items.map((it, idx) => {
        const subtotal = lineSubtotal(it.qty, it.rate, it.packing);
        const isDropdownOpen = activeItemDropdownIdx === idx;
        const filtered = getFilteredInventoryEntries(isDropdownOpen ? itemSearchText : '');

        // Check stock limits
        const matchedEntry = warehouseInventory.find(e =>
          e.productId === it.productId &&
          (e.packing || 1) === (it.packing || 1)
        );
        const maxQty = matchedEntry ? matchedEntry.qtyBoxes : 0;
        const hasError = !!(it.productId && it.qty > maxQty);
        const lineLabel = it.name || `line ${idx + 1}`;

        return (
          <View key={rowKey(it, idx)} style={[styles.itemCardForm, { zIndex: isDropdownOpen ? 1000 : 100 - idx, position: 'relative' }]}>
            {/* Row Header/Top line: Product Selection */}
            <View style={[styles.dropdownAnchor, isDropdownOpen && styles.dropdownAnchorInline]}>
              <Text style={styles.itemSublabel}>Select Product (From Warehouse Stock) *</Text>
              <SearchableSelect
                icon="cube-outline"
                options={filtered.map(entry => ({
                  value: entry._id,
                  label: getInventoryEntryDisplayName(entry),
                  sublabel: `Packing: ${entry.packing} | Vendor: ${entry.vendorName} | Available: ${entry.qtyBoxes} boxes`,
                }))}
                query={it.name}
                onQueryChange={v => handleItemNameChange(idx, v)}
                onSelect={option => {
                  const chosen = filtered.find(entry => entry._id === option.value);
                  if (chosen) handleSelectInventoryEntry(idx, chosen);
                }}
                onClear={() => {
                  const next = [...items];
                  next[idx] = { name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', gstRate: 0 };
                  setItems(next);
                  setItemSearchText('');
                }}
                open={isDropdownOpen}
                onToggleOpen={next => (next ? handleItemFocus(idx) : setActiveItemDropdownIdx(null))}
                placeholder="Type to search product stock..."
                emptyTitle="No available stock entries in this warehouse"
                maxHeight={200}
                footer={{ label: 'Close list', onPress: () => setActiveItemDropdownIdx(null) }}
                accessibilityLabel={`Product for ${lineLabel}`}
              />
            </View>

            {/* Bottom line: Qty, MRP, Disc %, Net Rate, Subtotal, Remove */}
            <View style={styles.itemMetaRow}>
              <View style={styles.metaFieldNarrow}>
                <Text style={styles.itemSublabel}>Boxes</Text>
                <TextInput
                  style={[styles.itemInput, hasError && { borderColor: colors.danger, borderWidth: 1 }]}
                  placeholder="Qty"
                  placeholderTextColor={colors.text.muted}
                  accessibilityLabel={`Boxes for ${lineLabel}`}
                  keyboardType="numeric"
                  value={it.qty.toString()}
                  onChangeText={(v) => {
                    const next = [...items];
                    const val = parseInt(v, 10) || 0;
                    next[idx].qty = val;
                    next[idx].boxes = val;
                    setItems(next);
                  }}
                />
              </View>

              <View style={styles.metaFieldMedium}>
                <Text style={styles.itemSublabel}>MRP (₹)</Text>
                <TextInput
                  style={styles.itemInput}
                  placeholder="0.00"
                  placeholderTextColor={colors.text.muted}
                  accessibilityLabel={`MRP for ${lineLabel}`}
                  keyboardType="numeric"
                  value={it.mrpText !== undefined ? it.mrpText : (it.mrp || 0).toString()}
                  onChangeText={(v) => {
                    const next = [...items];
                    next[idx] = withMrp(next[idx], v);
                    setItems(next);
                  }}
                />
              </View>

              <View style={styles.metaFieldNarrow}>
                <Text style={styles.itemSublabel}>Disc (%)</Text>
                <TextInput
                  style={styles.itemInput}
                  placeholder="0%"
                  placeholderTextColor={colors.text.muted}
                  accessibilityLabel={`Discount percent for ${lineLabel}`}
                  keyboardType="numeric"
                  value={it.discountText !== undefined ? it.discountText : (it.discountPercent || 0).toString()}
                  onChangeText={(v) => {
                    const next = [...items];
                    next[idx] = withDiscountPercent(next[idx], v);
                    setItems(next);
                  }}
                />
              </View>

              <View style={styles.metaFieldMedium}>
                <Text style={styles.itemSublabel}>Net Rate (₹)</Text>
                <TextInput
                  style={styles.itemInput}
                  placeholder="Rate"
                  placeholderTextColor={colors.text.muted}
                  accessibilityLabel={`Net rate for ${lineLabel}`}
                  keyboardType="numeric"
                  value={it.rateText !== undefined ? it.rateText : (it.rate || 0).toString()}
                  onChangeText={(v) => {
                    const next = [...items];
                    next[idx] = withNetRate(next[idx], v);
                    setItems(next);
                  }}
                />
              </View>

              <View style={styles.amountCell}>
                <Text style={styles.captionMuted}>Amount</Text>
                <Money value={subtotal} style={styles.amountValue} />
              </View>

              {items.length > 1 && (
                <TouchableOpacity style={[styles.itemRemoveBtn, { marginTop: Spacing.lg }]} onPress={() => removeItemRow(idx)} accessibilityRole="button" accessibilityLabel="Remove item">
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>

            {it.productId ? (
              <View style={styles.stockInfoBlock}>
                <View style={styles.stockRow}>
                  <Text style={[styles.captionMuted, hasError && styles.dangerText]}>
                    {hasError ? ` Exceeds stock: ${maxQty} boxes` : `Stock: ${maxQty} boxes (Pack: ${it.packing || 1})`}
                  </Text>
                  <View style={styles.metaInputRow}>
                    <View style={styles.inlineIconField}>
                      <Ionicons name="pricetag-outline" size={11} color={colors.text.muted} />
                      <TextInput
                        style={styles.hsnInput}
                        placeholder="HSN"
                        placeholderTextColor={colors.text.muted}
                        accessibilityLabel={`HSN for ${lineLabel}`}
                        value={it.hsnCode || ''}
                        onChangeText={(v) => {
                          const next = [...items];
                          next[idx].hsnCode = v;
                          setItems(next);
                        }}
                      />
                    </View>
                    <View style={styles.inlineIconField}>
                      <Ionicons name="barcode-outline" size={11} color={colors.primary} />
                      <TextInput
                        style={styles.batchInput}
                        placeholder="Batch"
                        placeholderTextColor={colors.text.muted}
                        accessibilityLabel={`Batch for ${lineLabel}`}
                        value={it.batchNo || ''}
                        onChangeText={(v) => {
                          const next = [...items];
                          next[idx].batchNo = v;
                          setItems(next);
                        }}
                      />
                    </View>
                  </View>
                </View>
                <View style={styles.dateRow}>
                  <View style={styles.inlineIconField}>
                    <Ionicons name="calendar-outline" size={11} color={colors.text.muted} />
                    <TextInput
                      style={styles.dateInput}
                      placeholder="MFG (YYYY-MM-DD)"
                      placeholderTextColor={colors.text.muted}
                      accessibilityLabel={`Manufacturing date for ${lineLabel}`}
                      value={it.mfgDate || ''}
                      onChangeText={(v) => {
                        const next = [...items];
                        next[idx].mfgDate = v;
                        setItems(next);
                      }}
                    />
                  </View>
                  <View style={styles.inlineIconField}>
                    <Ionicons name="calendar-outline" size={11} color={colors.danger} />
                    <TextInput
                      style={styles.expiryInput}
                      placeholder="Expiry (YYYY-MM-DD)"
                      placeholderTextColor={colors.text.muted}
                      accessibilityLabel={`Expiry date for ${lineLabel}`}
                      value={it.expiryDate || ''}
                      onChangeText={(v) => {
                        const next = [...items];
                        next[idx].expiryDate = v;
                        setItems(next);
                      }}
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}

      {mode === 'regular' ? (
        <InvoiceTotals
          rows={[
            ...(totalMrpValue > 0
              ? [{ label: 'Total item MRP', value: totalMrpValue }]
              : []),
            ...(totalDiscountSaved > 0
              ? [{
                  label: 'Total discount saved',
                  value: -totalDiscountSaved,
                  tone: 'success' as const,
                  pill: true,
                }]
              : []),
            { label: 'Taxable base amount', value: totalBase },
            ...(isIntraState
              ? [
                  { label: 'CGST', value: cgst, tone: 'muted' as const },
                  { label: 'SGST', value: sgst, tone: 'muted' as const },
                ]
              : [{ label: 'IGST', value: igst, tone: 'muted' as const }]),
          ]}
          totalLabel="Nett Total"
          totalValue={nettTotal}
        />
      ) : (
        <InvoiceTotals rows={[]} totalLabel="Grand Total" totalValue={totalBase} />
      )}
    </AppModal>
  );
}
