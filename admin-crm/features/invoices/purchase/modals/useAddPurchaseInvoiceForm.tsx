import { addCharges, HOME_STATE, invoiceTotals, isGstActive as isGstMode, isIntraStateSupply, lineAmounts, sumLines } from '../../../../utils/invoiceMath';
import { api, Invoice, Product, RawMaterial, Vendor, Warehouse, ManufacturingUnit } from '../../../../utils/api';
import { createStyles } from '../purchaseStyles';
import { getProductSelectorDisplayName } from '../invoiceFormat';
import { useState } from 'react';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { useToast } from '../../../../utils/ToastContext';
import { messageOf } from '../../../../utils/errorMessage';
import { resolvePurchaseDestination } from '../../../../utils/purchaseDestination';

export type PurchaseInvoicePickers = {
  vendors: Vendor[];
  products: Product[];
  rawMaterials: RawMaterial[];
  warehouses: Warehouse[];
  manufacturingUnits: ManufacturingUnit[];
};

export function useAddPurchaseInvoiceForm({ onClose, onSaved, invoiceToEdit, pickers }: {
  onClose: () => void; onSaved: () => void; invoiceToEdit?: Invoice | null; pickers: PurchaseInvoicePickers;
}) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);


  const [invoiceNo, setInvoiceNo] = useState(invoiceToEdit?.invoiceNo || '');
  const [date, setDate] = useState(
    invoiceToEdit?.date ? new Date(invoiceToEdit.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
  );
  const [dueDate, setDueDate] = useState(
    invoiceToEdit?.dueDate ? new Date(invoiceToEdit.dueDate).toISOString().split('T')[0] : '',
  );
  const [supplierName, setSupplierName] = useState(invoiceToEdit?.supplierName || '');
  const [stateOfSupply, setStateOfSupply] = useState(invoiceToEdit?.stateOfSupply || HOME_STATE);
  const [status, setStatus] = useState(invoiceToEdit?.status || 'pending');
  const [mode, setMode] = useState<Invoice['mode']>(invoiceToEdit?.mode || 'regular');
  const [freightAmount, setFreightAmount] = useState(
    invoiceToEdit?.freightAmount ? String(invoiceToEdit.freightAmount) : '',
  );
  const [cartageAmount, setCartageAmount] = useState(
    invoiceToEdit?.cartageAmount ? String(invoiceToEdit.cartageAmount) : '',
  );
  const [transport, setTransport] = useState(invoiceToEdit?.transport || '');
  const [vehicleNo, setVehicleNo] = useState(invoiceToEdit?.vehicleNo || '');
  const [ewayBillNo, setEwayBillNo] = useState(invoiceToEdit?.ewayBillNo || '');
  const [grnNo, setGrnNo] = useState(invoiceToEdit?.grnNo || '');
  const [internalFreightExpense, setInternalFreightExpense] = useState(
    invoiceToEdit?.internalFreightExpense ? String(invoiceToEdit.internalFreightExpense) : '',
  );
  const [, setPaymentTermsDays] = useState('');
  const [showTermsDropdown, setShowTermsDropdown] = useState(false);

  const { vendors, products, rawMaterials, warehouses, manufacturingUnits } = pickers;
  const defaultUnit = invoiceToEdit ? null : (manufacturingUnits[0] || warehouses[0] || null);

  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  const [warehouseChoice, setWarehouseChoice] = useState(invoiceToEdit?.warehouseId || '');
  // A new invoice starts on the default unit; the field only overwrites that choice.
  const warehouseId = warehouseChoice || defaultUnit?._id || '';
  const [unitSearch, setUnitSearch] = useState(invoiceToEdit ? '' : (defaultUnit?.name || ''));
  const [showWarehouseDropdown, setShowWarehouseDropdown] = useState(false);
  const [showDatePicker, ] = useState(false);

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
  }>>(() => (invoiceToEdit?.items?.length
    ? invoiceToEdit.items.map((it, idx) => {
        const matchedProd = products.find(prod => prod._id === it.productId) || null;
        const matchedRawMat = rawMaterials.find(r =>
          r.name.toLowerCase() === (it.name || '').toLowerCase() || r._id === it.rawMaterialId);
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
          expiryDate: it.expiryDate ? new Date(it.expiryDate).toISOString().split('T')[0] : '',
        };
      })
    : [{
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
        expiryDate: '',
      }]));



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
    const isNonGstVendor = !v.gstin || !v.gstin.trim() || v.recordTracking === 'cash_ledger';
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
        itemType: item.materialType,
        productSearch: item.name,
        unit: item.unit || '',
        rate: item.price ? item.price.toString() : (r.rate || ''),
        packing: '1',
        gstRate: mode === 'regular' ? itemGst : 0,
        showProductDropdown: false
      };
    }));
  };

  const isIntraState = isIntraStateSupply(stateOfSupply);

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
  const { cgst: computedCGST, sgst: computedSGST, igst: computedIGST, total: computedTotal, roundOff } =
    invoiceTotals(totalBase, totalGstAmount, isIntraState);

  const handleSave = async () => {
    if (!supplierName.trim()) {
      showToast('Supplier Name is required.', 'error');
      return;
    }

    // Check if supplier is a Non-GST vendor
    const targetVend = vendors.find(v => (v.company || v.name).toLowerCase() === supplierName.trim().toLowerCase() || (v.displayName || v.registeredName || '').toLowerCase() === supplierName.trim().toLowerCase());
    const isNonGstVend = targetVend ? (!targetVend.gstin || !targetVend.gstin.trim() || targetVend.recordTracking === 'cash_ledger') : false;

    if (isNonGstVend && mode === 'regular') {
      showToast(`Cannot create a "Regular GST Purchase" for ${targetVend?.company || targetVend?.name}. This vendor is not registered for GST (no GSTIN provided). Please switch Billing Mode to "Non-GST / Cash Purchase".`, 'error');
      setMode('cash');
      return;
    }

    const destination = resolvePurchaseDestination(warehouseId, warehouses, manufacturingUnits);
    if (destination.missingProductionHouse) {
      showToast(
        `${destination.missingProductionHouse} has no production-house warehouse to receive stock. Add one under Inventory → Warehouses, then create the bill.`,
        'error',
      );
      return;
    }
    if (!destination.warehouseId) {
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
          ? (rawMaterials.find(rm => rm._id === r.rawMaterialId)?.materialType || r.itemType || 'raw_material')
          : 'product' as const,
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

    const { warehouseName } = destination;


    try {
      const payload: Partial<Invoice> = {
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
        grnNo: grnNo.trim(),
        internalFreightExpense: parseFloat(internalFreightExpense) || 0,
        baseAmount: totalBase,
        gstRate: finalItems.length === 1 ? finalItems[0].gstRate : undefined,
        cgst: computedCGST,
        sgst: computedSGST,
        igst: computedIGST,
        roundOff: roundOff,
        type: 'purchase',
        stateOfSupply: stateOfSupply.trim() || undefined,
        gstin: finalGstin,
        warehouseId: destination.warehouseId,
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
    } catch (err) {
      showToast(messageOf(err, 'Failed to save purchase invoice'), 'error');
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
    grnNo,
    setGrnNo,
    internalFreightExpense,
    setInternalFreightExpense,
    showTermsDropdown,
    setShowTermsDropdown,
    vendors,
    showVendorDropdown,
    setShowVendorDropdown,
    setWarehouseId: (next: string) => setWarehouseChoice(next),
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

export type PurchaseInvoiceFormState = ReturnType<typeof useAddPurchaseInvoiceForm>;
