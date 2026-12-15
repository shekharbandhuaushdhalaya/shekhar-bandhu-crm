import { ScrollView, View } from 'react-native';
import { AppModal } from '../../components/AppModal';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing } from '../../constants/theme';
import { useStyles, useTheme } from '../../utils/themeContext';
import type { ManufacturingEquipmentInput } from '../../utils/api';
import { createStyles } from './complianceStyles';

export interface EquipmentDraft {
  code: string;
  name: string;
  category: ManufacturingEquipmentInput['category'];
  manufacturingUnitId: string;
  calibrationFrequencyDays: string;
  notes: string;
}

export interface CalibrationDraft {
  certificateNo: string;
  calibratedBy: string;
  nextCalibrationDue: string;
  notes: string;
}

export interface DeviationDraft {
  rootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  effectivenessCheck: string;
  effectivenessEvidenceRef: string;
}

const EQUIPMENT_CATEGORIES: ManufacturingEquipmentInput['category'][] = [
  'tableting', 'mixer', 'drier', 'pulverizer', 'filling', 'packaging', 'qc_instrument',
];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text.primary }]}>{label}</Text>
      {children}
    </View>
  );
}

export function RegisterEquipmentModal({
  open,
  draft,
  onChange,
  onClose,
  onSubmit,
  saving,
}: {
  open: boolean;
  draft: EquipmentDraft;
  onChange: (draft: EquipmentDraft) => void;
  onClose: () => void;
  onSubmit: () => void;
  saving: boolean;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const inputStyle = [styles.input, { borderColor: colors.border, color: colors.text.primary }];

  return (
    <AppModal
      visible={open}
      onClose={onClose}
      title="Register Manufacturing Machine"
      size="md"
      keyboardAvoiding
      bodyPadding="tight"
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: 'Register Machine', primary: true, onPress: onSubmit, loading: saving, disabled: saving },
      ]}
    >
      <Field label="Machine Code / Tag ID *">
        <TextInput
          style={inputStyle}
          placeholder="e.g. EQ-MIX-001 or TAB-PRESS-02"
          placeholderTextColor={colors.text.muted}
          value={draft.code}
          onChangeText={code => onChange({ ...draft, code })}
        />
      </Field>

      <Field label="Machine / Equipment Name *">
        <TextInput
          style={inputStyle}
          placeholder="e.g. High Speed Rotary Tablet Press"
          placeholderTextColor={colors.text.muted}
          value={draft.name}
          onChangeText={name => onChange({ ...draft, name })}
        />
      </Field>

      <Field label="Category">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fixedBox} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}>
          {EQUIPMENT_CATEGORIES.map(cat => (
            <TouchableOpacity
              key={cat}
              style={[styles.chip, draft.category === cat && { backgroundColor: colors.primary }]}
              onPress={() => onChange({ ...draft, category: cat })}
            >
              <Text style={[styles.chipText, draft.category === cat && { color: colors.onPrimary }]}>{cat.toUpperCase()}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </Field>

      <Field label="Calibration Frequency (Days)">
        <TextInput
          style={inputStyle}
          placeholder="180"
          keyboardType="numeric"
          placeholderTextColor={colors.text.muted}
          value={draft.calibrationFrequencyDays}
          onChangeText={calibrationFrequencyDays => onChange({ ...draft, calibrationFrequencyDays })}
        />
      </Field>

      <Field label="Notes / Specifications">
        <TextInput
          style={[styles.input, { height: 60, borderColor: colors.border, color: colors.text.primary }]}
          placeholder="Capacity, model, maintenance rules..."
          multiline
          placeholderTextColor={colors.text.muted}
          value={draft.notes}
          onChangeText={notes => onChange({ ...draft, notes })}
        />
      </Field>
    </AppModal>
  );
}

export function CalibrationModal({
  open,
  draft,
  onChange,
  onClose,
  onSubmit,
  saving,
}: {
  open: boolean;
  draft: CalibrationDraft;
  onChange: (draft: CalibrationDraft) => void;
  onClose: () => void;
  onSubmit: () => void;
  saving: boolean;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const inputStyle = [styles.input, { borderColor: colors.border, color: colors.text.primary }];

  return (
    <AppModal
      visible={open}
      onClose={onClose}
      title="Record Calibration Certificate"
      size="md"
      keyboardAvoiding
      bodyPadding="tight"
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: 'Save Calibration Log', primary: true, onPress: onSubmit, loading: saving, disabled: saving },
      ]}
    >
      <Field label="Certificate Number">
        <TextInput style={inputStyle} value={draft.certificateNo} onChangeText={certificateNo => onChange({ ...draft, certificateNo })} />
      </Field>

      <Field label="Calibrated By (Inspector / Agency)">
        <TextInput
          style={inputStyle}
          placeholder="e.g. NABL Accredited QC Lab / Inspector Name"
          placeholderTextColor={colors.text.muted}
          value={draft.calibratedBy}
          onChangeText={calibratedBy => onChange({ ...draft, calibratedBy })}
        />
      </Field>

      <Field label="Next Calibration Due Date (YYYY-MM-DD)">
        <TextInput style={inputStyle} value={draft.nextCalibrationDue} onChangeText={nextCalibrationDue => onChange({ ...draft, nextCalibrationDue })} />
      </Field>

      <Field label="Notes">
        <TextInput
          style={inputStyle}
          placeholder="Calibration observations..."
          placeholderTextColor={colors.text.muted}
          value={draft.notes}
          onChangeText={notes => onChange({ ...draft, notes })}
        />
      </Field>
    </AppModal>
  );
}

