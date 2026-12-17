import { ModalFormDialog } from '../../../components/ModalForm';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import React, { useState } from 'react';
import { View, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { api, createMutationKey, Product } from '../../../utils/api';
import type { StockEntryRef } from '../groupInventoryItems';
import { useAuth } from '../../../utils/auth';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { formatStock } from '../inventoryFormat';
import { submitOrQueue } from '../../../utils/offlineQueue';
import { useToast } from '../../../utils/ToastContext';
import { InputShell } from '../../../components/InputShell';
import { messageOf } from '../../../utils/errorMessage';

const today = () => new Date().toISOString().split('T')[0];

type Props = { visible: boolean; entry: StockEntryRef | null; onClose: () => void; onSaved: () => void; products: Product[] };

// The keyed body starts each adjustment from the entry being adjusted.
export default function AdjustStockModal(props: Props) {
  if (!props.visible || !props.entry) return null;
  return <Body key={props.entry._id} {...props} entry={props.entry} />;
}

const Body = ({ visible, entry, onClose, onSaved }: Props & { entry: StockEntryRef }) => {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const { showToast } = useToast();

  const [type, setType] = useState<'IN' | 'OUT' | 'ADJUSTMENT'>('ADJUSTMENT');
  const [qtyBoxes, setQtyBoxes] = useState(entry.qtyBoxes.toString());
  const [qtyPieces, setQtyPieces] = useState((entry.qtyBoxes * (entry.packing || 1)).toString());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const packSize = entry?.packing || 1;

  // Sync helpers

  const handlePiecesChange = (val: string) => {
    setQtyPieces(val);
    const p = parseFloat(val);
    if (!isNaN(p)) {
      // Round to 3 decimal places for box conversion
      setQtyBoxes(parseFloat((p / packSize).toFixed(3)).toString());
    } else {
      setQtyBoxes('');
    }
  };

  const handleSave = async () => {
    const qty = parseFloat(qtyBoxes);
    if (isNaN(qty) || qty < 0) {
      setError('Please enter a valid non-negative quantity of pieces');
      return;
    }
    if (type === 'OUT' && qty > entry.qtyBoxes) {
      setError(`Cannot deduct more than current stock (${formatStock(entry.qtyBoxes, entry.packing)})`);
      return;
    }

    setLoading(true);
    setError('');
    const body = {
      qtyBoxes: qty,
      type,
      reference: reference.trim(),
      note: note.trim(),
      createdBy: user?.name || '',
      createdAt: date ? new Date(date).toISOString() : undefined
    };
    try {
      const outcome = await submitOrQueue(
        {
          label: `Stock adjustment · ${entry.productType}${entry.size ? ` ${entry.size}` : ''}`,
          path: `/inventory-entries/${entry._id}`,
          method: 'PUT',
          body,
          idempotencyKey: createMutationKey(`inventory-adjust-${entry._id}`),
        },
        () => api.adjustStock(entry._id, body),
      );
      if (outcome.queued) showToast('No signal — the adjustment is queued on this device.', 'warning');
      onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Failed to adjust stock'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Adjust stock level"
      subtitle={entry ? `${entry.productType}${entry.size ? ` · ${entry.size}` : ''} · ${entry.warehouseName}${entry.batchNo ? ` · Batch ${entry.batchNo}` : ''}` : undefined}
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'type',
          label: 'Adjustment type',
          wide: true,
          control: (
            <View style={styles.adjustmentTypeContainer}>
              <TouchableOpacity
                style={[styles.adjustmentTypeBtn, type === 'IN' && { backgroundColor: colors.bg.secondary, borderColor: colors.success }]}
                onPress={() => { setType('IN'); setQtyBoxes(''); setQtyPieces(''); }}
              >
                <Ionicons name="add-circle" size={16} color={type === 'IN' ? colors.success : colors.text.muted} />
                <Text style={[styles.adjustmentTypeBtnText, type === 'IN' && { color: colors.success }]}>Add (IN)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.adjustmentTypeBtn, type === 'OUT' && { backgroundColor: colors.bg.secondary, borderColor: colors.danger }]}
                onPress={() => { setType('OUT'); setQtyBoxes(''); setQtyPieces(''); }}
              >
                <Ionicons name="remove-circle" size={16} color={type === 'OUT' ? colors.danger : colors.text.muted} />
                <Text style={[styles.adjustmentTypeBtnText, type === 'OUT' && { color: colors.danger }]}>Deduct (OUT)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.adjustmentTypeBtn, type === 'ADJUSTMENT' && { backgroundColor: colors.bg.secondary, borderColor: colors.primary }]}
                onPress={() => {
                  setType('ADJUSTMENT');
                  setQtyBoxes(entry?.qtyBoxes.toString() ?? '');
                  setQtyPieces(((entry?.qtyBoxes ?? 0) * packSize).toString());
                }}
              >
                <Ionicons name="options" size={16} color={type === 'ADJUSTMENT' ? colors.primary : colors.text.muted} />
                <Text style={[styles.adjustmentTypeBtnText, type === 'ADJUSTMENT' && { color: colors.primary }]}>Set total</Text>
              </TouchableOpacity>
            </View>
          ),
        },
        {
          key: 'qty',
          label: type === 'IN' ? 'Pcs to Add' : type === 'OUT' ? 'Pcs to Deduct' : 'New Total (Pcs)',
          required: true,
          control: <InputShell placeholder={type === 'ADJUSTMENT' ? Math.round((entry?.qtyBoxes ?? 0) * packSize).toString() : '0'} placeholderTextColor={colors.text.muted} keyboardType="numeric" value={qtyPieces} onChangeText={handlePiecesChange} />,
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
          label: 'Reference',
          control: <InputShell placeholder="e.g. Audit, Damage, Correction" placeholderTextColor={colors.text.muted} value={reference} onChangeText={setReference} />,
        },
        {
          key: 'note',
          label: 'Reason / Note',
          wide: true,
          control: <InputShell placeholder="Explanation for stock level change" placeholderTextColor={colors.text.muted} value={note} onChangeText={setNote} />,
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose, disabled: loading },
        { label: 'Apply adjustment', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};
