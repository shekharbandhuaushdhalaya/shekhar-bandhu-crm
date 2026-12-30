import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState, StatusPill, WorkspaceError, WorkspaceLoading } from '../../../components/WorkspacePrimitives';
import { usePermission } from '../../../utils/permissions';
import { api, Doctor, DoctorCallHistory, MrVisit } from '../../../utils/api';
import { formatDate, formatTime } from '../../../utils/format';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { LightColors, NumericText, Radius, Spacing, Typography } from '../../../constants/theme';
import { Money } from '../../../components/Money';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { messageOf } from '../../../utils/errorMessage';
import { Screen } from '../../../components/Screen';
import DoctorConsentPanel from '../../../features/doctors/DoctorConsentPanel';

// The rep reads this between calls, so the primary action stays thumb-sized.

const OUTCOME_LABEL: Record<string, string> = {
  interested: 'Interested',
  follow_up: 'Follow up',
  prescribing: 'Prescribing',
  order: 'Order',
  not_interested: 'Not interested',
  competitor: 'Competitor',
  no_meeting: 'No meeting',
  other: 'Other',
};

const PURPOSE_LABEL: Record<string, string> = {
  promotion: 'Promotion',
  sampling: 'Sampling',
  followup: 'Follow up',
  collection: 'Collection',
  chemist: 'Chemist',
  meeting: 'Meeting',
  stockist: 'Stockist',
  institution: 'Institution',
  other: 'Other',
};

const CALL_PAGE_SIZE = 50;
const EMPTY_SUMMARY: DoctorCallHistory['summary'] = { calls: 0, orders: 0, value: 0, lastCall: '' };

const mrName = (visit: MrVisit): string => {
  const mr = visit.mrId;
  return typeof mr === 'string' ? '' : mr?.name || '';
};

export default function MrDoctorDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const { can } = usePermission();
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [calls, setCalls] = useState<MrVisit[]>([]);
  const [history, setHistory] = useState<DoctorCallHistory | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (!id) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const [record, page] = await Promise.all([api.getDoctor(id), api.getDoctorCalls(id, 1, CALL_PAGE_SIZE)]);
      setDoctor(record);
      setHistory(page);
      setCalls(Array.isArray(page.items) ? page.items : []);
    } catch (e) {
      setError(messageOf(e, 'Could not load this doctor.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  const loadMore = useCallback(async () => {
    if (!id || !history || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await api.getDoctorCalls(id, history.page + 1, CALL_PAGE_SIZE);
      setHistory(next);
      setCalls(current => {
        const seen = new Set(current.map(call => call._id));
        return [...current, ...next.items.filter(call => !seen.has(call._id))];
      });
    } catch (e) {
      setError(messageOf(e, 'Could not load more calls.'));
    } finally {
      setLoadingMore(false);
    }
  }, [history, id, loadingMore]);

  const summary = history?.summary ?? EMPTY_SUMMARY;

  const subtitle = [doctor?.specialization, doctor?.clinicName, doctor?.city].filter(Boolean).join(' · ');

  return (
    <Screen>
      <PageHeader
        title={doctor?.name || 'Doctor'}
        showTitle
        subtitle={subtitle || 'Call history'}
        renderActions={can('mr:visits') ? () => (
          <WorkspaceButton label="Log visit" onPress={() => router.push('/mr/visits/new')} variant="primary" icon="add" />
        ) : undefined}
      />

      {loading ? (
        <WorkspaceLoading title="Loading doctor…" message="Fetching the record and its calls." />
      ) : error ? (
        <WorkspaceError message={error} onRetry={() => load()} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
        >
          {doctor?.phone ? (
            <View style={styles.detailRow}>
              <Ionicons name="call-outline" size={16} color={colors.text.muted} />
              <Text style={styles.detailText}>{doctor.phone}</Text>
            </View>
          ) : null}
          {doctor?.address ? (
            <View style={styles.detailRow}>
              <Ionicons name="location-outline" size={16} color={colors.text.muted} />
              <Text style={styles.detailText}>{doctor.address}</Text>
            </View>
          ) : null}

          <View style={styles.summaryRow}>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryValue}>{summary.calls}</Text>
              <Text style={styles.summaryLabel}>Calls</Text>
            </View>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryValue}>{summary.orders}</Text>
              <Text style={styles.summaryLabel}>Orders</Text>
            </View>
            <View style={styles.summaryTile}>
              <Money value={summary.value} compact style={styles.summaryValue} />
              <Text style={styles.summaryLabel}>Order value</Text>
            </View>
          </View>

          {doctor?._id && can('consent:view') ? <DoctorConsentPanel doctorId={doctor._id} /> : null}

          <Text style={styles.sectionTitle}>
            {summary.lastCall ? `Last call ${formatDate(summary.lastCall)}` : 'Call history'}
          </Text>

          {calls.length === 0 ? (
            <EmptyState
              icon="walk-outline"
              title="No calls logged yet"
              message="Once you log a visit for this doctor it appears here with what was discussed."
              actionLabel={can('mr:visits') ? 'Log the first visit' : undefined}
              onAction={can('mr:visits') ? () => router.push('/mr/visits/new') : undefined}
            />
          ) : (
            calls.map(call => (
              <View key={call._id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleGroup}>
                    <Text style={styles.callDate}>{formatDate(call.date)} · {formatTime(call.date)}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {[PURPOSE_LABEL[call.purpose] || call.purpose, mrName(call)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <StatusPill label={OUTCOME_LABEL[call.outcome || 'other'] || call.outcome} status={call.outcome} />
                </View>

                {call.promotedProducts?.length ? (
                  <Text style={styles.meta} numberOfLines={2}>
                    Promoted: {call.promotedProducts.map(product => product.name).filter(Boolean).join(', ')}
                  </Text>
                ) : null}

                {call.notes ? <Text style={styles.notes} numberOfLines={3}>{call.notes}</Text> : null}

                {call.orderTaken ? (
                  <Text style={styles.orderTag}>Order <Money value={Number(call.orderAmount || 0)} compact /></Text>
                ) : null}
              </View>
            ))
          )}

          {history && calls.length < history.total ? (
            <WorkspaceButton
              label={loadingMore ? 'Loading…' : `Load more (${calls.length} of ${history.total})`}
              onPress={() => void loadMore()}
              variant="secondary"
              loading={loadingMore}
            />
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.xxl, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  detailText: { ...Typography.body, color: colors.text.secondary, flex: 1 },
  summaryRow: { flexDirection: 'row', gap: Spacing.sm },
    summaryValue: { ...Typography.h3, color: colors.text.primary },
  summaryLabel: { ...Typography.caption, color: colors.text.secondary },
 sectionTitle: { ...Typography.caption, color: colors.text.muted },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
    callDate: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  meta: { ...Typography.caption, color: colors.text.secondary },
  notes: { ...Typography.caption, color: colors.text.secondary },
 orderTag: { ...NumericText, ...Typography.caption, color: colors.success },
});
