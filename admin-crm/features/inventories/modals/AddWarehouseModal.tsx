import { ModalFormDialog } from '../../../components/ModalForm';
import { useState, useRef, useEffect } from 'react';
import { useToast } from '../../../utils/ToastContext';
import { isCompletePincode, lookupPincode } from '../../../utils/lookup';
import { usePermission } from '../../../utils/permissions';
import { useConfirm } from '../../../utils/ConfirmContext';
import { api, Warehouse, WarehouseType, ManufacturingUnit } from '../../../utils/api';
import { useTheme } from '../../../utils/themeContext';
import { InputShell } from '../../../components/InputShell';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { messageOf } from '../../../utils/errorMessage';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void; warehouse?: Warehouse | null };

const TYPE_OPTIONS: { value: WarehouseType; label: string; description: string }[] = [
  { value: 'main', label: 'Main warehouse', description: 'Holds saleable finished goods' },
  { value: 'manufacturing', label: 'Production house', description: 'Holds the raw material and WIP of one manufacturing unit' },
  { value: 'dealer_consignment', label: 'Dealer consignment', description: 'Stock held with a dealer' },
];

// Reopening the dialog starts from the saved record, not from the last edit: a fresh
// body mounts per open, so there is no state to reset in an effect.
export default function AddWarehouseModal(props: Props) {
  if (!props.visible) return null;
  return <Body key={props.warehouse?._id ?? 'new'} {...props} />;
}

const Body = ({ visible, onClose, onSaved, warehouse }: Props) => {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const perm = usePermission();

  const [name, setName] = useState(warehouse?.name || '');
  const [addressLine1, setAddressLine1] = useState(warehouse?.addressLine1 || '');
  const [addressLine2, setAddressLine2] = useState(warehouse?.addressLine2 || '');
  const [city, setCity] = useState(warehouse?.city || '');
  const [state, setState] = useState(warehouse?.state || '');
  const [pincode, setPincode] = useState(warehouse?.pincode || '');
  const [contactPerson, setContactPerson] = useState(warehouse?.contactPerson || '');
  const [phone, setPhone] = useState(warehouse?.phone || '');
  const [type, setType] = useState<WarehouseType>(warehouse?.type || 'main');
  const [manufacturingUnitId, setManufacturingUnitId] = useState(warehouse?.manufacturingUnitId || '');
  const [units, setUnits] = useState<ManufacturingUnit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const pinLookupSequence = useRef(0);

  useEffect(() => {
    if (type !== 'manufacturing') return;
    let active = true;
    api.getManufacturingUnits()
      .then(list => { if (active) setUnits(list); })
      .catch(() => { if (active) setUnits([]); });
    return () => { active = false; };
  }, [type]);

  const handlePinChange = async (val: string) => {
    setPincode(val);
    const requestId = ++pinLookupSequence.current;
    if (!isCompletePincode(val)) return;
    const result = await lookupPincode(val);
    // A slower earlier lookup must not overwrite a newer PIN's city/state.
    if (requestId !== pinLookupSequence.current) return;
    if (result) {
      setCity(result.city);
      setState(result.state);
    }
  };

  const handleSave = async () => {
    if (loading) return;
    if (!name.trim()) {
      setError('Warehouse Name is required');
      return;
    }
    if (!addressLine1.trim() || !city.trim() || !state.trim() || !pincode.trim()) {
      setError('Full address (Address line 1, City, State, Pincode) is required');
      return;
    }
    if (type === 'manufacturing' && !manufacturingUnitId) {
      setError('Choose the manufacturing unit this production house belongs to');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        addressLine1: addressLine1.trim(),
        addressLine2: addressLine2.trim(),
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        type,
        manufacturingUnitId: type === 'manufacturing' ? manufacturingUnitId : null
      };
      
      if (warehouse && warehouse._id) {
        await api.updateWarehouse(warehouse._id, payload);
      } else {
        await api.createWarehouse(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Failed to create warehouse'));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!warehouse || !warehouse._id) return;
    confirm({
      title: 'Delete warehouse?',
      description: `Are you sure you want to delete ${warehouse.name}?`,
      destructive: true,
      confirmLabel: 'Delete',
      iconName: 'trash-outline',
      onConfirm: async () => {
        if (loading) return;
        setLoading(true);
        setError('');
        try {
          await api.deleteWarehouse(warehouse._id);
          showToast('Warehouse deleted', 'success');
          onSaved();
          onClose();
        } catch (err) {
          setError(messageOf(err, 'Failed to delete warehouse'));
          showToast(messageOf(err, 'Failed to delete warehouse'), 'error');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title={warehouse ? 'Edit warehouse' : 'Add new warehouse'}
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'name',
          label: 'Warehouse name',
          required: true,
          control: <InputShell placeholder="e.g. Gotham Depot A" placeholderTextColor={colors.text.muted} value={name} onChangeText={setName} />,
        },
        {
          key: 'type',
          label: 'Warehouse type',
          required: true,
          layer: 3,
          control: (
            <ResponsiveSelect
              value={type}
              onChange={(value) => {
                const next = value as WarehouseType;
                setType(next);
                if (next !== 'manufacturing') setManufacturingUnitId('');
              }}
              options={TYPE_OPTIONS}
              accessibilityLabel="Warehouse type"
            />
          ),
        },
        ...(type === 'manufacturing' ? [{
          key: 'manufacturingUnitId',
          label: 'Manufacturing unit',
          required: true,
          layer: 2,
          control: (
            <ResponsiveSelect
              value={manufacturingUnitId || null}
              onChange={setManufacturingUnitId}
              placeholder={units.length ? 'Choose the unit this production house belongs to' : 'No manufacturing units defined yet'}
              options={units.map(unit => ({ value: unit._id, label: unit.name }))}
              accessibilityLabel="Manufacturing unit"
            />
          ),
        }] : []),
        {
          key: 'addressLine1',
          label: 'Address line 1',
          required: true,
          control: <InputShell placeholder="Street address, P.O. box" placeholderTextColor={colors.text.muted} value={addressLine1} onChangeText={setAddressLine1} />,
        },
        {
          key: 'addressLine2',
          label: 'Address line 2 (optional)',
          wide: true,
          control: <InputShell placeholder="Apartment, suite, unit, building" placeholderTextColor={colors.text.muted} value={addressLine2} onChangeText={setAddressLine2} />,
        },
        {
          key: 'city',
          label: 'City',
          required: true,
          control: <InputShell placeholder="City" placeholderTextColor={colors.text.muted} value={city} onChangeText={setCity} />,
        },
        {
          key: 'state',
          label: 'State',
          required: true,
          control: <InputShell placeholder="State" placeholderTextColor={colors.text.muted} value={state} onChangeText={setState} />,
        },
        {
          key: 'pincode',
          label: 'Pincode',
          required: true,
          control: <InputShell placeholder="Pincode" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={pincode} onChangeText={handlePinChange} />,
        },
        {
          key: 'contactPerson',
          label: 'Contact person',
          control: <InputShell placeholder="Name" placeholderTextColor={colors.text.muted} value={contactPerson} onChangeText={setContactPerson} />,
        },
        {
          key: 'phone',
          label: 'Phone number',
          control: <InputShell placeholder="Phone" placeholderTextColor={colors.text.muted} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />,
        },
      ]}
      footer={[
        ...(warehouse?._id && perm.can('inventory:delete') ? [{ label: 'Delete', variant: 'danger' as const, onPress: handleDelete, disabled: loading }] : []),
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : 'Save', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};
