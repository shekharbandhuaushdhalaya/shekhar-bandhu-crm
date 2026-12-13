import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState, StatusPill, WorkspaceError, WorkspaceLoading } from '../../../components/WorkspacePrimitives';
import { usePermission } from '../../../utils/permissions';
import { api, Doctor, MrVisit } from '../../../utils/api';
import { formatDate, formatMoneyAuto, formatTime } from '../../../utils/format';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../../constants/theme';
import { Money } from '../../../components/Money';

// The rep reads this between calls, so the primary action stays thumb-sized.
const TOUCH_TARGET = 56;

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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (!id) {
      setLoading(false);
      return;
    }
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError('');
    try {
      const [record, history] = await Promise.all([api.getDoctor(id), api.getDoctorCalls(id)]);
      setDoctor(record);
      setCalls(Array.isArray(history) ? history : []);
    } catch (e: any) {
      setError(e?.message || 'Could not load this doctor.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  const summary = useMemo(() => ({
    calls: calls.length,
    orders: calls.filter(call => call.orderTaken).length,
    value: calls.reduce((sum, call) => sum + Number(call.orderAmount || 0), 0),
    lastCall: calls[0]?.date || '',
  }), [calls]);

  const subtitle = [doctor?.specialization, doctor?.clinicName, doctor?.city].filter(Boolean).join(' · ');

  return (
    <View style={styles.screen}>
      <PageHeader
        title={doctor?.name || 'Doctor'}
        showTitle
        subtitle={subtitle || 'Call history'}
        renderActions={can('mr:visits') ? () => (
          <TouchableOpacity
            style={styles.primaryAction}
            onPress={() => router.push('/mr/visits/new')}
            accessibilityRole="button"
            accessibilityLabel={`Log a visit for ${doctor?.name || 'this doctor'}`}
          >
            <Ionicons name="add" size={20} color={colors.onPrimary} />
            <Text style={styles.primaryActionLabel}>Log visit</Text>
          </TouchableOpacity>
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
                  <Text style={styles.orderTag}>Order {formatMoneyAuto(Number(call.orderAmount || 0))}</Text>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.xxl, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  primaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: Spacing.xxl,
    borderRadius: Radius.md,
    backgroundColor: colors.primary,
  },
  primaryActionLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.onPrimary },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  detailText: { ...Typography.bodySm, color: colors.text.secondary, flex: 1 },
  summaryRow: { flexDirection: 'row', gap: Spacing.sm },
  summaryTile: {
    flex: 1,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  summaryValue: { ...Typography.h3, color: colors.text.primary },
  summaryLabel: { ...Typography.caption, color: colors.text.secondary },
  sectionTitle: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.xs,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  cardTitleGroup: { flex: 1, gap: Spacing.xs },
  callDate: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  meta: { ...Typography.caption, color: colors.text.secondary },
  notes: { ...Typography.caption, color: colors.text.secondary },
  orderTag: { ...Typography.caption, fontWeight: '600', color: colors.success },
});
