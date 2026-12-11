import React, { useEffect, useState } from 'react';
import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { ExtendedInvoiceItem } from '../invoiceFormTypes';
import { FIRM_DETAILS } from '../../../../constants/firm';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Typography } from '../../../../constants/theme';
import { View, ScrollView, StyleSheet, Platform, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { api, Invoice, Product, Customer, Warehouse, InventoryEntry, InvoiceItem } from '../../../../utils/api';
import { createStyles } from '../saleStyles';
import { formatNumber } from '../../../../utils/format';
import { invoiceTotals, isIntraStateSupply, lineAmounts, sumLines } from '../../../../utils/invoiceMath';
import { lineSubtotal, withDiscountPercent, withMrp, withNetRate } from '../../../../utils/invoiceLineModel';
import { router } from 'expo-router';
import { useAuth } from '../../../../utils/auth';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';

export function useAddSaleInvoiceForm({ visible, onClose, onSaved, invoiceToEdit }: { visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null }) {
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

  const isIntraState = isIntraStateSupply(customerState);
  const gstActive = mode === 'regular';

  const lineTotals = items
    .filter(it => it.name.trim() !== '' && it.productId)
    .map(it => lineAmounts({ qtyPcs: it.qty * (it.packing || 1), rate: it.rate || 0, gstRate: it.gstRate, mrp: it.mrp }, gstActive));
  const summed = sumLines(lineTotals);
  const totalMrpValue = summed.mrpValue;
  const totalDiscountSaved = summed.discount;
  const { base: totalBase, cgst, sgst, igst, rawTotal, total: nettTotal, roundOff } = invoiceTotals(summed.base, summed.tax, isIntraState);



  return {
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
  };
}
