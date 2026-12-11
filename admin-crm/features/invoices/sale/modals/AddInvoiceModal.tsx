import React from 'react';
import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { Invoice, Product, Customer, Warehouse } from '../../../../utils/api';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Typography } from '../../../../constants/theme';
import { View, ScrollView, StyleSheet, Platform, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { formatNumber } from '../../../../utils/format';
import { lineSubtotal, withDiscountPercent, withMrp, withNetRate } from '../../../../utils/invoiceLineModel';
import { router } from 'expo-router';
import { useAddSaleInvoiceForm } from './useAddSaleInvoiceForm';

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
        <View style={{ alignItems: 'center', gap: Spacing.compact }}>
          <Ionicons name="document-text-outline" size={48} color={colors.primary} />
          <Text style={{ ...Typography.h2, color: colors.text.primary, textAlign: 'center' }}>Create from a posted Sale Challan</Text>
          <Text style={{ ...Typography.body, color: colors.text.secondary, textAlign: 'center' }}>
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
      bodyStyle={{ padding: Spacing.lg }}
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
      <View style={{ flexDirection: 'row', gap: Spacing.compact }}>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Invoice Number</Text>
          <View style={[styles.formInput, { backgroundColor: colors.bg.secondary, borderColor: colors.border }]}>
            <Ionicons name="barcode-outline" size={16} color={colors.text.muted} />
            <TextInput style={[styles.formInputText, { color: colors.text.muted }]} value={invoiceToEdit ? invoiceNo : "Auto-generated on Save"} editable={false} />
          </View>
        </View>

        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Date</Text>
          <View style={styles.formInput}>
            <Ionicons name="calendar-outline" size={16} color={colors.text.muted} />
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
          </View>
        </View>
      </View>

      {/* Option to override default customer payment terms */}
      <TouchableOpacity
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md, marginTop: Spacing.xs }}
        onPress={() => setOverridePaymentTerms(!overridePaymentTerms)}
      >
        <Ionicons
          name={overridePaymentTerms ? "checkbox" : "square-outline"}
          size={18}
          color={overridePaymentTerms ? colors.primary : colors.text.muted}
        />
        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }}>
          Override default customer payment terms
        </Text>
      </TouchableOpacity>

      {overridePaymentTerms && (
        <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: -8, marginBottom: Spacing.compact }}>
          <View style={[styles.formGroup, { flex: 1, zIndex: 1015 }]}>
            <Text style={styles.formLabel}>Payment Terms</Text>
            <View style={styles.formInput}>
              <Ionicons name="time-outline" size={16} color={colors.text.muted} />
              {Platform.OS === 'web' ? React.createElement('select', {
                value: paymentTermsDays,
                onChange: (e: any) => handlePaymentTermsChange(e.target.value),
                style: { ...Typography.body, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
              }, [
                React.createElement('option', { value: '', key: 'none' }, 'Custom / Select...'),
                React.createElement('option', { value: '0', key: '0' }, 'Due on Receipt'),
                React.createElement('option', { value: '15', key: '15' }, '15 Days'),
                React.createElement('option', { value: '30', key: '30' }, '30 Days'),
                React.createElement('option', { value: '45', key: '45' }, '45 Days'),
                React.createElement('option', { value: '60', key: '60' }, '60 Days'),
                React.createElement('option', { value: '90', key: '90' }, '90 Days')
              ]) : (
                <>
                  <TouchableOpacity style={{ flex: 1, height: '100%', justifyContent: 'center' }} onPress={() => setShowTermsDropdown(!showTermsDropdown)}>
                    <Text style={{ ...Typography.body, color: paymentTermsDays ? colors.text.primary : colors.text.muted }}>
                      {paymentTermsDays ? (paymentTermsDays === '0' ? 'Due on Receipt' : `${paymentTermsDays} Days`) : 'Select Terms...'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setShowTermsDropdown(!showTermsDropdown)}>
                    <Ionicons name={showTermsDropdown ? "chevron-up" : "chevron-down"} size={16} color={colors.text.muted} />
                  </TouchableOpacity>
                </>
              )}
            </View>

            {showTermsDropdown && Platform.OS !== 'web' && (
              <View style={[styles.customSelectPanel, { top: 75 }]}>
                <ScrollView nestedScrollEnabled style={{ maxHeight: 150 }} keyboardShouldPersistTaps="handled">
                  {[
                    { val: '', label: 'Custom / Select...' },
                    { val: '0', label: 'Due on Receipt' },
                    { val: '15', label: '15 Days' },
                    { val: '30', label: '30 Days' },
                    { val: '45', label: '45 Days' },
                    { val: '60', label: '60 Days' },
                    { val: '90', label: '90 Days' },
                  ].map(t => (
                    <TouchableOpacity
                      key={t.val}
                      style={styles.customSelectItem}
                      onPress={() => {
                        handlePaymentTermsChange(t.val);
                        setShowTermsDropdown(false);
                      }}
                    >
                      <Text style={styles.customSelectItemText}>{t.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>

          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Calculated Due Date</Text>
            <View style={[styles.formInput, { backgroundColor: colors.bg.secondary, borderColor: colors.border }]}>
              <Ionicons name="calendar" size={16} color={colors.text.muted} />
              <TextInput style={[styles.formInputText, { color: colors.text.muted }]} value={dueDate} editable={false} placeholder="Select terms..." />
            </View>
          </View>
        </View>
      )}

      {/* Source Warehouse Selection */}
      <View style={[styles.formGroup, { zIndex: 1020 }]}>
        <Text style={styles.formLabel}>Source Warehouse *</Text>
        <View style={styles.customSearchSelectContainer}>
          <TouchableOpacity
            style={styles.formInput}
            onPress={() => setShowWarehouseDropdown(!showWarehouseDropdown)}
          >
            <Ionicons name="business-outline" size={16} color={colors.text.muted} />
            <Text style={[styles.formInputText, { paddingVertical: Spacing.compact, lineHeight: 20 }]}>
              {warehouses.find(w => w._id === warehouseId)?.name || 'Select Source Warehouse...'}
            </Text>
            <Ionicons name={showWarehouseDropdown ? "chevron-up" : "chevron-down"} size={16} color={colors.text.muted} />
          </TouchableOpacity>

          {showWarehouseDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 150 }} keyboardShouldPersistTaps="handled">
                {warehouses.map(w => (
                  <TouchableOpacity
                    key={w._id}
                    style={styles.customSelectItem}
                    onPress={() => {
                      setWarehouseId(w._id);
                      setShowWarehouseDropdown(false);
                    }}
                  >
                    <Text style={styles.customSelectItemText}>{w.name}</Text>
                    <Text style={styles.customSelectItemSubtext}>{w.city}, {w.state}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </View>

      {/* Party Name Customer Search Input Selector */}
      <View style={[styles.formGroup, { zIndex: 1010 }]}>
        <Text style={styles.formLabel}>Party Name (Customer) *</Text>
        <View style={styles.customSearchSelectContainer}>
          <View style={styles.formInput}>
            <Ionicons name="person-outline" size={16} color={colors.text.muted} />
            <TextInput
              style={styles.formInputText}
              placeholder="Search and select customer..."
              placeholderTextColor={colors.text.muted}
              accessibilityLabel="Customer"
              value={customerName}
              onChangeText={(val) => {
                setPartyName(val);
                setShowCustomerDropdown(true);
              }}
              onFocus={() => setShowCustomerDropdown(true)}
            />
            {customerName ? (
              <TouchableOpacity onPress={() => { setPartyName(''); setShowCustomerDropdown(true); }}>
                <Ionicons name="close-circle" size={18} color={colors.text.muted} style={{ paddingLeft: Spacing.tight }} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {showCustomerDropdown && (
          <View style={styles.customSelectPanel}>
            <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }} keyboardShouldPersistTaps="handled">
              {filteredCustomers.map(c => {
                const cName = c.company || c.name;
                return (
                  <TouchableOpacity
                    key={c._id}
                    style={styles.customSelectItem}
                    onPress={() => handleSelectCustomer(c)}
                  >
                    <Text style={styles.customSelectItemText}>{cName}</Text>
                    <Text style={styles.customSelectItemSubtext}>
                      {c.gstin ? `GSTIN: ${c.gstin}` : 'Cash / Unregistered'}
                      {c.phone ? ` | Phone: ${c.phone}` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {filteredCustomers.length === 0 && (
                <View style={{ padding: Spacing.compact }}>
                  <Text style={{ ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' }}>
                    No customers found (typing custom name)
                  </Text>
                </View>
              )}
              <TouchableOpacity
                style={[styles.customSelectItem, { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary }]}
                onPress={() => setShowCustomerDropdown(false)}
              >
                <Text style={[styles.customSelectItemText, { color: colors.primary, textAlign: 'center' }]}>
                   Use typed custom name
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}
      </View>

      {/* Billing Address Input */}
      <View style={styles.formGroup}>
        <Text style={styles.formLabel}>Billing Address (Party Address)</Text>
        <View style={styles.formInput}>
          <Ionicons name="location-outline" size={16} color={colors.text.muted} />
          <TextInput
            style={styles.formInputText}
            placeholder="Enter billing address..."
            placeholderTextColor={colors.text.muted}
            accessibilityLabel="Billing address"
            value={partyAddress}
            onChangeText={setPartyAddress}
            multiline
          />
        </View>
      </View>

      {/* Shipping Address Input */}
      <View style={styles.formGroup}>
        <Text style={styles.formLabel}>Shipping Address</Text>
        <View style={styles.formInput}>
          <Ionicons name="bus-outline" size={16} color={colors.text.muted} />
          <TextInput
            style={styles.formInputText}
            placeholder="Enter shipping address..."
            placeholderTextColor={colors.text.muted}
            accessibilityLabel="Shipping address"
            value={shippingAddress}
            onChangeText={setShippingAddress}
            multiline
          />
        </View>
      </View>

      {/* Transport Details Row */}
      <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.compact }}>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Transport</Text>
          <View style={styles.formInput}>
            <Ionicons name="bus-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="Transport name..." placeholderTextColor={colors.text.muted} accessibilityLabel="Transport name" value={transport} onChangeText={setTransport} />
          </View>
        </View>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Vehicle No.</Text>
          <View style={styles.formInput}>
            <Ionicons name="car-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="UP65..." placeholderTextColor={colors.text.muted} accessibilityLabel="Vehicle number" value={vehicleNo} onChangeText={setVehicleNo} />
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.compact }}>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>E-Way Bill No.</Text>
          <View style={styles.formInput}>
            <Ionicons name="document-text-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="E-Way Bill..." placeholderTextColor={colors.text.muted} accessibilityLabel="E-Way Bill number" value={ewayBillNo} onChangeText={setEwayBillNo} keyboardType="numeric" />
          </View>
        </View>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>IRN</Text>
          <View style={styles.formInput}>
            <Ionicons name="qr-code-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="IRN..." placeholderTextColor={colors.text.muted} accessibilityLabel="Invoice reference number (IRN)" value={irn} onChangeText={setIrn} />
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.compact }}>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Internal Freight Exp.</Text>
          <View style={styles.formInput}>
            <Ionicons name="cube" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="Paid by Us..." placeholderTextColor={colors.text.muted} accessibilityLabel="Internal freight expense" value={internalFreightExpense} onChangeText={setInternalFreightExpense} keyboardType="numeric" />
          </View>
        </View>
        <View style={[styles.formGroup, { flex: 1 }]} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.compact, marginBottom: Spacing.sm }}>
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
          <View key={idx} style={[styles.itemCardForm, { zIndex: isDropdownOpen ? 1000 : 100 - idx, position: 'relative' }]}>
            {/* Row Header/Top line: Product Selection */}
            <View style={{ position: 'relative', zIndex: isDropdownOpen ? 10 : 1 }}>
              <Text style={styles.itemSublabel}>Select Product (From Warehouse Stock) *</Text>
              <View style={styles.formInput}>
                <Ionicons name="cube-outline" size={14} color={colors.text.muted} />
                <TextInput
                  style={styles.formInputText}
                  placeholder="Type to search product stock..."
                  placeholderTextColor={colors.text.muted}
                  value={it.name}
                  accessibilityLabel={`Product for ${lineLabel}`}
                  onChangeText={(v) => handleItemNameChange(idx, v)}
                  onFocus={() => handleItemFocus(idx)}
                />
                {it.name ? (
                  <TouchableOpacity onPress={() => {
                    const next = [...items];
                    next[idx] = { name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', gstRate: 0 };
                    setItems(next);
                    setItemSearchText('');
                    setActiveItemDropdownIdx(idx);
                  }}>
                    <Ionicons name="close-circle" size={16} color={colors.text.muted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {isDropdownOpen && (
                <View style={styles.customSelectPanel}>
                  <ScrollView nestedScrollEnabled style={{ maxHeight: 150 }} keyboardShouldPersistTaps="handled">
                    {filtered.map(entry => (
                      <TouchableOpacity
                        key={entry._id}
                        style={styles.customSelectItem}
                        onPress={() => handleSelectInventoryEntry(idx, entry)}
                      >
                        <Text style={styles.customSelectItemText}>{getInventoryEntryDisplayName(entry)}</Text>
                        <Text style={styles.customSelectItemSubtext}>
                          Packing: {entry.packing} | Vendor: {entry.vendorName} | Available: {entry.qtyBoxes} boxes
                        </Text>
                      </TouchableOpacity>
                    ))}
                    {filtered.length === 0 && (
                      <View style={{ padding: Spacing.compact }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' }}>No available stock entries in this warehouse</Text>
                      </View>
                    )}
                    <TouchableOpacity
                      style={[styles.customSelectItem, { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary }]}
                      onPress={() => setActiveItemDropdownIdx(null)}
                    >
                      <Text style={[styles.customSelectItemText, { color: colors.primary, textAlign: 'center' }]}>
                         Close list
                      </Text>
                    </TouchableOpacity>
                  </ScrollView>
                </View>
              )}
            </View>

            {/* Bottom line: Qty, MRP, Disc %, Net Rate, Subtotal, Remove */}
            <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 70 }}>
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
                    const val = parseInt(v) || 0;
                    next[idx].qty = val;
                    next[idx].boxes = val;
                    setItems(next);
                  }}
                />
              </View>

              <View style={{ flex: 1.2, minWidth: 80 }}>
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

              <View style={{ flex: 1, minWidth: 70 }}>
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

              <View style={{ flex: 1.2, minWidth: 80 }}>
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

              <View style={{ flex: 1.5, minWidth: 90, alignItems: 'flex-end', justifyContent: 'center', minHeight: 40, marginTop: Spacing.compact }}>
                <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Amount</Text>
                <Text style={{ ...Typography.bodySm, color: colors.success, fontWeight: '600' }}>
                  ₹{formatNumber(subtotal, { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>

              {items.length > 1 && (
                <TouchableOpacity style={[styles.itemRemoveBtn, { marginTop: Spacing.airy }]} onPress={() => removeItemRow(idx)}>
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>

            {it.productId ? (
              <View style={{ marginTop: Spacing.xs }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ ...Typography.eyebrow, color: hasError ? colors.danger : colors.text.muted, fontWeight: '600' }}>
                    {hasError ? ` Exceeds stock: ${maxQty} boxes` : `Stock: ${maxQty} boxes (Pack: ${it.packing || 1})`}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                      <Ionicons name="pricetag-outline" size={11} color={colors.text.muted} />
                      <TextInput
                        style={{ ...Typography.eyebrow, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 55, paddingVertical: 1, paddingHorizontal: Spacing.xxs }}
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
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                      <Ionicons name="barcode-outline" size={11} color={colors.primary} />
                      <TextInput
                        style={{ ...Typography.eyebrow, color: colors.primary, borderBottomWidth: 1, borderBottomColor: colors.primary + '50', minWidth: 65, paddingVertical: 1, paddingHorizontal: Spacing.xxs }}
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
                <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.xs, alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Ionicons name="calendar-outline" size={11} color={colors.text.muted} />
                    <TextInput
                      style={{ ...Typography.eyebrow, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 85, paddingVertical: 1, paddingHorizontal: Spacing.xxs }}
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
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Ionicons name="calendar-outline" size={11} color={colors.danger} />
                    <TextInput
                      style={{ ...Typography.eyebrow, color: colors.danger, borderBottomWidth: 1, borderBottomColor: colors.danger + '50', minWidth: 85, paddingVertical: 1, paddingHorizontal: Spacing.xxs }}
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
              ? [{ label: 'Total Item MRP', value: `₹${formatNumber(totalMrpValue, { minDecimals: 2, maxDecimals: 2 })}` }]
              : []),
            ...(totalDiscountSaved > 0
              ? [{
                  label: 'Total Discount Saved',
                  value: `- ₹${formatNumber(totalDiscountSaved, { minDecimals: 2, maxDecimals: 2 })}`,
                  tone: 'success' as const,
                  pill: true,
                }]
              : []),
            { label: 'Taxable Base Amount', value: `₹${formatNumber(totalBase, { minDecimals: 2, maxDecimals: 2 })}` },
            ...(isIntraState
              ? [
                  { label: 'CGST', value: `₹${formatNumber(cgst, { minDecimals: 2, maxDecimals: 2 })}`, tone: 'muted' as const },
                  { label: 'SGST', value: `₹${formatNumber(sgst, { minDecimals: 2, maxDecimals: 2 })}`, tone: 'muted' as const },
                ]
              : [{ label: 'IGST', value: `₹${formatNumber(igst, { minDecimals: 2, maxDecimals: 2 })}`, tone: 'muted' as const }]),
          ]}
          totalLabel="Nett Total"
          totalValue={`₹${formatNumber(nettTotal, { minDecimals: 2, maxDecimals: 2 })}`}
        />
      ) : (
        <InvoiceTotals rows={[]} totalLabel="Grand Total" totalValue={`₹${formatNumber(totalBase, { minDecimals: 2, maxDecimals: 2 })}`} />
      )}
    </AppModal>
  );
}
