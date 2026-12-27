import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { usePermission } from '../../utils/permissions';
import { api } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { formatDateTime } from '../../utils/format';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import type { AutomationRule } from '../../utils/api/domains/automation';

function describeRun(rule: AutomationRule): string {
  if (!rule.lastRunAt) return 'Has not run yet.';
  const when = formatDateTime(rule.lastRunAt);
  const summary = rule.lastRunSummary;
  if (!summary) return `Last ran ${when}.`;
  return `Last ran ${when}: raised ${summary.raised} of ${summary.examined} lots checked, ${summary.skippedOpen} already waiting on a decision.`;
}

export default function AutomationScreen() {
  const { can } = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const canManage = can('decision:manage');

  const [rules, setRules] = useState<AutomationRule[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [configDraft, setConfigDraft] = useState<Record<string, Record<string, string>>>({});
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.getAutomationRules()
      .then(next => {
        if (!active) return;
        setRules(next);
        setConfigDraft(Object.fromEntries(next.map(rule => [
          rule.type,
          Object.fromEntries((rule.configFields || []).map(field => [field.key, String(rule.config?.[field.key] ?? '')])),
        ])));
        setError('');
      })
      .catch(loadError => {
        if (active) setError(messageOf(loadError, 'Automation rules could not be loaded.'));
      });
    return () => { active = false; };
  }, [reloadKey]);

  const setConfigValue = (type: string, key: string, value: string) => {
    setConfigDraft(current => ({ ...current, [type]: { ...current[type], [key]: value } }));
  };

  const saveRule = async (rule: AutomationRule, patch: { enabled?: boolean; config?: Record<string, number> }) => {
    if (busy) return;
    setBusy(rule.type);
    setNotice('');
    try {
      await api.updateAutomationRule(rule.type, patch);
      setReloadKey(key => key + 1);
    } catch (saveError) {
      setError(messageOf(saveError, 'The rule could not be saved.'));
    } finally {
      setBusy('');
    }
  };

  const runNow = async (rule: AutomationRule) => {
    if (busy) return;
    setBusy(rule.type);
    setError('');
    try {
      const result = await api.runAutomationRule(rule.type);
      setNotice(`${rule.label}: raised ${result.raised} of ${result.examined} lots checked.`);
      setReloadKey(key => key + 1);
    } catch (runError) {
      setError(messageOf(runError, 'The rule could not be run.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <Screen
      header={<PageHeader title="Automation" showTitle subtitle="Rules that raise approval requests on their own. Each one asks under a policy, so the request lands with the role that policy names." />}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {rules === null && !error ? <Text style={styles.muted}>Loading rules…</Text> : null}
        {(rules || []).map(rule => (
          <View key={rule.type} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>{rule.label}</Text>
              <Switch
                value={rule.enabled}
                disabled={!canManage || Boolean(busy)}
                onValueChange={enabled => saveRule(rule, { enabled })}
                accessibilityLabel={`Turn ${rule.label} ${rule.enabled ? 'off' : 'on'}`}
              />
            </View>
            <Text style={styles.cardBody}>{rule.description}</Text>
            <Text style={styles.muted}>{rule.whenItRuns}</Text>
            <Text style={styles.muted}>Raises {rule.raises}</Text>
            {rule.prerequisites?.length ? (
              <View style={styles.prerequisites}>
                <Text style={styles.prerequisiteHeading}>
                  {rule.enabled ? 'What this rule relies on' : 'Before you switch this on'}
                </Text>
                {rule.prerequisites.map(prerequisite => (
                  <View key={prerequisite.need} style={styles.prerequisite}>
                    <Text style={styles.prerequisiteNeed}>{prerequisite.need}</Text>
                    <Text style={styles.prerequisiteBecause}>{prerequisite.because}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {(rule.configFields || []).map(field => (
              <FormField key={field.key} label={field.label} tight>
                <AppTextInput
                  value={configDraft[rule.type]?.[field.key] ?? ''}
                  onChangeText={value => setConfigValue(rule.type, field.key, value)}
                  keyboardType="numeric"
                  editable={canManage && !busy}
                  accessibilityLabel={`${rule.label} ${field.label}`}
                />
              </FormField>
            ))}
            {canManage && (rule.configFields || []).length ? (
              <View style={styles.cardActions}>
                <WorkspaceButton
                  label="Save settings"
                  variant="secondary"
                  disabled={Boolean(busy)}
                  onPress={() => saveRule(rule, {
                    config: Object.fromEntries((rule.configFields || []).map(field => [
                      field.key,
                      Number(configDraft[rule.type]?.[field.key] ?? 0),
                    ])),
                  })}
                />
              </View>
            ) : null}
            <Text style={styles.muted}>{describeRun(rule)}</Text>
            {canManage ? (
              <View style={styles.cardActions}>
                <WorkspaceButton
                  label={busy === rule.type ? 'Working…' : 'Run now'}
                  variant="primary"
                  disabled={Boolean(busy)}
                  onPress={() => runNow(rule)}
                />
              </View>
            ) : null}
          </View>
        ))}
        {rules !== null && !rules.length && !error ? (
          <View style={styles.empty}>
            <Ionicons name="flash-outline" size={28} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No rules available</Text>
            <Text style={styles.emptyText}>Rules appear here as they are released.</Text>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md },
  card: { padding: Spacing.lg, borderRadius: Radius.md, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, gap: Spacing.xs },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardBody: { ...Typography.body, color: colors.text.secondary },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  empty: { alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xl },
  emptyTitle: { ...Typography.body, color: colors.text.primary },
  emptyText: { ...Typography.body, color: colors.text.muted, textAlign: 'center' },
  notice: { ...Typography.body, color: colors.text.secondary },
  error: { ...Typography.body, color: colors.danger },
  muted: { ...Typography.body, color: colors.text.muted },
  prerequisites: { gap: Spacing.xs, marginTop: Spacing.xs },
  prerequisiteHeading: { ...Typography.body, color: colors.text.secondary, ...Typography.bodyStrong },
  prerequisite: { gap: 2 },
  prerequisiteNeed: { ...Typography.body, color: colors.text.primary },
  prerequisiteBecause: { ...Typography.body, color: colors.text.muted },
});
