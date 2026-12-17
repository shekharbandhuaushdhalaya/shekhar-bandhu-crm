import { useState } from 'react';
import { View } from 'react-native';
import { AppModal } from '../../components/AppModal';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { FormField } from '../../components/FormField';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { api } from '../../utils/api';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createStyles } from './salesCrmModalStyles';

export type ComplaintType = 'complaint' | 'return' | 'exchange';
export type ComplaintPriority = 'low' | 'medium' | 'high';

const TYPES: ComplaintType[] = ['complaint', 'return', 'exchange'];
const PRIORITIES: ComplaintPriority[] = ['low', 'medium', 'high'];

export function ComplaintModal({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [type, setType] = useState<ComplaintType>('complaint');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [productName, setProductName] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<ComplaintPriority>('medium');
  const [error, setError] = useState('');

  const priorityColors: Record<ComplaintPriority, string> = {
    low: colors.success,
    medium: colors.warning,
    high: colors.danger,
  };

  const close = () => {
    setCustomerName(''); setCustomerPhone(''); setType('complaint');
    setInvoiceNo(''); setProductName(''); setDescription('');
    setPriority('medium'); setError('');
    onClose();
  };

  const save = async () => {
    if (!customerName.trim() || !description.trim()) {
      setError('Customer name and description are required.');
      return;
    }
    try {
      await api.createComplaint({
        customerName, customerPhone, type, invoiceNo, productName, description, priority,
      });
      onSaved();
      close();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={close}
      title="Log Complaint / Return"
      size="md"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: close },
        { label: 'Save', variant: 'primary', onPress: save },
      ]}
    >
      {error ? <Text style={styles.modalError}>{error}</Text> : null}
      <View style={styles.modalForm}>
        <Text style={styles.inputLabel}>Type *</Text>
        <View style={styles.formRow}>
          {TYPES.map(t => (
            <TouchableOpacity
              key={t}
              style={[styles.filterChip, type === t && { backgroundColor: colors.primary, borderColor: colors.primary }]}
              onPress={() => setType(t)}
            >
              <Text style={[styles.filterChipText, type === t && { color: colors.onPrimary }]}>{t}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <FormField label="Customer name" required>
          <TextInput value={customerName} onChangeText={setCustomerName} placeholder="Customer name" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Phone">
          <TextInput value={customerPhone} onChangeText={setCustomerPhone} placeholder="Phone number" placeholderTextColor={colors.text.muted} keyboardType="phone-pad" />
        </FormField>
        <FormField label="Invoice no.">
          <TextInput value={invoiceNo} onChangeText={setInvoiceNo} placeholder="e.g. INV-001" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Product">
          <TextInput value={productName} onChangeText={setProductName} placeholder="Product name" placeholderTextColor={colors.text.muted} />
        </FormField>
        <Text style={styles.inputLabel}>Priority</Text>
        <View style={styles.formRow}>
          {PRIORITIES.map(p => (
            <TouchableOpacity
              key={p}
              style={[styles.filterChip, priority === p && { backgroundColor: priorityColors[p], borderColor: priorityColors[p] }]}
              onPress={() => setPriority(p)}
            >
              <Text style={[styles.filterChipText, priority === p && { color: colors.onPrimary }]}>{p}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <FormField label="Description" required>
          <TextInput style={styles.textareaTall} value={description} onChangeText={setDescription} placeholder="Describe the issue..." placeholderTextColor={colors.text.muted} multiline />
        </FormField>
      </View>
    </AppModal>
  );
}
