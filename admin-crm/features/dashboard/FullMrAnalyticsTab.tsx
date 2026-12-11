import { formatNumber } from '../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, MrDashboardSummary } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { getDashboardDateBounds } from '../../utils/dashboardDateRanges';
import { MetricTile, Panel } from '../../components/WorkspacePrimitives';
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
      <View style={styles.loadingBox}>
        {loadError ? (
          <>
            <Text style={styles.errorText}>{loadError}</Text>
            <TouchableOpacity onPress={() => { void loadData(); }} activeOpacity={0.7} style={styles.retryLink}>
              <Text style={styles.retryLinkText}>Retry</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Loading MR Field Analytics...</Text>
          </>
        )}
      </View>
    );
  }

  const { mrs: mrData, totals } = mrDashboard;

  return (
    <View style={styles.stack}>
      {loadError ? (
        <Panel title="MR field analytics may be out of date" subtitle={loadError}>
          <TouchableOpacity onPress={() => { void loadData(); }} activeOpacity={0.7} style={styles.inlineRetry}>
            <Text style={styles.retryLinkText}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}
      {/* Quick Navigation Banner to MR Attendance & Field Logs */}
      <View style={styles.banner}>
        <View style={styles.bannerCopy}>
          <View style={styles.bannerIcon}>
            <Ionicons name="location" size={20} color={colors.onPrimary} />
          </View>
          <View style={styles.fill}>
            <Text style={styles.bannerTitle}>MR Daily Attendance & GPS Logs</Text>
            <Text style={styles.bannerText}>Inspect live check-ins, check-outs, odometer distance & map coordinates</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.bannerCta}
          onPress={() => router.push('/medicalreps')}
          activeOpacity={0.8}
        >
          <Ionicons name="footsteps-outline" size={16} color={colors.onPrimary} />
          <Text style={styles.bannerCtaText}>View GPS Attendance</Text>
        </TouchableOpacity>
      </View>

      {/* Date Window Controls */}
      <View style={styles.windowBar}>
        <View style={styles.windowLabelRow}>
          <Ionicons name="calendar-outline" size={16} color={colors.primary} />
          <Text style={styles.windowLabel}>Performance Window:</Text>
        </View>
        <View style={styles.windowTabs}>
          {[
            { id: 'thisMonth', label: 'This Month' },
            { id: 'lastMonth', label: 'Last Month' },
            { id: 'thisQuarter', label: 'This Quarter' }
          ].map(d => (
            <Pressable
              key={d.id}
              style={[styles.windowTab, dateRange === d.id && styles.windowTabActive]}
              onPress={() => setDateRange(d.id as typeof dateRange)}
              accessibilityRole="button"
              accessibilityLabel={`${d.label} performance window`}
              accessibilityState={{ selected: dateRange === d.id }}
            >
              <Text style={[styles.windowTabText, dateRange === d.id && styles.windowTabTextActive]}>
                {d.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* KPI Cards */}
      <View style={styles.kpiRow}>
        <MetricTile label="Doctor visits" value={String(totals.visits)} helper="Field visits logged" icon="people-outline" tone="primary" />
        <MetricTile label="Booked orders" value={String(totals.orders)} helper="Orders booked in window" icon="cart-outline" tone="success" />
        <MetricTile label="Total order value" value={`₹${formatNumber(totals.orderValue || 0)}`} helper="Value of booked orders" icon="cash-outline" tone="warning" />
        <MetricTile label="Expenses submitted" value={`₹${formatNumber(totals.expenses || 0)}`} helper="Claims raised" icon="receipt-outline" tone="danger" />
        <MetricTile label="Distance covered" value={`${(totals.distance || 0).toFixed(0)} km`} helper="Odometer total" icon="speedometer-outline" tone="info" />
      </View>

      {/* Individual MR Performance Cards */}
      <View style={styles.repList}>
        <Text style={styles.repListTitle}>
          MR INDIVIDUAL PERFORMANCE & ROI ({mrData.length} ACTIVE REPS)
        </Text>

        {mrData.map(m => {
          const roi = m.expenses > 0 ? (((m.orderValue - m.expenses) / m.expenses) * 100).toFixed(0) : '100+';
          const targetAchievement = m.monthlyTarget > 0 ? Math.min(100, Math.round((m.orderValue / m.monthlyTarget) * 100)) : 0;

          return (
            <View key={m._id} style={styles.repCard}>
              <View style={styles.repHeader}>
                <View style={styles.repIdentity}>
                  <View style={styles.repAvatar}>
                    <Text style={styles.repAvatarText}>{m.name.charAt(0)}</Text>
                  </View>
                  <View>
                    <Text style={styles.repName}>{m.name}</Text>
                    <Text style={styles.repMeta}>{m.territory || 'Headquarters'} • Target: ₹{formatNumber((m.monthlyTarget || 0))}</Text>
                  </View>
                </View>
                <View style={[styles.roiPill, Number(roi) > 0 && styles.roiPillPositive]}>
                  <Text style={[styles.roiText, Number(roi) > 0 && styles.roiTextPositive]}>
                    ROI: {roi}%
                  </Text>
                </View>
              </View>

              {/* Progress Bar */}
              <View style={styles.progressBlock}>
                <View style={styles.progressLabels}>
                  <Text style={styles.progressLabel}>Monthly target progress</Text>
                  <Text style={styles.progressValue}>{targetAchievement}% Achieved</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, targetAchievement >= 100 && styles.progressFillComplete, { width: `${targetAchievement}%` }]} />
                </View>
              </View>

              {/* Metrics Grid */}
              <View style={styles.metricStrip}>
                <View style={styles.metricCell}>
                  <Text style={styles.metricCellValue}>{m.visits}</Text>
                  <Text style={styles.metricCellLabel}>Visits</Text>
                </View>
                <View style={styles.metricCell}>
                  <Text style={styles.metricCellValue}>{m.orders}</Text>
                  <Text style={styles.metricCellLabel}>Orders</Text>
                </View>
                <View style={styles.metricCell}>
                  <Text style={[styles.metricCellValue, styles.metricCellValueSuccess]}>₹{formatNumber((m.orderValue || 0))}</Text>
                  <Text style={styles.metricCellLabel}>Sales</Text>
                </View>
                <View style={styles.metricCell}>
                  <Text style={[styles.metricCellValue, styles.metricCellValueDanger]}>₹{formatNumber((m.expenses || 0))}</Text>
                  <Text style={styles.metricCellLabel}>Expenses</Text>
                </View>
                <View style={styles.metricCell}>
                  <Text style={[styles.metricCellValue, styles.metricCellValueInfo]}>{m.totalDistance.toFixed(0)} km</Text>
                  <Text style={styles.metricCellLabel}>Distance</Text>
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}
