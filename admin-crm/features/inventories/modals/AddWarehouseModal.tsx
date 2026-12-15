import { ModalFormDialog } from '../../../components/ModalForm';
import { useEffect, useState, useRef } from 'react';
import { useToast } from '../../../utils/ToastContext';
import { isCompletePincode, lookupPincode } from '../../../utils/lookup';
import { useConfirm } from '../../../utils/ConfirmContext';
import { api, Warehouse } from '../../../utils/api';
import { useTheme } from '../../../utils/themeContext';
import { InputShell } from '../../../components/InputShell';
import { messageOf } from '../../../utils/errorMessage';

export default function AddWarehouseModal({ visible, onClose, onSaved, warehouse }: { visible: boolean; onClose: () => void; onSaved: () => void; warehouse?: Warehouse | null }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [name, setName] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const pinLookupSequence = useRef(0);

  useEffect(() => {
    pinLookupSequence.current += 1;
    if (visible) {
      setName(warehouse?.name || '');
      setAddressLine1(warehouse?.addressLine1 || '');
      setAddressLine2(warehouse?.addressLine2 || '');
      setCity(warehouse?.city || '');
      setState(warehouse?.state || '');
      setPincode(warehouse?.pincode || '');
      setContactPerson(warehouse?.contactPerson || '');
      setPhone(warehouse?.phone || '');
      setError('');
    }
  }, [visible, warehouse]);

  const handlePinChange = async (val: string) => {
    setPincode(val);
    const requestId = ++pinLookupSequence.current;
    if (!isCompletePincode(val)) return;
    const result = await lookupPincode(val);
    // A slower earlier lookup must not overwrite a newer PIN's city/state.
    if (requestId !== pinLookupSequence.current || !visible) return;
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
        phone: phone.trim()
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
      title: 'Delete Warehouse?',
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
      title={warehouse ? 'Edit Warehouse' : 'Add New Warehouse'}
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'name',
          label: 'Warehouse Name',
          required: true,
          control: <InputShell placeholder="e.g. Gotham Depot A" placeholderTextColor={colors.text.muted} value={name} onChangeText={setName} />,
        },
        {
          key: 'addressLine1',
          label: 'Address Line 1',
          required: true,
          control: <InputShell placeholder="Street address, P.O. box" placeholderTextColor={colors.text.muted} value={addressLine1} onChangeText={setAddressLine1} />,
        },
        {
          key: 'addressLine2',
          label: 'Address Line 2 (Optional)',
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
          label: 'Contact Person',
          control: <InputShell placeholder="Name" placeholderTextColor={colors.text.muted} value={contactPerson} onChangeText={setContactPerson} />,
        },
        {
          key: 'phone',
          label: 'Phone Number',
          control: <InputShell placeholder="Phone" placeholderTextColor={colors.text.muted} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />,
        },
      ]}
      footer={[
        ...(warehouse?._id ? [{ label: 'Delete', variant: 'danger' as const, onPress: handleDelete, disabled: loading }] : []),
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : 'Save', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
}
