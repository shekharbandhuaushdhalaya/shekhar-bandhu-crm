import { ModalFormDialog } from '../../../components/ModalForm';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../utils/api';
import type { StockEntryRef } from '../groupInventoryItems';
import { useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { InputShell } from '../../../components/InputShell';
import { messageOf } from '../../../utils/errorMessage';

type Props = { visible: boolean; entry: StockEntryRef | null; onClose: () => void; onSaved: () => void };

// The keyed body means switching to a different stock entry starts from that entry's
// numbers instead of the previous edit.
export default function EditInventoryCostModal(props: Props) {
  if (!props.visible || !props.entry) return null;
  return <Body key={props.entry._id} {...props} entry={props.entry} />;
}

const Body = ({ visible, entry, onClose, onSaved }: Props & { entry: StockEntryRef }) => {
  const styles = useStyles(createStyles);
  const [purchaseRate, setPurchaseRate] = useState(String(entry.purchaseRate ?? 0));
  const [basis, setBasis] = useState<'unknown' | 'per_box' | 'per_piece'>(entry.purchaseRateBasis || 'unknown');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const rate = Number(purchaseRate);
    if (!Number.isFinite(rate) || rate < 0) {
      setError('Enter a valid non-negative purchase rate.');
      return;
    }
    if (rate > 0 && basis === 'unknown') {
      setError('Choose whether the purchase rate is per box or per piece before it can be used for sample costing.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.updateInventoryEntryMetadata(entry._id, { purchaseRate: rate, purchaseRateBasis: basis });
      onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Unable to save inventory purchase cost.'));
    } finally {
      setSaving(false);
    }
  };

  const basisOptions: { value: 'per_box' | 'per_piece' | 'unknown'; label: string }[] = [
    { value: 'per_box', label: 'Per box' },
    { value: 'per_piece', label: 'Per piece' },
    { value: 'unknown', label: 'Unknown' }
  ];

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Purchase Cost Basis"
      subtitle={`${entry.warehouseName} · ${entry.batchNo || 'Batch not recorded'} · Packing ${entry.packing || 1} pcs/box`}
      size="md"
      busy={saving}
      error={error}
      note="Per box uses the entered rate directly. Per piece multiplies the rate by packing to calculate cost per box. Unknown rates are never used for sample COGS."
      fields={[
        {
          key: 'purchaseRate',
          label: 'Purchase rate',
          required: true,
          control: <InputShell value={purchaseRate} onChangeText={setPurchaseRate} keyboardType="decimal-pad" placeholder="0.00" accessibilityLabel="Inventory purchase rate" />,
        },
        {
          key: 'basis',
          label: 'Rate basis',
          required: true,
          control: (
            <View style={styles.rowGapSm}>
              {basisOptions.map(option => (
                <TouchableOpacity
                  key={option.value}
                  onPress={() => setBasis(option.value)}
                  style={[styles.basisChip, basis === option.value && styles.basisChipActive]}
                >
                  <Text style={[styles.basisChipLabel, basis === option.value && styles.basisChipLabelActive]}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ),
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: saving },
        { label: 'Save cost basis', primary: true, onPress: handleSave, loading: saving, disabled: saving },
      ]}
    />
  );
};
