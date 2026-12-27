import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { AppText as Text } from '../../../components/AppText';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { PageHeader } from '../../../components/PageHeader';
import { FormField } from '../../../components/FormField';
import { FilterChipGroup } from '../../../components/FilterChip';
import { EmptyState } from '../../../components/WorkspacePrimitives';
import { useAuth } from '../../../utils/auth';
import { usePermission } from '../../../utils/permissions';
import { api, createMutationKey } from '../../../utils/api';
import { isRetryableWrite, offlineQueue } from '../../../utils/offlineQueue';
import { useToast } from '../../../utils/ToastContext';
import { useStyles } from '../../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../../constants/theme';
import { messageOf } from '../../../utils/errorMessage';
import { Screen } from '../../../components/Screen';

const TOUCH_TARGET = 56;

const PURPOSES = [
  { id: 'promotion', label: 'Promotion' },
  { id: 'sampling', label: 'Sampling' },
  { id: 'followup', label: 'Follow up' },
  { id: 'collection', label: 'Collection' },
  { id: 'chemist', label: 'Chemist' },
  { id: 'meeting', label: 'Meeting' },
] as const;

const OUTCOMES = [
  { id: 'interested', label: 'Interested' },
  { id: 'follow_up', label: 'Follow up' },
  { id: 'order', label: 'Order' },
  { id: 'prescribing', label: 'Prescribing' },
  { id: 'not_interested', label: 'Not interested' },
  { id: 'no_meeting', label: 'No meeting' },
] as const;

const ORDER_TAKEN_OPTIONS = [
  { id: 'no', label: 'No order' },
  { id: 'yes', label: 'Order taken' },
] as const;

export default function NewMrVisit() {
  const { user } = useAuth();
  const { can } = usePermission();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);

  const [doctorName, setDoctorName] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [city, setCity] = useState('');
  const [purpose, setPurpose] = useState<string>('promotion');
  const [outcome, setOutcome] = useState<string>('interested');
  const [orderTaken, setOrderTaken] = useState(false);
  const [orderAmount, setOrderAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [doctorError, setDoctorError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const mrId = user?.mrId;

  if (!can('mr:visits') || !mrId) {
    return (
      <Screen>
        <PageHeader title="Log visit" showTitle backButton />
        <EmptyState
          icon="lock-closed-outline"
          title="You cannot log visits"
          message={mrId ? 'This role does not include the visit permission.' : 'This account is not linked to an MR record.'}
        />
      </Screen>
    );
  }

  const submit = async () => {
    if (!doctorName.trim()) {
      setDoctorError('Enter the doctor or clinic name.');
      return;
    }
    setDoctorError('');
    setSubmitting(true);
    const payload = {
      doctorName: doctorName.trim(),
      clinicName: clinicName.trim(),
      city: city.trim(),
      purpose,
      outcome,
      orderTaken,
      orderAmount: orderTaken ? Number(orderAmount || 0) : 0,
      notes: notes.trim(),
      date: new Date().toISOString(),
    };
    try {
      await api.createMrVisit(mrId, payload);
      showToast('Visit logged', 'success');
      router.back();
    } catch (e) {
      if (isRetryableWrite(e)) {
        try {
          await offlineQueue.enqueue({
            label: payload.doctorName,
            path: `/medical-reps/${mrId}/visits`,
            method: 'POST',
            body: payload,
            idempotencyKey: createMutationKey(`mr-visit-${mrId}`),
          });
          showToast('No signal — saved on this device and queued to sync.', 'warning');
          router.back();
          return;
        } catch (queueError) {
          showToast(messageOf(queueError, 'Could not save this visit.'), 'error');
          return;
        }
      }
      showToast(messageOf(e, 'Could not log the visit. Your entry is still here — retry when you have signal.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen>
    <KeyboardAvoidingView style={styles.flexFill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <PageHeader title="Log visit" showTitle backButton subtitle="One screen, one decision. Everything else is optional." />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <FormField label="Doctor or clinic" required error={doctorError}>
          <TextInput
            value={doctorName}
            onChangeText={setDoctorName}
            placeholder="Dr. Sharma"
            autoCapitalize="words"
            returnKeyType="next"
          />
        </FormField>

        <FormField label="Clinic" description="Optional. Helps the office match the visit to a doctor record.">
          <TextInput value={clinicName} onChangeText={setClinicName} placeholder="Sharma clinic" autoCapitalize="words" />
        </FormField>

        <FormField label="City">
          <TextInput value={city} onChangeText={setCity} placeholder="Pune" autoCapitalize="words" />
        </FormField>

        <FormField label="Purpose">
          <FilterChipGroup options={PURPOSES} selectedIds={[purpose]} onSelect={setPurpose} tone="solid" accessibilityLabel="Visit purpose" />
        </FormField>

        <FormField label="Outcome">
          <FilterChipGroup options={OUTCOMES} selectedIds={[outcome]} onSelect={setOutcome} tone="solid" accessibilityLabel="Visit outcome" />
        </FormField>

        <FormField label="Order">
          <FilterChipGroup
            options={ORDER_TAKEN_OPTIONS}
            selectedIds={[orderTaken ? 'yes' : 'no']}
            onSelect={next => setOrderTaken(next === 'yes')}
            tone="solid"
            accessibilityLabel="Was an order taken"
          />
        </FormField>

        {orderTaken ? (
          <FormField label="Order value" description="Leave blank if the amount is not known yet.">
            <TextInput
              value={orderAmount}
              onChangeText={setOrderAmount}
              placeholder="0"
              keyboardType="decimal-pad"
              inputMode="decimal"
            />
          </FormField>
        ) : null}

        <FormField label="Notes">
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="What was discussed?"
            multiline
            numberOfLines={4}
            style={styles.notes}
          />
        </FormField>

        <TouchableOpacity
          style={[styles.submit, submitting && styles.submitDisabled]}
          onPress={submit}
          disabled={submitting}
          accessibilityRole="button"
          accessibilityLabel={submitting ? 'Saving visit' : 'Save visit'}
        >
          <Text style={styles.submitLabel}>{submitting ? 'Saving…' : 'Save visit'}</Text>
        </TouchableOpacity>

        <Text style={styles.offlineNote}>
          No signal? The entry stays on this screen. Save again when you are back online.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.xxl, paddingBottom: Spacing.xxxl },
  notes: { minHeight: 112, textAlignVertical: 'top', paddingTop: Spacing.sm },
  submit: {
    minHeight: TOUCH_TARGET,
    borderRadius: Radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.sm,
  },
  submitDisabled: { opacity: 0.6 },
  submitLabel: { ...Typography.body, ...Typography.bodyStrong, color: colors.onPrimary },
  offlineNote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.lg, textAlign: 'center' },
});
