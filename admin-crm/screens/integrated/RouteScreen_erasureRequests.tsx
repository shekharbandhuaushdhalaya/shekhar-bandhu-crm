import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { InlineAlert } from '../../components/InlineAlert';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { api } from '../../utils/api';
import type { ErasureRequestRow } from '../../utils/api/domains/privacy';
import { messageOf } from '../../utils/errorMessage';
import { useToast } from '../../utils/ToastContext';
import { usePermission } from '../../utils/permissions';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { formatDate } from '../../utils/format';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { useStyles } from '../../utils/themeContext';
import { actionsFor, dueLabel, isOverdue, partyLine, summarise } from '../../features/privacy/erasureQueue';

const STATUS_TONE = { pending: 'warning', approved: 'info', executed: 'success', rejected: 'neutral' } as const;

/**
 * The approval queue for requests to erase a person.
 *
 * The screen exists because a statutory request arrives as a phone call: without a queue it becomes
 * a database id somebody has to be told about, and the deadline is nobody's. Three things it must
 * never hide: who asked, how long is left, and that the erasure clears the identity while keeping
 * the request.
 */
export default function ErasureRequestsScreen() {
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const { can } = usePermission();
  const [busy, setBusy] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ row: ErasureRequestRow; approve: boolean } | null>(null);
  const [executing, setExecuting] = useState<ErasureRequestRow | null>(null);

  const { data, error, reload } = useRetainedQuery(
    'erasure-requests',
    useCallback(async () => api.getErasureRequests(), []),
    'Unable to load the erasure requests.',
  );

  const rows = data ?? [];
  const summary = summarise(rows);
  const manage = can('privacy:manage');

  const decide = async () => {
    if (!deciding) return;
    const { row, approve } = deciding;
    setBusy(row._id);
    try {
      await api.decideErasureRequest(row._id, approve);
      await reload();
      showToast(approve ? 'Approved. The erasure can now be carried out.' : 'Rejected. Nothing was erased.', 'success');
    } catch (err) {
      showToast(messageOf(err, 'Unable to record the decision'), 'error');
    } finally {
      setBusy(null);
      setDeciding(null);
    }
  };

  const execute = async () => {
    if (!executing) return;
    setBusy(executing._id);
    try {
      await api.executeErasureRequest(executing._id);
      await reload();
      showToast('Record erased. The request is kept as the evidence that it was asked for.', 'success');
    } catch (err) {
      showToast(messageOf(err, 'Unable to carry out the erasure'), 'error');
    } finally {
      setBusy(null);
      setExecuting(null);
    }
  };

  return (
    <Screen
      header={
        <PageHeader
          title="Erasure requests"
          showTitle
          subtitle="People asking to be forgotten. A second person agrees, then the record is erased and the request stays."
        />
      }
    >
      <ScrollView contentContainerStyle={styles.body}>
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        {summary.overdue > 0 ? (
          <InlineAlert
            tone="warning"
            message={`${summary.overdue} request${summary.overdue === 1 ? ' is' : 's are'} past the thirty-day promise. They are the first thing to answer today.`}
          />
        ) : null}

        <Text style={styles.captionSecondary}>
          {summary.pending} waiting · {summary.approved} approved · {summary.executed} carried out · {summary.rejected} rejected
        </Text>

        {rows.length === 0 && !error ? (
          <Text style={styles.empty}>No one has asked to be erased.</Text>
        ) : null}

        {rows.map(row => {
          const overdue = isOverdue(row);
          const actions = actionsFor(row.status);
          return (
            <View key={row._id} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={[styles.bodyStrong, styles.shrink]}>{partyLine(row)}</Text>
                <StatusPill label={row.status === 'executed' ? 'Carried out' : row.status} tone={STATUS_TONE[row.status]} />
              </View>
              <Text style={[styles.captionSecondary, overdue ? styles.dangerText : null]}>{dueLabel(row)}</Text>
              <Text style={styles.captionMuted}>
                Asked {formatDate(row.requestedAt)} via {row.requestedVia}
                {row.requestedByName ? ` by ${row.requestedByName}` : ''}
              </Text>
              {row.reason ? <Text style={styles.captionSecondary}>“{row.reason}”</Text> : null}
              {row.status === 'executed' ? (
                <Text style={styles.captionMuted}>Erased {row.executedAt ? formatDate(row.executedAt) : ''}. The request itself is kept.</Text>
              ) : null}

              {manage && actions.length > 0 ? (
                <View style={styles.actions}>
                  {actions.includes('approve') ? (
                    <WorkspaceButton size="sm" variant="tint" label="Approve" onPress={() => setDeciding({ row, approve: true })} disabled={Boolean(busy)} testID={`erasure-approve-${row._id}`} />
                  ) : null}
                  {actions.includes('reject') ? (
                    <WorkspaceButton size="sm" variant="ghost" label="Reject" onPress={() => setDeciding({ row, approve: false })} disabled={Boolean(busy)} testID={`erasure-reject-${row._id}`} />
                  ) : null}
                  {actions.includes('execute') ? (
                    <WorkspaceButton size="sm" variant="danger" label="Erase now" onPress={() => setExecuting(row)} disabled={Boolean(busy)} testID={`erasure-execute-${row._id}`} />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>

      <ConfirmDialog
        visible={deciding !== null}
        destructive={deciding?.approve === false}
        title={deciding?.approve ? 'Approve this erasure?' : 'Reject this request?'}
        description={
          deciding?.approve
            ? 'Approving lets the erasure be carried out. The name, phone, email and address go; balances and invoice history stay, because the tax record has to.'
            : 'Rejecting closes the request and erases nothing. Write down why on the phone log, since the trail only records that it was rejected.'
        }
        confirmLabel={deciding?.approve ? 'Approve' : 'Reject'}
        loading={busy !== null}
        onCancel={() => setDeciding(null)}
        onConfirm={decide}
      />

      <ConfirmDialog
        visible={executing !== null}
        destructive
        title="Erase this record now?"
        description={
          `${executing ? partyLine(executing) : 'This record'} will lose its name, phone, email and address. ` +
          'Balances, invoices and payments stay. This request stays too, with who asked and who approved it — it is the evidence that the erasure was asked for.'
        }
        confirmLabel="Erase"
        loading={busy !== null}
        onCancel={() => setExecuting(null)}
        onConfirm={execute}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  body: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl },
  empty: { ...Typography.body, color: colors.text.muted, paddingVertical: Spacing.xxl, textAlign: 'center' },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  cardHead: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: Spacing.sm, flexWrap: 'wrap',
  },
  shrink: { flexShrink: 1 },
  actions: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', paddingTop: Spacing.xs },
});
