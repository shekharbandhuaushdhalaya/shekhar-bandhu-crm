import React, { useState } from 'react';
import { View, ScrollView } from 'react-native';
import { usePathname } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { FilterChip } from '../../components/FilterChip';
import { FormField } from '../../components/FormField';
import { api } from '../../utils/api';
import { useToast } from '../../utils/ToastContext';
import { useStyles } from '../../utils/themeContext';
import { createStyles } from '../../features/feedback/feedbackStyles';
import type { FeedbackCategory, FeedbackSeverity } from '../../utils/api/domains/feedback';

const CATEGORIES: { key: FeedbackCategory; label: string }[] = [
  { key: 'bug', label: 'Something is wrong' },
  { key: 'idea', label: 'It could be better' },
  { key: 'question', label: 'I have a question' },
];

const SEVERITIES: { key: FeedbackSeverity; label: string }[] = [
  { key: 'low', label: 'Annoying' },
  { key: 'medium', label: 'Slowing me down' },
  { key: 'high', label: 'Blocking my work' },
];

const MIN_MESSAGE = 10;

export default function FeedbackScreen() {
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const pathname = usePathname();

  const [screen, setScreen] = useState(pathname || '');
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [severity, setSeverity] = useState<FeedbackSeverity>('medium');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const tooShort = message.trim().length < MIN_MESSAGE;

  const send = async () => {
    if (tooShort || sending) return;
    setSending(true);
    try {
      await api.submitFeedback({ screen: screen.trim(), category, severity, message: message.trim() });
      setMessage('');
      showToast('Thank you — your report is with the team.', 'success');
    } catch {
      showToast('Could not send that. Try again in a moment.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen header={<PageHeader title="Send feedback" showTitle subtitle="Tell us what happened. It goes to the people who fix it." />}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <FormField label="What kind of report is this?">
          <View style={styles.chipRow}>
            {CATEGORIES.map((option) => (
              <FilterChip
                key={option.key}
                label={option.label}
                selected={category === option.key}
                onPress={() => setCategory(option.key)}
              />
            ))}
          </View>
        </FormField>

        <FormField label="How much is it costing you?">
          <View style={styles.chipRow}>
            {SEVERITIES.map((option) => (
              <FilterChip
                key={option.key}
                label={option.label}
                selected={severity === option.key}
                onPress={() => setSeverity(option.key)}
              />
            ))}
          </View>
        </FormField>

        <FormField label="Which screen were you on?">
          <TextInput
            value={screen}
            onChangeText={setScreen}
            placeholder="/parties/customers"
            autoCapitalize="none"
            accessibilityLabel="Screen"
          />
        </FormField>

        <FormField label="What happened?">
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="The ledger total is short by one invoice."
            multiline
            numberOfLines={6}
            style={styles.messageInput}
            accessibilityLabel="What happened"
          />
          <Text style={styles.hint}>
            {tooShort ? `At least ${MIN_MESSAGE} characters.` : `${message.trim().length} characters.`}
          </Text>
        </FormField>

        <WorkspaceButton
          label={sending ? 'Sending…' : 'Send report'}
          icon="paper-plane-outline"
          onPress={send}
          disabled={tooShort || sending}
          loading={sending}
          accessibilityLabel="Send report"
        />
      </ScrollView>
    </Screen>
  );
}
