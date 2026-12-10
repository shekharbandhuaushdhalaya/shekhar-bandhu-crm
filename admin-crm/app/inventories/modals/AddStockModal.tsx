import { AppModal } from '../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { api, Warehouse, Product } from '../../../utils/api';
import { useAuth } from '../../../utils/auth';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { getProductSelectorDisplayName, toTitleCase } from '../inventoryFormat';

export default function AddStockModal({ visible, initialProductId, onClose, onSaved, warehouses, products, vendors }: { visible: boolean; initialProductId?: string; onClose: () => void; onSaved: () => void; warehouses: Warehouse[]; products: Product[]; vendors: any[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();

  const [warehouseId, setWarehouseId] = useState('');
  const [productId, setProductId] = useState('');
  const [qtyBoxes, setQtyBoxes] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [packing, setPacking] = useState('1');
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

  useEffect(() => {
    if (visible) {
      setWarehouseId(warehouses[0]?._id || '');
      setProductId(initialProductId || '');
      setProductSearch('');
      setQtyBoxes('');
      setReference('');
      setNote('');
      setVendorId('');
      setVendorName('');
      setVendorSearch('');
      setPacking('1');
      setDate(new Date().toISOString().split('T')[0]);
      setBatchNo('');
      setMfgDate('');
      setExpiryDate('');
      setError('');
      setShowProductDropdown(false);
      setShowWarehouseDropdown(false);
      setShowVendorDropdown(false);
    }
  }, [visible, warehouses]);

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
    } catch (err: any) {
      setError(err.message || 'Failed to add stock');
    } finally {
      setLoading(false);
    }
  };

  const selectedProductObj = products.find(p => p._id === productId);
  const selectedWarehouseObj = warehouses.find(w => w._id === warehouseId);

  return (
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Add Stock (IN)"
        size="lg"
        keyboardAvoiding
          bodyStyle={{ padding: Spacing.lg }}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: loading },
          { label: 'Add stock', primary: true, onPress: handleSave, loading, disabled: loading },
        ]}
      >
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {/* Warehouse Dropdown */}
        <View style={[styles.formGroup, { zIndex: 1010 }]}>
          <Text style={styles.formLabel}>Destination Warehouse *</Text>
          <TouchableOpacity style={styles.customSelectTrigger} onPress={() => { setShowWarehouseDropdown(!showWarehouseDropdown); setShowProductDropdown(false); setShowVendorDropdown(false); }}>
            <Text style={{ color: selectedWarehouseObj ? colors.text.primary : colors.text.muted }}>
              {selectedWarehouseObj ? selectedWarehouseObj.name : 'Select Warehouse'}
            </Text>
            <Ionicons name={showWarehouseDropdown ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.muted} />
          </TouchableOpacity>

          {showWarehouseDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 150 }}>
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
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Product Selection with Instant Search */}
        <View style={[styles.formGroup, { zIndex: 1000 }]}>
          <Text style={styles.formLabel}>Select Product *</Text>
          <View style={styles.customSearchSelectContainer}>
            <TextInput
              style={styles.formInput}
              placeholder="Search by name, type, SKU..."
              placeholderTextColor={colors.text.muted}
              value={productSearch || (selectedProductObj ? getProductSelectorDisplayName(selectedProductObj) : '')}
              onChangeText={(val) => {
                setProductSearch(val);
                setShowProductDropdown(true);
                setShowWarehouseDropdown(false);
                setShowVendorDropdown(false);
                if (productId) setProductId('');
              }}
              onFocus={() => {
                setShowProductDropdown(true);
                setShowWarehouseDropdown(false);
                setShowVendorDropdown(false);
              }}
            />
            {productId ? (
              <TouchableOpacity style={styles.clearProductSelection} onPress={() => { setProductId(''); setProductSearch(''); setVendorId(''); setVendorName(''); }}>
                <Ionicons name="close-circle" size={18} color={colors.text.muted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {showProductDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }}>
                {filteredProducts.map(p => (
                  <TouchableOpacity
                    key={p._id}
                    style={styles.customSelectItem}
                    onPress={() => {
                      setProductId(p._id);
                      setProductSearch(getProductSelectorDisplayName(p));
                      if (p.vendorId) setVendorId(p.vendorId);
                      if (p.vendorName) setVendorName(p.vendorName);
                      setVendorSearch('');
                      setShowProductDropdown(false);
                    }}
                  >
                    <Text style={styles.customSelectItemText}>{getProductSelectorDisplayName(p)}</Text>
                    <Text style={styles.customSelectItemSubtext}>SKU: {p.sku} | Default Vendor: {toTitleCase(p.vendorName) || 'None'}</Text>
                  </TouchableOpacity>
                ))}
                {filteredProducts.length === 0 && (
                  <View style={{ padding: 12 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' }}>No products found</Text>
                  </View>
                )}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Vendor Selection with Instant Search */}
        <View style={[styles.formGroup, { zIndex: 990 }]}>
          <Text style={styles.formLabel}>Select Vendor</Text>
          <View style={styles.customSearchSelectContainer}>
            <TextInput
              style={styles.formInput}
              placeholder="Search vendor or type custom..."
              placeholderTextColor={colors.text.muted}
              value={vendorSearch || toTitleCase(vendorName)}
              onChangeText={(val) => {
                setVendorSearch(val);
                setVendorName(val);
                setShowVendorDropdown(true);
                setShowProductDropdown(false);
                setShowWarehouseDropdown(false);
                if (vendorId) setVendorId('');
              }}
              onFocus={() => {
                setShowVendorDropdown(true);
                setShowProductDropdown(false);
                setShowWarehouseDropdown(false);
              }}
            />
            {vendorId || vendorName ? (
              <TouchableOpacity style={styles.clearProductSelection} onPress={() => { setVendorId(''); setVendorName(''); setVendorSearch(''); }}>
                <Ionicons name="close-circle" size={18} color={colors.text.muted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {showVendorDropdown && (
            <View style={styles.customSelectPanel}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 150 }}>
                {filteredVendors.map(v => (
                  <TouchableOpacity
                    key={v._id}
                    style={styles.customSelectItem}
                    onPress={() => {
                      setVendorId(v._id);
                      setVendorName(v.displayName || v.name || '');
                      setVendorSearch('');
                      setShowVendorDropdown(false);
                    }}
                  >
                    <Text style={styles.customSelectItemText}>{v.displayName || v.name}</Text>
                    {v.company ? <Text style={styles.customSelectItemSubtext}>{v.company}</Text> : null}
                  </TouchableOpacity>
                ))}
                {filteredVendors.length === 0 && (
                  <View style={{ padding: 12 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, textAlign: 'center' }}>No vendors found</Text>
                  </View>
                )}
              </ScrollView>
            </View>
          )}
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Quantity (Pcs) *</Text>
          <TextInput
            style={styles.formInput}
            placeholder="e.g. 500"
            placeholderTextColor={colors.text.muted}
            keyboardType="numeric"
            value={qtyBoxes}
            onChangeText={setQtyBoxes}
          />
        </View>

        {/* Manufacturing Batch Details */}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Batch Number (e.g. B-MUST-09)</Text>
          <TextInput
            style={styles.formInput}
            placeholder="e.g. B-MUST-09"
            placeholderTextColor={colors.text.muted}
            value={batchNo}
            onChangeText={setBatchNo}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Mfg Date (Optional)</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date',
                value: mfgDate,
                onChange: (e: any) => setMfgDate(e.target.value),
                style: { ...Typography.body, padding: Spacing.sm, borderRadius: Radius.sm, border: `1px solid ${colors.border}` }
              })
            ) : (
              <TextInput
                style={styles.formInput}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.text.muted}
                value={mfgDate}
                onChangeText={setMfgDate}
              />
            )}
          </View>

          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>Expiry Date (Optional)</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date',
                value: expiryDate,
                onChange: (e: any) => setExpiryDate(e.target.value),
                style: { ...Typography.body, padding: Spacing.sm, borderRadius: Radius.sm, border: `1px solid ${colors.border}` }
              })
            ) : (
              <TextInput
                style={styles.formInput}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.text.muted}
                value={expiryDate}
                onChangeText={setExpiryDate}
              />
            )}
          </View>
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Date (Optional backdating)</Text>
          {Platform.OS === 'web' ? (
            React.createElement('input', {
              type: 'date',
              value: date,
              onChange: (e: any) => setDate(e.target.value),
              style: { ...Typography.body, padding: Spacing.sm, borderRadius: Radius.sm, border: `1px solid ${colors.border}` }
            })
          ) : (
            <TextInput
              style={styles.formInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.text.muted}
              value={date}
              onChangeText={setDate}
            />
          )}
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Reference (Challan # / Invoice #)</Text>
          <TextInput
            style={styles.formInput}
            placeholder="e.g. DC-2026-88"
            placeholderTextColor={colors.text.muted}
            value={reference}
            onChangeText={setReference}
          />
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Note</Text>
          <TextInput
            style={styles.formInput}
            placeholder="Additional transaction info"
            placeholderTextColor={colors.text.muted}
            value={note}
            onChangeText={setNote}
          />
        </View>
      </AppModal>
  );
}
