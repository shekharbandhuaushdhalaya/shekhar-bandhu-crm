import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState, StatusPill, WorkspaceError, WorkspaceLoading } from '../../../components/WorkspacePrimitives';
import { useAuth } from '../../../utils/auth';
import { usePermission } from '../../../utils/permissions';
import { api, MrVisit } from '../../../utils/api';
import { formatDate, formatMoneyAuto, formatTime } from '../../../utils/format';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../../constants/theme';

// Field users tap these while walking; 56px keeps the target thumb-sized.
const TOUCH_TARGET = 56;

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
};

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

export default function MrVisits() {
  const { user } = useAuth();
  const { can } = usePermission();
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const [visits, setVisits] = useState<MrVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const mrId = user?.mrId;

  const load = useCallback(async (isRefresh = false) => {
    if (!mrId) {
      setLoading(false);
      return;
    }
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError('');
    try {
      const res = await api.getMrVisits(mrId, startOfToday(), endOfToday());
      setVisits(Array.isArray(res) ? res : res.items || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load today’s visits.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mrId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const totals = useMemo(() => ({
    orders: visits.filter(v => v.orderTaken).length,
    amount: visits.reduce((sum, v) => sum + Number(v.orderAmount || 0), 0),
  }), [visits]);

  if (!mrId) {
    return (
      <View style={styles.screen}>
        <PageHeader title="Visits" showTitle />
        <EmptyState
          icon="person-circle-outline"
          title="Your login is not linked to an MR record"
          message="Ask an administrator to link this account to your medical representative profile before logging visits."
        />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <PageHeader
        title="Visits"
        showTitle
        subtitle="Today’s calls, in the order you logged them."
        renderActions={can('mr:visits') ? () => (
          <TouchableOpacity
            style={styles.primaryAction}
            onPress={() => router.push('/mr/visits/new')}
            accessibilityRole="button"
            accessibilityLabel="Log a new visit"
          >
            <Ionicons name="add" size={20} color={colors.onPrimary} />
            <Text style={styles.primaryActionLabel}>Log visit</Text>
          </TouchableOpacity>
        ) : undefined}
      />

      {loading ? (
        <WorkspaceLoading title="Loading visits…" message="Fetching today’s calls." />
      ) : error ? (
        <WorkspaceError message={error} onRetry={() => load()} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
        >
          <View style={styles.summaryRow}>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryValue}>{visits.length}</Text>
              <Text style={styles.summaryLabel}>Calls today</Text>
            </View>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryValue}>{totals.orders}</Text>
              <Text style={styles.summaryLabel}>Orders</Text>
            </View>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryValue}>{formatMoneyAuto(totals.amount)}</Text>
              <Text style={styles.summaryLabel}>Order value</Text>
            </View>
          </View>

          {visits.length === 0 ? (
            <EmptyState
              icon="walk-outline"
              title="No visits logged today"
              message="Log a call as soon as you leave the clinic so the day closes cleanly."
              actionLabel={can('mr:visits') ? 'Log your first visit' : undefined}
              onAction={can('mr:visits') ? () => router.push('/mr/visits/new') : undefined}
            />
          ) : (
            visits.map(visit => (
              <View key={visit._id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleGroup}>
                    <Text style={styles.doctorName} numberOfLines={1}>{visit.doctorName}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {[visit.clinicName, visit.city].filter(Boolean).join(' · ') || 'No clinic recorded'}
                    </Text>
                  </View>
                  <StatusPill label={OUTCOME_LABEL[visit.outcome || 'other'] || visit.outcome} status={visit.outcome} />
                </View>

                <View style={styles.cardFooter}>
                  <Text style={styles.meta}>
                    {formatDate(visit.date)} · {formatTime(visit.date)}
                  </Text>
                  {visit.orderTaken ? (
                    <Text style={styles.orderTag}>{formatMoneyAuto(Number(visit.orderAmount || 0))}</Text>
                  ) : null}
                </View>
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
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xl },
  primaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    backgroundColor: colors.primary,
  },
  primaryActionLabel: { ...Typography.bodySm, fontWeight: '700', color: colors.onPrimary },
  summaryRow: { flexDirection: 'row', gap: Spacing.sm },
  summaryTile: {
    flex: 1,
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.md,
    gap: 2,
  },
  summaryValue: { ...Typography.h3, color: colors.text.primary },
  summaryLabel: { ...Typography.caption, color: colors.text.secondary },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  cardTitleGroup: { flex: 1, gap: 2 },
  doctorName: { ...Typography.body, fontWeight: '700', color: colors.text.primary },
  meta: { ...Typography.caption, color: colors.text.secondary },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orderTag: { ...Typography.caption, fontWeight: '700', color: colors.success },
});
