import { formatNumber } from '../../../utils/format';
import { AppModal } from '../../../components/AppModal';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import { useEffect, useState } from 'react';
import * as Print from 'expo-print';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Typography } from '../../../constants/theme';
import { api, Quotation, Product, Customer, Warehouse, InventoryEntry, QuotationItem } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import * as Sharing from 'expo-sharing';
import { FIRM_DETAILS } from '../../../constants/firm';
import { useToast } from '../../../utils/ToastContext';
import { createStyles } from '../quotationStyles';

interface ExtendedQuotationItem extends QuotationItem {
  maxQty?: number;
  rateText?: string;
  mrpText?: string;
  discountText?: string;
}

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
          setProducts(p);
          setCustomers(c);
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
  }, [visible, invoiceToEdit]);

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

  const handleItemNameChange = (idx: number, text: string) => {
    const next = [...items];
    next[idx].name = text;
    setItems(next);
    setItemSearchText(text);
    setActiveItemDropdownIdx(idx);
  };

  const handleItemFocus = (idx: number) => {
    setActiveItemDropdownIdx(idx);
    setItemSearchText(items[idx].name);
  };

  const getInventoryEntryDisplayName = (entry: InventoryEntry) => {
    const product = products.find(p => p._id === entry.productId);
    const name = product ? product.name : entry.productType || 'Unnamed Product';
    const size = entry.size || '';
    if (size && !name.toLowerCase().includes(size.toLowerCase())) {
      return `${name} (${size})`;
    }
    return name;
  };

  const getFilteredInventoryEntries = (search: string) => {
    const s = search ? search.toLowerCase() : '';

    // Combine actual inventory entries with dummy zero-stock entries for unstocked products
    const allDropdownItems: any[] = [...warehouseInventory];

    // Add dummy entries for products that have NO inventory entries at all
    products.forEach(p => {
      const hasEntry = warehouseInventory.some(e => e.productId === p._id);
      if (!hasEntry) {
        allDropdownItems.push({
          _id: p._id,
          productId: p._id,
          productType: p.productType || '',
          size: p.size || '',
          colour: p.colour || '',
          shape: p.shape || '',
          weight: p.weight || '',
          hsnCode: p.hsnCode || '',
          vendorId: '',
          vendorName: '',
          qtyBoxes: 0,
          packing: 1,
          warehouseId: warehouseId,
          warehouseName: ''
        });
      }
    });

    if (!s) return allDropdownItems;

    return allDropdownItems.filter(entry => {
      const displayName = getInventoryEntryDisplayName(entry).toLowerCase();
      const colour = (entry.colour || '').toLowerCase();
      const shape = (entry.shape || '').toLowerCase();
      return displayName.includes(s) || colour.includes(s) || shape.includes(s);
    });
  };

  const handleSelectInventoryEntry = (idx: number, entry: InventoryEntry) => {
    const next = [...items];
    const product = products.find(p => p._id === entry.productId);
    const price = product ? product.price : 0;
    const gst = product ? (product.gstRate || FIRM_DETAILS.defaultGstRate) : FIRM_DETAILS.defaultGstRate;
    const hsn = product ? (product.hsnCode || '') : '';

    const productMrp = product ? (product.mrp || product.price || 0) : 0;

    next[idx] = {
      productId: entry.productId,
      name: getInventoryEntryDisplayName(entry),
      qty: 1,
      boxes: 1,
      mrp: productMrp,
      mrpText: productMrp > 0 ? productMrp.toString() : '',
      discountPercent: 0,
      discountText: '',
      rate: price,
      rateText: price.toString(),
      packing: entry.packing || 1,
      gstRate: gst,
      hsnCode: hsn,
      maxQty: entry.qtyBoxes,
      batchNo: entry.batchNo || ''
    };
    setItems(next);
    setActiveItemDropdownIdx(null);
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
    const finalItems = validItems.map(({ maxQty, rateText, mrpText, discountText, ...rest }) => rest);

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

  const addItemRow = () => setItems([{ name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', mrp: 0, mrpText: '', discountPercent: 0, discountText: '', gstRate: 0, batchNo: '' }, ...items]);
  const removeItemRow = (idx: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== idx));
    }
    if (activeItemDropdownIdx === idx) {
      setActiveItemDropdownIdx(null);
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
      bodyStyle={{ padding: Spacing.lg }}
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
          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Quotation Number</Text>
            <View style={[styles.formInput, { backgroundColor: colors.bg.secondary, borderColor: colors.border }]}>
              <Ionicons name="barcode-outline" size={16} color={colors.text.muted} />
              <TextInput style={[styles.formInputText, { color: colors.text.muted }]} value={invoiceToEdit ? quotationNo : "Auto-generated on Save"} editable={false} />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: Spacing.snug }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.formLabel}>Status</Text>
              <View style={styles.formInput}>
                <Ionicons name="information-circle" size={18} color={colors.text.muted} />
                <TextInput
                  style={styles.formInputText}
                  value={status}
                  editable={false}
                />
              </View>
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.formLabel}>Freight (₹)</Text>
              <View style={styles.formInput}>
                <Ionicons name="cube" size={18} color={colors.text.muted} />
                <TextInput
                  style={styles.formInputText}
                  placeholder="0.00"
                  placeholderTextColor={colors.text.muted}
                  value={freightAmount}
                  onChangeText={setFreightAmount}
                  keyboardType="numeric"
                />
              </View>
            </View>
          </View>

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
            <Text style={styles.formLabel}>Party Name (Customer/Vendor) *</Text>
            <View style={styles.customSearchSelectContainer}>
              <View style={styles.formInput}>
                <Ionicons name="person-outline" size={16} color={colors.text.muted} />
                <TextInput
                  style={styles.formInputText}
                  placeholder="Search and select customer..."
                  placeholderTextColor={colors.text.muted}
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
                value={shippingAddress}
                onChangeText={setShippingAddress}
                multiline
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.compact, marginBottom: Spacing.sm }}>
            <Text style={styles.sectionTitle}>Quotation Items</Text>
            <WorkspaceButton label="Add Item" icon="add" onPress={addItemRow} variant="secondary" />
          </View>

          {items.map((it, idx) => {
            const subtotal = it.qty * (it.rate || 0) * (it.packing || 1);
            const isDropdownOpen = activeItemDropdownIdx === idx;
            const filtered = getFilteredInventoryEntries(isDropdownOpen ? itemSearchText : '');

            // Check stock limits
            const matchedEntry = warehouseInventory.find(e =>
              e.productId === it.productId &&
              (e.packing || 1) === (it.packing || 1)
            );
            const maxQty = matchedEntry ? matchedEntry.qtyBoxes : 0;
            const hasError = !!(it.productId && it.qty > maxQty);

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
                              Packing: {entry.packing} | Vendor: {entry.vendorName} | Available: {entry.qtyBoxes * (entry.packing || 1)} pcs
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
                      keyboardType="numeric"
                      value={it.mrpText !== undefined ? it.mrpText : (it.mrp || 0).toString()}
                      onChangeText={(v) => {
                        const next = [...items];
                        const mrpVal = parseFloat(v) || 0;
                        next[idx].mrpText = v;
                        next[idx].mrp = mrpVal;
                        const disc = next[idx].discountPercent || 0;
                        const computedRate = mrpVal > 0 ? (disc > 0 ? mrpVal * (1 - disc / 100) : mrpVal) : (next[idx].rate || 0);
                        next[idx].rate = computedRate;
                        next[idx].rateText = computedRate > 0 ? computedRate.toString() : '';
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
                      keyboardType="numeric"
                      value={it.discountText !== undefined ? it.discountText : (it.discountPercent || 0).toString()}
                      onChangeText={(v) => {
                        const next = [...items];
                        const discVal = parseFloat(v) || 0;
                        next[idx].discountText = v;
                        next[idx].discountPercent = discVal;
                        const mrpVal = next[idx].mrp || next[idx].rate || 0;
                        const computedRate = mrpVal > 0 ? mrpVal * (1 - discVal / 100) : (next[idx].rate || 0);
                        next[idx].rate = computedRate;
                        next[idx].rateText = computedRate > 0 ? computedRate.toString() : '';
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
                      keyboardType="numeric"
                      value={it.rateText !== undefined ? it.rateText : (it.rate || 0).toString()}
                      onChangeText={(v) => {
                        const next = [...items];
                        const netRate = parseFloat(v) || 0;
                        next[idx].rateText = v;
                        next[idx].rate = netRate;
                        const mrpVal = next[idx].mrp || 0;
                        if (mrpVal > 0 && mrpVal >= netRate) {
                          const computedDisc = ((mrpVal - netRate) / mrpVal) * 100;
                          next[idx].discountPercent = parseFloat(computedDisc.toFixed(1));
                          next[idx].discountText = computedDisc > 0 ? computedDisc.toFixed(1) : '';
                        }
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
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.xs }}>
                    <Text style={{ ...Typography.eyebrow, color: hasError ? colors.danger : colors.text.muted, fontWeight: '600' }}>
                      {hasError ? ` Exceeds stock: ${maxQty} boxes` : `Stock: ${maxQty} boxes (Pack: ${it.packing || 1})`}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                      <Ionicons name="barcode-outline" size={11} color={colors.primary} />
                      <TextInput
                        style={{ ...Typography.eyebrow, color: colors.primary, borderBottomWidth: 1, borderBottomColor: colors.primary + '50', minWidth: 80, paddingVertical: 1 }}
                        placeholder="Batch No."
                        placeholderTextColor={colors.text.muted}
                        value={it.batchNo || ''}
                        onChangeText={(v) => {
                          const next = [...items];
                          next[idx].batchNo = v;
                          setItems(next);
                        }}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}

          {mode === 'pakka' ? (
            <View style={[styles.grandTotalContainer, { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.tight }]}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Total Base Value:</Text>
                <Text style={styles.previewValue}>₹{formatNumber(totalBase, { minDecimals: 2, maxDecimals: 2 })}</Text>
              </View>
              {freightVal > 0 && (
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>Freight Added:</Text>
                  <Text style={styles.previewValue}>₹{formatNumber(freightVal, { minDecimals: 2, maxDecimals: 2 })}</Text>
                </View>
              )}
              {isIntraState ? (
                <>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xxs }}>
                    <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>CGST:</Text>
                    <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>₹{formatNumber(cgst, { minDecimals: 2, maxDecimals: 2 })}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xxs }}>
                    <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>SGST:</Text>
                    <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>₹{formatNumber(sgst, { minDecimals: 2, maxDecimals: 2 })}</Text>
                  </View>
                </>
              ) : (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xxs }}>
                  <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>IGST:</Text>
                  <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>₹{formatNumber(igst, { minDecimals: 2, maxDecimals: 2 })}</Text>
                </View>
              )}
              <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.tight, marginTop: Spacing.xs, flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.grandTotalLabel}>Nett Total:</Text>
                <Text style={styles.grandTotalValue}>₹{formatNumber(nettTotal, { minDecimals: 2, maxDecimals: 2 })}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.grandTotalContainer}>
              <Text style={styles.grandTotalLabel}>Grand Total:</Text>
              <Text style={styles.grandTotalValue}>₹{formatNumber(totalBase, { minDecimals: 2, maxDecimals: 2 })}</Text>
            </View>
          )}
    </AppModal>
  );
}
