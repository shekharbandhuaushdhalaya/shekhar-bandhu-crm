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
import { formatDate, formatTime } from '../../../utils/format';
import { useToast } from '../../../utils/ToastContext';
import { useOfflineWrites } from '../../../utils/useOfflineWrites';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../../constants/theme';
import { Money } from '../../../components/Money';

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
  const { showToast } = useToast();
  const { pending, syncing, sync } = useOfflineWrites();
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

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void (async () => {
      const result = await sync().catch(() => null);
      if (cancelled) return;
      await load(Boolean(result?.sent));
    })();
    return () => { cancelled = true; };
  }, [load, sync]));

  const syncNow = async () => {
    const result = await sync().catch(() => null);
    if (!result) {
      showToast('Still offline — the visits stay on this device.', 'warning');
      return;
    }
    if (result.sent) showToast(`${result.sent} visit${result.sent === 1 ? '' : 's'} synced`, 'success');
    if (result.discarded.length) showToast('Some queued visits could not be saved. Log them again.', 'error');
    await load();
  };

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
          {pending.length ? (
            <View style={styles.queueBanner}>
              <Ionicons name="cloud-upload-outline" size={18} color={colors.warning} />
              <View style={styles.queueBody}>
                <Text style={styles.queueTitle}>{pending.length} visit{pending.length === 1 ? '' : 's'} waiting to sync</Text>
                <Text style={styles.queueMeta} numberOfLines={1}>{pending.map(item => item.label).join(', ')}</Text>
              </View>
              <TouchableOpacity
                onPress={syncNow}
                disabled={syncing}
                accessibilityRole="button"
                accessibilityLabel="Sync queued visits now"
                style={styles.queueAction}
              >
                <Text style={styles.queueActionLabel}>{syncing ? 'Syncing…' : 'Sync'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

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
              <Money value={totals.amount} compact style={styles.summaryValue} />
              <Text style={styles.summaryLabel}>Order value</Text>
            </View>
          </View>

          {visits.length === 0 && pending.length === 0 ? (
            <EmptyState
              icon="walk-outline"
              title="No visits logged today"
              message="Log a call as soon as you leave the clinic so the day closes cleanly."
              actionLabel={can('mr:visits') ? 'Log your first visit' : undefined}
              onAction={can('mr:visits') ? () => router.push('/mr/visits/new') : undefined}
            />
          ) : (
            visits.map(visit => (
              <TouchableOpacity
                key={visit._id}
                style={styles.card}
                disabled={!visit.doctorId}
                onPress={() => router.push(`/mr/doctors/${visit.doctorId}`)}
                accessibilityRole={visit.doctorId ? 'button' : undefined}
                accessibilityLabel={visit.doctorId ? `Open ${visit.doctorName} and their call history` : undefined}
              >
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
                    <Money value={Number(visit.orderAmount || 0)} compact style={styles.orderTag} />
                  ) : null}
                </View>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  queueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderRadius: Radius.md,
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  queueBody: { flex: 1, gap: Spacing.xs },
  queueTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  queueMeta: { ...Typography.caption, color: colors.text.secondary },
  queueAction: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm, paddingHorizontal: Spacing.sm },
  queueActionLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },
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
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  cardTitleGroup: { flex: 1, gap: Spacing.xs },
  doctorName: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  meta: { ...Typography.caption, color: colors.text.secondary },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orderTag: { ...Typography.caption, fontWeight: '600', color: colors.success },
});
