import { formatNumber } from '../../../../utils/format';
import { AppModal } from '../../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { AppText as Text } from '../../../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, StyleSheet, Platform, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { api, Invoice, Product, Customer, Warehouse, InventoryEntry, InvoiceItem } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { FIRM_DETAILS } from '../../../../constants/firm';
import { useToast } from '../../../../utils/ToastContext';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { createStyles } from '../saleStyles';

interface ExtendedInvoiceItem extends InvoiceItem {
  maxQty?: number;
  rateText?: string;
  mrpText?: string;
  discountText?: string;
}

export default function AddInvoiceModal({ visible, onClose, onSaved, invoiceToEdit }: { visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const [invoiceNo, setInvoiceNo] = useState('');
  const [customerName, setPartyName] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [date, setDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paymentTermsDays, setPaymentTermsDays] = useState('');
  const [showTermsDropdown, setShowTermsDropdown] = useState(false);
  const [shippingAddress, setShippingAddress] = useState('');
  const [transport, setTransport] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [ewayBillNo, setEwayBillNo] = useState('');
  const [irn, setIrn] = useState('');
  const [partyCity, setPartyCity] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [showWarehouseDropdown, setShowWarehouseDropdown] = useState(false);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseInventory, setWarehouseInventory] = useState<InventoryEntry[]>([]);
  const [status, setStatus] = useState('draft');
  const mode = 'regular';
  const [internalFreightExpense, setInternalFreightExpense] = useState('');
  const [customerState, setCustomerState] = useState('Uttar Pradesh');
  const [overridePaymentTerms, setOverridePaymentTerms] = useState(false);

  // Customer & Product lists for selection
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [activeItemDropdownIdx, setActiveItemDropdownIdx] = useState<number | null>(null);
  const [itemSearchText, setItemSearchText] = useState('');

  const [items, setItems] = useState<ExtendedInvoiceItem[]>([{ name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', gstRate: 0, hsnCode: '', batchNo: '', mfgDate: '', expiryDate: '' }]);

  useEffect(() => {
    if (visible) {
      if (invoiceToEdit) {
        setDate(invoiceToEdit.date ? new Date(invoiceToEdit.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
        setDueDate(invoiceToEdit.dueDate ? new Date(invoiceToEdit.dueDate).toISOString().split('T')[0] : '');
        setPaymentTermsDays('');
        setShowTermsDropdown(false);
        setInvoiceNo(invoiceToEdit.invoiceNo || '');
        setPartyName(invoiceToEdit.customerName || '');
        setPartyAddress(invoiceToEdit.partyAddress || '');
        setShippingAddress(invoiceToEdit.shippingAddress || '');
        setTransport(invoiceToEdit.transport || '');
        setVehicleNo(invoiceToEdit.vehicleNo || '');
        setEwayBillNo(invoiceToEdit.ewayBillNo || '');
        setIrn(invoiceToEdit.irn || '');
        setWarehouseId(invoiceToEdit.warehouseId || '');
        setStatus(invoiceToEdit.status || 'draft');
        setInternalFreightExpense(invoiceToEdit.internalFreightExpense ? invoiceToEdit.internalFreightExpense.toString() : '');
        setCustomerState(invoiceToEdit.stateOfSupply || 'Uttar Pradesh');
        setItems((invoiceToEdit.items || []).map(it => ({
          productId: it.productId,
          name: it.name,
          qty: it.boxes !== undefined ? it.boxes : it.qty,
          boxes: it.boxes !== undefined ? it.boxes : it.qty,
          mrp: it.mrp || it.rate || 0,
          mrpText: (it.mrp || it.rate || 0).toString(),
          discountPercent: it.discountPercent || 0,
          discountText: (it.discountPercent || 0).toString(),
          rate: it.rate,
          rateText: it.rate.toString(),
          packing: it.packing || 1,
          hsnCode: it.hsnCode || '',
          gstRate: it.gstRate || 0,
          batchNo: (it as any).batchNo || '',
          mfgDate: (it as any).mfgDate || '',
          expiryDate: (it as any).expiryDate || ''
        })));
        setOverridePaymentTerms(true);
      } else {
        setDate(new Date().toISOString().split('T')[0]);
        setDueDate('');
        setPaymentTermsDays('');
        setShowTermsDropdown(false);
        setInvoiceNo('');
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
        setOverridePaymentTerms(false);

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
          showToast(err.message || 'Could not load customers, products, and warehouses. Close and retry.', 'error');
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
          showToast(err.message || 'Could not load warehouse inventory. Please select the warehouse again.', 'error');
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

    // Auto-calculate Due Date
    if (c.paymentTerms) {
      const match = c.paymentTerms.match(/\d+/);
      if (match) {
        const days = parseInt(match[0], 10);
        setPaymentTermsDays(days.toString());
        const invDate = new Date(date || Date.now());
        invDate.setDate(invDate.getDate() + days);
        setDueDate(invDate.toISOString().split('T')[0]);
      } else if (c.paymentTerms.toLowerCase().includes('receipt')) {
        setPaymentTermsDays('0');
        setDueDate(date || new Date().toISOString().split('T')[0]);
      } else {
        setPaymentTermsDays('');
      }
    } else {
      setPaymentTermsDays('');
    }

    setShowCustomerDropdown(false);
  };

  const handlePaymentTermsChange = (val: string) => {
    setPaymentTermsDays(val);
    if (!val) {
      setDueDate('');
      return;
    }
    const days = parseInt(val, 10);
    const invDate = new Date(date || Date.now());
    invDate.setDate(invDate.getDate() + days);
    setDueDate(invDate.toISOString().split('T')[0]);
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
    const productMrp = product ? (product.mrp || product.price || 0) : 0;
    const basePrice = product ? (product.price || productMrp) : 0;
    const gst = product ? (product.gstRate || FIRM_DETAILS.defaultGstRate) : FIRM_DETAILS.defaultGstRate;
    const hsn = product ? (product.hsnCode || '') : '';

    // Check target customer default discount
    const targetCustomer = customers.find(c => (c.company || c.name || '').trim().toLowerCase() === customerName.trim().toLowerCase());
    const customerDisc = targetCustomer ? (targetCustomer.discountPercent || 0) : 0;
    const netRate = customerDisc > 0 && productMrp > 0 ? (productMrp * (1 - customerDisc / 100)) : basePrice;

    next[idx] = {
      productId: entry.productId,
      name: getInventoryEntryDisplayName(entry),
      qty: 1,
      boxes: 1,
      mrp: productMrp,
      mrpText: productMrp > 0 ? productMrp.toString() : '',
      discountPercent: customerDisc,
      discountText: customerDisc > 0 ? customerDisc.toString() : '',
      rate: netRate,
      rateText: netRate > 0 ? netRate.toString() : '',
      packing: entry.packing || 1,
      gstRate: gst,
      hsnCode: hsn,
      maxQty: entry.qtyBoxes,
      batchNo: entry.batchNo || '',
      mfgDate: (entry as any).mfgDate || '',
      expiryDate: (entry as any).expiryDate || ''
    };
    setItems(next);
    setActiveItemDropdownIdx(null);
  };

  const handleSave = async () => {
    const validItems = items.filter(it => it.name.trim() !== '' && it.productId);
    if (!customerName.trim() || validItems.length === 0 || !warehouseId) {
      showToast('Please fill party name, select a source warehouse, and add at least one product.', 'error');
      return;
    }

    // Enforce that customer has a GSTIN
    const selectedCustomer = customers.find(
      c => (c.company || c.name || '').trim().toLowerCase() === customerName.trim().toLowerCase()
    );
    if (!selectedCustomer || !selectedCustomer.gstin || !selectedCustomer.gstin.trim()) {
      showToast('Sale invoices can only be created for customers with a valid GSTIN. Create the sale from Sales Workspace and generate the invoice from a posted Sale Challan.', 'error');
      return;
    }

    // Strip maxQty before saving
    const finalItems = validItems.map(({ maxQty, ...rest }) => rest);

    try {
      const selectedWarehouse = warehouses.find(w => w._id === warehouseId);
      const targetCust = customers.find(c => (c.company || c.name) === customerName.trim());
      const finalGstin = targetCust?.gstin || '';

      const invoiceData: Partial<Invoice> = {
        date: date ? new Date(date).toISOString() : undefined,
        dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
        invoiceNo: invoiceNo.trim() || undefined,
        customerName: customerName.trim() || 'Walk-in Customer',
        partyAddress: partyAddress.trim(),
        shippingAddress: shippingAddress.trim(),
        transport: transport.trim(),
        vehicleNo: vehicleNo.trim(),
        ewayBillNo: ewayBillNo.trim(),
        irn: irn.trim(),
        stateOfSupply: customerState.trim() || 'Uttar Pradesh',
        gstin: finalGstin,
        warehouseId,
        warehouseName: selectedWarehouse ? selectedWarehouse.name : '',
        status,
        items: finalItems as InvoiceItem[],
        mode,
        baseAmount: totalBase,
        totalMrp: totalMrpValue,
        totalDiscount: totalDiscountSaved,
        cgst,
        sgst,
        igst,
        roundOff,
        internalFreightExpense: parseFloat(internalFreightExpense) || 0,
        amount: nettTotal
      };

      if (invoiceToEdit) {
        await api.updateSaleInvoice(invoiceToEdit._id, invoiceData);
      } else {
        showToast('Direct Sale Invoice creation is retired. Create the sale from Sales Workspace and invoice the posted Sale Challan.', 'success');
        return;
      }
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Failed to create sale invoice', 'error');
    }
  };

  const addItemRow = () => setItems([{ name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', gstRate: 0, hsnCode: '', batchNo: '', mfgDate: '', expiryDate: '' }, ...items]);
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

  let totalMrpValue = 0;
  let totalDiscountSaved = 0;
  let totalBase = 0;
  let totalTax = 0;
  items.forEach(it => {
    if (it.name.trim() !== '' && it.productId) {
      const qtyPcs = it.qty * (it.packing || 1);
      const mrpRate = it.mrp || 0;
      const netRate = it.rate || 0;

      const itemMrpTotal = mrpRate > 0 ? (qtyPcs * mrpRate) : (qtyPcs * netRate);
      const itemBase = qtyPcs * netRate;
      const itemDiscount = Math.max(0, itemMrpTotal - itemBase);

      totalMrpValue += itemMrpTotal;
      totalDiscountSaved += itemDiscount;
      totalBase += itemBase;

      const gst = it.gstRate || 0;
      if (mode === 'regular') {
        const itemTax = (itemBase * gst) / 100;
        totalTax += itemTax;
      }
    }
  });

  const cgst = mode === 'regular' && isIntraState ? totalTax / 2 : 0;
  const sgst = mode === 'regular' && isIntraState ? totalTax / 2 : 0;
  const igst = mode === 'regular' && !isIntraState ? totalTax : 0;
  const rawTotal = totalBase + cgst + sgst + igst;
  const nettTotal = Math.round(rawTotal);
  const roundOff = nettTotal - rawTotal;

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
        <View style={{ alignItems: 'center', gap: 12 }}>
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
      <View style={{ flexDirection: 'row', gap: 12 }}>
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
        <View style={{ flexDirection: 'row', gap: 12, marginTop: -8, marginBottom: 12 }}>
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
            <Text style={[styles.formInputText, { paddingVertical: 12, lineHeight: 20 }]}>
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
              value={customerName}
              onChangeText={(val) => {
                setPartyName(val);
                setShowCustomerDropdown(true);
              }}
              onFocus={() => setShowCustomerDropdown(true)}
            />
            {customerName ? (
              <TouchableOpacity onPress={() => { setPartyName(''); setShowCustomerDropdown(true); }}>
                <Ionicons name="close-circle" size={18} color={colors.text.muted} style={{ paddingLeft: 6 }} />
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
                <View style={{ padding: 12 }}>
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

      {/* Transport Details Row */}
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Transport</Text>
          <View style={styles.formInput}>
            <Ionicons name="bus-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="Transport name..." placeholderTextColor={colors.text.muted} value={transport} onChangeText={setTransport} />
          </View>
        </View>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Vehicle No.</Text>
          <View style={styles.formInput}>
            <Ionicons name="car-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="UP65..." placeholderTextColor={colors.text.muted} value={vehicleNo} onChangeText={setVehicleNo} />
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>E-Way Bill No.</Text>
          <View style={styles.formInput}>
            <Ionicons name="document-text-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="E-Way Bill..." placeholderTextColor={colors.text.muted} value={ewayBillNo} onChangeText={setEwayBillNo} keyboardType="numeric" />
          </View>
        </View>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>IRN</Text>
          <View style={styles.formInput}>
            <Ionicons name="qr-code-outline" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="IRN..." placeholderTextColor={colors.text.muted} value={irn} onChangeText={setIrn} />
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
        <View style={[styles.formGroup, { flex: 1 }]}>
          <Text style={styles.formLabel}>Internal Freight Exp.</Text>
          <View style={styles.formInput}>
            <Ionicons name="cube" size={16} color={colors.text.muted} />
            <TextInput style={styles.formInputText} placeholder="Paid by Us..." placeholderTextColor={colors.text.muted} value={internalFreightExpense} onChangeText={setInternalFreightExpense} keyboardType="numeric" />
          </View>
        </View>
        <View style={[styles.formGroup, { flex: 1 }]} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: Spacing.sm }}>
        <Text style={styles.sectionTitle}>Invoice Items</Text>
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
                          Packing: {entry.packing} | Vendor: {entry.vendorName} | Available: {entry.qtyBoxes} boxes
                        </Text>
                      </TouchableOpacity>
                    ))}
                    {filtered.length === 0 && (
                      <View style={{ padding: 12 }}>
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

              <View style={{ flex: 1.5, minWidth: 90, alignItems: 'flex-end', justifyContent: 'center', minHeight: 40, marginTop: 12 }}>
                <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Amount</Text>
                <Text style={{ ...Typography.bodySm, color: colors.success, fontWeight: '600' }}>
                  ₹{formatNumber(subtotal, { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>

              {items.length > 1 && (
                <TouchableOpacity style={[styles.itemRemoveBtn, { marginTop: 14 }]} onPress={() => removeItemRow(idx)}>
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
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                      <Ionicons name="pricetag-outline" size={11} color={colors.text.muted} />
                      <TextInput
                        style={{ ...Typography.eyebrow, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 55, paddingVertical: 1, paddingHorizontal: 2 }}
                        placeholder="HSN"
                        placeholderTextColor={colors.text.muted}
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
                        style={{ ...Typography.eyebrow, color: colors.primary, borderBottomWidth: 1, borderBottomColor: colors.primary + '50', minWidth: 65, paddingVertical: 1, paddingHorizontal: 2 }}
                        placeholder="Batch"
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
                </View>
                <View style={{ flexDirection: 'row', gap: 12, marginTop: Spacing.xs, alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                    <Ionicons name="calendar-outline" size={11} color={colors.text.muted} />
                    <TextInput
                      style={{ ...Typography.eyebrow, color: colors.text.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, minWidth: 85, paddingVertical: 1, paddingHorizontal: 2 }}
                      placeholder="MFG (YYYY-MM-DD)"
                      placeholderTextColor={colors.text.muted}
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
                      style={{ ...Typography.eyebrow, color: colors.danger, borderBottomWidth: 1, borderBottomColor: colors.danger + '50', minWidth: 85, paddingVertical: 1, paddingHorizontal: 2 }}
                      placeholder="Expiry (YYYY-MM-DD)"
                      placeholderTextColor={colors.text.muted}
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
        <View style={[styles.grandTotalContainer, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
          {totalMrpValue > 0 && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
              <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>Total Item MRP:</Text>
              <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }]}>
                ₹{formatNumber(totalMrpValue, { minDecimals: 2, maxDecimals: 2 })}
              </Text>
            </View>
          )}

          {totalDiscountSaved > 0 && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
              <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '600', color: colors.success }]}>Total Discount Saved:</Text>
              <View style={{ backgroundColor: colors.success + '18', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>
                  - ₹{formatNumber(totalDiscountSaved, { minDecimals: 2, maxDecimals: 2 })}
                </Text>
              </View>
            </View>
          )}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
            <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }]}>Taxable Base Amount:</Text>
            <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }]}>₹{formatNumber(totalBase, { minDecimals: 2, maxDecimals: 2 })}</Text>
          </View>
          {isIntraState ? (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>CGST:</Text>
                <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>₹{formatNumber(cgst, { minDecimals: 2, maxDecimals: 2 })}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>SGST:</Text>
                <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>₹{formatNumber(sgst, { minDecimals: 2, maxDecimals: 2 })}</Text>
              </View>
            </>
          ) : (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
              <Text style={[styles.grandTotalLabel, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>IGST:</Text>
              <Text style={[styles.grandTotalValue, { ...Typography.bodySm, fontWeight: '500', color: colors.text.muted }]}>₹{formatNumber(igst, { minDecimals: 2, maxDecimals: 2 })}</Text>
            </View>
          )}
          <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, marginTop: Spacing.xs, flexDirection: 'row', justifyContent: 'space-between' }}>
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
