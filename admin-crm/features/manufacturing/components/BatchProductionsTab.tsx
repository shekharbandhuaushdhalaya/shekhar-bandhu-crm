import { formatDate, formatMoney, formatNumber } from '../../../utils/format';
import { StatusPill } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { useRouter } from 'expo-router';
import { View, Platform, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { createStyles } from '../manufacturingStyles';
import { HelpTooltip } from '../../../components/HelpTooltip';
import { Spacing } from '../../../constants/theme';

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

function QcParam({ label, value, tone = 'plain' }: { label: string; value: string; tone?: 'plain' | 'ok' | 'bad' | 'accent' }) {
  const styles = useStyles(createStyles);
  const valueStyle = tone === 'ok' ? styles.qcParamValueOk : tone === 'bad' ? styles.qcParamValueBad : tone === 'accent' ? styles.qcParamValueAccent : styles.qcParamValue;
  return (
    <View style={styles.qcParam}>
      <Text style={styles.qcParamText}>{label}: <Text style={valueStyle}>{value}</Text></Text>
    </View>
  );
}

const BatchProductionsTab = React.memo(function BatchProductionsTab({
  batches, products, expandedBatchIds, toggleBatchExpanded,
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

        const hasUnitCost = isFinished && batch.unitProductionCost !== undefined && batch.unitProductionCost > 0;

        return (
          <View key={batch._id} style={[styles.card, { marginBottom: Spacing.compact }]}>
            <View style={styles.batchCardHeader}>
              <View>
                <Text style={styles.batchTitle}>
                  {batch.productId && typeof batch.productId === 'object' ? batch.productId.name : 'Product'}
                </Text>
                <View style={styles.subLineRow}>
                  <Text style={styles.batchSubNo}>Batch No: {batch.batchNo} {batch.manufacturingUnitName ? `· Unit: ${batch.manufacturingUnitName}` : ''}</Text>
                  <TouchableOpacity style={styles.iconBtn} onPress={() => onTraceBatch(batch.batchNo)}>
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
              <View style={styles.yieldChipRow}>
                {(batch.plannedYields || []).map((py: any, idx: number) => {
                  const pId = typeof py.productId === 'object' ? py.productId._id || py.productId : py.productId;
                  const prod = products.find(p => p._id === pId);
                  return (
                    <View key={idx} style={styles.yieldChip}>
                      <Text style={styles.yieldChipText}>
                        {prod ? `${prod.size || prod.name}` : '?'}: {py.plannedQty}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Essential Key Metrics Bar */}
            <View style={styles.batchMetrics}>
              <View style={styles.batchMetric}>
                <Text style={styles.batchMetricLabel}>Output qty</Text>
                <Text style={styles.batchMetricValue}>
                  {isFinished ? `${batch.actualYieldQty} / ${batch.plannedQty} Pcs` : `${batch.plannedQty} Pcs`}
                </Text>
              </View>
              <View style={styles.batchMetricWide}>
                <Text style={styles.batchMetricLabel}>Total cost</Text>
                <Text style={styles.batchMetricValueCost}>
                  {formatMoney((batch.rawMaterialCost || 0) + (batch.overheadCost || 0))}
                  {hasUnitCost ? ` (${formatMoney(batch.unitProductionCost)}/pc)` : ''}
                </Text>
              </View>
              <View style={styles.batchMetric}>
                <Text style={styles.batchMetricLabel}>Started</Text>
                <Text style={styles.batchMetricValueMuted}>
                  {batch.startDate ? formatDate(batch.startDate) : '—'}
                </Text>
              </View>
              {batch.qcPassedBy ? (
                <View style={styles.batchMetricWidest}>
                  <Text style={styles.batchMetricLabel}>QC inspector</Text>
                  <Text style={styles.batchMetricValueOk} numberOfLines={1}>
                     {batch.qcPassedBy}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Full-Width Connected Timeline Stepper */}
            {batch.stages && batch.stages.length > 0 && (
              <View style={styles.timelineBlock}>
                <View style={styles.timelineWrap}>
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
                        <View style={[styles.timelineTrack, { left: `${startLeftPct}%`, width: `${totalLineWidthPct}%` }]} />
                        {/* Active Progress Line */}
                        <View style={[styles.timelineTrack, styles.timelineTrackActive, { left: `${startLeftPct}%`, width: `${Math.min(totalLineWidthPct, activeWidthPct)}%` }]} />
                      </>
                    );
                  })()}

                  {/* Stage Step Nodes */}
                  <View style={styles.stageRow}>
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
                          style={styles.stageNode}
                          disabled={!isInProgress}
                          onPress={() => onAdvanceStage(batch._id, sIdx)}
                        >
                          {/* Connected Dot Node */}
                          <View style={[styles.stageDot, { backgroundColor: dotBgColor, borderColor }, isActive && styles.stageDotActive]}>
                            {isStageCompleted ? (
                              <Ionicons name="checkmark" size={12} color={colors.onPrimary} />
                            ) : isSkipped ? (
                              <Ionicons name="play-forward" size={10} color={colors.onPrimary} />
                            ) : isFailed ? (
                              <Ionicons name="close" size={12} color={colors.onPrimary} />
                            ) : isActive ? (
                              <View style={styles.stageDotCore} />
                            ) : null}
                          </View>

                          {/* Stage Title Label */}
                          <Text style={[styles.stageLabel, isActive && styles.stageLabelActive, isStageCompleted && styles.stageLabelDone]} numberOfLines={2}>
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
                    <View style={styles.stageActionsRow}>
                      <TouchableOpacity
                        style={styles.stageActionPrimary}
                        onPress={() => onAdvanceStage(batch._id, activeIdx)}
                      >
                        <Ionicons name="checkmark-circle-outline" size={16} color={colors.onPrimary} />
                        <Text style={styles.stageActionPrimaryText} numberOfLines={1}>
                          Complete: {activeStageName}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.stageActionWarn}
                        onPress={() => onSkipStage(batch._id, activeIdx)}
                      >
                        <Ionicons name="play-forward-outline" size={14} color={colors.warning} />
                        <Text style={styles.stageActionWarnText}>Skip</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.stageActionDanger}
                        onPress={() => onFailStage(batch._id, activeIdx)}
                      >
                        <Ionicons name="close-circle-outline" size={14} color={colors.danger} />
                        <Text style={styles.stageActionDangerText}>Fail</Text>
                      </TouchableOpacity>
                    </View>
                  );
                })()}
              </View>
            )}

            {/* Collapsible Details Toggle (Consumed Raw Materials & Stage Logs) */}
            <TouchableOpacity
              style={styles.drawerToggle}
              onPress={() => toggleBatchExpanded(batch._id)}
            >
              <Text style={styles.drawerToggleText}>
                {expandedBatchIds[batch._id] ? 'Hide Materials & Operator Logs' : `View Materials Consumed (${(batch.ingredientsConsumed || []).length}) & Logs`}
              </Text>
              <Ionicons name={expandedBatchIds[batch._id] ? 'chevron-up' : 'chevron-down'} size={14} color={colors.primary} />
            </TouchableOpacity>

            {/* Collapsible Drawer Body */}
            {expandedBatchIds[batch._id] && (
              <View style={styles.drawerBody}>
                {batch.stages.some((s: any) => s.status === 'completed' || s.status === 'skipped') && (
                  <View style={styles.drawerSection}>
                    <Text style={styles.drawerSectionTitle}>Operator Audit Log:</Text>
                    {batch.stages
                      .filter((s: any) => s.status === 'completed' || s.status === 'skipped')
                      .map((s: any, idx: number) => (
                        <Text key={idx} style={styles.logLine}>
                          • <Text style={styles.logStrong}>{s.name}</Text>: {s.status === 'completed' ? 'Completed' : 'Skipped'} by <Text style={styles.logOperator}>{s.completedBy || 'Operator'}</Text>
                          {s.notes ? ` — "${s.notes}"` : ''}
                        </Text>
                      ))}
                  </View>
                )}

                {(batch.ingredientsConsumed || []).length > 0 && (
                  <View style={styles.consumedList}>
                    <Text style={styles.drawerSectionTitle}>Raw Materials Consumed (FIFO):</Text>
                    {(batch.ingredientsConsumed || []).map((ing: any, idx: number) => (
                      <Text key={idx} style={styles.logLine}>
                        • {ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.name : 'Material'} (Batch: {ing.batchNo}) — {(() => {
                          const r = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId : null;
                          return r && isIntegerQty(r.unit, r.category) ? formatNumber(ing.qtyConsumed, { maxDecimals: 0 }) : formatNumber(ing.qtyConsumed, { minDecimals: 2, maxDecimals: 2 });
                        })()} {ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.unit : ''}
                      </Text>
                    ))}
                  </View>
                )}

                {/* QC Parameters Log */}
                {batch.qcParameters && (
                  <View style={styles.drawerSectionDivider}>
                    <Text style={styles.drawerSectionTitle}> QC Testing Parameters Log:</Text>
                    <View style={styles.qcParamGrid}>
                      <QcParam label="Organoleptic" value={batch.qcParameters.organoleptic} />
                      {batch.qcParameters.moistureContent != null ? <QcParam label="Moisture" value={`${batch.qcParameters.moistureContent}% w/w`} /> : null}
                      {batch.qcParameters.ashValue != null ? <QcParam label="Ash Value" value={`${batch.qcParameters.ashValue}% w/w`} /> : null}
                      {batch.qcParameters.pHValue != null ? <QcParam label="pH" value={String(batch.qcParameters.pHValue)} /> : null}
                      {batch.qcParameters.disintegrationTime != null ? <QcParam label="Disintegration" value={`${batch.qcParameters.disintegrationTime} mins`} /> : null}
                      {batch.qcParameters.heavyMetals ? <QcParam label="Heavy Metals" value={batch.qcParameters.heavyMetals} tone={batch.qcParameters.heavyMetals === 'Pass' ? 'ok' : 'bad'} /> : null}
                      {batch.qcParameters.microbialLimit ? <QcParam label="Microbial" value={batch.qcParameters.microbialLimit} tone={batch.qcParameters.microbialLimit === 'Pass' ? 'ok' : 'bad'} /> : null}
                      {batch.qcParameters.labReportRef ? <QcParam label="Lab Ref" value={batch.qcParameters.labReportRef} tone="accent" /> : null}
                    </View>
                  </View>
                )}

                {/* Supporting Documents Vault */}
                <View style={styles.docsSection}>
                  <Text style={styles.drawerSectionTitle}> Supporting Documents & Certification:</Text>

                  {batch.supportingDocuments && batch.supportingDocuments.length > 0 ? (
                    <View style={styles.docsList}>
                      {batch.supportingDocuments.map((doc: any, docIdx: number) => (
                        <View key={docIdx} style={styles.docRow}>
                          <TouchableOpacity onPress={() => Platform.OS === 'web' ? window.open(doc.url, '_blank') : Linking.openURL(doc.url).catch(() => showToast('Unable to open the batch document.', 'error'))} style={styles.docLink}>
                            <Ionicons name="document-attach-outline" size={13} color={colors.primary} />
                            <Text style={styles.docName} numberOfLines={1}>{doc.name}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => onDeleteBatchDoc(batch._id, doc.url)} style={styles.iconBtn}>
                            <Ionicons name="trash-outline" size={12} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={styles.emptyDocText}>No supporting documents uploaded.</Text>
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
              <View style={styles.qcHoldBox}>
                <View style={styles.qcHoldHeader}>
                  <Ionicons name="alert-circle-outline" size={15} color={colors.danger} />
                  <Text style={styles.qcHoldTitle}>QC FAILURE — DEVIATION / CAPA HOLD</Text>
                </View>
                <Text style={styles.qcHoldText}>Manufacturing is complete. Investigate and independently close every linked QC failure CAPA before submitting a controlled retest. This batch is not market released.</Text>
              </View>
            )}
            {/* Action Controls Row */}
            <View style={styles.actionRow}>
              {/* Left Side: Report & Genealogy Actions */}
              <View style={styles.actionRowLeft}>
                <TouchableOpacity
                  style={[styles.outlineBtn, styles.outlineBtnPrimary]}
                  onPress={() => onOpenCockpit(batch._id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open lifecycle evidence for batch ${batch.batchNo}`}
                >
                  <Ionicons name="git-branch-outline" size={15} color={colors.primary} />
                  <Text style={styles.outlineBtnText}>Lifecycle Cockpit</Text>
                </TouchableOpacity>
                {(isFinished || isQcHold) && (
                  <>
                    <TouchableOpacity
                      style={styles.outlineBtn}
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
                      <View style={styles.subLineRow}>
                        <TouchableOpacity
                          style={[styles.outlineBtn, styles.outlineBtnSuccess]}
                          onPress={() => onOpenCoA(batch._id)}
                        >
                          <Ionicons name="ribbon-outline" size={15} color={colors.success} />
                          <Text style={styles.outlineBtnTextSuccess}>AYUSH CoA</Text>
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
                      style={[styles.outlineBtn, styles.outlineBtnPrimary]}
                      onPress={() => onTraceBatch(batch.batchNo)}
                    >
                      <Ionicons name="list-outline" size={15} color={colors.primary} />
                      <Text style={styles.outlineBtnText}>Stock Trace & Genealogy</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.outlineBtn, styles.outlineBtnSuccess]}
                      onPress={() => onUploadBatchDoc(batch._id)}
                    >
                      <Ionicons name="cloud-upload-outline" size={15} color={colors.success} />
                      <Text style={styles.outlineBtnTextSuccess}>Upload Doc</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>

              {/* Right Side: Active Process State Actions */}
              <View style={styles.actionRowRight}>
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
                    style={[styles.outlineBtn, styles.outlineBtnSuccess]}
                    onPress={() => router.push({ pathname: '/pack-serialisation', params: { batchId: batch._id } })}
                  >
                    <Ionicons name="qr-code-outline" size={15} color={colors.success} />
                    <Text style={styles.outlineBtnTextSuccess}>Pack QR Labels</Text>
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
