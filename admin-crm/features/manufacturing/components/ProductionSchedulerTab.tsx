import { formatDate } from '../../../utils/format';
import { StatusPill, EmptyState } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import React from 'react';
import { View, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { Radius, Spacing } from '../../../constants/theme';

interface Props {
  mfgAnalytics: any;
  onOpenBMR: (id: string) => void;
  getStatusColor: (status: string) => string;
}

const ProductionSchedulerTab = React.memo(function ProductionSchedulerTab({
  mfgAnalytics, onOpenBMR, getStatusColor
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <View style={styles.tabContent}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Visual Batch Timeline</Text>
      </View>

      {mfgAnalytics?.timeline && mfgAnalytics.timeline.length > 0 ? (
        <View style={{ gap: Spacing.compact }}>
          {mfgAnalytics.timeline.map((run: any) => {
            const start = formatDate(run.startDate, 'dayNumeric');
            const end = run.endDate ? formatDate(run.endDate, 'dayNumeric') : 'In Progress';
            const statusColor = getStatusColor(run.status);
            return (
              <View key={run.id} style={[styles.card, { borderLeftColor: statusColor, borderLeftWidth: 5, padding: Spacing.md }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm, alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: Spacing.sm }}>
                    <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary }}>Batch: {run.batchNo}</Text>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xxs }}>{run.productName}</Text>
                  </View>
                  <StatusPill  label={<>{run.status.toUpperCase()}</>} textStyle={{ ...Typography.eyebrow, color: statusColor, fontWeight: '600' }} />
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: Spacing.sm, padding: Spacing.compact, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                  <View>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' }}>Planned qty</Text>
                    <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xxs }}>{run.plannedQty} units</Text>
                  </View>
                  <View>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' }}>Actual yield</Text>
                    <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.xxs }}>{run.actualYieldQty || '-'} units</Text>
                  </View>
                  <View>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' }}>Timeframe</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.primary, marginTop: Spacing.xxs }}>{start}  {end}</Text>
                  </View>
                </View>

                {/* Current Active Stage & Timeline Warnings */}
                {run.status === 'in_progress' && (() => {
                  const activeStage = run.stages?.find((s: any) => s.status === 'in_progress');
                  if (!activeStage) return null;
                  const targetDate = activeStage.targetCompletionDate ? new Date(activeStage.targetCompletionDate) : null;
                  const isOverdue = targetDate ? new Date() > targetDate : false;
                  let daysDiff = 0;
                  if (targetDate) {
                    const timeDiff = new Date().getTime() - targetDate.getTime();
                    daysDiff = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
                  }
                  return (
                    <View style={{ padding: Spacing.snug, backgroundColor: isOverdue ? colors.danger + '08' : colors.primary + '08', borderRadius: Radius.sm, borderWidth: 1, borderColor: isOverdue ? colors.danger : colors.primary + '20', marginBottom: Spacing.sm, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flex: 1, marginRight: Spacing.sm }}>
                        <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                          Active Stage: <Text style={{ color: colors.text.primary }}>{activeStage.name}</Text>
                        </Text>
                        {targetDate && (
                          <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs }}>
                            Target Completion: {formatDate(targetDate)} ({activeStage.targetDurationDays} day{activeStage.targetDurationDays > 1 ? 's' : ''})
                          </Text>
                        )}
                      </View>
                      {targetDate && (
                        <StatusPill  label={<>
                            {isOverdue ? `OVERDUE BY ${daysDiff} DAYS` : 'ON TRACK'}
                          </>} textStyle={{ ...Typography.eyebrow, color: isOverdue ? colors.danger : colors.success }} />
                      )}
                    </View>
                  );
                })()}

                {/* Mini Visual Process Flow Stepper */}
                {run.stages && run.stages.length > 0 && (
                  <View style={{ marginTop: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.snug }}>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.tight }}>PROCESS FLOW STAGES:</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.xs }}>
                      {run.stages.map((st: any, idx: number) => {
                        const isDone = st.status === 'completed' || st.status === 'skipped';
                        const isCurrent = st.status === 'in_progress';
                        const isFailed = st.status === 'failed';
                        let dotColor = colors.border;
                        if (isDone) dotColor = colors.success;
                        else if (isCurrent) dotColor = colors.primary;
                        else if (isFailed) dotColor = colors.danger;

                        return (
                          <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                            <View style={{ width: 8, height: 8, borderRadius: Radius.xs, backgroundColor: dotColor }} />
                            <Text style={{ ...Typography.eyebrow, fontWeight: isCurrent ? '700' : '400', color: isCurrent ? colors.text.primary : colors.text.secondary }}>
                              {st.name}
                            </Text>
                            {idx < run.stages.length - 1 && (
                              <Ionicons name="arrow-forward" size={8} color={colors.text.muted} />
                            )}
                          </View>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                {run.status === 'completed' && (
                  <TouchableOpacity
                    style={[styles.outlineBtn, { minHeight: 44, justifyContent: 'center', marginTop: Spacing.compact, alignSelf: 'flex-start', paddingVertical: Spacing.tight, paddingHorizontal: Spacing.compact }]}
                    onPress={() => onOpenBMR(run.id)}
                  >
                    <Ionicons name="document-text-outline" size={14} color={colors.primary} />
                    <Text style={[styles.outlineBtnText, { ...Typography.bodySm }]}>Generate BMR Report</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      ) : (
        <EmptyState title={<>No active or completed production timeline found.</>}  />
      )}
    </View>
  );
});
export default ProductionSchedulerTab;
