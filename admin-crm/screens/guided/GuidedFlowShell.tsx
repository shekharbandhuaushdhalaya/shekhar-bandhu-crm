import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { Screen } from '../../components/Screen';
import { useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { LightColors, Radius, Semibold, Spacing, Typography } from '../../constants/theme';
import { api, type UiLanguage } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import {
  answeredCount,
  canSubmit,
  createDraft,
  displayValue,
  flowFor,
  nextField,
  setDraftField,
  toRequest,
  type GuidedDraft,
  type GuidedFlowKey,
} from './guidedFlows';
import { PartyPicker } from './PartyPicker';

/**
 * One question at a time, a large field, and a save at the end. The person this is
 * for is standing in a shop with a customer waiting, so the form never shows a step
 * that cannot be answered yet, and the button says what saving will do.
 */
export function GuidedFlowShell({ flowKey, language, onDone, onClose }: {
  flowKey: GuidedFlowKey;
  language: UiLanguage;
  onDone: () => void;
  onClose: () => void;
}) {
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const flow = flowFor(flowKey);
  const [draft, setDraft] = useState<GuidedDraft>(() => createDraft(flowKey));
  const [saving, setSaving] = useState(false);

  const field = useMemo(() => nextField(flowKey, draft), [flowKey, draft]);
  const done = answeredCount(flowKey, draft);
  const total = flow.fields.length;
  const ready = canSubmit(flowKey, draft);

  const save = async () => {
    setSaving(true);
    try {
      const { payload } = toRequest(flowKey, draft);
      await api.createPayment(payload);
      showToast(language === 'hi' ? 'सहेजा गया' : 'Saved', 'success');
      onDone();
    } catch (error) {
      showToast(messageOf(error, language === 'hi' ? 'सहेजा नहीं जा सका' : 'Could not save'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen padding="normal" footer={
      <View style={styles.footerRow}>
        <WorkspaceButton
          label={language === 'hi' ? 'रद्द करें' : 'Cancel'}
          variant="secondary"
          onPress={onClose}
          disabled={saving}
        />
        <WorkspaceButton
          label={language === 'hi' ? flow.saveHi : flow.saveEn}
          onPress={save}
          loading={saving}
          disabled={!ready}
        />
      </View>
    }>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>{language === 'hi' ? flow.hi : flow.en}</Text>
        <Text style={styles.progress}>{`${Math.min(done + (ready ? 0 : 1), total)} / ${total}`}</Text>
        {field ? (
          <FormField label={language === 'hi' ? field.hi : field.en}>
            {field.kind === 'party' ? (
              <PartyPicker
                language={language}
                value={draft[field.key] ?? ''}
                onPick={(id, name) => setDraft(current => setDraftField(setDraftField(current, field.key, id), 'partyName', name))}
              />
            ) : field.kind === 'choice' && field.options ? (
              <View style={styles.choiceRow}>
                {field.options.map(option => (
                  <WorkspaceButton
                    key={option.value}
                    label={language === 'hi' ? option.hi : option.en}
                    variant={draft[field.key] === option.value ? 'primary' : 'secondary'}
                    onPress={() => setDraft(current => setDraftField(current, field.key, option.value))}
                  />
                ))}
              </View>
            ) : (
              <AppTextInput
                value={draft[field.key] ?? ''}
                onChangeText={text => setDraft(current => setDraftField(current, field.key, text))}
                keyboardType={field.kind === 'number' ? 'numeric' : 'default'}
                placeholder={language === 'hi' ? field.hi : field.en}
                autoFocus
              />
            )}
          </FormField>
        ) : (
          <View style={styles.summary}>
            {flow.fields.map(item => (
              <View key={item.key} style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>{language === 'hi' ? item.hi : item.en}</Text>
                <Text style={styles.summaryValue}>{displayValue(item, draft)}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  body: { gap: Spacing.lg, paddingVertical: Spacing.lg },
  title: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  progress: { ...Typography.caption, color: colors.text.secondary },
  choiceRow: { gap: Spacing.sm },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  summary: { gap: Spacing.md, padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  summaryLabel: { ...Typography.body, color: colors.text.secondary },
  summaryValue: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
});
