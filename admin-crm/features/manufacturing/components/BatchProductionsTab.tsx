import { formatDate } from '../../../utils/format';
import { StatusPill } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import React from 'react';
import { useRouter } from 'expo-router';
import { View, ScrollView, Platform, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { createStyles } from '../manufacturingStyles';
import { HelpTooltip } from '../../../components/HelpTooltip';
import { Radius, Spacing } from '../../../constants/theme';

interface Props {
  batches: any[];
  products: any[];
  warehouses: any[];
  expandedBatchIds: Record<string, boolean>;
  toggleBatchExpanded: (id: string) => void;
  onStartProductionBatch: () => void;
  onTraceBatch: (batchNo: string) => void;
  onAdvanceStage: (batchId: string, idx: number) => void;
  onSkipStage: (batchId: string, idx: number) => void;
  onFailStage: (batchId: string, idx: number) => void;
  onDeleteBatchDoc: (batchId: string, docUrl: string) => void;
  onUploadBatchDoc: (batchId: string) => void;
  onOpenBMR: (batchId: string) => void;
  onOpenCockpit: (batchId: string) => void;
  onOpenCoA?: (batchId: string) => void;
  onCancelProduction: (batchId: string) => void;
  onQcSignOff: (batch: any) => void;
  onOpenQcWorkflow: (batch: any) => void;
  isIntegerQty: (unit: string, category: string) => boolean;
  getStatusColor: (status: string) => string;
}

const BatchProductionsTab = React.memo(function BatchProductionsTab({
  batches, products, warehouses, expandedBatchIds, toggleBatchExpanded,
  onStartProductionBatch, onTraceBatch, onAdvanceStage, onSkipStage, onFailStage,
  onDeleteBatchDoc, onUploadBatchDoc, onOpenBMR, onOpenCockpit, onOpenCoA, onCancelProduction, onQcSignOff, onOpenQcWorkflow,
  isIntegerQty, getStatusColor
}: Props) {
  const router = useRouter();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);

  return (
    <View style={styles.tabContent}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Active & Finished Production Runs</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={onStartProductionBatch}>
          <Ionicons name="play-outline" size={16} color={colors.onPrimary} />
          <Text style={styles.primaryBtnText}>Start Production Batch</Text>
        </TouchableOpacity>
      </View>

      {batches.map(batch => {
        const isFinished = batch.status === 'completed';
        const isCancelled = batch.status === 'cancelled';
        const isInProgress = batch.status === 'in_progress';
        const isQcHold = batch.status === 'qc_hold';

        const productPrice = batch.productId && typeof batch.productId === 'object' ? batch.productId.price || 0 : 0;
        const hasCosting = batch.rawMaterialCost !== undefined;
        const hasUnitCost = isFinished && batch.unitProductionCost !== undefined && batch.unitProductionCost > 0;
        const grossMargin = hasUnitCost && productPrice > 0 && batch.unitProductionCost !== undefined
          ? Math.max(0, ((productPrice - batch.unitProductionCost) / productPrice) * 100)
          : 0;

        return (
          <View key={batch._id} style={[styles.card, { marginBottom: Spacing.compact }]}>
            <View style={styles.batchCardHeader}>
              <View>
                <Text style={styles.batchTitle}>
                  {batch.productId && typeof batch.productId === 'object' ? batch.productId.name : 'Product'}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                  <Text style={styles.batchSubNo}>Batch No: {batch.batchNo} {batch.manufacturingUnitName ? `· Unit: ${batch.manufacturingUnitName}` : ''}</Text>
                  <TouchableOpacity style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }} onPress={() => onTraceBatch(batch.batchNo)}>
                    <Ionicons name="git-network-outline" size={13} color={colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>
              <StatusPill  label={<>
                  {batch.status.toUpperCase()}
                </>} color={getStatusColor(batch.status)} />
            </View>

            {/* Planned Sizes (multi-size batch) */}
            {(batch.plannedYields || []).length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.tight, marginBottom: Spacing.xs }}>
                {(batch.plannedYields || []).map((py: any, idx: number) => {
                  const pId = typeof py.productId === 'object' ? py.productId._id || py.productId : py.productId;
                  const prod = products.find(p => p._id === pId);
                  return (
                    <View key={idx} style={{ backgroundColor: colors.primary + '15', borderRadius: Radius.xs, paddingHorizontal: Spacing.sm, paddingVertical: 3 }}>
                      <Text style={{ ...Typography.eyebrow, color: colors.primary }}>
                        {prod ? `${prod.size || prod.name}` : '?'}: {py.plannedQty}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Essential Key Metrics Bar */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.compact, backgroundColor: colors.bg.secondary, padding: Spacing.snug, borderRadius: Radius.sm, marginVertical: Spacing.sm }}>
              <View style={{ flex: 1, minWidth: 90 }}>
                <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Output qty</Text>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                  {isFinished ? `${batch.actualYieldQty} / ${batch.plannedQty} Pcs` : `${batch.plannedQty} Pcs`}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 100 }}>
                <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Total cost</Text>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.warning }}>
                  ₹{((batch.rawMaterialCost || 0) + (batch.overheadCost || 0)).toFixed(2)}
                  {hasUnitCost ? ` (₹${batch.unitProductionCost?.toFixed(2)}/pc)` : ''}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 90 }}>
                <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Started</Text>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }}>
                  {batch.startDate ? formatDate(batch.startDate) : '—'}
                </Text>
              </View>
              {batch.qcPassedBy ? (
                <View style={{ flex: 1, minWidth: 110 }}>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>QC inspector</Text>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }} numberOfLines={1}>
                     {batch.qcPassedBy}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Full-Width Connected Timeline Stepper */}
            {batch.stages && batch.stages.length > 0 && (
              <View style={{ marginVertical: Spacing.compact, width: '100%' }}>
                <View style={{ position: 'relative', width: '100%', paddingHorizontal: Spacing.snug, minHeight: 65 }}>
                  {/* Background & Active Progress Connecting Lines (Strictly bounded between first and last dot center) */}
                  {(() => {
                    const N = batch.stages.length;
                    if (N < 2) return null;
                    const stepPct = 100 / N;
                    const startLeftPct = stepPct / 2;
                    const totalLineWidthPct = ((N - 1) / N) * 100;

                    const lastDoneIdx = batch.stages.reduce((acc: number, s: any, i: number) => (s.status === 'completed' || s.status === 'skipped' || s.status === 'in_progress') ? i : acc, 0);
                    const activeWidthPct = (lastDoneIdx / (N - 1)) * totalLineWidthPct;

                    return (
                      <>
                        {/* Background Line */}
                        <View style={{
                          position: 'absolute',
                          top: 11,
                          left: `${startLeftPct}%`,
                          width: `${totalLineWidthPct}%`,
                          height: 3,
                          backgroundColor: colors.border,
                          borderRadius: Radius.xs,
                          zIndex: 1
                        }} />
                        {/* Active Progress Line */}
                        <View style={{
                          position: 'absolute',
                          top: 11,
                          left: `${startLeftPct}%`,
                          width: `${Math.min(totalLineWidthPct, activeWidthPct)}%`,
                          height: 3,
                          backgroundColor: colors.success,
                          borderRadius: Radius.xs,
                          zIndex: 2
                        }} />
                      </>
                    );
                  })()}

                  {/* Stage Step Nodes */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 3, width: '100%' }}>
                    {batch.stages.map((stage: any, sIdx: number) => {
                      const isStageCompleted = stage.status === 'completed';
                      const isSkipped = stage.status === 'skipped';
                      const isFailed = stage.status === 'failed';
                      const isActive = stage.status === 'in_progress';
                      const isInProgress = batch.status === 'in_progress' && stage.status === 'in_progress';

                      const dotBgColor = isStageCompleted ? colors.success : (isSkipped ? colors.warning : (isFailed ? colors.danger : (isActive ? colors.primary : colors.bg.card)));
                      const borderColor = isStageCompleted ? colors.success : (isSkipped ? colors.warning : (isFailed ? colors.danger : (isActive ? colors.primary : colors.border)));

                      return (
                        <TouchableOpacity
                          key={sIdx}
                          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44 }}
                          disabled={!isInProgress}
                          onPress={() => onAdvanceStage(batch._id, sIdx)}
                        >
                          {/* Connected Dot Node */}
                          <View style={{
                            width: 22,
                            height: 22,
                            borderRadius: Radius.md,
                            backgroundColor: dotBgColor,
                            borderWidth: 2,
                            borderColor: borderColor,
                            alignItems: 'center',
                            justifyContent: 'center',
                            elevation: isActive ? 3 : 0
                          }}>
                            {isStageCompleted ? (
                              <Ionicons name="checkmark" size={12} color={colors.onPrimary} />
                            ) : isSkipped ? (
                              <Ionicons name="play-forward" size={10} color={colors.onPrimary} />
                            ) : isFailed ? (
                              <Ionicons name="close" size={12} color={colors.onPrimary} />
                            ) : isActive ? (
                              <View style={{ width: 8, height: 8, borderRadius: Radius.xs, backgroundColor: colors.onPrimary }} />
                            ) : null}
                          </View>

                          {/* Stage Title Label */}
                          <Text style={{ ...Typography.eyebrow, fontWeight: isActive ? '800' : (isStageCompleted ? '700' : '500'), color: isActive ? colors.primary : (isStageCompleted ? colors.text.primary : colors.text.muted), textAlign: 'center', marginTop: Spacing.tight }} numberOfLines={2}>
                            {stage.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Active stage action buttons — prominent & discoverable */}
                {batch.status === 'in_progress' && (() => {
                  const activeIdx = batch.stages.findIndex((s: any) => s.status === 'in_progress');
                  if (activeIdx === -1) return null;
                  const activeStageName = batch.stages[activeIdx].name;
                  return (
                    <View style={{ marginTop: Spacing.snug, flexDirection: 'row', gap: Spacing.tight, flexWrap: 'wrap' }}>
                      <TouchableOpacity
                        style={{ flex: 2, minWidth: 140, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.tight, paddingVertical: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.success }}
                        onPress={() => onAdvanceStage(batch._id, activeIdx)}
                      >
                        <Ionicons name="checkmark-circle-outline" size={16} color={colors.onPrimary} />
                        <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' }} numberOfLines={1}>
                          Complete: {activeStageName}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{ flex: 1, minWidth: 70, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, paddingVertical: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.warning + '20', borderWidth: 1, borderColor: colors.warning }}
                        onPress={() => onSkipStage(batch._id, activeIdx)}
                      >
                        <Ionicons name="play-forward-outline" size={14} color={colors.warning} />
                        <Text style={{ ...Typography.bodySm, color: colors.warning, fontWeight: '600' }}>Skip</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{ flex: 1, minWidth: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, paddingVertical: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.danger + '20', borderWidth: 1, borderColor: colors.danger }}
                        onPress={() => onFailStage(batch._id, activeIdx)}
                      >
                        <Ionicons name="close-circle-outline" size={14} color={colors.danger} />
                        <Text style={{ ...Typography.bodySm, color: colors.danger, fontWeight: '600' }}>Fail</Text>
                      </TouchableOpacity>
                    </View>
                  );
                })()}
              </View>
            )}

            {/* Collapsible Details Toggle (Consumed Raw Materials & Stage Logs) */}
            <TouchableOpacity
              style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.tight, borderTopWidth: 1, borderTopColor: colors.border, marginTop: Spacing.tight }}
              onPress={() => toggleBatchExpanded(batch._id)}
            >
              <Text style={{ ...Typography.caption, color: colors.primary }}>
                {expandedBatchIds[batch._id] ? 'Hide Materials & Operator Logs' : `View Materials Consumed (${(batch.ingredientsConsumed || []).length}) & Logs`}
              </Text>
              <Ionicons name={expandedBatchIds[batch._id] ? 'chevron-up' : 'chevron-down'} size={14} color={colors.primary} />
            </TouchableOpacity>

            {/* Collapsible Drawer Body */}
            {expandedBatchIds[batch._id] && (
              <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.snug, borderRadius: Radius.sm, marginTop: Spacing.xs, gap: Spacing.sm }}>
                {batch.stages.some((s: any) => s.status === 'completed' || s.status === 'skipped') && (
                  <View style={{ gap: Spacing.xs }}>
                    <Text style={{ ...Typography.caption, color: colors.text.primary }}>Operator Audit Log:</Text>
                    {batch.stages
                      .filter((s: any) => s.status === 'completed' || s.status === 'skipped')
                      .map((s: any, idx: number) => (
                        <Text key={idx} style={{ ...Typography.eyebrow, color: colors.text.secondary }}>
                          • <Text style={{ fontWeight: '600', color: colors.text.primary }}>{s.name}</Text>: {s.status === 'completed' ? 'Completed' : 'Skipped'} by <Text style={{ color: colors.primary, fontWeight: '600' }}>{s.completedBy || 'Operator'}</Text>
                          {s.notes ? ` — "${s.notes}"` : ''}
                        </Text>
                      ))}
                  </View>
                )}

                {(batch.ingredientsConsumed || []).length > 0 && (
                  <View style={{ gap: 3 }}>
                    <Text style={{ ...Typography.caption, color: colors.text.primary }}>Raw Materials Consumed (FIFO):</Text>
                    {(batch.ingredientsConsumed || []).map((ing: any, idx: number) => (
                      <Text key={idx} style={{ ...Typography.eyebrow, color: colors.text.secondary }}>
                        • {ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.name : 'Material'} (Batch: {ing.batchNo}) — {(() => {
                          const r = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId : null;
                          return r && isIntegerQty(r.unit, r.category) ? ing.qtyConsumed.toFixed(0) : ing.qtyConsumed.toFixed(2);
                        })()} {ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.unit : ''}
                      </Text>
                    ))}
                  </View>
                )}

                {/* QC Parameters Log */}
                {batch.qcParameters && (
                  <View style={{ gap: Spacing.xs, marginTop: Spacing.xs, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm }}>
                    <Text style={{ ...Typography.caption, color: colors.text.primary }}> QC Testing Parameters Log:</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.snug, marginTop: Spacing.xs }}>
                      {batch.qcParameters.organoleptic ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Organoleptic: <Text style={{ color: colors.text.primary, fontWeight: '600' }}>{batch.qcParameters.organoleptic}</Text></Text></View>
                      ) : null}
                      {batch.qcParameters.moistureContent !== null ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Moisture: <Text style={{ color: colors.text.primary, fontWeight: '600' }}>{batch.qcParameters.moistureContent}% w/w</Text></Text></View>
                      ) : null}
                      {batch.qcParameters.ashValue !== null ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Ash Value: <Text style={{ color: colors.text.primary, fontWeight: '600' }}>{batch.qcParameters.ashValue}% w/w</Text></Text></View>
                      ) : null}
                      {batch.qcParameters.pHValue !== null ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>pH: <Text style={{ color: colors.text.primary, fontWeight: '600' }}>{batch.qcParameters.pHValue}</Text></Text></View>
                      ) : null}
                      {batch.qcParameters.disintegrationTime !== null ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Disintegration: <Text style={{ color: colors.text.primary, fontWeight: '600' }}>{batch.qcParameters.disintegrationTime} mins</Text></Text></View>
                      ) : null}
                      {batch.qcParameters.heavyMetals ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Heavy Metals: <Text style={{ color: batch.qcParameters.heavyMetals === 'Pass' ? colors.success : colors.danger, fontWeight: '600' }}>{batch.qcParameters.heavyMetals}</Text></Text></View>
                      ) : null}
                      {batch.qcParameters.microbialLimit ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Microbial: <Text style={{ color: batch.qcParameters.microbialLimit === 'Pass' ? colors.success : colors.danger, fontWeight: '600' }}>{batch.qcParameters.microbialLimit}</Text></Text></View>
                      ) : null}
                      {batch.qcParameters.labReportRef ? (
                        <View style={{ minWidth: 120, flex: 1 }}><Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Lab Ref: <Text style={{ color: colors.primary, fontWeight: '600' }}>{batch.qcParameters.labReportRef}</Text></Text></View>
                      ) : null}
                    </View>
                  </View>
                )}

                {/* Supporting Documents Vault */}
                <View style={{ gap: Spacing.tight, marginTop: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.sm }}>
                  <Text style={{ ...Typography.caption, color: colors.text.primary }}> Supporting Documents & Certification:</Text>

                  {batch.supportingDocuments && batch.supportingDocuments.length > 0 ? (
                    <View style={{ gap: Spacing.xs, marginTop: Spacing.xxs }}>
                      {batch.supportingDocuments.map((doc: any, docIdx: number) => (
                        <View key={docIdx} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.primary, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.tight, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                          <TouchableOpacity onPress={() => Platform.OS === 'web' ? window.open(doc.url, '_blank') : Linking.openURL(doc.url).catch(() => showToast('Unable to open the batch document.', 'error'))} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, flex: 1, marginRight: Spacing.sm }}>
                            <Ionicons name="document-attach-outline" size={13} color={colors.primary} />
                            <Text style={{ ...Typography.eyebrow, color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>{doc.name}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => onDeleteBatchDoc(batch._id, doc.url)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name="trash-outline" size={12} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontStyle: 'italic' }}>No supporting documents uploaded.</Text>
                  )}
                </View>
              </View>
            )}

            {isFinished && !!batch.qcNotes && (
              <View style={[styles.qcBox, { marginTop: Spacing.tight, marginBottom: Spacing.xs }]}>
                <Text style={styles.qcBoxText}>QC Note: {batch.qcNotes}</Text>
              </View>
            )}

            {/* Action Controls */}
            {isQcHold && (
              <View style={{ marginTop: Spacing.snug, padding: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.danger + '12', borderWidth: 1, borderColor: colors.danger, marginBottom: Spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.xs }}>
                  <Ionicons name="alert-circle-outline" size={15} color={colors.danger} />
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.danger }}>QC FAILURE — DEVIATION / CAPA HOLD</Text>
                </View>
                <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Manufacturing is complete. Investigate and independently close every linked QC failure CAPA before submitting a controlled retest. This batch is not market released.</Text>
              </View>
            )}
            {/* Action Controls Row */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.compact, flexWrap: 'wrap', gap: Spacing.snug }}>
              {/* Left Side: Report & Genealogy Actions */}
              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                <TouchableOpacity
                  style={[styles.outlineBtn, { paddingVertical: Spacing.tight, paddingHorizontal: Spacing.compact, borderColor: colors.primary }]}
                  onPress={() => onOpenCockpit(batch._id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open lifecycle evidence for batch ${batch.batchNo}`}
                >
                  <Ionicons name="git-branch-outline" size={15} color={colors.primary} />
                  <Text style={[styles.outlineBtnText, { color: colors.primary }]}>Lifecycle Cockpit</Text>
                </TouchableOpacity>
                {(isFinished || isQcHold) && (
                  <>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { paddingVertical: Spacing.tight, paddingHorizontal: Spacing.compact }]}
                      onPress={() => onOpenBMR(batch._id)}
                    >
                      <Ionicons name="document-text-outline" size={15} color={colors.primary} />
                      <Text style={styles.outlineBtnText}>BMR Report</Text>
                    </TouchableOpacity>
                    <HelpTooltip
                      title="Batch Manufacturing Record (BMR)"
                      description="A BMR is the official regulatory document that records every step of a production batch — raw materials used, quantities, in-process checks, and personnel sign-offs. It is required by Schedule M of the Drugs & Cosmetics Act for licensed pharma manufacturers."
                    />
                    {onOpenCoA && (
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <TouchableOpacity
                          style={[styles.outlineBtn, { paddingVertical: Spacing.tight, paddingHorizontal: Spacing.compact, borderColor: colors.success }]}
                          onPress={() => onOpenCoA(batch._id)}
                        >
                          <Ionicons name="ribbon-outline" size={15} color={colors.success} />
                          <Text style={[styles.outlineBtnText, { color: colors.success }]}>AYUSH CoA</Text>
                        </TouchableOpacity>
                        <HelpTooltip
                          title="Certificate of Analysis (CoA)"
                          description="The CoA is the quality assurance document confirming that this batch was tested and meets all specified quality standards — potency, purity, physical attributes, and microbial limits. Required for AYUSH-licensed products before they can be released for sale."
                        />
                      </View>
                    )}
                  </>
                )}
                {!isCancelled && (
                  <>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { paddingVertical: Spacing.tight, paddingHorizontal: Spacing.compact, borderColor: colors.primary }]}
                      onPress={() => onTraceBatch(batch.batchNo)}
                    >
                      <Ionicons name="list-outline" size={15} color={colors.primary} />
                      <Text style={[styles.outlineBtnText, { color: colors.primary }]}>Stock Trace & Genealogy</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { paddingVertical: Spacing.tight, paddingHorizontal: Spacing.compact, borderColor: colors.success }]}
                      onPress={() => onUploadBatchDoc(batch._id)}
                    >
                      <Ionicons name="cloud-upload-outline" size={15} color={colors.success} />
                      <Text style={[styles.outlineBtnText, { color: colors.success }]}>Upload Doc</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>

              {/* Right Side: Active Process State Actions */}
              <View style={{ flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {isInProgress && (
                  <>
                    <TouchableOpacity style={styles.cancelBatchBtn} onPress={() => onCancelProduction(batch._id)}>
                      <Ionicons name="close-circle-outline" size={15} color={colors.danger} />
                      <Text style={styles.cancelBatchBtnText}>Cancel & Revert Stock</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.completeBatchBtn} onPress={() => onQcSignOff(batch)}>
                      <Ionicons name="checkmark-done-circle-outline" size={15} color={colors.onPrimary} />
                      <Text style={styles.completeBatchBtnText}>Complete Manufacturing & Transfer</Text>
                    </TouchableOpacity>
                  </>
                )}
                {(isFinished || isQcHold) && !batch.releasedBy && (
                  <TouchableOpacity
                    style={[styles.completeBatchBtn, { backgroundColor: batch.qcStatus === 'approved' ? colors.success : batch.qcStatus === 'pending_qa_review' ? colors.primary : batch.qcStatus === 'rejected' ? colors.warning : colors.primary }]}
                    onPress={() => onOpenQcWorkflow(batch)}
                  >
                    <Ionicons name={batch.qcStatus === 'approved' ? 'shield-checkmark-outline' : batch.qcStatus === 'pending_qa_review' ? 'clipboard-outline' : 'flask-outline'} size={15} color={colors.onPrimary} />
                    <Text style={styles.completeBatchBtnText}>
                      {batch.qcStatus === 'approved' ? 'Independent Market Release' :
                        batch.qcStatus === 'pending_qa_review' ? 'Independent QA Review' :
                          batch.qcStatus === 'rejected' ? 'QC Retest / CAPA' : 'Record Finished-Product QC'}
                    </Text>
                  </TouchableOpacity>
                )}
                {batch.releasedBy && <>
                  <StatusPill label="Market released" tone="success" />
                  <TouchableOpacity
                    style={[styles.outlineBtn, { paddingVertical: Spacing.tight, paddingHorizontal: Spacing.compact, borderColor: colors.success }]}
                    onPress={() => router.push({ pathname: '/pack-serialisation', params: { batchId: batch._id } })}
                  >
                    <Ionicons name="qr-code-outline" size={15} color={colors.success} />
                    <Text style={[styles.outlineBtnText, { color: colors.success }]}>Pack QR Labels</Text>
                  </TouchableOpacity>
                </>}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
});
export default BatchProductionsTab;
