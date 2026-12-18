import { ModalFormDialog } from '../../../components/ModalForm';
import { FilterChipGroup, type FilterChipOption } from '../../../components/FilterChip';
import { useState } from 'react';
import { api } from '../../../utils/api';
import type { StockEntryRef } from '../groupInventoryItems';
import { InputShell } from '../../../components/InputShell';
import { messageOf } from '../../../utils/errorMessage';

type Props = { visible: boolean; entry: StockEntryRef | null; onClose: () => void; onSaved: () => void };

// The keyed body means switching to a different stock entry starts from that entry's
// numbers instead of the previous edit.
type RateBasis = 'per_box' | 'per_piece' | 'unknown';

const BASIS_OPTIONS: FilterChipOption<RateBasis>[] = [
  { id: 'per_box', label: 'Per box' },
  { id: 'per_piece', label: 'Per piece' },
  { id: 'unknown', label: 'Unknown' },
];

export default function EditInventoryCostModal(props: Props) {
  if (!props.visible || !props.entry) return null;
  return <Body key={props.entry._id} {...props} entry={props.entry} />;
}

const Body = ({ visible, entry, onClose, onSaved }: Props & { entry: StockEntryRef }) => {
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


  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Purchase cost basis"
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
            <FilterChipGroup
              options={BASIS_OPTIONS}
              selectedIds={[basis]}
              onSelect={setBasis}
              size="sm"
              accessibilityLabel="Rate basis"
            />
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
