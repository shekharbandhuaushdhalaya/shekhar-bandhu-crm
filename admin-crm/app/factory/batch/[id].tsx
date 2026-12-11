import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState, StatusPill, WorkspaceError, WorkspaceLoading } from '../../../components/WorkspacePrimitives';
import { api, BatchProduction, ManufacturingStage, createMutationKey } from '../../../utils/api';
import { isRetryableWrite, offlineQueue } from '../../../utils/offlineQueue';
import { useOfflineWrites } from '../../../utils/useOfflineWrites';
import { useAuth } from '../../../utils/auth';
import { usePermission } from '../../../utils/permissions';
import { useConfirm } from '../../../utils/ConfirmContext';
import { useToast } from '../../../utils/ToastContext';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../../constants/theme';

const TOUCH_TARGET = 56;

const STAGE_LABEL: Record<string, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Done',
  skipped: 'Skipped',
  failed: 'Failed',
};

export default function FactoryBatch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { can } = usePermission();
  const { confirm } = useConfirm();
  const { pending, sync } = useOfflineWrites();
  const { showToast } = useToast();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [batch, setBatch] = useState<BatchProduction | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [savingIndex, setSavingIndex] = useState<number | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError('');
    try {
      const res = await api.getBatchProductions(1, 500);
      const rows: BatchProduction[] = Array.isArray(res) ? res : res?.data || [];
      setBatch(rows.find(row => String(row._id) === String(id)) || null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the batch.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const stages: ManufacturingStage[] = useMemo(() => batch?.stages || [], [batch]);
  const activeIndex = useMemo(
    () => stages.findIndex(stage => stage.status === 'pending' || stage.status === 'in_progress'),
    [stages],
  );

  const canComplete = can('manufacturing:complete') || can('manufacturing:edit');

  const completeStage = (index: number) => {
    const stage = stages[index];
    if (!stage) return;
    confirm({
      title: `Complete ${stage.name}?`,
      description: 'This is recorded against your name and moves the batch to the next stage. It cannot be undone from this screen.',
      confirmLabel: 'Complete stage',
      onConfirm: async () => {
        setSavingIndex(index);
        try {
          await api.advanceStage(String(id), index, {
            status: 'completed',
            completedBy: user?.name || '',
          });
          showToast(`${stage.name} completed`, 'success');
          await load(true);
        } catch (e: any) {
          if (isRetryableWrite(e)) {
            try {
              await offlineQueue.enqueue({
                label: `${stage.name} · ${batch?.batchNo || 'batch'}`,
                path: `/batch-productions/${id}/stage/${index}`,
                method: 'PATCH',
                body: { status: 'completed', completedBy: user?.name || '' },
                idempotencyKey: createMutationKey(`batch-stage-${id}-${index}`),
              });
              showToast('No signal — stage completion queued on this device.', 'warning');
              await load(true);
              return;
            } catch (queueError: any) {
              showToast(queueError?.message || 'Could not queue the stage completion.', 'error');
              return;
            }
          }
          showToast(e?.message || 'Could not complete the stage.', 'error');
        } finally {
          setSavingIndex(null);
        }
      },
    });
  };

  if (loading) return <WorkspaceLoading title="Loading batch" message="Fetching stages and status." />;

  if (error) {
    return (
      <View style={styles.screen}>
        <PageHeader title="Batch" showTitle backButton />
        <WorkspaceError message={error} onRetry={() => load()} />
      </View>
    );
  }

  if (!batch) {
    return (
      <View style={styles.screen}>
        <PageHeader title="Batch" showTitle backButton />
        <EmptyState
          icon="cube-outline"
          title="Batch not found"
          message="It may have been completed or cancelled. Scan the code again."
        />
      </View>
    );
  }

  const done = stages.filter(stage => stage.status === 'completed').length;

  return (
    <View style={styles.screen}>
      <PageHeader title={batch.batchNo || 'Batch'} showTitle backButton subtitle={`${done} of ${stages.length} stages complete`} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
      >
        {pending.length ? (
          <View style={styles.queueBanner}>
            <Text style={styles.queueText}>
              {pending.length} stage update{pending.length === 1 ? '' : 's'} waiting to sync
            </Text>
            <TouchableOpacity
              onPress={() => void sync()}
              accessibilityRole="button"
              accessibilityLabel="Sync queued stage updates now"
              style={styles.queueAction}
            >
              <Text style={styles.queueActionLabel}>Sync now</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.summary}>
          <Text style={styles.product}>{typeof batch.productId === 'object' && batch.productId ? batch.productId.name : 'Unassigned product'}</Text>
          <View style={styles.summaryRow}>
            <StatusPill label={batch.status} status={batch.status} />
            {batch.plannedQty ? <Text style={styles.meta}>Planned {batch.plannedQty}</Text> : null}
            {batch.actualYieldQty ? <Text style={styles.meta}>Produced {batch.actualYieldQty}</Text> : null}
          </View>
        </View>

        {stages.length === 0 ? (
          <EmptyState icon="git-branch-outline" title="No stages recorded" message="The batch plan has not been created yet." />
        ) : (
          stages.map((stage, index) => {
            const isActive = index === activeIndex;
            return (
              <View key={`${stage.name}-${index}`} style={[styles.stage, isActive && styles.stageActive]}>
                <View style={styles.stageHeader}>
                  <View style={styles.stageTitleGroup}>
                    <Text style={styles.stageIndex}>Stage {index + 1}</Text>
                    <Text style={styles.stageName}>{stage.name}</Text>
                  </View>
                  <StatusPill label={STAGE_LABEL[stage.status] || stage.status} status={stage.status} />
                </View>

                {stage.completedBy ? <Text style={styles.meta}>By {stage.completedBy}</Text> : null}

                {isActive && canComplete ? (
                  <TouchableOpacity
                    style={[styles.completeButton, savingIndex === index && styles.completeButtonBusy]}
                    onPress={() => completeStage(index)}
                    disabled={savingIndex !== null}
                    accessibilityRole="button"
                    accessibilityLabel={`Complete stage ${stage.name}`}
                  >
                    <Text style={styles.completeLabel}>
                      {savingIndex === index ? 'Saving…' : 'Complete stage'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xl },
  queueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: colors.warningLight,
  },
  queueText: { ...Typography.bodySm, color: colors.text.secondary, flex: 1 },
  queueAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.sm },
  queueActionLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.warning },
  summary: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  product: { ...Typography.body, fontWeight: '700', color: colors.text.primary },
  summaryRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.md },
  meta: { ...Typography.caption, color: colors.text.secondary },
  stage: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  stageActive: { borderColor: colors.primary },
  stageHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm },
  stageTitleGroup: { flex: 1, gap: 2 },
  stageIndex: { ...Typography.caption, color: colors.text.muted, textTransform: 'uppercase' },
  stageName: { ...Typography.body, fontWeight: '700', color: colors.text.primary },
  completeButton: {
    minHeight: TOUCH_TARGET,
    borderRadius: Radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completeButtonBusy: { opacity: 0.6 },
  completeLabel: { ...Typography.body, fontWeight: '700', color: colors.onPrimary },
});
