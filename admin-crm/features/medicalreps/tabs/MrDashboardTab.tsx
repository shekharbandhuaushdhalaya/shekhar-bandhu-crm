import { WorkspaceTabs, WorkspaceLoading, WorkspaceError, StatusPill, EmptyState, WorkspaceTransition } from '../../../components/WorkspacePrimitives';
import { View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions, Platform, FlatList } from 'react-native';
import { formatDate, formatMoneyAuto, formatNumber } from '../../../utils/format';
import type, { Dispatch, SetStateAction } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../medicalRepStyles';
import { api, MedicalRepresentative, MrDailyLog, MrVisit, MrAssignment, Doctor, MrExpense, MrDashboardSummary, Product } from '../../../utils/api';
interface Props {
  activityErrors: Partial<Record<'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>;
  dashboard: MrDashboardSummary | null;
  dateRange: string;
  loadDashboard: any;
  onRefresh: any;
  refreshing: boolean;
  setDateRange: (value: string) => void;
}

export default function MrDashboardTab({
activityErrors, dashboard, dateRange, loadDashboard, onRefresh, refreshing, setDateRange
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);


    if (!dashboard) {
      return activityErrors.dashboard
        ? <WorkspaceError message={activityErrors.dashboard} onRetry={loadDashboard} />
        : <View style={styles.loadingBox}><WorkspaceLoading /></View>;
    }
    const { mrs: mrData, totals } = dashboard;
    return (
      <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        {activityErrors.dashboard ? <WorkspaceError message={activityErrors.dashboard} onRetry={loadDashboard} /> : null}
        {/* Hero Filter Controls */}
        <View style={styles.heroFilterBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
            <Ionicons name="calendar-outline" size={16} color={colors.primary} />
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Performance Window:</Text>
          </View>
          <View style={styles.segmentedControl}>
            {[
              { id: 'thisMonth', label: 'This Month' },
              { id: 'lastMonth', label: 'Last Month' },
              { id: 'thisQuarter', label: 'This Quarter' }
            ].map(d => (
              <TouchableOpacity
                key={d.id}
                style={[styles.segmentedBtn, dateRange === d.id && styles.segmentedBtnActive]}
                onPress={() => setDateRange(d.id)}
                activeOpacity={0.7}
              >
                <Text style={[styles.segmentedBtnText, dateRange === d.id && styles.segmentedBtnTextActive]}>{d.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Hero KPI Cards */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <View style={styles.kpiIconBadge}>
              <Ionicons name="medkit" size={20} color={colors.primary} />
            </View>
            <View>
              <Text style={styles.kpiLabel}>Doctor visits</Text>
              <Text style={[styles.kpiValue, { color: colors.primary }]}>{totals.visits}</Text>
            </View>
          </View>

          <View style={styles.kpiCard}>
            <View style={styles.kpiIconBadge}>
              <Ionicons name="cart" size={20} color={colors.success} />
            </View>
            <View>
              <Text style={styles.kpiLabel}>Order enquiries</Text>
              <Text style={[styles.kpiValue, { color: colors.success }]}>{totals.orders}</Text>
            </View>
          </View>

          <View style={styles.kpiCard}>
            <View style={styles.kpiIconBadge}>
              <Ionicons name="cash" size={20} color={colors.warning} />
            </View>
            <View>
              <Text style={styles.kpiLabel}>Net invoiced sales</Text>
              <Text style={[styles.kpiValue, { color: colors.warning }]}>₹{formatNumber((totals.orderValue || 0))}</Text>
            </View>
          </View>

          <View style={styles.kpiCard}>
            <View style={styles.kpiIconBadge}>
              <Ionicons name="wallet-outline" size={20} color={colors.danger} />
            </View>
            <View>
              <Text style={styles.kpiLabel}>Approved expenses</Text>
              <Text style={[styles.kpiValue, { color: colors.danger }]}>₹{formatNumber((totals.expenses || 0))}</Text>
            </View>
          </View>

          <View style={styles.kpiCard}>
            <View style={styles.kpiIconBadge}>
              <Ionicons name="navigate-outline" size={20} color={colors.info} />
            </View>
            <View>
              <Text style={styles.kpiLabel}>Distance covered</Text>
              <Text style={[styles.kpiValue, { color: colors.info }]}>{(totals.distance || 0).toFixed(0)} <Text style={{ ...Typography.body }}>km</Text></Text>
            </View>
          </View>
        </View>

        {/* MR Performance Breakdown */}
        {mrData.length === 0 ? (
          <EmptyState title={<>No Activity Records</>} message={<>No doctor visits or field logs recorded for the selected window.</>} />
        ) : (
          <View style={{ marginTop: Spacing.md }}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Field performance</Text>
              <Text style={styles.sectionSubtitle}>{mrData.length} Representatives Active</Text>
            </View>

            {mrData.map(m => {
              const targetAchievement = m.monthlyTarget > 0 ? Math.min(100, Math.round((m.orderValue / m.monthlyTarget) * 100)) : null;
              return (
                <View key={m._id} style={styles.performanceCard}>
                  <View style={styles.performanceCardHeader}>
                    <View style={[styles.avatarLarge, { backgroundColor: colors.primary + '15', borderColor: colors.primary }]}>
                      <Text style={[styles.avatarLargeText, { color: colors.primary }]}>{m.name.charAt(0)}</Text>
                    </View>

                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text style={styles.mrNameText}>{m.name}</Text>
                        <StatusPill label="ROI unavailable — cost policy incomplete" textStyle={[styles.roiBadgeText, { color: colors.warning }]} />
                      </View>
                      <Text style={styles.mrSubText}>
                        {m.territory || 'Headquarters'}  •  Target: <Text style={{ fontWeight: '600', color: colors.text.primary }}>{m.monthlyTarget > 0 ? formatMoneyAuto(m.monthlyTarget) : 'Not configured'}</Text>
                      </Text>
                    </View>
                  </View>

                  {/* Target Achievement Progress Bar */}
                  <View style={{ marginTop: Spacing.compact, marginBottom: Spacing.compact }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xs }}>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>Monthly target progress</Text>
                      <Text style={{ ...Typography.caption, color: colors.primary }}>{targetAchievement === null ? 'Not configured' : `${targetAchievement}% Achieved`}</Text>
                    </View>
                    <View style={styles.progressBarTrack}>
                      <View style={[styles.progressBarFill, { width: `${targetAchievement ?? 0}%`, backgroundColor: targetAchievement !== null && targetAchievement >= 100 ? colors.success : colors.primary }]} />
                    </View>
                  </View>

                  {/* Stat Metrics Grid */}
                  <View style={styles.statsGrid}>
                    <View style={styles.statGridCell}>
                      <Text style={styles.statGridValue}>{m.visits}</Text>
                      <Text style={styles.statGridLabel}>Visits</Text>
                    </View>
                    <View style={styles.statGridCell}>
                      <Text style={styles.statGridValue}>{m.orders}</Text>
                      <Text style={styles.statGridLabel}>Orders</Text>
                    </View>
                    <View style={styles.statGridCell}>
                      <Text style={[styles.statGridValue, { color: colors.success }]}>₹{formatNumber((m.orderValue || 0))}</Text>
                      <Text style={styles.statGridLabel}>Net invoiced sales</Text>
                    </View>
                    <View style={styles.statGridCell}>
                      <Text style={[styles.statGridValue, { color: colors.danger }]}>₹{formatNumber((m.expenses || 0))}</Text>
                      <Text style={styles.statGridLabel}>Expenses</Text>
                    </View>
                    <View style={styles.statGridCell}>
                      <Text style={styles.statGridValue}>{m.daysWorked}</Text>
                      <Text style={styles.statGridLabel}>Days Field</Text>
                    </View>
                    <View style={styles.statGridCell}>
                      <Text style={styles.statGridValue}>{m.totalDistance.toFixed(0)} km</Text>
                      <Text style={styles.statGridLabel}>GPS Dist.</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    );
  
}
