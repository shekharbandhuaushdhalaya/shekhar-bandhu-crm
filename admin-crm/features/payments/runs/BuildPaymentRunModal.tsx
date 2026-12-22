import React, { useState } from 'react';
import { View, ScrollView } from 'react-native';
import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from '../../../components/AppText';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { CustomDatePicker } from '../../../components/CustomDatePicker';
import { FormField } from '../../../components/FormField';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { api } from '../../../utils/api';
import type { PaymentRun } from '../../../utils/api/types/finance';
import { formatMoneyAuto } from '../../../utils/format';
import { useAuth } from '../../../utils/auth';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { messageOf } from '../../../utils/errorMessage';
import { createStyles } from './paymentRunStyles';

const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function BuildPaymentRunModal({ visible, onClose, onBuilt }: { visible: boolean; onClose: () => void; onBuilt: (run: PaymentRun) => void }) {
  if (!visible) return null;
  return <BuildPaymentRunBody onClose={onClose} onBuilt={onBuilt} />;
}

function BuildPaymentRunBody({ onClose, onBuilt }: { onClose: () => void; onBuilt: (run: PaymentRun) => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const { showToast } = useToast();
  const canAccessCash = user?.canAccessCash ?? false;

  const [dueOnOrBefore, setDueOnOrBefore] = useState(localDate());
  const [asOfDate, setAsOfDate] = useState(localDate());
  const [mode, setMode] = useState<'regular' | 'cash'>('regular');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const build = async () => {
    if (submitting) return;
    if (!dueOnOrBefore) {
      showToast('Pick the date the run pays up to.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const { run, skippedClaimed } = await api.buildPaymentRun({
        dueOnOrBefore,
        asOfDate: asOfDate || undefined,
        mode,
        notes: notes.trim(),
      });
      const skipped = skippedClaimed > 0 ? ` ${skippedClaimed} already held by another run.` : '';
      showToast(`Built ${run.runNo}: ${run.totals.invoices} invoices, ${formatMoneyAuto(run.totals.amount)}.${skipped}`, 'success');
      onBuilt(run);
      onClose();
    } catch (error) {
      showToast(messageOf(error, 'Unable to build the payment run.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppModal
      visible
      onClose={onClose}
      title="Build payment run"
      subtitle="Every unpaid purchase invoice due on or before the cutoff, grouped by vendor"
      size="md"
      keyboardAvoiding
      bodyPadding="normal"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Build draft', primary: true, onPress: build, loading: submitting, disabled: submitting },
      ]}
    >
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.intro}>
          The run freezes the invoices as they stand now. Paying it later re-reads each one, so a part
          payment made in between is refused rather than paid twice.
        </Text>

        <View style={styles.fieldBlock}>
          <FormField label="Invoices due on or before" required>
            <CustomDatePicker value={dueOnOrBefore} onChange={setDueOnOrBefore} />
          </FormField>
        </View>

        <View style={styles.fieldBlock}>
          <FormField label="Overdue days counted as on">
            <CustomDatePicker value={asOfDate} onChange={setAsOfDate} />
          </FormField>
        </View>

        {canAccessCash ? (
          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Ledger</Text>
            <View style={styles.headerActions}>
              <WorkspaceButton
                label="GST ledger"
                variant={mode === 'regular' ? 'primary' : 'ghost'}
                onPress={() => setMode('regular')}
              />
              <WorkspaceButton
                label="Cash ledger"
                variant={mode === 'cash' ? 'primary' : 'ghost'}
                onPress={() => setMode('cash')}
              />
            </View>
          </View>
        ) : null}

        <View style={styles.fieldBlock}>
          <FormField label="Notes for the approver">
            <TextInput
              placeholder="e.g. October fortnightly vendor run"
              placeholderTextColor={colors.text.muted}
              value={notes}
              onChangeText={setNotes}
            />
          </FormField>
        </View>
      </ScrollView>
    </AppModal>
  );
}
