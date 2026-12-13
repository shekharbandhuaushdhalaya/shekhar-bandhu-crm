import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from '../../../components/AppText';
import { useEffect, useState, useRef } from 'react';
import { View, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { useToast } from '../../../utils/ToastContext';
import { isCompletePincode, lookupPincode } from '../../../utils/lookup';
import { useConfirm } from '../../../utils/ConfirmContext';
import { api, Warehouse } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { InputShell } from '../../../components/InputShell';
import { FormField } from '../../../components/FormField';
import { FieldLayout } from '../../../constants/layout';

export default function AddWarehouseModal({ visible, onClose, onSaved, warehouse }: { visible: boolean; onClose: () => void; onSaved: () => void; warehouse?: Warehouse | null }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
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
    } catch (err: any) {
      setError(err.message || 'Failed to create warehouse');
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
        } catch (err: any) {
          setError(err.message || 'Failed to delete warehouse');
          showToast(err.message || 'Failed to delete warehouse', 'error');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={warehouse ? 'Edit Warehouse' : 'Add New Warehouse'}
      size="md"
      scrollable={false}
      loading={loading}
      footer={[
        ...(warehouse?._id ? [{ label: 'Delete', variant: 'danger' as const, onPress: handleDelete, disabled: loading }] : []),
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : 'Save', variant: 'primary' as const, onPress: handleSave, loading },
      ]}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flexFill3}>
            <ScrollView style={styles.maxHeight400MarginVerticalSm} showsVerticalScrollIndicator={true}>
              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <FormField label="Warehouse Name" required>
                <InputShell placeholder="e.g. Gotham Depot A" placeholderTextColor={colors.text.muted} value={name} onChangeText={setName} />
              </FormField>

              <FormField label="Address Line 1" required>
                <InputShell placeholder="Street address, P.O. box" placeholderTextColor={colors.text.muted} value={addressLine1} onChangeText={setAddressLine1} />
              </FormField>

              <FormField label="Address Line 2 (Optional)">
                <InputShell placeholder="Apartment, suite, unit, building" placeholderTextColor={colors.text.muted} value={addressLine2} onChangeText={setAddressLine2} />
              </FormField>

              <View style={styles.formRow}>
                <FormField label="City" required style={FieldLayout.grow}>
                  <InputShell placeholder="City" placeholderTextColor={colors.text.muted} value={city} onChangeText={setCity} />
                </FormField>
                <FormField label="State" required style={FieldLayout.growGapLeft}>
                  <InputShell placeholder="State" placeholderTextColor={colors.text.muted} value={state} onChangeText={setState} />
                </FormField>
              </View>

              <View style={styles.formRow}>
                <FormField label="Pincode" required style={FieldLayout.grow}>
                  <InputShell placeholder="Pincode" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={pincode} onChangeText={handlePinChange} />
                </FormField>
                <FormField label="Contact Person" style={FieldLayout.growGapLeft}>
                  <InputShell placeholder="Name" placeholderTextColor={colors.text.muted} value={contactPerson} onChangeText={setContactPerson} />
                </FormField>
              </View>

              <FormField label="Phone Number">
                <InputShell placeholder="Phone" placeholderTextColor={colors.text.muted} keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
              </FormField>
            </ScrollView>

          </KeyboardAvoidingView>
    </AppModal>
  );
}
