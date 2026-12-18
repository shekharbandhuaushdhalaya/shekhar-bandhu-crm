import { useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from '../../components/AppModal';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { FormField } from '../../components/FormField';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { Spacing } from '../../constants/theme';
import { api, Product, SampleItem } from '../../utils/api';
import { unwrapList } from '../../utils/api/core';
import {  } from '../../utils/format';
import { rowKey } from '../../utils/listKey';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createStyles } from './salesCrmModalStyles';

const today = () => new Date().toISOString().split('T')[0];

export function SampleModal({
  visible,
  givenByDefault,
  onClose,
  onSaved,
}: {
  visible: boolean;
  givenByDefault: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const [givenTo, setGivenTo] = useState('');
  const [designation, setDesignation] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [purpose, setPurpose] = useState('');
  const [givenBy, setGivenBy] = useState(givenByDefault);
  const [date, setDate] = useState(today());
  const [followUp, setFollowUp] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<SampleItem[]>([{ productName: '', qty: 1, mrp: 0 }]);
  const [error, setError] = useState('');
  const [productResults, setProductResults] = useState<Product[]>([]);
  const [productDropdownIdx, setProductDropdownIdx] = useState<number | null>(null);

  const close = () => {
    setGivenTo(''); setDesignation(''); setPhone(''); setLocation(''); setPurpose('');
    setGivenBy(givenByDefault); setDate(today()); setFollowUp(''); setNotes('');
    setItems([{ productName: '', qty: 1, mrp: 0 }]); setError('');
    setProductResults([]); setProductDropdownIdx(null);
    onClose();
  };

  const save = async () => {
    if (!givenTo.trim()) { setError('Recipient name is required.'); return; }
    if (items.some(i => !i.productName.trim())) { setError('All items must have a product name.'); return; }
    try {
      await api.createSample({
        givenTo, designation, phone, location, purpose, givenBy, date,
        followUpDate: followUp || undefined, notes, items,
      });
      onSaved();
      close();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const patchItem = (index: number, patch: Partial<SampleItem>) => {
    setItems(prev => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  return (
    <AppModal
      visible={visible}
      onClose={close}
      title="Log sample distribution"
      size="md"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: close },
        { label: 'Save sample', variant: 'primary', onPress: save },
      ]}
    >
      {error ? <Text style={styles.modalError}>{error}</Text> : null}
      <View style={styles.modalForm}>
        <FormField label="Given to" required>
          <TextInput value={givenTo} onChangeText={setGivenTo} placeholder="Doctor/Distributor name" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Designation">
          <TextInput value={designation} onChangeText={setDesignation} placeholder="e.g. Doctor, Distributor" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Phone">
          <TextInput value={phone} onChangeText={setPhone} placeholder="Contact number" placeholderTextColor={colors.text.muted} keyboardType="phone-pad" />
        </FormField>
        <FormField label="Location">
          <TextInput value={location} onChangeText={setLocation} placeholder="City / area" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Purpose">
          <TextInput value={purpose} onChangeText={setPurpose} placeholder="e.g. Demo, Trial, New Launch" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Given by">
          <TextInput value={givenBy} onChangeText={setGivenBy} placeholder="Your name" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Date">
          <TextInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Follow-up date (optional)">
          <TextInput value={followUp} onChangeText={setFollowUp} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} />
        </FormField>
        <FormField label="Notes">
          <TextInput style={styles.textareaShort} value={notes} onChangeText={setNotes} placeholder="Additional notes..." placeholderTextColor={colors.text.muted} multiline />
        </FormField>
        <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>Products Given:</Text>
        {items.map((item, idx) => (
          <View key={rowKey(item, idx)} style={styles.itemField}>
            <View style={styles.itemRow}>
              <View style={styles.fillWide}>
                <TextInput
                  style={[styles.input, { marginBottom: 0 }]}
                  value={item.productName}
                  onChangeText={value => {
                    patchItem(idx, { productName: value, productId: undefined, mrp: 0, size: undefined });
                    if (value.length >= 2) {
                      api.getProducts(value)
                        .then(res => { setProductResults(unwrapList(res)); setProductDropdownIdx(idx); })
                        .catch(() => {});
                    } else {
                      setProductResults([]);
                      setProductDropdownIdx(null);
                    }
                  }}
                  placeholder="Search product..."
                  accessibilityLabel="Search products"
                  placeholderTextColor={colors.text.muted}
                />
                {productDropdownIdx === idx && productResults.length > 0 && (
                  <View style={styles.productDropdown}>
                    {productResults.slice(0, 8).map(p => (
                      <TouchableOpacity
                        key={p._id}
                        style={styles.productOption}
                        onPress={() => {
                          patchItem(idx, { productName: p.name, productId: p._id, mrp: p.price, size: p.size });
                          setProductResults([]);
                          setProductDropdownIdx(null);
                        }}
                      >
                        <Text style={styles.primaryText}>{p.name}</Text>
                        <Text style={styles.mutedEyebrow}>MRP: <Money value={p.price} compact /> | {p.size || 'N/A'}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
              <TextInput
                style={[styles.input, { flex: 0.6, marginBottom: 0 }]}
                value={String(item.qty)}
                onChangeText={value => patchItem(idx, { qty: parseInt(value, 10) || 1 })}
                placeholder="Qty"
                keyboardType="numeric"
                placeholderTextColor={colors.text.muted}
              />
              <TextInput
                style={[styles.input, { flex: 0.8, marginBottom: 0 }]}
                value={String(item.mrp)}
                onChangeText={value => patchItem(idx, { mrp: parseFloat(value) || 0 })}
                placeholder="MRP"
                keyboardType="numeric"
                placeholderTextColor={colors.text.muted}
              />
              {items.length > 1 && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Remove product"
                  onPress={() => {
                    setItems(prev => prev.filter((_, i) => i !== idx));
                    setProductDropdownIdx(null);
                  }}
                >
                  <Ionicons name="remove-circle" size={20} color={colors.danger} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}
        <WorkspaceButton
          label="Add product"
          icon="add-circle-outline"
          onPress={() => setItems(prev => [...prev, { productName: '', qty: 1, mrp: 0 }])}
          variant="secondary"
          style={styles.addProductButton}
        />
      </View>
    </AppModal>
  );
}
