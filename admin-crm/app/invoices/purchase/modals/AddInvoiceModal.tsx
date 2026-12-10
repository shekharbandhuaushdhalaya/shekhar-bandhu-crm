import { formatNumber } from '../../../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { AppText as Text } from '../../../../components/AppText';
import { useEffect, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography, Shadows } from '../../../../constants/theme';
import { api, Invoice, Product, RawMaterial, Vendor, Warehouse, ManufacturingUnit } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { CustomDatePicker } from '../../../../components/CustomDatePicker';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { createStyles } from '../purchaseStyles';
import { getProductSelectorDisplayName } from '../invoiceFormat';

export default function AddInvoiceModal({ visible, onClose, onSaved, invoiceToEdit }: { visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [stateOfSupply, setStateOfSupply] = useState('Uttar Pradesh');
  const [status, setStatus] = useState('pending');
  const [mode, setMode] = useState<'regular' | 'cash'>('regular');
  const [freightAmount, setFreightAmount] = useState('');
  const [cartageAmount, setCartageAmount] = useState('');
  const [transport, setTransport] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [ewayBillNo, setEwayBillNo] = useState('');
  const [internalFreightExpense, setInternalFreightExpense] = useState('');
  const [paymentTermsDays, setPaymentTermsDays] = useState('');
  const [showTermsDropdown, setShowTermsDropdown] = useState(false);
  const [overridePaymentTerms, setOverridePaymentTerms] = useState(false);

  // Search list states
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [rawMaterials, setRawMaterials] = useState<RawMaterial[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);

  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  const [warehouseId, setWarehouseId] = useState('');
  const [unitSearch, setUnitSearch] = useState('');
  const [showWarehouseDropdown, setShowWarehouseDropdown] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Tabular items state
  const [rows, setRows] = useState<Array<{
    id: string;
    productSearch: string;
    showProductDropdown: boolean;
    showGstDropdown: boolean;
    selectedProduct: Product | null;
    rawMaterialId?: string;
    itemType?: 'product' | 'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other';
    unit?: string;
    boxes: string;
    packing: string;
    rate: string;
    gstRate: number;
    batchNo: string;
    mfgDate: string;
    expiryDate: string;
  }>>([]);

  const [manufacturingUnits, setManufacturingUnits] = useState<ManufacturingUnit[]>([]);

  useEffect(() => {
    if (visible) {
      if (invoiceToEdit) {
        setDate(invoiceToEdit.date ? new Date(invoiceToEdit.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
        setDueDate(invoiceToEdit.dueDate ? new Date(invoiceToEdit.dueDate).toISOString().split('T')[0] : '');
        setInvoiceNo(invoiceToEdit.invoiceNo || '');
        setSupplierName(invoiceToEdit.supplierName || '');
        setStateOfSupply(invoiceToEdit.stateOfSupply || 'Uttar Pradesh');
        setStatus(invoiceToEdit.status || 'pending');
        setMode(invoiceToEdit.mode || 'regular');

        setFreightAmount(invoiceToEdit.freightAmount ? invoiceToEdit.freightAmount.toString() : '');
        setCartageAmount(invoiceToEdit.cartageAmount ? invoiceToEdit.cartageAmount.toString() : '');
        setTransport(invoiceToEdit.transport || '');
        setVehicleNo(invoiceToEdit.vehicleNo || '');
        setEwayBillNo(invoiceToEdit.ewayBillNo || '');
        setInternalFreightExpense(invoiceToEdit.internalFreightExpense ? invoiceToEdit.internalFreightExpense.toString() : '');
        setShowVendorDropdown(false);
        setWarehouseId(invoiceToEdit.warehouseId || '');
        setShowWarehouseDropdown(false);
        setRows((invoiceToEdit.items || []).map((it, idx) => ({
          id: idx.toString(),
          productSearch: it.name || '',
          showProductDropdown: false,
          showGstDropdown: false,
          selectedProduct: null,
          unit: it.unit || '',
          boxes: it.boxes !== undefined ? it.boxes.toString() : (it.qty || 0).toString(),
          packing: (it.packing || 1).toString(),
          rate: (it.rate || 0).toString(),
          gstRate: it.gstRate || 0,
          batchNo: it.batchNo || '',
          mfgDate: it.mfgDate ? new Date(it.mfgDate).toISOString().split('T')[0] : '',
          expiryDate: it.expiryDate ? new Date(it.expiryDate).toISOString().split('T')[0] : ''
        })));
        setPaymentTermsDays('');
        setShowTermsDropdown(false);
        setOverridePaymentTerms(true);
      } else {
        setDate(new Date().toISOString().split('T')[0]);
        setDueDate('');
        setPaymentTermsDays('');
        setShowTermsDropdown(false);
        setInvoiceNo('');
        setSupplierName('');
        setStateOfSupply('Uttar Pradesh');
        setStatus('pending');
        setMode('regular');

        setShowVendorDropdown(false);
        setWarehouseId('');
        setShowWarehouseDropdown(false);
        setFreightAmount('');
        setCartageAmount('');
        setTransport('');
        setVehicleNo('');
        setEwayBillNo('');
        setInternalFreightExpense('');
        setRows([{
          id: '1',
          productSearch: '',
          showProductDropdown: false,
          showGstDropdown: false,
          selectedProduct: null,
          boxes: '',
          packing: '1',
          rate: '',
          gstRate: 18,
          batchNo: '',
          mfgDate: '',
          expiryDate: ''
        }]);
        setOverridePaymentTerms(false);
      }

      const loadData = async () => {
        try {
          const [v, p, w, rm, mfg] = await Promise.all([
            api.getVendors(),
            api.getProducts(),
            api.getWarehouses(),
            api.getRawMaterials().catch(() => []),
            api.getManufacturingUnits().catch(() => [])
          ]);
          setVendors(v);
          setProducts(p);
          setWarehouses(w);
          setRawMaterials(rm);
          setManufacturingUnits(mfg);
          if (!invoiceToEdit) {
            if (mfg.length > 0) {
              setWarehouseId(mfg[0]._id);
              setUnitSearch(mfg[0].name);
            } else if (w.length > 0) {
              setWarehouseId(w[0]._id);
              setUnitSearch(w[0].name);
            }
          }
          if (invoiceToEdit) {
            setRows((invoiceToEdit.items || []).map((it, idx) => {
              const matchedProd = p.find((prod: Product) => prod._id === it.productId) || null;
              const matchedRawMat = rm.find((r: RawMaterial) => r.name.toLowerCase() === (it.name || '').toLowerCase() || r._id === it.rawMaterialId);
              return {
                id: idx.toString(),
                productSearch: it.name || '',
                showProductDropdown: false,
                showGstDropdown: false,
                selectedProduct: matchedProd,
                rawMaterialId: it.rawMaterialId,
                itemType: it.itemType || matchedRawMat?.materialType || (it.productId ? 'product' : 'raw_material'),
                unit: it.unit || matchedRawMat?.unit || '',
                boxes: it.boxes !== undefined ? it.boxes.toString() : (it.qty || 0).toString(),
                packing: (it.packing || 1).toString(),
                rate: (it.rate || 0).toString(),
                gstRate: it.gstRate || 0,
                batchNo: it.batchNo || '',
                mfgDate: it.mfgDate ? new Date(it.mfgDate).toISOString().split('T')[0] : '',
                expiryDate: it.expiryDate ? new Date(it.expiryDate).toISOString().split('T')[0] : ''
              };
            }));
          }
        } catch (err: any) {
          console.error('Failed to load vendors/products/warehouses for purchase invoice:', err);
          showToast(err.message || 'Could not load purchase invoice setup data. Close and retry.', 'error');
        }
      };
      loadData();
    }
  }, [visible, invoiceToEdit]);

  const filteredVendors = supplierName
    ? vendors.filter(v =>
        (v.company || v.name || '').toLowerCase().includes(supplierName.toLowerCase()) ||
        (v.displayName || v.registeredName || '').toLowerCase().includes(supplierName.toLowerCase())
      )
    : vendors;

  const filteredUnits = unitSearch
    ? manufacturingUnits.filter(m =>
        (m.name || '').toLowerCase().includes(unitSearch.toLowerCase()) ||
        (m.city || '').toLowerCase().includes(unitSearch.toLowerCase())
      )
    : manufacturingUnits;

  const handleSelectVendor = (v: Vendor) => {
    const finalName = v.company || v.name;
    setSupplierName(finalName);
    if (v.state) {
      setStateOfSupply(v.state);
    }

    // Auto-detect non-GST / Cash vendor
    const isNonGstVendor = !v.gstin || !v.gstin.trim() || (v as any).recordTracking === 'cash_ledger';
    if (isNonGstVendor) {
      setMode('cash');
      setRows(prev => prev.map(r => ({ ...r, gstRate: 0 })));
    } else {
      setMode('regular');
    }
    
    // Auto-calculate Due Date
    if (v.paymentTerms) {
      const match = v.paymentTerms.match(/\d+/);
      if (match) {
        const days = parseInt(match[0], 10);
        setPaymentTermsDays(days.toString());
        const invDate = new Date(date || Date.now());
        invDate.setDate(invDate.getDate() + days);
        setDueDate(invDate.toISOString().split('T')[0]);
      } else if (v.paymentTerms.toLowerCase().includes('receipt')) {
        setPaymentTermsDays('0');
        setDueDate(date || new Date().toISOString().split('T')[0]);
      } else {
        setPaymentTermsDays('');
      }
    } else {
      setPaymentTermsDays('');
    }
    
    setShowVendorDropdown(false);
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

  const addRow = () => {
    setRows(prev => [
      ...prev,
      {
        id: Date.now().toString() + Math.random().toString(),
        productSearch: '',
        showProductDropdown: false,
        showGstDropdown: false,
        selectedProduct: null,
        boxes: '',
        packing: '1',
        rate: '',
        gstRate: 18,
        batchNo: '',
        mfgDate: '',
        expiryDate: ''
      }
    ]);
  };

  const removeRow = (id: string) => {
    if (rows.length === 1) {
      setRows([
        {
          id: '1',
          productSearch: '',
          showProductDropdown: false,
          showGstDropdown: false,
          selectedProduct: null,
          boxes: '',
          packing: '1',
          rate: '',
          gstRate: 18,
          batchNo: '',
          mfgDate: '',
          expiryDate: ''
        }
      ]);
    } else {
      setRows(prev => prev.filter(r => r.id !== id));
    }
  };

  const updateRowProductSearch = (id: string, text: string) => {
    setRows(prev => prev.map(r => {
      if (r.id !== id) return r;
      return {
        ...r,
        productSearch: text,
        showProductDropdown: true,
        selectedProduct: null
      };
    }));
  };

  const handleSelectRowProduct = (id: string, p: Product) => {
    setRows(prev => prev.map(r => {
      if (r.id !== id) return r;
      const pGst = p.gstRate !== undefined ? p.gstRate : 18;
      return {
        ...r,
        selectedProduct: p,
        productSearch: getProductSelectorDisplayName(p),
        rate: p.price ? p.price.toString() : '',
        packing: '1',
        gstRate: (mode === 'regular' || (mode as string) === 'pakka') ? pGst : 0,
        showProductDropdown: false
      };
    }));
  };

  // Purchase invoices use the Manufacturing Material Master as their source of truth.
  // This intentionally includes herbs/raw materials AND packaging/consumables/excipients/etc.
  const selectableItems = rawMaterials.map(rm => ({
    id: rm._id,
    name: rm.name,
    sku: rm.sku || '',
    unit: rm.unit || '',
    price: 0,
    gstRate: 18,
    materialType: rm.materialType || 'raw_material',
    isRawMaterial: true,
    rawMaterial: rm,
    product: null as Product | null
  }));

  const materialTypeLabel = (type?: string) => ({
    raw_material: ' Raw Material',
    packaging: ' Packaging',
    consumable: ' Consumable',
    excipient: ' Excipient',
    semi_finished: ' Semi-Finished',
    other: ' Other'
  } as Record<string, string>)[type || 'raw_material'] || ' Material';

  const handleSelectRowItem = (id: string, item: typeof selectableItems[0]) => {
    setRows(prev => prev.map(r => {
      if (r.id !== id) return r;
      const itemGst = item.gstRate !== undefined ? item.gstRate : 18;
      return {
        ...r,
        selectedProduct: item.product || null,
        rawMaterialId: item.rawMaterial ? item.rawMaterial._id : undefined,
        itemType: item.materialType as any,
        productSearch: item.name,
        unit: item.unit || '',
        rate: item.price ? item.price.toString() : (r.rate || ''),
        packing: '1',
        gstRate: mode === 'regular' ? itemGst : 0,
        showProductDropdown: false
      };
    }));
  };

  const stateCheck = (stateOfSupply || 'Uttar Pradesh').trim().toLowerCase();
  const isIntraState = stateCheck === 'uttar pradesh' || stateCheck === 'up';

  // Calculations
  let itemsBaseTotal = 0;
  let totalGstAmount = 0;
  rows.forEach(r => {
    const qty = parseFloat(r.boxes) || 0;
    const rate = parseFloat(r.rate) || 0;
    const gstRate = (mode === 'regular' || (mode as string) === 'pakka') ? (r.gstRate || 0) : 0;
    const itemBase = qty * rate;
    const itemGst = itemBase * (gstRate / 100);
    itemsBaseTotal += itemBase;
    totalGstAmount += itemGst;
  });

  let totalBase = itemsBaseTotal;

  const freightVal = parseFloat(freightAmount) || 0;
  const cartageVal = parseFloat(cartageAmount) || 0;
  const isGstActive = (mode === 'regular' || (mode as string) === 'pakka');

  if (freightVal > 0) {
    totalBase += freightVal;
    if (isGstActive) {
      totalGstAmount += (freightVal * 18) / 100;
    }
  }
  if (cartageVal > 0) {
    totalBase += cartageVal;
    if (isGstActive) {
      totalGstAmount += (cartageVal * 18) / 100;
    }
  }

  let computedCGST = 0;
  let computedSGST = 0;
  let computedIGST = 0;

  if (isIntraState) {
    computedCGST = totalGstAmount / 2;
    computedSGST = totalGstAmount / 2;
  } else {
    computedIGST = totalGstAmount;
  }

  const rawTotal = totalBase + totalGstAmount;
  const computedTotal = Math.round(rawTotal);
  const roundOff = computedTotal - rawTotal;

  const handleSave = async () => {
    if (!supplierName.trim()) {
      showToast('Supplier Name is required.', 'error');
      return;
    }

    // Check if supplier is a Non-GST vendor
    const targetVend = vendors.find(v => (v.company || v.name).toLowerCase() === supplierName.trim().toLowerCase() || (v.displayName || v.registeredName || '').toLowerCase() === supplierName.trim().toLowerCase());
    const isNonGstVend = targetVend ? (!targetVend.gstin || !targetVend.gstin.trim() || (targetVend as any).recordTracking === 'cash_ledger') : false;

    if (isNonGstVend && mode === 'regular') {
      showToast(`Cannot create a "Regular GST Purchase" for ${targetVend?.company || targetVend?.name}. This vendor is not registered for GST (no GSTIN provided). Please switch Billing Mode to "Non-GST / Cash Purchase".`, 'error');
      setMode('cash');
      return;
    }

    if (!warehouseId) {
      showToast('Please select a destination warehouse.', 'error');
      return;
    }

    if (mode === 'regular' && !invoiceNo.trim()) {
      showToast('Invoice number is mandatory for GST purchases.', 'warning');
      return;
    }

    const hasIncompleteRow = rows.some(r => {
      const started = !!(r.selectedProduct || r.rawMaterialId || r.productSearch.trim() || r.boxes.trim() || r.rate.trim());
      if (!started) return false;
      const qty = Number(r.boxes);
      const rate = Number(r.rate);
      return !(r.selectedProduct || r.rawMaterialId || r.productSearch.trim()) || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate <= 0 || (mode === 'regular' && (!Number.isFinite(Number(r.gstRate)) || Number(r.gstRate) < 0 || Number(r.gstRate) > 100));
    });
    if (hasIncompleteRow) {
      showToast('Complete or remove every started item row. Quantity and rate must be positive and GST must be between 0 and 100%.', 'error');
      return;
    }

    const validRows = rows.filter(r => {
      const name = r.selectedProduct ? getProductSelectorDisplayName(r.selectedProduct) : r.productSearch.trim();
      const qty = parseFloat(r.boxes) || 0;
      const rate = parseFloat(r.rate) || 0;
      return name && qty > 0 && rate > 0;
    });

    if (validRows.length === 0) {
      showToast('Please add at least one item with valid quantity and rate.', 'error');
      return;
    }

    const finalItems = validRows.map(r => {
      const isPcs = r.unit && (r.unit.toLowerCase().startsWith('pc') || r.unit.toLowerCase().startsWith('unit'));
      const qty = isPcs ? (parseInt(r.boxes, 10) || 0) : (parseFloat(r.boxes) || 0);
      return {
        productId: r.selectedProduct ? r.selectedProduct._id : undefined,
        rawMaterialId: r.rawMaterialId,
        itemType: r.rawMaterialId
          ? ((rawMaterials.find(rm => rm._id === r.rawMaterialId)?.materialType || r.itemType || 'raw_material') as any)
          : 'product',
        name: r.selectedProduct ? getProductSelectorDisplayName(r.selectedProduct) : r.productSearch.trim(),
        qty: qty,
        boxes: qty,
        unit: r.unit || 'pcs',
        packing: 1,
        rate: parseFloat(r.rate) || 0,
        gstRate: mode === 'regular' ? r.gstRate : 0,
        hsnCode: r.selectedProduct ? (r.selectedProduct.hsnCode || '') : '',
        batchNo: r.batchNo ? r.batchNo.trim().toUpperCase() : '',
        mfgDate: r.mfgDate || undefined,
        expiryDate: r.expiryDate || undefined
      };
    });

    // Find vendor's GSTIN and State from CRM seeds
    const finalGstin = targetVend?.gstin || '';

    const targetWh = warehouses.find(w => w._id === warehouseId);
    const warehouseName = targetWh ? targetWh.name : '';

    const finalInvoiceNo = invoiceNo.trim();

    try {
      const payload: any = {
        invoiceNo: invoiceNo.trim() || undefined,
        date: date ? new Date(date).toISOString() : undefined,
        dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
        supplierName: supplierName.trim() || 'Walk-in Supplier',
        amount: computedTotal,
        status,
        mode,
        freightAmount: parseFloat(freightAmount) || 0,
        cartageAmount: parseFloat(cartageAmount) || 0,
        transport: transport.trim(),
        vehicleNo: vehicleNo.trim(),
        ewayBillNo: ewayBillNo.trim(),
        internalFreightExpense: parseFloat(internalFreightExpense) || 0,
        baseAmount: totalBase,
        gstRate: finalItems.length === 1 ? finalItems[0].gstRate : undefined,
        cgst: computedCGST,
        sgst: computedSGST,
        igst: computedIGST,
        roundOff: roundOff,
        type: 'purchase',
        purchaseType: 'raw_materials',
        stateOfSupply: stateOfSupply.trim() || undefined,
        gstin: finalGstin,
        warehouseId,
        warehouseName,
        items: finalItems
      };

      if (invoiceToEdit) {
        await api.updatePurchaseInvoice(invoiceToEdit._id, payload);
      } else {
        await api.createPurchaseInvoice(payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Failed to save purchase invoice', 'error');
    }
  };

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
      <View style={{ flexDirection: 'row', gap: 12, marginBottom: Spacing.md, zIndex: (showVendorDropdown || showWarehouseDropdown) ? 3000 : 100 }}>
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
                          <View style={{ backgroundColor: colors.warning + '18', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.warning }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.warning }}> Non-GST</Text>
                          </View>
                        ) : (
                          <View style={{ backgroundColor: colors.success + '18', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.success }}>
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
                  <View style={{ padding: 12 }}>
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
                  <View style={{ padding: 12 }}>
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
      <View style={{ flexDirection: 'row', gap: 12, marginBottom: Spacing.md, zIndex: showDatePicker ? 3100 : 10 }}>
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
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="cube-outline" size={18} color={colors.primary} />
            <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>Items Breakdown *</Text>
          </View>
          <View style={{ backgroundColor: colors.primary + '12', paddingHorizontal: 10, paddingVertical: Spacing.xs, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.primary + '25' }}>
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
              gap: 10,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              paddingVertical: 10,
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
              const qtyNum = parseFloat(row.boxes) || 0;
              const subtotal = qtyNum * (parseFloat(row.rate) || 0);
              const gstAmount = mode === 'regular' ? (subtotal * row.gstRate) / 100 : 0;
              const rowTotal = subtotal + gstAmount;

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
                  gap: 10,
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
                            <View style={{ padding: 10 }}>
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
                      <View style={{ position: 'absolute', right: 5, backgroundColor: colors.primary + '18', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.primary + '30' }}>
                        <Text style={{ ...Typography.eyebrow, color: colors.primary }}>{row.unit}</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Rate */}
                  <TextInput
                    style={[styles.tableInput, { width: 95, textAlign: 'right', fontWeight: '600' }]}
                    placeholder="0.00"
                    placeholderTextColor={colors.text.muted}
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
                       ₹{formatNumber(rowTotal, { minDecimals: 2, maxDecimals: 2 })}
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

        <WorkspaceButton label="Add Raw Material Line" icon="add-circle" onPress={addRow} variant="secondary" style={{ marginTop: 14, marginBottom: 10 }} />
      </View>

      {/* Freight & Logistics Details */}
      <View style={{ backgroundColor: colors.bg.secondary, padding: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, marginTop: 10, marginBottom: 10 }}>
        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: 12 }}>
          Freight & Logistics Notes
        </Text>

        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.sm }}>
          Charges Added in Vendor's Bill (Taxable)
        </Text>
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 14 }}>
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
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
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

        <View style={{ flexDirection: 'row', gap: 12 }}>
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
           <View style={styles.previewRow}>
             <Text style={styles.previewLabel}>Items Base Total:</Text>
             <Text style={styles.previewValue}>₹{formatNumber(itemsBaseTotal, { minDecimals: 2, maxDecimals: 2 })}</Text>
           </View>
           {freightVal > 0 && (
             <View style={styles.previewRow}>
               <Text style={styles.previewLabel}>Vendor Freight Added:</Text>
               <Text style={styles.previewValue}>₹{formatNumber(freightVal, { minDecimals: 2, maxDecimals: 2 })}</Text>
             </View>
           )}
           {cartageVal > 0 && (
             <View style={styles.previewRow}>
               <Text style={styles.previewLabel}>Vendor Cartage Added:</Text>
               <Text style={styles.previewValue}>₹{formatNumber(cartageVal, { minDecimals: 2, maxDecimals: 2 })}</Text>
             </View>
           )}
           {totalGstAmount > 0 && (
             <>
               {isIntraState ? (
                 <>
                   <View style={styles.previewRow}>
                     <Text style={styles.previewLabel}>CGST (State Intra):</Text>
                     <Text style={styles.previewValue}>₹{formatNumber(computedCGST, { minDecimals: 2, maxDecimals: 2 })}</Text>
                   </View>
                   <View style={styles.previewRow}>
                     <Text style={styles.previewLabel}>SGST (State Intra):</Text>
                     <Text style={styles.previewValue}>₹{formatNumber(computedSGST, { minDecimals: 2, maxDecimals: 2 })}</Text>
                   </View>
                 </>
               ) : (
                 <View style={styles.previewRow}>
                   <Text style={styles.previewLabel}>IGST (Inter State):</Text>
                   <Text style={styles.previewValue}>₹{formatNumber(computedIGST, { minDecimals: 2, maxDecimals: 2 })}</Text>
                 </View>
               )}
             </>
           )}
           <View style={styles.previewDivider} />
           <View style={styles.previewRow}>
             <Text style={[styles.previewLabel, { fontWeight: '600' }]}>Grand Total:</Text>
             <Text style={[styles.previewValue, { fontWeight: '600', color: colors.success }]}>
               ₹{formatNumber(computedTotal, { minDecimals: 2, maxDecimals: 2 })}
             </Text>
           </View>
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
