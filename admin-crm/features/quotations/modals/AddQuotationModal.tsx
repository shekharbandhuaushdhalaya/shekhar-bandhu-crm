import { AppModal } from '../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import { useEffect, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Typography } from '../../../constants/theme';
import { api, Quotation, Product, Customer, Warehouse, InventoryEntry, QuotationItem } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { createStyles } from '../quotationStyles';
import { unwrapList } from '../../../utils/api/core';
import { InputShell } from '../../../components/InputShell';
import { InlineSelect } from '../../../components/InlineSelect';
import { Money } from '../../../components/Money';
import { FormField } from '../../../components/FormField';
import { FieldLayout } from '../../../constants/layout';
import { QuotationItemsEditor, ExtendedQuotationItem } from './QuotationItemsEditor';

export default function AddQuotationModal({ visible, onClose, onSaved, invoiceToEdit }: { visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Quotation | null }) {
  const { showToast } = useToast();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [quotationNo, setQuotationNo] = useState('');
  const [customerName, setPartyName] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [partyCity, setPartyCity] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [showWarehouseDropdown, setShowWarehouseDropdown] = useState(false);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseInventory, setWarehouseInventory] = useState<InventoryEntry[]>([]);
  const [status, setStatus] = useState('draft');
  const mode = 'pakka';
  const [freightAmount, setFreightAmount] = useState('');
  const [customerState, setCustomerState] = useState('Uttar Pradesh');

  // Customer & Product lists for selection
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [activeItemDropdownIdx, setActiveItemDropdownIdx] = useState<number | null>(null);
  const [itemSearchText, setItemSearchText] = useState('');

  const [items, setItems] = useState<ExtendedQuotationItem[]>([{ name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', mrp: 0, mrpText: '', discountPercent: 0, discountText: '', gstRate: 0 }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      if (invoiceToEdit) {

        setQuotationNo(invoiceToEdit.quotationNo || '');
        setPartyName(invoiceToEdit.customerName || '');
        setPartyAddress(invoiceToEdit.partyAddress || '');
        setShippingAddress(invoiceToEdit.shippingAddress || '');
        setWarehouseId(invoiceToEdit.warehouseId || '');
        setStatus(invoiceToEdit.status || 'draft');

        setFreightAmount(invoiceToEdit.freightAmount ? invoiceToEdit.freightAmount.toString() : '');
        setCustomerState(invoiceToEdit.stateOfSupply || 'Uttar Pradesh');
        setItems((invoiceToEdit.items || []).map(it => ({
          productId: it.productId,
          name: it.name,
          qty: it.boxes !== undefined ? it.boxes : it.qty,
          boxes: it.boxes !== undefined ? it.boxes : it.qty,
          rate: it.rate,
          rateText: it.rate.toString(),
          mrp: it.mrp || 0,
          mrpText: it.mrp ? it.mrp.toString() : '',
          discountPercent: it.discountPercent || 0,
          discountText: it.discountPercent ? it.discountPercent.toString() : '',
          batchNo: it.batchNo || '',
          packing: it.packing || 1,
          hsnCode: it.hsnCode || '',
          gstRate: it.gstRate || 0
        })));
      } else {

        setQuotationNo('');
        setPartyName('');
        setPartyAddress('');
        setShippingAddress('');
        setPartyCity('');
        setWarehouseId('');
        setShowWarehouseDropdown(false);
        setWarehouses([]);
        setWarehouseInventory([]);
        setStatus('draft');
        setItems([{ name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', gstRate: 0 }]);
        setShowCustomerDropdown(false);
        setActiveItemDropdownIdx(null);
        setItemSearchText('');
        setCustomerState('Uttar Pradesh');
      }

      const loadData = async () => {
        try {
          const [p, c, w] = await Promise.all([
            api.getProducts(),
            api.getCustomers(),
            api.getWarehouses()
          ]);
          setProducts(unwrapList(p));
          setCustomers(unwrapList(c));
          setWarehouses(w);
          if (w.length > 0 && !invoiceToEdit) {
            setWarehouseId(w[0]._id);
          }
        } catch (err: any) {
          console.error('Failed to fetch initial data in Challan modal:', err);
          showToast(`Unable to open Challan: ${err?.message || 'Products, customers, and warehouses could not be loaded. Please close and retry.'}`, 'error');
        }
      };
      loadData();
    }
  }, [visible, invoiceToEdit, showToast]);

  // When warehouseId changes, load warehouse inventory and reset items
  useEffect(() => {
    if (warehouseId) {
      const loadWarehouseInventory = async () => {
        try {
          const entries = await api.getInventoryEntries(warehouseId, "", true);
          setWarehouseInventory(entries);
        } catch (err: any) {
          console.error('Failed to fetch warehouse inventory:', err);
          setWarehouseInventory([]);
          showToast(`Inventory unavailable: ${err?.message || 'Could not load stock for this warehouse. Please retry before adding items.'}`, 'error');
        }
      };
      loadWarehouseInventory();
      if (!invoiceToEdit || invoiceToEdit.warehouseId !== warehouseId) {
        setItems([{ name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', gstRate: 0 }]);
      }
    } else {
      setWarehouseInventory([]);
    }
  }, [warehouseId]);

  const filteredCustomers = (customerName
    ? customers.filter(c =>
      (c.company || c.name || '').toLowerCase().includes(customerName.toLowerCase()) ||
      (c.contactPerson || '').toLowerCase().includes(customerName.toLowerCase())
    )
    : customers).filter(c => c.gstin && c.gstin.trim() !== '');

  const handleSelectCustomer = (c: Customer) => {
    const finalName = c.company || c.name;
    setPartyName(finalName);
    const hasGstin = !!(c.gstin && c.gstin.trim());

    setCustomerState(c.state || 'Uttar Pradesh');
    // Auto-fill billing address
    const addr = c.billingAddress;
    setPartyAddress(addr ? [addr.street, addr.city, addr.state, addr.pin].filter(Boolean).join(', ') : '');
    const sAddr = c.shippingAddress;
    setShippingAddress(sAddr && !c.shippingSameAsBilling ? [sAddr.street, sAddr.city, sAddr.state, sAddr.pin].filter(Boolean).join(', ') : (addr ? [addr.street, addr.city, addr.state, addr.pin].filter(Boolean).join(', ') : ''));
    setPartyCity(addr ? [addr.city, addr.state].filter(Boolean).join(', ') : (c.state || ''));
    setShowCustomerDropdown(false);
  };






  const handleSave = async () => {
    if (saving) return;
    const validItems = items.filter(it => it.name.trim() !== '' && it.productId);
    const partiallyFilledItems = items.filter(it => (it.name.trim() !== '' || !!it.productId) && !(it.name.trim() !== '' && it.productId));
    if (!customerName.trim() || validItems.length === 0 || !warehouseId || partiallyFilledItems.length > 0) {
      showToast('Please fill party name, select a source warehouse, and complete every started product row.', 'error');
      return;
    }
    const invalidItem = validItems.find(it =>
      !Number.isFinite(Number(it.qty)) || Number(it.qty) <= 0 ||
      !Number.isFinite(Number(it.packing)) || Number(it.packing) <= 0 ||
      !Number.isFinite(Number(it.rate)) || Number(it.rate) < 0 ||
      !Number.isFinite(Number(it.gstRate)) || Number(it.gstRate) < 0 || Number(it.gstRate) > 100
    );
    if (invalidItem) {
      showToast('Each product must have a positive quantity and packing, a non-negative rate, and a GST rate between 0 and 100%.', 'error');
      return;
    }
    const freight = freightAmount.trim() ? Number(freightAmount) : 0;
    if (!Number.isFinite(freight) || freight < 0) {
      showToast('Enter a valid non-negative freight amount.', 'error');
      return;
    }

    // No GSTIN required for quotation

    // Quotations do not check stock levels

    // Strip UI-only fields before saving
    const finalItems = validItems.map(({ maxQty: _maxQty, rateText: _rateText, mrpText: _mrpText, discountText: _discountText, ...rest }) => rest);

    setSaving(true);
    try {
      const selectedWarehouse = warehouses.find(w => w._id === warehouseId);
      const targetCust = customers.find(c => (c.company || c.name) === customerName.trim());
      const finalGstin = targetCust?.gstin || '';

      const invoiceData: Partial<Quotation> = {
        quotationNo: quotationNo.trim() || undefined,
        customerName: customerName.trim() || 'Walk-in Customer',
        partyAddress: partyAddress.trim(),
        shippingAddress: shippingAddress.trim(),
        stateOfSupply: customerState.trim() || 'Uttar Pradesh',
        gstin: finalGstin,
        warehouseId,
        warehouseName: selectedWarehouse ? selectedWarehouse.name : '',
        status,
        items: finalItems as QuotationItem[],
        mode,
        baseAmount: totalBase,
        cgst,
        sgst,
        igst,
        roundOff,
        freightAmount: parseFloat(freightAmount) || 0,
        amount: nettTotal
      };

      if (invoiceToEdit) {
        await api.updateQuotation(invoiceToEdit._id, invoiceData);
      } else {
        await api.createQuotation(invoiceData);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Failed to save quotation.', 'error');
    } finally {
      setSaving(false);
    }
  };


  const stateCheck = (customerState || 'Uttar Pradesh').trim().toLowerCase();
  const isIntraState = stateCheck === 'uttar pradesh' || stateCheck === 'up';

  let totalBase = 0;
  let totalTax = 0;
  items.forEach(it => {
    if (it.name.trim() !== '' && it.productId) {
      const itemBase = it.qty * (it.rate || 0) * (it.packing || 1);
      totalBase += itemBase;
      const gst = it.gstRate || 0;
      if (mode === 'pakka') {
        const itemTax = (itemBase * gst) / 100;
        totalTax += itemTax;
      }
    }
  });

  const freightVal = parseFloat(freightAmount) || 0;
  if (freightVal > 0) {
    totalBase += freightVal;
    if (mode === 'pakka') {
      totalTax += (freightVal * 18) / 100;
    }
  }

  const cgst = mode === 'pakka' && isIntraState ? totalTax / 2 : 0;
  const sgst = mode === 'pakka' && isIntraState ? totalTax / 2 : 0;
  const igst = mode === 'pakka' && !isIntraState ? totalTax : 0;
  const rawTotal = totalBase + cgst + sgst + igst;
  const nettTotal = Math.round(rawTotal);
  const roundOff = nettTotal - rawTotal;

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={invoiceToEdit ? 'Edit Sale Quotation' : 'New Sale Quotation'}
      size="full"
      keyboardAvoiding
      bodyPadding="normal"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: saving },
        { label: 'Save quotation', primary: true, onPress: handleSave, loading: saving, disabled: saving },
      ]}
    >
          {(showWarehouseDropdown || showCustomerDropdown || activeItemDropdownIdx !== null) && (
            <Pressable
              style={[
                StyleSheet.absoluteFill,
                { zIndex: showWarehouseDropdown ? 1019 : (showCustomerDropdown ? 1009 : 999) }
              ]}
              onPress={() => {
                setShowWarehouseDropdown(false);
                setShowCustomerDropdown(false);
                setActiveItemDropdownIdx(null);
              }}
            />
          )}
          <FormField label="Quotation Number">
            <InputShell icon="barcode-outline" readOnly value={invoiceToEdit ? quotationNo : "Auto-generated on Save"} editable={false} />
          </FormField>

          <View style={styles.headerRow}>
            <FormField label="Status" tight style={FieldLayout.grow}>
              <InputShell icon="information-circle" value={status} editable={false} />
            </FormField>

            <FormField label="Freight" tight style={FieldLayout.grow}>
              <InputShell icon="cube" placeholder="0.00" placeholderTextColor={colors.text.muted} value={freightAmount} onChangeText={setFreightAmount} keyboardType="numeric" />
            </FormField>
          </View>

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
          <FormField label="Party Name (Customer/Vendor)" required layer={1010}>
            <View style={styles.customSearchSelectContainer}>
              <InputShell icon="person-outline" placeholder="Search and select customer..." placeholderTextColor={colors.text.muted} value={customerName} onChangeText={(val) => { setPartyName(val); setShowCustomerDropdown(true); }} onFocus={() => setShowCustomerDropdown(true)} right={customerName ? (
                  <TouchableOpacity onPress={() => { setPartyName(''); setShowCustomerDropdown(true); }}>
                    <Ionicons name="close-circle" size={18} color={colors.text.muted} style={styles.clearIcon} />
                  </TouchableOpacity>
                ) : null} />
            </View>

            {showCustomerDropdown && (
              <View style={styles.customSelectPanel}>
                <ScrollView nestedScrollEnabled style={styles.dropdownScrollTall} keyboardShouldPersistTaps="handled">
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
                    <View style={styles.emptyOptionBox}>
                      <Text style={styles.emptyOptionText}>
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
          </FormField>

          {/* Billing Address Input */}
          <FormField label="Billing Address (Party Address)">
            <InputShell icon="location-outline" placeholder="Enter billing address..." placeholderTextColor={colors.text.muted} value={partyAddress} onChangeText={setPartyAddress} multiline />
          </FormField>

          {/* Shipping Address Input */}
          <FormField label="Shipping Address">
            <InputShell icon="bus-outline" placeholder="Enter shipping address..." placeholderTextColor={colors.text.muted} value={shippingAddress} onChangeText={setShippingAddress} multiline />
          </FormField>

          <QuotationItemsEditor
            items={items}
            onChangeItems={setItems}
            products={products}
            warehouseInventory={warehouseInventory}
            warehouseId={warehouseId}
          />

          {mode === 'pakka' ? (
            <View style={[styles.grandTotalContainer, { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.sm }]}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Total Base Value:</Text>
                <Money value={totalBase} style={styles.previewValue} />
              </View>
              {freightVal > 0 && (
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>Freight Added:</Text>
                  <Money value={freightVal} style={styles.previewValue} />
                </View>
              )}
              {isIntraState ? (
                <>
                  <View style={styles.summaryRow}>
 <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, color: colors.text.muted }]}>CGST:</Text>
 <Money value={cgst} style={[styles.grandTotalValue, { ...Typography.bodySm, color: colors.text.muted }]} />
                  </View>
                  <View style={styles.summaryRow}>
 <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, color: colors.text.muted }]}>SGST:</Text>
 <Money value={sgst} style={[styles.grandTotalValue, { ...Typography.bodySm, color: colors.text.muted }]} />
                  </View>
                </>
              ) : (
                <View style={styles.summaryRow}>
 <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, color: colors.text.muted }]}>IGST:</Text>
 <Money value={igst} style={[styles.grandTotalValue, { ...Typography.bodySm, color: colors.text.muted }]} />
                </View>
              )}
              <View style={styles.summaryTotalRow}>
                <Text style={styles.grandTotalLabel}>Nett Total:</Text>
                <Money value={nettTotal} style={styles.grandTotalValue} />
              </View>
            </View>
          ) : (
            <View style={styles.grandTotalContainer}>
              <Text style={styles.grandTotalLabel}>Grand Total:</Text>
              <Money value={totalBase} style={styles.grandTotalValue} />
            </View>
          )}
    </AppModal>
  );
}
