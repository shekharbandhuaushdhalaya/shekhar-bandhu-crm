import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { ModalFormDialog, type ModalFormField } from '../../components/ModalForm';
import { AppTextInput } from '../../components/AppTextInput';
import { AppText } from '../../components/AppText';
import { SearchableSelect } from '../../components/SearchableSelect';
import { api } from '../../utils/api';
import type { Challan, Warehouse } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { formatMoneyAuto } from '../../utils/format';
import { invoiceTotals, isIntraStateSupply } from '../../utils/invoiceMath';
import { Spacing, Typography, LightColors } from '../../constants/theme';
import { useStyles } from '../../utils/themeContext';

type Props = {
  challan: Challan | null;
  warehouses: Warehouse[];
  onClose: () => void;
  onSaved: (challan: Challan) => void;
};

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  locked: { ...Typography.body, color: colors.text.primary, paddingVertical: Spacing.xs },
});

/**
 * Edits the parts of an unposted draft that the PUT route owns: who receives the goods
 * and which warehouses they move between. Items and rates stay put — nothing on either
 * side recomputes a draft's money, which was copied from the Sales Order — so the only
 * amount this form can move is the CGST/SGST against IGST split, when the place of
 * supply changes.
 */
export function EditDraftChallanModal({ challan, warehouses, onClose, onSaved }: Props) {
  if (!challan) return null;
  return <Body key={challan._id} challan={challan} warehouses={warehouses} onClose={onClose} onSaved={onSaved} />;
}

