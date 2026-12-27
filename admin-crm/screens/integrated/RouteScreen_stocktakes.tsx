import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { InlineAlert } from '../../components/InlineAlert';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { Skeleton } from '../../components/Skeleton';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { Surface } from '../../components/Surface';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { Radius, Spacing, Typography, LightColors } from '../../constants/theme';
import { formatDate } from '../../utils/format';
import { messageOf } from '../../utils/errorMessage';
import { usePermission } from '../../utils/permissions';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useStyles, useTheme } from '../../utils/themeContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useToast } from '../../utils/ToastContext';
import { api } from '../../utils/api';
import type { Stocktake, StocktakeStatus } from '../../utils/api/domains/inventory';
import StartStocktakeModal from '../../features/stocktakes/StartStocktakeModal';
import {
  describeCount,
  formatVariance,
  headline,
  statusLabel,
  statusTone,
  summarise,
  STOCKTAKE_STATUSES,
} from '../../features/stocktakes/stocktakeCopy';

function Stocktakes() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const { confirm } = useConfirm();
  const { showToast } = useToast();

  const [status, setStatus] = useState<StocktakeStatus | ''>('');
  const [modalVisible, setModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');

  const { data, error, loading, reload } = useRetainedQuery(
    `stocktakes:${status || 'all'}`,
    useCallback(async () => api.getStocktakes({ ...(status ? { status } : {}), page: 1, limit: 50 }), [status]),
    'Unable to load stocktakes. Please retry.',
  );

  const stocktakes = data ?? [];
  const summary = summarise(stocktakes);
  const canCreate = can('inventory:create');
  const canComplete = can('inventory:edit');

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      api.clearCache();
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const complete = (stocktake: Stocktake) => {
    confirm({
      title: `Complete ${stocktake.stocktakeNo}?`,
      description: `The counted quantities become the stock on the shelf. ${describeCount(stocktake)}. This cannot be undone.`,
      confirmLabel: 'Complete the count',
      destructive: Boolean(Math.abs(Number(stocktake.totalVarianceBoxes) || 0)),
      onConfirm: async () => {
        setBusyId(stocktake._id);
        try {
          await api.completeStocktake(stocktake._id);
          showToast(`${stocktake.stocktakeNo} completed`, 'success');
          await reload();
        } catch (completeError) {
          showToast(messageOf(completeError, 'The count could not be completed.'), 'error');
        } finally {
          setBusyId('');
        }
      },
    });
  };

  return (
    <Screen
      header={(
        <PageHeader
          title="Stocktakes"
          subtitle={loading && !stocktakes.length ? 'Loading counts…' : headline(summary)}
          actions={canCreate ? [{ label: 'Start count', icon: 'add', variant: 'primary', onPress: () => setModalVisible(true) }] : []}
        />
      )}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        <View style={styles.filters}>
          {[{ label: 'All', value: '' }, ...STOCKTAKE_STATUSES].map((option) => {
            const selected = status === option.value;
            return (
              <WorkspaceButton
                key={option.value || 'all'}
                label={option.label}
                variant={selected ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setStatus(option.value as StocktakeStatus | '')}
              />
            );
          })}
        </View>

        {loading && !stocktakes.length ? (
          <View style={styles.stack}>
            {[0, 1, 2].map((row) => <Skeleton key={row} height={96} borderRadius={Radius.md} />)}
          </View>
        ) : null}

        {!loading && !error && stocktakes.length === 0 ? (
          <Surface tone="card" padded="lg" style={styles.empty}>
            <Ionicons name="clipboard-outline" size={22} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No counts here</Text>
            <Text style={styles.emptyBody}>
              A stocktake compares what the books say with what is on the shelf. Start one for
              the warehouse you are counting; the difference is posted only when you complete it.
            </Text>
            {canCreate ? <WorkspaceButton label="Start count" onPress={() => setModalVisible(true)} /> : null}
          </Surface>
        ) : null}

        <View style={styles.stack}>
          {stocktakes.map((stocktake) => {
            const busy = busyId === stocktake._id;
            return (
              <Surface key={stocktake._id} tone="card" padded="lg" style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.cardTitles}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{stocktake.stocktakeNo}</Text>
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {stocktake.warehouseName} · {formatDate(stocktake.date, 'numeric')}
                    </Text>
                  </View>
                  <StatusPill label={statusLabel(stocktake.status)} tone={statusTone(stocktake.status)} />
                </View>
                <View style={styles.cardBottom}>
                  <Text style={styles.cardNote}>{describeCount(stocktake)}</Text>
                  {Math.abs(Number(stocktake.totalVarianceBoxes) || 0) > 0 ? (
                    <Text style={styles.variance}>{formatVariance(stocktake.totalVarianceBoxes)} in total</Text>
                  ) : null}
                </View>
                {stocktake.status === 'draft' && canComplete ? (
                  <View style={styles.cardActions}>
                    <WorkspaceButton
                      label={busy ? 'Posting…' : 'Complete count'}
                      variant="primary"
                      disabled={Boolean(busyId)}
                      onPress={() => complete(stocktake)}
                    />
                  </View>
                ) : null}
              </Surface>
            );
          })}
        </View>
      </ScrollView>

      <StartStocktakeModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onSaved={reload}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  stack: { gap: Spacing.sm },
  card: { gap: Spacing.xs },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  cardTitles: { flex: 1, gap: 2 },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardMeta: { ...Typography.caption, color: colors.text.muted },
  cardBottom: { gap: 2 },
  cardNote: { ...Typography.body, color: colors.text.secondary },
  variance: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  empty: { alignItems: 'center', gap: Spacing.sm },
  emptyTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  emptyBody: { ...Typography.body, color: colors.text.secondary, textAlign: 'center' },
});

export default Stocktakes;
