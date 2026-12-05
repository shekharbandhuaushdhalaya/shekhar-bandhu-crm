import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View } from 'react-native';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { AppModal } from '../../../components/AppModal';
import { FormField } from '../../../components/FormField';

interface Props {
  visible: boolean;
  unitName: string; setUnitName: (v: string) => void;
  unitCode: string; setUnitCode: (v: string) => void;
  unitAddress: string; setUnitAddress: (v: string) => void;
  unitCity: string; setUnitCity: (v: string) => void;
  unitState: string; setUnitState: (v: string) => void;
  unitPincode: string; setUnitPincode: (v: string) => void;
  unitContact: string; setUnitContact: (v: string) => void;
  unitPhone: string; setUnitPhone: (v: string) => void;
  unitError: string;
  onClose: () => void;
  onSave: () => void;
}

export default function ManufacturingUnitModal({
  visible,
  unitName, setUnitName, unitCode, setUnitCode, unitAddress, setUnitAddress,
  unitCity, setUnitCity, unitState, setUnitState, unitPincode, setUnitPincode,
  unitContact, setUnitContact, unitPhone, setUnitPhone,
  unitError, onClose, onSave
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Define New Manufacturing Unit"
      size="md"
      scrollable
      footer={[
        { label: 'Cancel', onPress: onClose, variant: 'secondary' },
        { label: 'Save Unit', onPress: onSave, primary: true },
      ]}
    >
      <View style={styles.modalForm}>
        {unitError ? <Text style={styles.modalError}>{unitError}</Text> : null}
        <FormField label="Unit Name" required>
          <TextInput style={styles.input} placeholder="e.g. Varanasi Factory" placeholderTextColor={colors.text.muted} value={unitName} onChangeText={setUnitName} />
        </FormField>
        <FormField label="Unit Code / Abbreviation" required>
          <TextInput style={styles.input} placeholder="e.g. MFG-VARANASI" placeholderTextColor={colors.text.muted} value={unitCode} onChangeText={setUnitCode} />
        </FormField>
        <FormField label="Address Line 1">
          <TextInput style={styles.input} placeholder="e.g. Phase 2 Industrial Area" placeholderTextColor={colors.text.muted} value={unitAddress} onChangeText={setUnitAddress} />
        </FormField>
        <FormField label="City">
          <TextInput style={styles.input} placeholder="e.g. Varanasi" placeholderTextColor={colors.text.muted} value={unitCity} onChangeText={setUnitCity} />
        </FormField>
        <FormField label="State">
          <TextInput style={styles.input} placeholder="e.g. Uttar Pradesh" placeholderTextColor={colors.text.muted} value={unitState} onChangeText={setUnitState} />
        </FormField>
        <FormField label="Pincode">
          <TextInput style={styles.input} placeholder="e.g. 221002" placeholderTextColor={colors.text.muted} value={unitPincode} onChangeText={setUnitPincode} keyboardType="numeric" />
        </FormField>
        <FormField label="Contact Person">
          <TextInput style={styles.input} placeholder="Name" placeholderTextColor={colors.text.muted} value={unitContact} onChangeText={setUnitContact} />
        </FormField>
        <FormField label="Phone Number">
          <TextInput style={styles.input} placeholder="Phone" placeholderTextColor={colors.text.muted} value={unitPhone} onChangeText={setUnitPhone} keyboardType="phone-pad" />
        </FormField>
      </View>
    </AppModal>
  );
}
