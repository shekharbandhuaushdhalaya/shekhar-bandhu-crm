import React from 'react';
import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { Invoice } from '../../../../utils/api';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Typography } from '../../../../constants/theme';
import { View, StyleSheet, Platform, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { formatMoney } from '../../../../utils/format';
import { lineSubtotal, withDiscountPercent, withMrp, withNetRate } from '../../../../utils/invoiceLineModel';
import { router } from 'expo-router';
import { useAddSaleInvoiceForm } from './useAddSaleInvoiceForm';
import { InputShell } from '../../../../components/InputShell';
import { SearchableSelect } from '../../../../components/SearchableSelect';
import { InlineSelect } from '../../../../components/InlineSelect';
import { FormField } from '../../../../components/FormField';
import { FieldLayout } from '../../../../constants/layout';
import { InvoiceTermsOverride } from './InvoiceTermsOverride';
import { rowKey } from '../../../../utils/listKey';

export default function AddInvoiceModal({ visible, onClose, onSaved, invoiceToEdit }: { visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null }) {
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
    setWarehouseId,
    showWarehouseDropdown,
    setShowWarehouseDropdown,
    warehouses,
    warehouseInventory,
    internalFreightExpense,
    setInternalFreightExpense,
    overridePaymentTerms,
    setOverridePaymentTerms,
    customers,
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
  } = useAddSaleInvoiceForm({ visible, onClose, onSaved, invoiceToEdit });

  // Sale invoices are intentionally derived from posted Sale Challans. Keep
  // the edit modal for legacy corrections, but remove the unsafe standalone
  // create form from the production workflow.
  if (visible && !invoiceToEdit) {
    return (
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Create Sale Invoice"
        size="sm"
        footer={[{ label: 'Open Sales Workspace', primary: true, onPress: () => { onClose(); router.push('/sales-workspace?tab=challans'); } }]}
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
      visible={visible}
      onClose={onClose}
      title={invoiceToEdit ? 'Edit Sale Invoice' : 'New Sale Invoice'}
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
      <View style={styles.formRow}>
        <FormField label="Invoice Number" style={FieldLayout.grow}>
          <InputShell icon="barcode-outline" readOnly value={invoiceToEdit ? invoiceNo : "Auto-generated on Save"} editable={false} />
        </FormField>

        <FormField label="Date" style={FieldLayout.grow}>
          <InputShell icon="calendar-outline">
            {Platform.OS === 'web' ? React.createElement('input', {
                          type: 'date',
                          value: date,
                          onChange: (e: any) => setDate(e.target.value),
                          style: { ...Typography.body, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
                        }) : (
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
      <FormField label="Source Warehouse" required layer={1020}>
        <InlineSelect
          icon="business-outline"
          value={warehouseId}
          onChange={setWarehouseId}
          open={showWarehouseDropdown}
          onToggleOpen={setShowWarehouseDropdown}
          placeholder="Select Source Warehouse..."
          accessibilityLabel="Source Warehouse"
          options={warehouses.map(w => ({
            value: w._id,
            label: w.name,
            sublabel: [w.city, w.state].filter(Boolean).join(', ') || undefined,
          }))}
        />
      </FormField>

      {/* Party Name Customer Search Input Selector */}
      <FormField label="Party Name (Customer)" required layer={1010}>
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
      <FormField label="Billing Address (Party Address)">
        <InputShell icon="location-outline" placeholder="Enter billing address..." placeholderTextColor={colors.text.muted} accessibilityLabel="Billing address" value={partyAddress} onChangeText={setPartyAddress} multiline />
      </FormField>

      {/* Shipping Address Input */}
      <FormField label="Shipping Address">
        <InputShell icon="bus-outline" placeholder="Enter shipping address..." placeholderTextColor={colors.text.muted} accessibilityLabel="Shipping address" value={shippingAddress} onChangeText={setShippingAddress} multiline />
      </FormField>

      {/* Transport Details Row */}
      <View style={styles.transportRow}>
        <FormField label="Transport" style={FieldLayout.grow}>
          <InputShell icon="bus-outline" placeholder="Transport name..." placeholderTextColor={colors.text.muted} accessibilityLabel="Transport name" value={transport} onChangeText={setTransport} />
        </FormField>
        <FormField label="Vehicle No." style={FieldLayout.grow}>
          <InputShell icon="car-outline" placeholder="UP65..." placeholderTextColor={colors.text.muted} accessibilityLabel="Vehicle number" value={vehicleNo} onChangeText={setVehicleNo} />
        </FormField>
      </View>
      <View style={styles.transportRow}>
        <FormField label="E-Way Bill No." style={FieldLayout.grow}>
          <InputShell icon="document-text-outline" placeholder="E-Way Bill..." placeholderTextColor={colors.text.muted} accessibilityLabel="E-Way Bill number" value={ewayBillNo} onChangeText={setEwayBillNo} keyboardType="numeric" />
        </FormField>
        <FormField label="IRN" style={FieldLayout.grow}>
          <InputShell icon="qr-code-outline" placeholder="IRN..." placeholderTextColor={colors.text.muted} accessibilityLabel="Invoice reference number (IRN)" value={irn} onChangeText={setIrn} />
        </FormField>
      </View>
      <View style={styles.transportRow}>
        <FormField label="Internal Freight Exp." style={FieldLayout.grow}>
          <InputShell icon="cube" placeholder="Paid by Us..." placeholderTextColor={colors.text.muted} accessibilityLabel="Internal freight expense" value={internalFreightExpense} onChangeText={setInternalFreightExpense} keyboardType="numeric" />
        </FormField>
        <View style={[styles.formGroup, { flex: 1 }]} />
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Invoice Items</Text>
        <WorkspaceButton label="Add Item" icon="add" onPress={addItemRow} variant="secondary" />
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
                <Text style={styles.amountLabel}>Amount</Text>
                <Text style={styles.amountValue}>
                  {formatMoney(subtotal)}
                </Text>
              </View>

              {items.length > 1 && (
                <TouchableOpacity style={[styles.itemRemoveBtn, { marginTop: Spacing.lg }]} onPress={() => removeItemRow(idx)}>
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>

            {it.productId ? (
              <View style={styles.stockInfoBlock}>
                <View style={styles.stockRow}>
                  <Text style={[styles.fieldEyebrow, hasError && styles.fieldEyebrowError]}>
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
              ? [{ label: 'Total Item MRP', value: `${formatMoney(totalMrpValue)}` }]
              : []),
            ...(totalDiscountSaved > 0
              ? [{
                  label: 'Total Discount Saved',
                  value: `- ${formatMoney(totalDiscountSaved)}`,
                  tone: 'success' as const,
                  pill: true,
                }]
              : []),
            { label: 'Taxable Base Amount', value: `${formatMoney(totalBase)}` },
            ...(isIntraState
              ? [
                  { label: 'CGST', value: `${formatMoney(cgst)}`, tone: 'muted' as const },
                  { label: 'SGST', value: `${formatMoney(sgst)}`, tone: 'muted' as const },
                ]
              : [{ label: 'IGST', value: `${formatMoney(igst)}`, tone: 'muted' as const }]),
          ]}
          totalLabel="Nett Total"
          totalValue={`${formatMoney(nettTotal)}`}
        />
      ) : (
        <InvoiceTotals rows={[]} totalLabel="Grand Total" totalValue={`${formatMoney(totalBase)}`} />
      )}
    </AppModal>
  );
}
