import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { api, type ConsentChannel, type ConsentRecord } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { useToast } from '../../utils/ToastContext';
import { usePermission } from '../../utils/permissions';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { useStyles } from '../../utils/themeContext';
import { CONSENT_CHANNELS, MARKETING_CONSENT_WORDING, consentStanding, withdrawalCopy } from '../../constants/consents';

/**
 * Consent is captured where the doctor says it: in front of the representative, on the
 * doctor's own record. The wording is shown, not hidden behind a checkbox, so the person
 * being asked can read what they are agreeing to.
 */
export default function DoctorConsentPanel({ doctorId }: { doctorId: string }) {
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const { can } = usePermission();
  const [busy, setBusy] = useState<ConsentChannel | null>(null);
  // A withdrawal is asked for, not done on the first tap: the confirmation is where the screen
  // can say what stops and what is kept, at the moment the person is deciding.
  const [withdrawing, setWithdrawing] = useState<ConsentChannel | null>(null);

  const { data, error, reload } = useRetainedQuery(
    `consents-Doctor-${doctorId}`,
    useCallback(async () => api.getConsents('Doctor', doctorId), [doctorId]),
    'Unable to load what this doctor has agreed to.',
  );

  const records: ConsentRecord[] = data ?? [];
  const record = (channel: ConsentChannel) => records.find(row => row.channel === channel) ?? null;

  const save = async (channel: ConsentChannel, marketingStatus: 'granted' | 'withdrawn') => {
    if (busy) return;
    setBusy(channel);
    try {
      await api.setConsent('Doctor', doctorId, channel, {
        marketingStatus,
        wordingVersion: marketingStatus === 'granted' ? MARKETING_CONSENT_WORDING.version : undefined,
        source: 'verbal',
      });
      await reload();
      showToast(
        marketingStatus === 'granted'
          ? 'Agreement recorded'
          : 'Withdrawal recorded. The agreement itself is kept as evidence of what was allowed.',
        'success',
      );
    } catch (err) {
      showToast(messageOf(err, 'Unable to record the consent decision'), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>What this doctor has agreed to</Text>
      <Text style={styles.wording}>“{MARKETING_CONSENT_WORDING.text}”</Text>
      <Text style={styles.version}>Wording {MARKETING_CONSENT_WORDING.version}</Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {CONSENT_CHANNELS.map(({ key, label }) => {
        const standing = consentStanding(record(key));
        return (
          <View key={key} style={styles.row}>
            <View style={styles.rowHead}>
              <Text style={styles.channel}>{label}</Text>
              <StatusPill label={standing.label} tone={standing.tone} />
            </View>
            {can('consent:manage') ? (
              <View style={styles.actions}>
                <WorkspaceButton
                  size="sm"
                  variant="tint"
                  label="Record agreement"
                  onPress={() => save(key, 'granted')}
                  loading={busy === key}
                  disabled={Boolean(busy)}
                  testID={`consent-grant-${key}`}
                />
                <WorkspaceButton
                  size="sm"
                  variant="ghost"
                  label="Withdraw"
                  onPress={() => setWithdrawing(key)}
                  disabled={Boolean(busy)}
                  testID={`consent-withdraw-${key}`}
                />
              </View>
            ) : null}
          </View>
        );
      })}

      <ConfirmDialog
        visible={withdrawing !== null}
        destructive
        iconName="close-circle-outline"
        {...withdrawalCopy(CONSENT_CHANNELS.find(channel => channel.key === withdrawing)?.label ?? 'Marketing')}
        loading={busy !== null && busy === withdrawing}
        onCancel={() => setWithdrawing(null)}
        onConfirm={async () => {
          if (!withdrawing) return;
          await save(withdrawing, 'withdrawn');
          setWithdrawing(null);
        }}
      />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  title: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  wording: { ...Typography.caption, color: colors.text.secondary, fontStyle: 'italic' },
  version: { ...Typography.caption, color: colors.text.muted },
  error: { ...Typography.caption, color: colors.danger },
  row: { gap: Spacing.xs, paddingTop: Spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  channel: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  actions: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
});
