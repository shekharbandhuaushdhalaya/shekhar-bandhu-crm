import { ModalFormDialog } from '../../../components/ModalForm';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import { useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, Warehouse, Product } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { createStyles } from '../inventoryStyles';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { InputShell } from '../../../components/InputShell';
import { FormField } from '../../../components/FormField';
import { rowKey } from '../../../utils/listKey';
import { messageOf } from '../../../utils/errorMessage';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void; warehouses: Warehouse[]; products: Product[] };

// Each open starts a fresh transfer: the body mounts on open, so the lines do not carry
// over from the last one and nothing has to reset them.
export default function AddTransferModal(props: Props) {
  if (!props.visible) return null;
  return <Body {...props} />;
}

const Body = ({ visible, onClose, onSaved, warehouses, products }: Props) => {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [fromWarehouseId, setFromWarehouseId] = useState(warehouses[0]?._id || '');
  const [toWarehouseId, setToWarehouseId] = useState(warehouses[1]?._id || '');
  const [items, setItems] = useState<{ productId: string; qtyBoxes: string; packing: string; batchNo: string }[]>([{ productId: '', qtyBoxes: '1', packing: '1', batchNo: '' }]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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
    } catch (err) {
      setError(messageOf(err, 'Failed to initiate transfer'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Inter-Warehouse Transfer"
      size="lg"
      busy={loading}
      error={error}
      note="Each line moves whole boxes out of the source godown and into the destination. Batch numbers must match what is already on hand at the source."
      fields={[
        {
          key: 'from',
          label: 'From Warehouse (Source)',
          required: true,
          control: (
            <ResponsiveSelect
              value={fromWarehouseId}
              onChange={setFromWarehouseId}
              options={warehouses.map(w => ({ value: w._id, label: w.name }))}
              placeholder="Select source warehouse"
              searchable
            />
          ),
        },
        {
          key: 'to',
          label: 'To Warehouse (Destination)',
          required: true,
          control: (
            <ResponsiveSelect
              value={toWarehouseId}
              onChange={setToWarehouseId}
              options={warehouses.map(w => ({ value: w._id, label: w.name }))}
              placeholder="Select destination warehouse"
              searchable
            />
          ),
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: loading },
        { label: 'Initiate transfer', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    >
      <Text style={styles.groupLabel}>Transfer Items *</Text>
      {items.map((item, idx) => (
        <View key={rowKey(item, idx)} style={styles.rowGapSmCenterMarginBottomSm}>
          <View style={styles.flex2}>
            <ResponsiveSelect
              value={item.productId}
              onChange={(value) => {
                const next = [...items];
                next[idx] = { ...next[idx], productId: value };
                setItems(next);
              }}
              options={products.map(p => ({ value: p._id, label: `${p.name} (${p.size})` }))}
              placeholder="Select product"
              searchable
            />
          </View>
          <InputShell containerStyle={styles.flex1} placeholder="Qty" keyboardType="numeric" value={item.qtyBoxes} onChangeText={(val) => { const next = [...items]; next[idx].qtyBoxes = val; setItems(next); }} />
          <InputShell containerStyle={styles.flex1Point2} placeholder="Batch No" value={item.batchNo} onChangeText={(val) => { const next = [...items]; next[idx].batchNo = val; setItems(next); }} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Remove line ${idx + 1}`}
            onPress={() => {
              if (items.length === 1) return;
              setItems(items.filter((_, i) => i !== idx));
            }}
          >
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
          </TouchableOpacity>
        </View>
      ))}

      <WorkspaceButton label="Add Line Item" icon="add-circle" onPress={() => setItems([...items, { productId: '', qtyBoxes: '1', packing: '1', batchNo: '' }])} variant="secondary" style={styles.addLineButton} />

      <FormField label="Notes">
        <InputShell placeholder="Additional transfer notes..." placeholderTextColor={colors.text.muted} value={notes} onChangeText={setNotes} />
      </FormField>
    </ModalFormDialog>
  );
}
