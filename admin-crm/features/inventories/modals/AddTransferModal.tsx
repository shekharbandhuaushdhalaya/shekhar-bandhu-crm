import { AppModal } from '../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import { useEffect, useState } from 'react';
import { View, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { api, Warehouse, Product } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { createStyles } from '../inventoryStyles';

export default function AddTransferModal({ visible, onClose, onSaved, warehouses, products }: { visible: boolean; onClose: () => void; onSaved: () => void; warehouses: Warehouse[]; products: Product[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [fromWarehouseId, setFromWarehouseId] = useState('');
  const [toWarehouseId, setToWarehouseId] = useState('');
  const [items, setItems] = useState<{ productId: string; qtyBoxes: string; packing: string; batchNo: string }[]>([{ productId: '', qtyBoxes: '1', packing: '1', batchNo: '' }]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (visible) {
      setFromWarehouseId(warehouses[0]?._id || '');
      setToWarehouseId(warehouses[1]?._id || '');
      setItems([{ productId: '', qtyBoxes: '1', packing: '1', batchNo: '' }]);
      setNotes('');
      setError('');
    }
  }, [visible, warehouses]);

  const handleSave = async () => {
    if (!fromWarehouseId || !toWarehouseId) {
      setError('Both source and destination warehouses are required.');
      return;
    }
    if (fromWarehouseId === toWarehouseId) {
      setError('Source and Destination warehouse cannot be the same.');
      return;
    }
    if (items.some(it => !it.productId)) {
      setError('All transfer lines must specify a product.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await api.createStockTransfer({
        fromWarehouseId,
        toWarehouseId,
        items: items.map(it => {
          const match = products.find(p => p._id === it.productId);
          return {
            productId: it.productId,
            productName: match ? match.name : 'Unknown Product',
            qtyBoxes: parseFloat(it.qtyBoxes) || 0,
            packing: parseInt(it.packing, 10) || 1,
            batchNo: it.batchNo.trim()
          };
        }),
        notes
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to initiate transfer');
    } finally {
      setLoading(false);
    }
  };

  return (
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Inter-Warehouse Transfer"
        size="lg"
        keyboardAvoiding
          bodyStyle={{ padding: Spacing.lg }}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: loading },
          { label: 'Initiate transfer', primary: true, onPress: handleSave, loading, disabled: loading },
        ]}
      >
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={{ flexDirection: 'row', gap: Spacing.compact }}>
          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>From Warehouse (Source) *</Text>
            {Platform.OS === 'web' ? (
              <select
                value={fromWarehouseId}
                onChange={(e: any) => setFromWarehouseId(e.target.value)}
                style={{ ...Typography.bodySm, padding: '8px 10px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.primary, color: colors.text.primary, width: '100%' }}
              >
                {warehouses.map(w => <option key={w._id} value={w._id}>{w.name}</option>)}
              </select>
            ) : (
              <TextInput style={styles.formInput} value={fromWarehouseId} onChangeText={setFromWarehouseId} />
            )}
          </View>

          <View style={[styles.formGroup, { flex: 1 }]}>
            <Text style={styles.formLabel}>To Warehouse (Destination) *</Text>
            {Platform.OS === 'web' ? (
              <select
                value={toWarehouseId}
                onChange={(e: any) => setToWarehouseId(e.target.value)}
                style={{ ...Typography.bodySm, padding: '8px 10px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.primary, color: colors.text.primary, width: '100%' }}
              >
                {warehouses.map(w => <option key={w._id} value={w._id}>{w.name}</option>)}
              </select>
            ) : (
              <TextInput style={styles.formInput} value={toWarehouseId} onChangeText={setToWarehouseId} />
            )}
          </View>
        </View>

        <Text style={[styles.formLabel, { marginTop: Spacing.sm }]}>Transfer Items *</Text>
        {items.map((item, idx) => (
          <View key={idx} style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', marginBottom: Spacing.sm }}>
            <View style={{ flex: 2 }}>
              {Platform.OS === 'web' ? (
                <select
                  value={item.productId}
                  onChange={(e: any) => {
                    const next = [...items];
                    next[idx].productId = e.target.value;
                    setItems(next);
                  }}
                  style={{ ...Typography.bodySm, padding: '8px 10px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.primary, color: colors.text.primary, width: '100%' }}
                >
                  <option value="">Select Product</option>
                  {products.map(p => <option key={p._id} value={p._id}>{p.name} ({p.size})</option>)}
                </select>
              ) : (
                <TextInput style={styles.formInput} value={item.productId} placeholder="ProductID" />
              )}
            </View>
            <TextInput
              style={[styles.formInput, { flex: 1 }]}
              placeholder="Qty"
              keyboardType="numeric"
              value={item.qtyBoxes}
              onChangeText={(val) => {
                const next = [...items];
                next[idx].qtyBoxes = val;
                setItems(next);
              }}
            />
            <TextInput
              style={[styles.formInput, { flex: 1.2 }]}
              placeholder="Batch No"
              value={item.batchNo}
              onChangeText={(val) => {
                const next = [...items];
                next[idx].batchNo = val;
                setItems(next);
              }}
            />
            <TouchableOpacity
              onPress={() => {
                if (items.length === 1) return;
                setItems(items.filter((_, i) => i !== idx));
              }}
            >
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </TouchableOpacity>
          </View>
        ))}

        <WorkspaceButton label="Add Line Item" icon="add-circle" onPress={() => setItems([...items, { productId: '', qtyBoxes: '1', packing: '1', batchNo: '' }])} variant="secondary" style={{ marginTop: Spacing.xs, marginBottom: Spacing.compact }} />

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Notes</Text>
          <TextInput
            style={styles.formInput}
            placeholder="Additional transfer notes..."
            placeholderTextColor={colors.text.muted}
            value={notes}
            onChangeText={setNotes}
          />
        </View>
      </AppModal>
  );
}
