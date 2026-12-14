import React from 'react';
import { View, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { FormField } from '../../../../components/FormField';
import { InputShell } from '../../../../components/InputShell';
import { Spacing, Typography } from '../../../../constants/theme';
import { FieldLayout } from '../../../../constants/layout';
import { useStyles, useTheme } from '../../../../utils/themeContext';
import { createStyles } from '../saleStyles';

const TERM_OPTIONS = [
  { val: '', label: 'Custom / Select...' },
  { val: '0', label: 'Due on Receipt' },
  { val: '15', label: '15 Days' },
  { val: '30', label: '30 Days' },
  { val: '45', label: '45 Days' },
  { val: '60', label: '60 Days' },
  { val: '90', label: '90 Days' },
];

type InvoiceTermsOverrideProps = {
  enabled: boolean;
  onToggleEnabled: (next: boolean) => void;
  paymentTermsDays: string;
  onChangeTerms: (days: string) => void;
  dueDate: string;
  dropdownOpen: boolean;
  onToggleDropdown: (next: boolean) => void;
};

/** Optional per-invoice payment terms, overriding the customer default. */
export function InvoiceTermsOverride({
  enabled, onToggleEnabled, paymentTermsDays, onChangeTerms, dueDate, dropdownOpen, onToggleDropdown,
}: InvoiceTermsOverrideProps) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const selectedLabel = paymentTermsDays
    ? (paymentTermsDays === '0' ? 'Due on Receipt' : `${paymentTermsDays} Days`)
    : 'Select Terms...';

  return (
    <>
      <TouchableOpacity style={styles.overrideTermsRow} onPress={() => onToggleEnabled(!enabled)} accessibilityRole="checkbox" accessibilityState={{ checked: enabled }}>
        <Ionicons name={enabled ? 'checkbox' : 'square-outline'} size={18} color={enabled ? colors.primary : colors.text.muted} />
        <Text style={styles.overrideTermsLabel}>Override default customer payment terms</Text>
      </TouchableOpacity>

      {enabled && (
        <View style={styles.overrideTermsFields}>
          <FormField label="Payment Terms" layer={1015} style={FieldLayout.grow}>
            <InputShell icon="time-outline">
              {Platform.OS === 'web' ? React.createElement('select', {
                value: paymentTermsDays,
                onChange: (e: { target: { value: string } }) => onChangeTerms(e.target.value),
                style: { ...Typography.body, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary },
              }, TERM_OPTIONS.map(t => React.createElement('option', { value: t.val, key: t.val || 'none' }, t.label))) : (
                <>
                  <TouchableOpacity style={styles.dropdownTrigger} onPress={() => onToggleDropdown(!dropdownOpen)}>
                    <Text style={[styles.hintText, paymentTermsDays && styles.hintTextFilled]}>{selectedLabel}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onToggleDropdown(!dropdownOpen)}>
                    <Ionicons name={dropdownOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text.muted} />
                  </TouchableOpacity>
                </>
              )}
            </InputShell>

            {dropdownOpen && Platform.OS !== 'web' && (
              <View style={[styles.customSelectPanel, { top: 75 }]}>
                <ScrollView nestedScrollEnabled style={styles.dropdownScrollShort} keyboardShouldPersistTaps="handled">
                  {TERM_OPTIONS.map(t => (
                    <TouchableOpacity key={t.val} style={styles.customSelectItem} onPress={() => { onChangeTerms(t.val); onToggleDropdown(false); }}>
                      <Text style={styles.customSelectItemText}>{t.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </FormField>

          <FormField label="Calculated Due Date" style={FieldLayout.grow}>
            <InputShell icon="calendar" readOnly value={dueDate} editable={false} placeholder="Select terms..." />
          </FormField>
        </View>
      )}
    </>
  );
}
