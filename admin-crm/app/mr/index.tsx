import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { EmptyState, MetricTile, Panel, StatusPill, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { api, MrDailyLog } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { formatMoneyAuto, formatTime } from '../../utils/format';
import { useToast } from '../../utils/ToastContext';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';

const TOUCH_TARGET = 56;

type MyDay = {
  summary?: Record<string, number>;
  nextVisit?: { doctorName?: string; clinicName?: string; city?: string } | null;
  followups?: { _id: string; doctorName?: string; outcome?: string; purpose?: string }[];
};

type Coverage = { coveragePercent?: number; covered?: number; totalAssigned?: number };

export default function MrHome() {
  const { user } = useAuth();
  const { can } = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [day, setDay] = useState<MyDay | null>(null);
  const [coverage, setCoverage] = useState<Coverage | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [todayLog, setTodayLog] = useState<MrDailyLog | null>(null);
  const [markingAttendance, setMarkingAttendance] = useState(false);
  const { showToast } = useToast();

  const mrId = user?.mrId;

  const dayBounds = () => {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date();
    to.setHours(23, 59, 59, 999);
    return { from: from.toISOString(), to: to.toISOString() };
  };

  const load = useCallback(async (isRefresh = false) => {
    if (!mrId) {
      setLoading(false);
      return;
    }
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError('');
    try {
      const { from, to } = dayBounds();
      const [nextDay, nextCoverage, attendance] = await Promise.all([
        api.requestJson<MyDay>(`/mr-field/${mrId}/my-day`),
        api.requestJson<Coverage>(`/mr-field/${mrId}/coverage`),
        api.getMrAttendance(mrId, from, to).catch(() => null),
      ]);
      setDay(nextDay);
      setCoverage(nextCoverage);
      const logs = Array.isArray(attendance) ? attendance : attendance?.items || [];
      setTodayLog(logs[0] || null);
    } catch (e: any) {
      setError(e?.message || 'Could not load your day.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mrId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const markAttendance = async () => {
    if (!mrId || markingAttendance) return;
    setMarkingAttendance(true);
    try {
      const checkedIn = Boolean(todayLog?.checkIn?.time);
      const log = checkedIn ? await api.mrCheckOut(mrId, {}) : await api.mrCheckIn(mrId, {});
      setTodayLog(log);
      showToast(checkedIn ? 'Checked out for today' : 'Checked in for today', 'success');
    } catch (e: any) {
      showToast(e?.message || 'Attendance could not be saved. Try again.', 'error');
    } finally {
      setMarkingAttendance(false);
    }
  };

  if (!mrId) {
    return (
      <View style={styles.screen}>
        <EmptyState
          icon="person-circle-outline"
          title="Your login is not linked to an MR record"
          message="Ask an administrator to link this account to your medical representative profile."
        />
      </View>
    );
  }

  if (loading) return <WorkspaceLoading title="Loading your day…" message="Fetching visits, coverage and follow-ups." />;
  if (error) return <WorkspaceError message={error} onRetry={() => load()} />;

  const summary = day?.summary || {};
  const visits = Number(summary.visits || summary.calls || 0);
  const followups = Number(summary.followups || summary.followUps || 0);
  const orders = Number(summary.pendingOrders || summary.orders || 0);
  const collections = Number(summary.totalPostedCollectionAmount || 0);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
    >
      <View style={styles.greeting}>
        <Text style={styles.hello}>Good day, {user?.name?.split(' ')[0] || 'there'}</Text>
        <Text style={styles.sub}>Here is where your day stands.</Text>
      </View>

      <View style={styles.metrics}>
        <MetricTile label="Visits today" value={String(visits)} icon="medkit-outline" tone="info" />
        <MetricTile label="Follow-ups" value={String(followups)} icon="repeat-outline" tone={followups ? 'warning' : 'success'} />
        <MetricTile label="Orders" value={String(orders)} icon="cart-outline" tone="primary" />
        <MetricTile label="Collections" value={formatMoneyAuto(collections)} icon="wallet-outline" tone="success" />
      </View>

      {can('mr:attendance') ? (
        <Panel
          title="Attendance"
          subtitle={todayLog?.checkOut?.time
            ? `Checked out at ${formatTime(todayLog.checkOut.time)}`
            : todayLog?.checkIn?.time
              ? `Checked in at ${formatTime(todayLog.checkIn.time)}`
              : 'Not marked yet today.'}
          action={(
            <TouchableOpacity
              style={styles.attendanceAction}
              onPress={markAttendance}
              disabled={markingAttendance || Boolean(todayLog?.checkOut?.time)}
              accessibilityRole="button"
              accessibilityLabel={todayLog?.checkIn?.time ? 'Check out for today' : 'Check in for today'}
              accessibilityState={{ disabled: markingAttendance || Boolean(todayLog?.checkOut?.time) }}
            >
              <Ionicons
                name={todayLog?.checkIn?.time ? 'log-out-outline' : 'log-in-outline'}
                size={18}
                color={todayLog?.checkOut?.time ? colors.text.muted : colors.primary}
              />
              <Text style={[styles.attendanceLabel, todayLog?.checkOut?.time && { color: colors.text.muted }]}>
                {todayLog?.checkOut?.time ? 'Day closed' : todayLog?.checkIn?.time ? 'Check out' : 'Check in'}
              </Text>
            </TouchableOpacity>
          )}
        >
          <Text style={styles.rowMeta}>
            Your day turns are recorded against this device's clock; a missed check-out can be corrected by your manager.
          </Text>
        </Panel>
      ) : null}

      {can('mr:visits') ? (
        <TouchableOpacity
          style={styles.primaryAction}
          onPress={() => router.push('/mr/visits/new')}
          accessibilityRole="button"
          accessibilityLabel="Log a visit"
        >
          <Ionicons name="add-circle-outline" size={22} color={colors.onPrimary} />
          <Text style={styles.primaryLabel}>Log a visit</Text>
        </TouchableOpacity>
      ) : null}

      <Panel title="Next visit" subtitle="The most immediate field action.">
        {day?.nextVisit ? (
          <View style={styles.row}>
            <View style={styles.rowIcon}><Ionicons name="navigate-outline" size={18} color={colors.primary} /></View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>{day.nextVisit.doctorName || 'Planned visit'}</Text>
              <Text style={styles.rowMeta}>{day.nextVisit.clinicName || day.nextVisit.city || 'No location recorded'}</Text>
            </View>
            <StatusPill label="Next" tone="info" />
          </View>
        ) : (
          <EmptyState icon="calendar-outline" title="Nothing scheduled" message="Your next planned call will appear here." />
        )}
      </Panel>

      <Panel
        title="Follow-ups due"
        subtitle="Conversations that need a response today."
        action={can('mr:visits') ? (
          <TouchableOpacity onPress={() => router.push('/mr/visits')} accessibilityRole="button" accessibilityLabel="Open all visits">
            <Text style={styles.link}>All visits</Text>
          </TouchableOpacity>
        ) : undefined}
      >
        {(day?.followups || []).length ? (day?.followups || []).map(item => (
          <View key={item._id} style={styles.row}>
            <View style={styles.rowIcon}><Ionicons name="repeat-outline" size={16} color={colors.text.muted} /></View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>{item.doctorName || 'Doctor'}</Text>
              <Text style={styles.rowMeta}>{item.outcome || item.purpose || 'Follow-up due'}</Text>
            </View>
          </View>
        )) : (
          <EmptyState icon="checkmark-circle-outline" title="No follow-ups due" />
        )}
      </Panel>

      <Panel title="Coverage" subtitle="Assigned accounts visited this cycle.">
        <View style={styles.coverageHeader}>
          <Text style={styles.coverageValue}>{coverage?.coveragePercent ?? 0}%</Text>
          <Text style={styles.rowMeta}>{coverage?.covered || 0} of {coverage?.totalAssigned || 0} accounts</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, Number(coverage?.coveragePercent || 0)))}%` }]} />
        </View>
      </Panel>
    </ScrollView>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  attendanceAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: 44,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
  },
  attendanceLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.xxl, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  greeting: { gap: Spacing.xs },
  hello: { ...Typography.h1, color: colors.text.primary },
  sub: { ...Typography.bodySm, color: colors.text.secondary },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  primaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minHeight: TOUCH_TARGET,
    borderRadius: Radius.md,
    backgroundColor: colors.primary,
  },
  primaryLabel: { ...Typography.body, fontWeight: '600', color: colors.onPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    backgroundColor: colors.bg.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 1 },
  rowTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  rowMeta: { ...Typography.caption, color: colors.text.secondary },
  link: { ...Typography.caption, fontWeight: '600', color: colors.primary },
  coverageHeader: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  coverageValue: { ...Typography.display, color: colors.text.primary },
  progressTrack: { height: 8, borderRadius: Radius.xs, backgroundColor: colors.bg.secondary, overflow: 'hidden', marginTop: Spacing.sm },
  progressFill: { height: 8, borderRadius: Radius.xs, backgroundColor: colors.primary },
});
