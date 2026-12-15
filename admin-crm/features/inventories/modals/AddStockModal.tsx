import { ModalFormDialog } from '../../../components/ModalForm';
import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { api, Warehouse, Product, Vendor } from '../../../utils/api';
import { useAuth } from '../../../utils/auth';
import { useTheme } from '../../../utils/themeContext';
import { getProductSelectorDisplayName, toTitleCase } from '../inventoryFormat';
import { InputShell } from '../../../components/InputShell';
import { SearchableSelect } from '../../../components/SearchableSelect';
import { InlineSelect } from '../../../components/InlineSelect';
import { messageOf } from '../../../utils/errorMessage';
import { useLatestRef } from '../../../utils/useLatestRef';

export default function AddStockModal({ visible, initialProductId, onClose, onSaved, warehouses, products, vendors }: { visible: boolean; initialProductId?: string; onClose: () => void; onSaved: () => void; warehouses: Warehouse[]; products: Product[]; vendors: Vendor[] }) {
  const { colors } = useTheme();
  const { user } = useAuth();

  const [warehouseId, setWarehouseId] = useState('');
  const [productId, setProductId] = useState('');
  const [qtyBoxes, setQtyBoxes] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [date, setDate] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [mfgDate, setMfgDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Auto-suggest products & vendors as the user searches
  const [productSearch, setProductSearch] = useState('');
  const [vendorSearch, setVendorSearch] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [showWarehouseDropdown, setShowWarehouseDropdown] = useState(false);
  const [showVendorDropdown, setShowVendorDropdown] = useState(false);
  // Read at open time; adding it to the reset effect would wipe typed qty on a prop change.
  const initialProductIdRef = useLatestRef(initialProductId);

  useEffect(() => {
    if (visible) {
      setWarehouseId(warehouses[0]?._id || '');
      setProductId(initialProductIdRef.current || '');
      setProductSearch('');
      setQtyBoxes('');
      setReference('');
      setNote('');
      setVendorId('');
      setVendorName('');
      setVendorSearch('');
      setDate(new Date().toISOString().split('T')[0]);
      setBatchNo('');
      setMfgDate('');
      setExpiryDate('');
      setError('');
      setShowProductDropdown(false);
      setShowWarehouseDropdown(false);
      setShowVendorDropdown(false);
    }
  }, [visible, warehouses, setProductId, initialProductIdRef]);

  const filteredProducts = productSearch
    ? products.filter(p => getProductSelectorDisplayName(p).toLowerCase().includes(productSearch.toLowerCase()) || p.sku.toLowerCase().includes(productSearch.toLowerCase()))
    : products;

  const filteredVendors = vendorSearch
    ? vendors.filter(v => (v.displayName || v.name || '').toLowerCase().includes(vendorSearch.toLowerCase()) || (v.company || '').toLowerCase().includes(vendorSearch.toLowerCase()))
    : vendors;

  const handleSave = async () => {
    if (!warehouseId) {
      setError('Please select a warehouse');
      return;
    }
    if (!productId) {
      setError('Please select a product');
      return;
    }
    const qty = parseFloat(qtyBoxes);
    if (isNaN(qty) || qty <= 0) {
      setError('Please enter a valid positive quantity in Pcs');
      return;
    }
    const packVal = 1; // Always track in Pcs (packing = 1)
    // Issue #8: Warn if dates are set without a batch number
    if ((mfgDate || expiryDate) && !batchNo.trim()) {
      setError('Please enter a Batch Number when specifying Mfg/Expiry dates — batch dates without a batch number reduce traceability.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await api.addStock({
        warehouseId,
        productId,
        qtyBoxes: qty,
        reference: reference.trim(),
        note: note.trim(),
        createdBy: user?.name || '',
        vendorId,
        vendorName: vendorName.trim(),
        packing: packVal,
        batchNo: batchNo.trim(),
        mfgDate: mfgDate || undefined,
        expiryDate: expiryDate || undefined,
        createdAt: date ? new Date(date).toISOString() : undefined
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Failed to add stock'));
    } finally {
      setLoading(false);
    }
  };

  const selectedProductObj = products.find(p => p._id === productId);

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Add Stock (IN)"
      size="lg"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'warehouse',
          label: 'Destination Warehouse',
          required: true,
          layer: 1010,
          control: (
            <InlineSelect
              icon="business"
              value={warehouseId}
              onChange={id => {
                setWarehouseId(id);
                setShowProductDropdown(false);
                setShowVendorDropdown(false);
              }}
              open={showWarehouseDropdown}
              onToggleOpen={next => {
                setShowWarehouseDropdown(next);
                if (next) {
                  setShowProductDropdown(false);
                  setShowVendorDropdown(false);
                }
              }}
              placeholder="Select Warehouse"
              accessibilityLabel="Destination warehouse"
              maxHeight={150}
              options={warehouses.map(w => ({ value: w._id, label: w.name }))}
            />
          ),
        },
        {
          key: 'product',
          label: 'Select Product',
          required: true,
          layer: 1000,
          control: (
            <>
              <SearchableSelect
                options={filteredProducts.map(p => ({
                  value: p._id,
                  label: getProductSelectorDisplayName(p),
                  sublabel: `SKU: ${p.sku} | Default Vendor: ${toTitleCase(p.vendorName) || 'None'}`,
                }))}
                query={productSearch || (selectedProductObj ? getProductSelectorDisplayName(selectedProductObj) : '')}
                onQueryChange={val => {
                  setProductSearch(val);
                  if (productId) setProductId('');
                }}
                onSelect={option => {
                  const chosen = filteredProducts.find(p => p._id === option.value);
                  if (!chosen) return;
                  setProductId(chosen._id);
                  setProductSearch(getProductSelectorDisplayName(chosen));
                  if (chosen.vendorId) setVendorId(chosen.vendorId);
                  if (chosen.vendorName) setVendorName(chosen.vendorName);
                  setVendorSearch('');
                }}
                onClear={() => { setProductId(''); setProductSearch(''); setVendorId(''); setVendorName(''); }}
                open={showProductDropdown}
                onToggleOpen={next => {
                  setShowProductDropdown(next);
                  if (next) { setShowWarehouseDropdown(false); setShowVendorDropdown(false); }
                }}
                placeholder="Search by name, type, SKU..."
                emptyTitle="No products match that search"
                maxHeight={180}
                accessibilityLabel="Select product"
              />
            </>
          ),
        },
        {
          key: 'vendor',
          label: 'Select Vendor',
          layer: 990,
          control: (
            <>
              <SearchableSelect
                options={filteredVendors.map(v => ({
                  value: v._id,
                  label: v.displayName || v.name,
                  sublabel: v.company || undefined,
                }))}
                query={vendorSearch || toTitleCase(vendorName)}
                onQueryChange={val => {
                  setVendorSearch(val);
                  setVendorName(val);
                  if (vendorId) setVendorId('');
                }}
                onSelect={option => {
                  const chosen = filteredVendors.find(v => v._id === option.value);
                  if (!chosen) return;
                  setVendorId(chosen._id);
                  setVendorName(chosen.displayName || chosen.name || '');
                  setVendorSearch('');
                }}
                onClear={() => { setVendorId(''); setVendorName(''); setVendorSearch(''); }}
                open={showVendorDropdown}
                onToggleOpen={next => {
                  setShowVendorDropdown(next);
                  if (next) { setShowProductDropdown(false); setShowWarehouseDropdown(false); }
                }}
                placeholder="Search vendor or type custom..."
                emptyTitle="No vendors match that search"
                maxHeight={150}
                accessibilityLabel="Select vendor"
              />
            </>
          ),
        },
        {
          key: 'qty',
          label: 'Quantity (Pcs)',
          required: true,
          control: <InputShell placeholder="e.g. 500" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={qtyBoxes} onChangeText={setQtyBoxes} />,
        },
        {
          key: 'batch',
          label: 'Batch Number (e.g. B-MUST-09)',
          wide: true,
          control: <InputShell placeholder="e.g. B-MUST-09" placeholderTextColor={colors.text.muted} value={batchNo} onChangeText={setBatchNo} />,
        },
        {
          key: 'mfgDate',
          label: 'Mfg Date (Optional)',
          control: Platform.OS === 'web' ? React.createElement('input', {
            type: 'date',
            value: mfgDate,
            onChange: (e: { target: { value: string } }) => setMfgDate(e.target.value),
            style: { ...Typography.body, padding: Spacing.sm, borderRadius: Radius.sm, border: `1px solid ${colors.border}` },
          }) : <InputShell placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={mfgDate} onChangeText={setMfgDate} />,
        },
        {
          key: 'expiryDate',
          label: 'Expiry Date (Optional)',
          control: Platform.OS === 'web' ? React.createElement('input', {
            type: 'date',
            value: expiryDate,
            onChange: (e: { target: { value: string } }) => setExpiryDate(e.target.value),
            style: { ...Typography.body, padding: Spacing.sm, borderRadius: Radius.sm, border: `1px solid ${colors.border}` },
          }) : <InputShell placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={expiryDate} onChangeText={setExpiryDate} />,
        },
        {
          key: 'date',
          label: 'Date (Optional backdating)',
          control: Platform.OS === 'web' ? React.createElement('input', {
            type: 'date',
            value: date,
            onChange: (e: { target: { value: string } }) => setDate(e.target.value),
            style: { ...Typography.body, padding: Spacing.sm, borderRadius: Radius.sm, border: `1px solid ${colors.border}` },
          }) : <InputShell placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={date} onChangeText={setDate} />,
        },
        {
          key: 'reference',
          label: 'Reference (Challan # / Invoice #)',
          control: <InputShell placeholder="e.g. DC-2026-88" placeholderTextColor={colors.text.muted} value={reference} onChangeText={setReference} />,
        },
        {
          key: 'note',
          label: 'Note',
          control: <InputShell placeholder="Additional transaction info" placeholderTextColor={colors.text.muted} value={note} onChangeText={setNote} />,
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: loading },
        { label: 'Add stock', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
}
