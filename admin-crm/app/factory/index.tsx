import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { EmptyState, StatusPill, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { api } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Semibold } from '../../constants/theme';

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  in_progress: 'In progress',
  qc_hold: 'QC hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
};

type Batch = {
  _id: string;
  batchNo?: string;
  status?: string;
  plannedQty?: number;
  productId?: { name?: string; sku?: string; packing?: string } | null;
};

export default function FactoryTasks() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { search } = useLocalSearchParams<{ search?: string }>();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const res = await api.getBatchProductions(1, 50, typeof search === 'string' ? search : undefined);
      setBatches(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load tasks');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => { void load(); }, [load]);

  if (loading && batches.length === 0) return <WorkspaceLoading title="Loading tasks" />;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>My Tasks</Text>
          <Text style={styles.subtitle}>{batches.length} batch{batches.length === 1 ? '' : 'es'} in the queue</Text>
        </View>
        <TouchableOpacity style={styles.scanButton} onPress={() => router.push('/factory/scan')} accessibilityRole="button" accessibilityLabel="Scan a batch code">
          <Ionicons name="scan-outline" size={22} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {error ? <WorkspaceError message={error} onRetry={() => load()} /> : null}

      {!error && batches.length === 0 ? (
        <EmptyState
          icon="clipboard-outline"
          title="No tasks right now"
          message={search ? `Nothing matches "${search}".` : 'Batches assigned to production will appear here.'}
          actionLabel="Scan a batch"
          onAction={() => router.push('/factory/scan')}
        />
      ) : null}

      {batches.map((batch) => (
        <TouchableOpacity
          key={batch._id}
          style={styles.card}
          onPress={() => router.push(`/factory/batch/${batch._id}`)}
          accessibilityRole="button"
          accessibilityLabel={`Open batch ${batch.batchNo || ''}`}
        >
          <View style={styles.cardTop}>
            <Text style={styles.batchNo}>{batch.batchNo || 'Batch'}</Text>
            <StatusPill label={STATUS_LABELS[batch.status || ''] || batch.status || 'Unknown'} status={batch.status} />
          </View>
          <Text style={styles.product}>{batch.productId?.name || 'Unassigned product'}</Text>
          <View style={styles.metaRow}>
            {batch.productId?.sku ? <Text style={styles.meta}>{batch.productId.sku}</Text> : null}
            {batch.productId?.packing ? <Text style={styles.meta}>{batch.productId.packing}</Text> : null}
            {batch.plannedQty ? <Text style={styles.meta}>Planned {batch.plannedQty}</Text> : null}
          </View>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.xxl, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.lg },
  title: { ...Typography.h2, color: colors.text.primary },
  subtitle: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xs },
  scanButton: {
    width: 56,
    height: 56,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xxl,
    gap: Spacing.sm,
    minHeight: 96,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  batchNo: { ...Typography.body, ...Semibold, color: colors.text.primary },
  product: { ...Typography.bodySm, color: colors.text.secondary },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xs },
  meta: { ...Typography.caption, color: colors.text.muted },
});
