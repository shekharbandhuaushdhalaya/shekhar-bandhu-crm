import { formatDate } from '../../utils/format';
import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { EmptyState, MetricTile, Panel, StatusPill, WorkspaceButton, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { LightColors, Spacing, Typography } from '../../constants/theme';
import { api } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import type { InventoryReconciliationReport, StockMovementFeedItem } from '../../utils/api/types';
import { messageOf } from '../../utils/errorMessage';
import { usePermission } from '../../utils/permissions';
import type { ReconciliationRunSummary } from '../../utils/api/domains/inventory';
import { Screen } from '../../components/Screen';

type Reconciliation = InventoryReconciliationReport;

export default function InventoryReconciliationScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [report, setReport] = useState<Reconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recentMovements, setRecentMovements] = useState<StockMovementFeedItem[]>([]);
  const [movementError, setMovementError] = useState('');
  const [runs, setRuns] = useState<ReconciliationRunSummary[]>([]);
  const [running, setRunning] = useState(false);
  const requestIdRef = useRef(0);
  const { can } = usePermission();
  const canRun = can('inventory:edit');

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getInventoryReconciliation({ limit: 500 });
      if (requestId === requestIdRef.current) setReport(result);
      try {
        const activity = await api.getRecentStockMovements({ limit: 20 });
        if (requestId === requestIdRef.current) {
          setRecentMovements(activity.items || []);
          setMovementError('');
        }
      } catch {
        if (requestId === requestIdRef.current) setMovementError('Recent stock movements could not be loaded.');
      }
      try {
        const history = await api.getReconciliationRuns(5);
        if (requestId === requestIdRef.current) setRuns(history.runs || []);
      } catch {
        if (requestId === requestIdRef.current) setRuns([]);
      }
    } catch (e) {
      if (requestId === requestIdRef.current) setError(messageOf(e, 'Unable to load reconciliation report'));
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => {
    load();
    return () => { requestIdRef.current += 1; };
  }, [load]));

  const runNow = async () => {
    if (running) return;
    setRunning(true);
    try {
      await api.runReconciliation();
      await load();
    } catch (e) {
      setError(messageOf(e, 'The check could not be run.'));
    } finally {
      setRunning(false);
    }
  };

  if (loading && !report) return <WorkspaceLoading title="Checking inventory integrity" message="Comparing inventory slots with the append-only stock ledger." />;
  if (error && !report) return <WorkspaceError message={error} onRetry={load} />;

  return (
    <Screen>
      <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
        <View style={styles.metrics}>
          <MetricTile label="Product variances" value={String(report?.discrepancies?.length || 0)} icon="cube-outline" tone={report?.discrepancies?.length ? 'warning' : 'success'} helper="Finished-goods stock" />
          <MetricTile label="Raw-material variances" value={String(report?.rawMaterialDiscrepancies?.length || 0)} icon="flask-outline" tone={report?.rawMaterialDiscrepancies?.length ? 'warning' : 'success'} helper="Raw-material stock" />
          <MetricTile label="Unlinked challans" value={String(report?.orphanPostedChallans?.length || 0)} icon="document-text-outline" tone={report?.orphanPostedChallans?.length ? 'danger' : 'success'} helper="Posted without ledger link" />
          <MetricTile label="Ledger rows checked" value={String(report?.checkedLedgerRows || 0)} icon="list-outline" tone="info" helper={`${report?.checkedInventorySlots || 0} inventory slots checked`} />
        </View>
        <Panel title="Integrity status" subtitle="No records are repaired automatically by this report.">
          <View style={styles.statusRow}>
            <Ionicons name={report?.ok ? 'checkmark-circle' : 'warning'} size={28} color={report?.ok ? colors.success : colors.danger} />
            <View style={styles.flexFill}>
              <Text style={styles.statusTitle}>{error ? 'Last successful check — refresh failed' : report?.ok ? 'No variance detected' : 'Review required'}</Text>
              <Text style={styles.statusCopy}>{error ? 'Showing the previous successful reconciliation. Retry to verify current stock integrity.' : `${report?.checkedInventorySlots || 0} inventory slots and ${report?.checkedLedgerRows || 0} ledger rows checked.`}</Text>
            </View>
            <StatusPill label={error ? 'Stale' : report?.ok ? 'Healthy' : 'Variance'} tone={error ? 'info' : report?.ok ? 'success' : 'danger'} />
          </View>
        </Panel>

        <Panel title="Scheduled checks" subtitle="Every pass is recorded, so a variance has a date. Nothing is repaired automatically.">
          {runs.length === 0 ? (
            <EmptyState icon="time-outline" title="No checks recorded yet" message="The nightly check runs at 03:15, or you can run one now." />
          ) : null}
          {runs.map(run => {
            const findings = run.counts.inventory + run.counts.rawMaterials + (run.counts.orphanChallans || 0);
            return (
              <View key={run._id} style={styles.runRow}>
                <View style={styles.flexFill}>
                  <Text style={styles.runWhen}>{formatDate(run.finishedAt || run.startedAt, 'dateTime')}</Text>
                  <Text style={styles.runCopy}>
                    {run.error
                      ? `Failed: ${run.error}`
                      : findings === 0
                        ? `Clean — ${run.checked.inventorySlots} slots and ${run.checked.ledgerRows} ledger rows checked`
                        : `${run.counts.inventory} product and ${run.counts.rawMaterials} raw-material variances`}
                  </Text>
                </View>
                <StatusPill
                  label={run.error ? 'Failed' : findings === 0 ? 'Clean' : 'Variance'}
                  tone={run.error ? 'danger' : findings === 0 ? 'success' : 'warning'}
                />
              </View>
            );
          })}
          {canRun ? (
            <View style={styles.runAction}>
              <WorkspaceButton
                label={running ? 'Checking…' : 'Run check now'}
                variant="secondary"
                disabled={running}
                onPress={runNow}
              />
            </View>
          ) : null}
        </Panel>

        <Panel title="Recent stock movements" subtitle="Latest append-only IN, OUT and adjustment entries. This is activity history, not a balance recalculation.">
          {movementError ? <WorkspaceError message={movementError} onRetry={load} /> : null}
          {!movementError && recentMovements.length === 0 ? <EmptyState icon="time-outline" title="No recent stock movements" message="New receipts, dispatches and adjustments will appear here." /> : null}
          {recentMovements.map(movement => {
            const product = typeof movement.productId === 'object' ? movement.productId : null;
            const productLabel = product
              ? [product.productType, product.size, product.colour, product.shape].filter(Boolean).join(' ') || 'Product'
              : 'Product record unavailable';
            const quantity = Number(movement.qtyBoxes || 0);
            const tone = movement.type === 'IN' ? colors.success : movement.type === 'OUT' ? colors.warning : colors.info;
            return (
              <View key={String(movement._id)} style={styles.row}>
                <View style={styles.flexFill}>
                  <Text style={styles.rowTitle}>{productLabel} · {movement.type || 'Movement'}</Text>
                  <Text style={styles.rowMeta}>
                    {movement.reference || movement.note || 'No reference'} · {movement.warehouseName || 'Warehouse unavailable'}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {movement.batchNo ? `Batch ${movement.batchNo} · ` : ''}{movement.createdAt ? formatDate(movement.createdAt, 'dateTime') : 'Date unavailable'}
                  </Text>
                </View>
                <View style={styles.endMinWidth86}>
                  <Text style={[styles.rowTitle, { color: tone }]}>{quantity > 0 ? '+' : ''}{quantity} boxes</Text>
                  <Text style={styles.rowMeta}>Balance {Number(movement.balanceBoxes || 0)}</Text>
                </View>
              </View>
            );
          })}
        </Panel>

        <Panel title="Quantity variances" subtitle="InventoryEntry quantity compared with net StockLedger movement.">
          {!error && !report?.discrepancies?.length ? <EmptyState icon="checkmark-done-outline" title="No quantity variances" message="Stock slots and ledger movements are aligned." /> : report?.discrepancies?.map((row, index) => (
            <View key={`${row.warehouseId}-${row.productId}-${row.batchNo}-${index}`} style={styles.row}>
              <View style={styles.flexFill}>
                <Text style={styles.rowTitle}>Product {row.productId}</Text>
                <Text style={styles.rowMeta}>Warehouse {row.warehouseId} · Batch {row.batchNo || 'Unbatched'} · Packing {row.packing}</Text>
              </View>
              <Text style={[styles.delta, { color: row.difference < 0 ? colors.danger : colors.warning }]}>{row.difference > 0 ? '+' : ''}{row.difference}</Text>
            </View>
          ))}
        </Panel>

        <Panel title="Raw-material ledger variances" subtitle="New raw-material movements are tracked separately from finished-goods stock.">
          {!error && !report?.rawMaterialDiscrepancies?.length ? <EmptyState icon="flask-outline" title="No raw-material variances" /> : report?.rawMaterialDiscrepancies?.map((row, index) => (
            <View key={`${row.warehouseId}-${row.rawMaterialId}-${row.batchNo}-${index}`} style={styles.row}>
              <View style={styles.flexFill}>
                <Text style={styles.rowTitle}>Material {row.rawMaterialId}</Text>
                <Text style={styles.rowMeta}>Warehouse {row.warehouseId} · Batch {row.batchNo || 'Unbatched'}</Text>
              </View>
              <Text style={[styles.delta, { color: row.difference < 0 ? colors.danger : colors.warning }]}>{row.difference > 0 ? '+' : ''}{row.difference}</Text>
            </View>
          ))}
        </Panel>

        <Panel title="Posted challans without ledger references" subtitle="A posted sale challan should have a corresponding physical movement.">
          {!error && !report?.orphanPostedChallans?.length ? <EmptyState icon="link-outline" title="All posted challans are linked" /> : report?.orphanPostedChallans?.map(item => (
            <View key={String(item._id)} style={styles.row}>
              <Ionicons name="document-text-outline" size={18} color={colors.danger} />
              <Text style={[styles.rowTitle, { flex: 1, marginLeft: Spacing.sm }]}>{item.challanNo || item._id}</Text>
              <StatusPill label="Unlinked" tone="danger" />
            </View>
          ))}
        </Panel>
        {error ? <WorkspaceError message={error} onRetry={load} /> : null}
      </ScrollView>
    </View>
  </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  statusTitle: { ...Typography.h3, color: colors.text.primary },
  statusCopy: { ...Typography.body, color: colors.text.secondary, marginTop: Spacing.xs },
  runRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.md },
  runWhen: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  runCopy: { ...Typography.body, color: colors.text.muted },
  runAction: { marginTop: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  rowMeta: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  delta: { ...Typography.h3, minWidth: 54, textAlign: 'right' },
  error: { ...Typography.body, color: colors.danger, padding: Spacing.sm },
  endMinWidth86: { alignItems: 'flex-end', minWidth: 86 }
});
