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
import { Radius, Spacing, withAlpha } from '../../../constants/theme';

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
        <View style={styles.gapCompact2}>
          {mfgAnalytics.timeline.map((run: any) => {
            const start = formatDate(run.startDate, 'dayNumeric');
            const end = run.endDate ? formatDate(run.endDate, 'dayNumeric') : 'In Progress';
            const statusColor = getStatusColor(run.status);
            return (
              <View key={run.id} style={[styles.card, { padding: Spacing.lg }]}>
                <View style={styles.rowBetweenMarginBottomSmCenter}>
                  <View style={styles.fillMarginRightSm}>
                    <Text style={styles.h3Strong2}>Batch: {run.batchNo}</Text>
                    <Text style={styles.bodySmColorSecondaryMarginTopXxs}>{run.productName}</Text>
                  </View>
                  <StatusPill  label={<>{run.status.toUpperCase()}</>} textStyle={{ ...Typography.eyebrow, color: statusColor, fontWeight: '600' }} />
                </View>

                <View style={styles.itemRow}>
                  <View>
                    <Text style={styles.eyebrowColorSecondaryFontWeight600}>Planned qty</Text>
                    <Text style={styles.bodyFontWeight600ColorPrimaryMarginTopXxs}>{run.plannedQty} units</Text>
                  </View>
                  <View>
                    <Text style={styles.eyebrowColorSecondaryFontWeight600}>Actual yield</Text>
                    <Text style={styles.bodyFontWeight600ColorPrimaryMarginTopXxs}>{run.actualYieldQty || '-'} units</Text>
                  </View>
                  <View>
                    <Text style={styles.eyebrowColorSecondaryFontWeight600}>Timeframe</Text>
                    <Text style={styles.captionColorPrimaryMarginTopXxs}>{start}  {end}</Text>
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
                    <View style={{ padding: Spacing.md, backgroundColor: isOverdue ? withAlpha(colors.danger, 0.031) : withAlpha(colors.primary, 0.031), borderRadius: Radius.sm, borderWidth: 1, borderColor: isOverdue ? colors.danger : withAlpha(colors.primary, 0.125), marginBottom: Spacing.sm, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={styles.fillMarginRightSm}>
                        <Text style={styles.captionSecondary}>
                          Active Stage: <Text style={styles.colorPrimary}>{activeStage.name}</Text>
                        </Text>
                        {targetDate && (
                          <Text style={styles.eyebrowColorMutedMarginTopXxs}>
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
                  <View style={styles.sectionSeparator}>
                    <Text style={styles.eyebrowColorSecondaryMarginBottomTight}>PROCESS FLOW STAGES:</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noShrink} contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.xs }}>
                      {run.stages.map((st: any, idx: number) => {
                        const isDone = st.status === 'completed' || st.status === 'skipped';
                        const isCurrent = st.status === 'in_progress';
                        const isFailed = st.status === 'failed';
                        let dotColor = colors.border;
                        if (isDone) dotColor = colors.success;
                        else if (isCurrent) dotColor = colors.primary;
                        else if (isFailed) dotColor = colors.danger;

                        return (
                          <View key={idx} style={styles.rowCenterTight}>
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
                    style={[styles.outlineBtn, { minHeight: 44, justifyContent: 'center', marginTop: Spacing.md, alignSelf: 'flex-start', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md }]}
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
