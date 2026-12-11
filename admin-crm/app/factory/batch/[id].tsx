import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppModal } from '../../../components/AppModal';
import { AppTextInput } from '../../../components/AppTextInput';
import { FormField } from '../../../components/FormField';
import { PageHeader } from '../../../components/PageHeader';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { EmptyState, StatusPill, WorkspaceError, WorkspaceLoading } from '../../../components/WorkspacePrimitives';
import { api, BatchProduction, ManufacturingStage, createMutationKey } from '../../../utils/api';
import { isRetryableWrite, offlineQueue } from '../../../utils/offlineQueue';
import { useOfflineWrites } from '../../../utils/useOfflineWrites';
import { useAuth } from '../../../utils/auth';
import { usePermission } from '../../../utils/permissions';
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
  const { pending, sync } = useOfflineWrites();
  const { showToast } = useToast();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [batch, setBatch] = useState<BatchProduction | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [completingIndex, setCompletingIndex] = useState<number | null>(null);
  const [inputQty, setInputQty] = useState('');
  const [outputQty, setOutputQty] = useState('');
  const [lossReason, setLossReason] = useState('');
  const [sheetError, setSheetError] = useState('');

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

  const stageErrorMessage = (e: any): string => {
    if (e?.code === 'PREVIOUS_STAGE_VERIFICATION_REQUIRED') return 'The previous stage needs an independent verification before this one can start.';
    if (e?.code === 'STAGE_LINE_CLEARANCE_REQUIRED') return 'Complete and verify the line-clearance checklist for this phase first.';
    if (e?.code === 'MATERIAL_DISPENSING_REQUIRED') return 'Dispense and verify the required material before completing this stage.';
    if (e?.code === 'STAGE_LOSS_REASON_REQUIRED') return 'Say why material was lost before completing this stage.';
    return e?.message || 'Could not complete the stage.';
  };

  const openCompleteSheet = (index: number) => {
    if (!stages[index]) return;
    const carried = Number(stages[index - 1]?.outputQty || 0) || Number(batch?.plannedQty || 0);
    setCompletingIndex(index);
    setInputQty(carried ? String(carried) : '');
    setOutputQty(carried ? String(carried) : '');
    setLossReason('');
    setSheetError('');
  };

  const closeCompleteSheet = () => {
    if (savingIndex !== null) return;
    setCompletingIndex(null);
    setSheetError('');
  };

  const submitStage = async () => {
    if (completingIndex === null) return;
    const index = completingIndex;
    const stage = stages[index];
    if (!stage) return;

    const input = inputQty.trim() === '' ? null : Number(inputQty);
    const output = outputQty.trim() === '' ? null : Number(outputQty);
    if ((input !== null && !Number.isFinite(input)) || (output !== null && !Number.isFinite(output))) {
      setSheetError('Enter the quantities as numbers.');
      return;
    }
    if (input !== null && output !== null && output > input) {
      setSheetError('Output cannot exceed what entered the stage.');
      return;
    }
    const loss = input !== null && output !== null ? Math.max(0, input - output) : 0;
    if (loss > 0 && !lossReason.trim()) {
      setSheetError('Say why material was lost — evaporation, spillage, rejections.');
      return;
    }

    const body = {
      status: 'completed',
      completedBy: user?.name || '',
      ...(input !== null ? { inputQty: input } : {}),
      ...(output !== null ? { outputQty: output } : {}),
      ...(lossReason.trim() ? { lossReason: lossReason.trim() } : {}),
    };

    setSavingIndex(index);
    setSheetError('');
    try {
      const updated = await api.advanceStage(String(id), index, body);
      showToast(
        updated?.status === 'qc_hold'
          ? `${stage.name} done — the batch is with QC`
          : `${stage.name} completed`,
        'success',
      );
      setCompletingIndex(null);
      await load(true);
    } catch (e: any) {
      if (isRetryableWrite(e)) {
        try {
          await offlineQueue.enqueue({
            label: `${stage.name} · ${batch?.batchNo || 'batch'}`,
            path: `/batch-productions/${id}/stage/${index}`,
            method: 'PATCH',
            body,
            idempotencyKey: createMutationKey(`batch-stage-${id}-${index}`),
          });
          showToast('No signal — stage completion queued on this device.', 'warning');
          setCompletingIndex(null);
          await load(true);
        } catch (queueError: any) {
          setSheetError(queueError?.message || 'Could not queue the stage completion.');
        }
        return;
      }
      setSheetError(stageErrorMessage(e));
    } finally {
      setSavingIndex(null);
    }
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
  const sheetInput = Number(inputQty) || 0;
  const sheetOutput = Number(outputQty) || 0;
  const sheetLoss = sheetInput > 0 && sheetOutput <= sheetInput ? Number((sheetInput - sheetOutput).toFixed(3)) : 0;
  const sheetLossPercent = sheetInput > 0 ? Number(((sheetLoss / sheetInput) * 100).toFixed(2)) : 0;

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

        {batch.status === 'qc_hold' ? (
          <View style={styles.qcBanner}>
            <Text style={styles.qcTitle}>Every stage is complete</Text>
            <Text style={styles.qcBody}>
              The batch is waiting for QC sign-off. Record the sample results before it can be released.
            </Text>
          </View>
        ) : null}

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
                    onPress={() => openCompleteSheet(index)}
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

      <AppModal
        visible={completingIndex !== null}
        onClose={closeCompleteSheet}
        title={completingIndex !== null ? `Complete ${stages[completingIndex]?.name || 'stage'}` : 'Complete stage'}
        subtitle="Record what went in, what came out, and why anything was lost."
        size="sm"
        keyboardAvoiding
        footer={[
          { label: 'Cancel', variant: 'ghost', onPress: closeCompleteSheet },
          { label: 'Complete stage', primary: true, loading: savingIndex !== null, onPress: () => void submitStage() },
        ]}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetRow}>
            <FormField label="Quantity in">
              <AppTextInput
                value={inputQty}
                onChangeText={setInputQty}
                keyboardType="decimal-pad"
                placeholder="0"
                accessibilityLabel="Quantity that entered this stage"
              />
            </FormField>
            <FormField label="Quantity out">
              <AppTextInput
                value={outputQty}
                onChangeText={setOutputQty}
                keyboardType="decimal-pad"
                placeholder="0"
                accessibilityLabel="Quantity that left this stage"
              />
            </FormField>
          </View>

          {sheetLoss > 0 ? (
            <>
              <Text style={styles.lossLine}>
                Loss {sheetLoss} · {sheetLossPercent}% of the input
              </Text>
              <FormField label="Loss reason" required>
                <AppTextInput
                  value={lossReason}
                  onChangeText={setLossReason}
                  placeholder="Evaporation, spillage, rejected units…"
                  accessibilityLabel="Why material was lost"
                />
              </FormField>
            </>
          ) : null}

          {sheetError ? <Text style={styles.sheetError}>{sheetError}</Text> : null}
        </View>
      </AppModal>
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
  stageTitleGroup: { flex: 1, gap: Spacing.xxs },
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
  qcBanner: {
    backgroundColor: colors.warningLight,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.xxs,
  },
  qcTitle: { ...Typography.bodySm, fontWeight: '700', color: colors.text.primary },
  qcBody: { ...Typography.caption, color: colors.text.secondary },
  sheet: { gap: Spacing.md },
  sheetRow: { flexDirection: 'row', gap: Spacing.sm },
  lossLine: { ...Typography.bodySm, fontWeight: '600', color: colors.warning },
  sheetError: { ...Typography.caption, color: colors.danger },
});
