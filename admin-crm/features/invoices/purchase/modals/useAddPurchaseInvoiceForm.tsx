import { AppModal } from '../../../../components/AppModal';
import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { CustomDatePicker } from '../../../../components/CustomDatePicker';
import { InvoiceTotals } from '../../../../components/InvoiceTotals';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Radius, Typography, Shadows } from '../../../../constants/theme';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { addCharges, invoiceTotals, isGstActive as isGstMode, lineAmounts, sumLines } from '../../../../utils/invoiceMath';
import { api, Invoice, Product, RawMaterial, Vendor, Warehouse, ManufacturingUnit } from '../../../../utils/api';
import { createStyles } from '../purchaseStyles';
import { formatNumber } from '../../../../utils/format';
import { getProductSelectorDisplayName } from '../invoiceFormat';
import { rowTotal } from '../../../../utils/invoiceLineModel';
import { useAuth } from '../../../../utils/auth';
import { useEffect, useState } from 'react';
import { usePermission } from '../../../../utils/permissions';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';

export function useAddPurchaseInvoiceForm({ visible, onClose, onSaved, invoiceToEdit }: { visible: boolean; onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null }) {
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
  const isGstActive = isGstMode(mode);
  const lineTotals = rows.map(r => lineAmounts({
    qtyPcs: parseFloat(r.boxes) || 0,
    rate: parseFloat(r.rate) || 0,
    gstRate: r.gstRate,
  }, isGstActive));

  const itemsBaseTotal = lineTotals.reduce((sum, line) => sum + line.base, 0);
  const freightVal = parseFloat(freightAmount) || 0;
  const cartageVal = parseFloat(cartageAmount) || 0;

  const summed = addCharges(sumLines(lineTotals), { freight: freightVal, cartage: cartageVal }, isGstActive);
  const totalBase = summed.base;
  const totalGstAmount = summed.tax;
  const { cgst: computedCGST, sgst: computedSGST, igst: computedIGST, rawTotal, total: computedTotal, roundOff } =
    invoiceTotals(totalBase, totalGstAmount, isIntraState);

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


  return {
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
  };
}