export function DeviationActionModal({
  mode,
  draft,
  onChange,
  onClose,
  onSubmit,
  saving,
}: {
  mode: 'resolve' | 'close';
  draft: DeviationDraft;
  onChange: (draft: DeviationDraft) => void;
  onClose: () => void;
  onSubmit: () => void;
  saving: boolean;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const multilineStyle = [styles.input, { borderColor: colors.border, color: colors.text.primary, minHeight: 72 }];
  const inputStyle = [styles.input, { borderColor: colors.border, color: colors.text.primary }];

  return (
    <AppModal
      visible
      onClose={onClose}
      title={mode === 'close' ? 'Verify CAPA Effectiveness' : 'Resolve Deviation CAPA'}
      size="md"
      keyboardAvoiding
      bodyPadding="tight"
      footer={[
        { label: 'Cancel', onPress: onClose },
        {
          label: mode === 'close' ? 'Verify effectiveness & close' : 'Resolve CAPA',
          primary: true,
          onPress: onSubmit,
          loading: saving,
          disabled: saving,
        },
      ]}
    >
      {mode === 'resolve' ? (
        <>
          <Field label="Root Cause *">
            <TextInput style={multilineStyle} multiline value={draft.rootCause} onChangeText={rootCause => onChange({ ...draft, rootCause })} placeholder="Document the investigated root cause" placeholderTextColor={colors.text.muted} />
          </Field>
          <Field label="Corrective Action *">
            <TextInput style={multilineStyle} multiline value={draft.correctiveAction} onChangeText={correctiveAction => onChange({ ...draft, correctiveAction })} placeholder="Describe action taken to correct this event" placeholderTextColor={colors.text.muted} />
          </Field>
          <Field label="Preventive Action *">
            <TextInput style={multilineStyle} multiline value={draft.preventiveAction} onChangeText={preventiveAction => onChange({ ...draft, preventiveAction })} placeholder="Describe action to prevent recurrence" placeholderTextColor={colors.text.muted} />
          </Field>
          <Text style={styles.secondaryCaption}>Resolution requires a reviewer different from the original deviation reporter. Closure remains a separate QA verification step.</Text>
        </>
      ) : (
        <>
          <Field label="Effectiveness Check Outcome *">
            <TextInput style={multilineStyle} multiline value={draft.effectivenessCheck} onChangeText={effectivenessCheck => onChange({ ...draft, effectivenessCheck })} placeholder="Record the actual effectiveness observation" placeholderTextColor={colors.text.muted} />
          </Field>
          <Field label="Supporting Evidence Reference *">
            <TextInput style={inputStyle} value={draft.effectivenessEvidenceRef} onChangeText={effectivenessEvidenceRef => onChange({ ...draft, effectivenessEvidenceRef })} placeholder="Document ID, attachment reference or controlled record ID" placeholderTextColor={colors.text.muted} />
          </Field>
          <Text style={styles.secondaryCaption}>The reporter and CAPA resolution signatory cannot verify closure. Enter a real evidence reference; no evidence is generated automatically.</Text>
        </>
      )}
    </AppModal>
  );
}