function Body({ challan, warehouses, onClose, onSaved }: Props & { challan: Challan }) {
  const styles = useStyles(createStyles);
  const isTransfer = (challan.challanType || 'sale') !== 'sale';

  const [partyName, setPartyName] = useState(challan.partyName || '');
  const [partyAddress, setPartyAddress] = useState(challan.partyAddress || '');
  const [shippingAddress, setShippingAddress] = useState(challan.shippingAddress || '');
  const [partyCity, setPartyCity] = useState(challan.partyCity || '');
  const [stateOfSupply, setStateOfSupply] = useState(challan.stateOfSupply || '');
  const [gstin, setGstin] = useState(challan.gstin || '');
  const [warehouseId, setWarehouseId] = useState(challan.warehouseId || '');
  const [destinationWarehouseId, setDestinationWarehouseId] = useState(challan.destinationWarehouseId || '');
  const [openPicker, setOpenPicker] = useState<'source' | 'destination' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ source?: string; destination?: string }>({});

  const warehouseOptions = warehouses.map(w => ({ value: w._id, label: w.name, sublabel: w.city || undefined }));
  const sourcePicker = (
    <SearchableSelect
      icon="business"
      value={warehouseId}
      onSelect={option => { setWarehouseId(option.value); setOpenPicker(null); }}
      open={openPicker === 'source'}
      onToggleOpen={open => setOpenPicker(open ? 'source' : null)}
      placeholder="Select warehouse"
      options={warehouseOptions}
      accessibilityLabel={isTransfer ? 'From warehouse' : 'Dispatch warehouse'}
      maxHeight={180}
    />
  );
  const destinationPicker = (
    <SearchableSelect
      icon="arrow-forward-circle-outline"
      value={destinationWarehouseId}
      onSelect={option => { setDestinationWarehouseId(option.value); setOpenPicker(null); }}
      open={openPicker === 'destination'}
      onToggleOpen={open => setOpenPicker(open ? 'destination' : null)}
      placeholder="Select destination"
      options={warehouseOptions.filter(w => w.value !== warehouseId)}
      accessibilityLabel="To warehouse"
      maxHeight={180}
    />
  );
  const itemSummary = `${challan.items?.length || 0} item${challan.items?.length === 1 ? '' : 's'} · ${formatMoneyAuto(challan.nettTotal || 0)}`;

  const save = async () => {
    const nextErrors: { source?: string; destination?: string } = {};
    if (!warehouseId) nextErrors.source = 'Choose the warehouse the stock leaves from.';
    if (isTransfer && !destinationWarehouseId) nextErrors.destination = 'A transfer needs a destination warehouse.';
    if (isTransfer && destinationWarehouseId && destinationWarehouseId === warehouseId) {
      nextErrors.destination = 'Source and destination must be different warehouses.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setError('');
    try {
      const payload: Partial<Challan> = isTransfer
        ? { partyName, warehouseId, destinationWarehouseId }
        : { partyAddress, shippingAddress, partyCity, stateOfSupply, gstin, warehouseId };
      // A different place of supply re-splits the same tax between CGST+SGST and IGST; the
      // amount does not move, so the draft's total stays where the Sales Order put it.
      if (!isTransfer && stateOfSupply !== (challan.stateOfSupply || '')) {
        const tax = Number(challan.cgst || 0) + Number(challan.sgst || 0) + Number(challan.igst || 0);
        const split = invoiceTotals(Number(challan.baseAmount || 0), tax, isIntraStateSupply(stateOfSupply));
        Object.assign(payload, { cgst: split.cgst, sgst: split.sgst, igst: split.igst, roundOff: split.roundOff, nettTotal: split.total });
      }
      const updated = await api.updateChallan(challan._id, payload);
      onSaved(updated);
    } catch (err) {
      setError(messageOf(err, 'The draft could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  const fields: ModalFormField[] = isTransfer
    ? [
        {
          key: 'party',
          label: 'Party / label',
          wide: true,
          control: <AppTextInput value={partyName} onChangeText={setPartyName} placeholder="Who is this transfer for" accessibilityLabel="Party name" />,
        },
        {
          key: 'sourceWarehouse',
          label: 'From warehouse',
          required: true,
          section: 'Movement',
          layer: 1010,
          error: fieldErrors.source,
          control: sourcePicker,
        },
        {
          key: 'destinationWarehouse',
          label: 'To warehouse',
          required: true,
          layer: 1000,
          error: fieldErrors.destination,
          control: destinationPicker,
        },
      ]
    : [
        {
          key: 'consignee',
          label: 'Consignee',
          wide: true,
          description: 'Taken from the Sales Order this Challan was raised against.',
          control: <AppText style={styles.locked}>{challan.partyName || 'No consignee on this draft'}</AppText>,
        },
        {
          key: 'shippingAddress',
          label: 'Delivery address',
          wide: true,
          control: <AppTextInput value={shippingAddress} onChangeText={setShippingAddress} placeholder="Where the goods are going" multiline accessibilityLabel="Delivery address" />,
        },
        {
          key: 'partyAddress',
          label: 'Billing address',
          wide: true,
          control: <AppTextInput value={partyAddress} onChangeText={setPartyAddress} placeholder="Address printed on the challan" multiline accessibilityLabel="Billing address" />,
        },
        {
          key: 'partyCity',
          label: 'City',
          control: <AppTextInput value={partyCity} onChangeText={setPartyCity} placeholder="City" accessibilityLabel="City" />,
        },
        {
          key: 'stateOfSupply',
          label: 'State of supply',
          description: 'Decides CGST+SGST against IGST. Changing it re-splits the same tax; the total holds.',
          control: <AppTextInput value={stateOfSupply} onChangeText={setStateOfSupply} placeholder="e.g. Uttar Pradesh" accessibilityLabel="State of supply" />,
        },
        {
          key: 'gstin',
          label: 'GSTIN',
          control: <AppTextInput value={gstin} onChangeText={setGstin} placeholder="15-character GSTIN" autoCapitalize="characters" accessibilityLabel="GSTIN" />,
        },
        {
          key: 'sourceWarehouse',
          label: 'Dispatch warehouse',
          required: true,
          section: 'Movement',
          layer: 1010,
          error: fieldErrors.source,
          control: sourcePicker,
        },
      ];

  return (
    <ModalFormDialog
      visible
      onClose={onClose}
      title={`Edit draft ${challan.challanNo}`}
      subtitle={itemSummary}
      size="md"
      busy={saving}
      error={error}
      footer={[
        { label: 'Cancel', onPress: onClose, variant: 'secondary' },
        { label: 'Save draft', onPress: save, primary: true, loading: saving },
      ]}
      fields={fields}
      note={`Items and rates stay as the ${isTransfer ? 'transfer' : 'Sales Order'} set them; this form changes where the goods move and who receives them. Finalising posts the stock, so a draft is the last point these can change.`}
    />
  );
}
