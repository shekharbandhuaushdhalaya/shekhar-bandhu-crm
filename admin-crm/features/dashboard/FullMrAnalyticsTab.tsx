import { formatNumber } from '../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { api, MrDashboardSummary } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { getDashboardDateBounds } from '../../utils/dashboardDateRanges';
import { Panel } from '../../components/WorkspacePrimitives';
import { createStyles } from './dashboardStyles';

export default function FullMrAnalyticsTab() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [mrDashboard, setMrDashboard] = useState<MrDashboardSummary | null>(null);
  const [dateRange, setDateRange] = useState<'thisMonth' | 'lastMonth' | 'thisQuarter'>('thisMonth');
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadRequestSequence = useRef(0);

  const loadData = useCallback(async () => {
    const requestId = ++loadRequestSequence.current;
    try {
      const { from, to } = getDashboardDateBounds(dateRange);
      const data = await api.getMrDashboard(from, to);
      if (requestId !== loadRequestSequence.current) return;
      setMrDashboard(data);
      setLoadError(null);
    } catch (error) {
      if (requestId !== loadRequestSequence.current) return;
      console.error('Error loading MR field analytics:', error);
      setLoadError('MR field analytics could not be loaded. Check your connection and try again.');
    }
  }, [dateRange]);

  useEffect(() => {
    void loadData();
    return () => {
      loadRequestSequence.current += 1;
    };
  }, [loadData]);

  if (!mrDashboard) {
    return (
      <View style={{ padding: Spacing.loose, alignItems: 'center', gap: Spacing.snug }}>
        {loadError ? (
          <>
            <Text style={{ ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' }}>{loadError}</Text>
            <TouchableOpacity onPress={() => { void loadData(); }} activeOpacity={0.7} style={{ padding: Spacing.sm }}>
              <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>Loading MR Field Analytics...</Text>
          </>
        )}
      </View>
    );
  }

  const { mrs: mrData, totals } = mrDashboard;

  return (
    <View style={{ gap: Spacing.md }}>
      {loadError ? (
        <Panel title="MR field analytics may be out of date" subtitle={loadError}>
          <TouchableOpacity onPress={() => { void loadData(); }} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.compact }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '600' }}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}
      {/* Quick Navigation Banner to MR Attendance & Field Logs */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.primary + '10', padding: Spacing.airy, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.primary + '30', flexWrap: 'wrap', gap: Spacing.snug }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, flex: 1, minWidth: 240 }}>
          <View style={{ width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="location" size={20} color={colors.onPrimary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>MR Daily Attendance & GPS Logs</Text>
            <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Inspect live check-ins, check-outs, odometer distance & map coordinates</Text>
          </View>
        </View>

        <TouchableOpacity
          style={{
            backgroundColor: colors.primary,
            paddingHorizontal: Spacing.airy,
            paddingVertical: Spacing.sm,
            borderRadius: Radius.md,
            flexDirection: 'row',
            alignItems: 'center',
            gap: Spacing.tight
          }}
          onPress={() => router.push('/medicalreps')}
          activeOpacity={0.8}
        >
          <Ionicons name="footsteps-outline" size={16} color={colors.onPrimary} />
          <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' }}>View GPS Attendance</Text>
        </TouchableOpacity>
      </View>

      {/* Date Window Controls */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.card, padding: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
          <Ionicons name="calendar-outline" size={16} color={colors.primary} />
          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Performance Window:</Text>
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: colors.bg.primary, padding: Spacing.xxs, borderRadius: Radius.sm, gap: Spacing.xs }}>
          {[
            { id: 'thisMonth', label: 'This Month' },
            { id: 'lastMonth', label: 'Last Month' },
            { id: 'thisQuarter', label: 'This Quarter' }
          ].map(d => (
            <Pressable
              key={d.id}
              style={{
                paddingHorizontal: Spacing.compact,
                paddingVertical: Spacing.tight,
                borderRadius: Radius.sm,
                backgroundColor: dateRange === d.id ? colors.primary : 'transparent'
              }}
              onPress={() => setDateRange(d.id as typeof dateRange)}
              accessibilityRole="button"
              accessibilityLabel={`${d.label} performance window`}
              accessibilityState={{ selected: dateRange === d.id }}
            >
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: dateRange === d.id ? colors.onPrimary : colors.text.secondary }}>
                {d.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* KPI Cards */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.compact }}>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.primary + '30' }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Doctor visits</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.primary, marginTop: Spacing.xs }}>{totals.visits}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.success + '30' }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Booked orders</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.success, marginTop: Spacing.xs }}>{totals.orders}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.warning + '30' }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Total order value</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.warning, marginTop: Spacing.xs }}>₹{formatNumber((totals.orderValue || 0))}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.danger + '30' }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Expenses submitted</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.danger, marginTop: Spacing.xs }}>₹{formatNumber((totals.expenses || 0))}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.airy, borderWidth: 1, borderColor: colors.info + '30' }}>
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Distance covered</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.info, marginTop: Spacing.xs }}>{(totals.distance || 0).toFixed(0)} <Text style={{ ...Typography.body }}>km</Text></Text>
        </View>
      </View>

      {/* Individual MR Performance Cards */}
      <View style={{ gap: Spacing.compact }}>
        <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>
          MR INDIVIDUAL PERFORMANCE & ROI ({mrData.length} ACTIVE REPS)
        </Text>

        {mrData.map(m => {
          const roi = m.expenses > 0 ? (((m.orderValue - m.expenses) / m.expenses) * 100).toFixed(0) : '100+';
          const targetAchievement = m.monthlyTarget > 0 ? Math.min(100, Math.round((m.orderValue / m.monthlyTarget) * 100)) : 0;

          return (
            <View key={m._id} style={{ backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.snug }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug }}>
                  <View style={{ width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary + '18', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ ...Typography.body, fontWeight: '600', color: colors.primary }}>{m.name.charAt(0)}</Text>
                  </View>
                  <View>
                    <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>{m.name}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary }}>{m.territory || 'Headquarters'} • Target: ₹{formatNumber((m.monthlyTarget || 0))}</Text>
                  </View>
                </View>
                <View style={{ backgroundColor: Number(roi) > 0 ? colors.success + '18' : colors.warning + '18', paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: 12 }}>
                  <Text style={{ ...Typography.caption, color: Number(roi) > 0 ? colors.success : colors.warning }}>
                    ROI: {roi}%
                  </Text>
                </View>
              </View>

              {/* Progress Bar */}
              <View style={{ marginBottom: Spacing.compact }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xs }}>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Monthly target progress</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.primary }}>{targetAchievement}% Achieved</Text>
                </View>
                <View style={{ height: 6, backgroundColor: colors.border, borderRadius: Radius.xs, overflow: 'hidden' }}>
                  <View style={{ width: `${targetAchievement}%`, height: '100%', backgroundColor: targetAchievement >= 100 ? colors.success : colors.primary }} />
                </View>
              </View>

              {/* Metrics Grid */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.bg.primary, padding: Spacing.snug, borderRadius: Radius.md }}>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{m.visits}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Visits</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{m.orders}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Orders</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>₹{formatNumber((m.orderValue || 0))}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Sales</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.danger }}>₹{formatNumber((m.expenses || 0))}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Expenses</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.info }}>{m.totalDistance.toFixed(0)} km</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Distance</Text>
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
