import { AppModal } from '../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { api, InventoryEntry } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { FormField } from '../../../components/FormField';
import { createStyles } from '../inventoryStyles';

export default function EditInventoryCostModal({ visible, entry, onClose, onSaved }: { visible: boolean; entry: InventoryEntry | null; onClose: () => void; onSaved: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [purchaseRate, setPurchaseRate] = useState('');
  const [basis, setBasis] = useState<'unknown' | 'per_box' | 'per_piece'>('unknown');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible && entry) {
      setPurchaseRate(String(entry.purchaseRate ?? 0));
      setBasis(entry.purchaseRateBasis || 'unknown');
      setError('');
    }
  }, [visible, entry]);

  if (!entry) return null;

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
    } catch (err: any) {
      setError(err.message || 'Unable to save inventory purchase cost.');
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
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Purchase Cost Basis"
      subtitle={`${entry.warehouseName} · ${entry.batchNo || 'Batch not recorded'} · Packing ${entry.packing || 1} pcs/box`}
      size="md"
      loading={saving}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: saving },
        { label: 'Save cost basis', primary: true, onPress: handleSave, loading: saving, disabled: saving },
      ]}
    >
      <View style={{ padding: Spacing.lg, gap: Spacing.sm }}>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <FormField label="Purchase rate" required>
          <TextInput
            style={styles.formInput}
            value={purchaseRate}
            onChangeText={setPurchaseRate}
            keyboardType="decimal-pad"
            placeholder="0.00"
            accessibilityLabel="Inventory purchase rate"
          />
        </FormField>
        <FormField label="Rate basis" required>
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            {basisOptions.map(option => (
              <TouchableOpacity
                key={option.value}
                onPress={() => setBasis(option.value)}
                style={{
                  flex: 1,
                  minHeight: 40,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: Radius.sm,
                  borderWidth: 1,
                  borderColor: basis === option.value ? colors.primary : colors.border,
                  backgroundColor: basis === option.value ? colors.primary + '12' : colors.bg.card
                }}
              >
                <Text style={{ ...Typography.caption, color: basis === option.value ? colors.primary : colors.text.secondary }}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </FormField>
        <Text style={{ ...Typography.caption, color: colors.text.muted }}>
          Per box uses the entered rate directly. Per piece multiplies the rate by packing to calculate cost per box. Unknown rates are never used for sample COGS.
        </Text>
      </View>
    </AppModal>
  );
}
