import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { FormField } from '../../../../components/FormField';
import { InputShell } from '../../../../components/InputShell';
import { SearchableSelect } from '../../../../components/SearchableSelect';
import { FieldLayout } from '../../../../constants/layout';
import { useStyles, useTheme } from '../../../../utils/themeContext';
import { createStyles } from '../saleStyles';

const TERM_OPTIONS = [
  { val: '', label: 'Custom / select...' },
  { val: '0', label: 'Due on receipt' },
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

  return (
    <>
      <TouchableOpacity style={styles.overrideTermsRow} onPress={() => onToggleEnabled(!enabled)} accessibilityRole="checkbox" accessibilityState={{ checked: enabled }}>
        <Ionicons name={enabled ? 'checkbox' : 'square-outline'} size={18} color={enabled ? colors.primary : colors.text.muted} />
        <Text style={styles.overrideTermsLabel}>Override default customer payment terms</Text>
      </TouchableOpacity>

      {enabled && (
        <View style={styles.overrideTermsFields}>
          <FormField label="Payment terms" layer={1015} style={FieldLayout.grow}>
            <SearchableSelect
              icon="time-outline"
              value={paymentTermsDays}
              onSelect={option => onChangeTerms(option.value)}
              open={dropdownOpen}
              onToggleOpen={next => onToggleDropdown(next)}
              placeholder="Select terms..."
              accessibilityLabel="Payment terms"
              options={TERM_OPTIONS.map(t => ({ value: t.val, label: t.label }))}
            />
          </FormField>

          <FormField label="Calculated due date" style={FieldLayout.grow}>
            <InputShell icon="calendar" readOnly value={dueDate} editable={false} placeholder="Select terms..." />
          </FormField>
        </View>
      )}
    </>
  );
}
