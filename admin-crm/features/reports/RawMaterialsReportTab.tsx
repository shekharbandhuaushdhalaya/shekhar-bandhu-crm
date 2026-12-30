import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { Spacing, Typography, withAlpha, Bold, Regular } from '../../constants/theme';
import { formatCount, formatDate, formatNumber } from '../../utils/format';
import { useTheme, useStyles } from '../../utils/themeContext';
import { createStyles } from './reportStyles';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { isIntegerQty } from '../reports/isIntegerQty';
import { useNow } from '../../utils/useNow';
import { FilterChipGroup } from '../../components/FilterChip';
import { DetailRow } from '../../components/DetailTable';
import { TableHeader, type TableHeaderColumn } from '../../components/TableHeader';

const RM_VIEW_MODES: { id: 'summary' | 'batches'; label: string; icon: 'list-outline' | 'layers-outline' }[] = [
  { id: 'summary', label: 'Stock summary', icon: 'list-outline' },
  { id: 'batches', label: 'Batch register', icon: 'layers-outline' },
];
import { WorkspaceButton } from '../../components/WorkspaceButton';
import type { RawMaterial, RawMaterialEntry } from '../../utils/api';

interface Props {
  rawMaterials: RawMaterial[];
  rawEntries: RawMaterialEntry[];
  expiryAlerts: RawMaterialEntry[];
  rmSearchText: string;
  setRmSearchText: (value: string) => void;
  rmViewMode: 'summary' | 'batches';
  setRmViewMode: (value: 'summary' | 'batches') => void;
  handlePrintRawMaterialReport: () => void;
  renderReportSelector: () => React.ReactNode;
}

export default function RawMaterialsReportTab({
  rawMaterials, rawEntries, expiryAlerts, rmSearchText, setRmSearchText,
  rmViewMode, setRmViewMode, handlePrintRawMaterialReport, renderReportSelector,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const now = useNow();


          const filteredMaterials = rawMaterials.filter(rm =>
            rm.name.toLowerCase().includes(rmSearchText.toLowerCase()) ||
            rm.sku.toLowerCase().includes(rmSearchText.toLowerCase())
          );
          const totalStockValue = rawMaterials.reduce((sum, rm) => {
            const matEntries = rawEntries.filter(e => {
              const rmId = typeof e.rawMaterialId === 'object' ? e.rawMaterialId._id : e.rawMaterialId;
              return rmId === rm._id && e.qty > 0;
            });
            return sum + matEntries.reduce((s, e) => s + e.qty * (e.purchaseRate || 0), 0);
          }, 0);
          const lowStockCount = rawMaterials.filter(rm => (rm.stockLevel || 0) <= rm.minReorder).length;
          const totalActiveBatches = rawEntries.filter(e => e.qty > 0).length;

          return (
            <View>
              {/* Header card */}
              <View style={styles.sectionCard}>
                <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: Spacing.md }]}>
                  <View style={styles.reportFilterRow}>
                    <View style={styles.iconBadge}>
                      <Ionicons name="leaf" size={20} color={colors.success} />
                    </View>
                    <View style={styles.flexFill}>
                      <Text style={styles.sectionCardTitle}>Raw materials stock report</Text>
                      <Text style={styles.sectionCardSubtitle}>Live inventory, batch register & expiry alerts</Text>
                    </View>
                  </View>
                  <View style={styles.reportChipRow}>
                    <WorkspaceButton label="Print PDF" onPress={handlePrintRawMaterialReport} variant="primary" icon="print" />
                    {renderReportSelector()}
                  </View>
                </View>
                <View style={styles.divider} />

                {/* KPI row */}
                <View style={styles.previewGrid}>
                  <View style={styles.previewCell}>
                    <Text style={styles.previewCellLabel}>Total materials</Text>
                    <Text style={[styles.previewCellValue, { color: colors.primary }]}>{rawMaterials.length}</Text>
                  </View>
                  <View style={styles.previewCell}>
                    <Text style={styles.previewCellLabel}>Active batches</Text>
                    <Text style={[styles.previewCellValue, { color: colors.text.primary }]}>{totalActiveBatches}</Text>
                  </View>
                  <View style={styles.previewCell}>
                    <Text style={styles.previewCellLabel}>Stock value</Text>
                    <Money
                      value={totalStockValue}
                      decimals={{ min: 0, max: 0 }}
                      style={[styles.previewCellValue, { ...Typography.body, color: colors.success }]}
                    />
                  </View>
                  <View style={[styles.previewCell, lowStockCount > 0 && { borderColor: colors.danger, borderWidth: 1 }]}>
                    <Text style={styles.previewCellLabel}>Low stock</Text>
                    <Text style={[styles.previewCellValue, { color: lowStockCount > 0 ? colors.danger : colors.success }]}>
                      {formatCount(lowStockCount, 'item')}
                    </Text>
                  </View>
                  <View style={[styles.previewCell, expiryAlerts.length > 0 && { borderColor: colors.warning, borderWidth: 1 }]}>
                    <Text style={styles.previewCellLabel}>Near expiry</Text>
                    <Text style={[styles.previewCellValue, { color: expiryAlerts.length > 0 ? colors.warning : colors.success }]}>
                      {expiryAlerts.length} batches
                    </Text>
                  </View>
                </View>
              </View>

              {/* Expiry Alerts */}
              {expiryAlerts.length > 0 && (
                <View style={[styles.sectionCard, { marginTop: Spacing.lg, borderColor: colors.danger, borderWidth: 1.5 }]}>
                  <View style={styles.sectionCardHeader}>
                    <View style={styles.iconBadge}>
                      <Ionicons name="warning" size={20} color={colors.danger} />
                    </View>
                    <View style={styles.flexFill}>
                      <Text style={[styles.sectionCardTitle, { color: colors.danger }]}>
                        Expiry Alerts — {expiryAlerts.length} Batch{expiryAlerts.length > 1 ? 'es' : ''} Expiring Within 90 Days
                      </Text>
                      <Text style={styles.sectionCardSubtitle}>Use or transfer these batches before expiry</Text>
                    </View>
                  </View>
                  <View style={styles.divider} />
                  {expiryAlerts.map((alert, i) => {
                    const rmName = typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId.name : 'Unknown';
                    const rmUnit = typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId.unit : '';
                    const expDate = alert.expiryDate ? new Date(alert.expiryDate) : null;
                    const daysLeft = expDate ? Math.floor((expDate.getTime() - now) / 86400000) : null;
                    const isCritical = daysLeft !== null && daysLeft <= 30;
                    return (
                      <View
                        key={alert._id}
                        style={[
                          styles.expiryRow,
                          i < expiryAlerts.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                          isCritical && { borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251), backgroundColor: colors.bg.secondary }
                        ]}
                      >
                        <View style={[styles.expiryDot, { backgroundColor: isCritical ? colors.danger : colors.warning }]} />
                        <View style={styles.flexFill}>
                          <Text style={styles.expiryMaterialName}> {rmName}</Text>
                          <Text style={styles.expiryBatchInfo}>
                            Batch: <Text style={styles.bodySemibold}>{alert.batchNo}</Text>
                            {'  ·  '}Stock: {alert.rawMaterialId && typeof alert.rawMaterialId === 'object' && isIntegerQty(alert.rawMaterialId.unit, alert.rawMaterialId.category) ? formatNumber(alert.qty, { maxDecimals: 0 }) : formatNumber(alert.qty, { minDecimals: 2, maxDecimals: 2 })} {rmUnit}
                          </Text>
                        </View>
                        <View style={styles.alignEnd2}>
                          <Text style={[styles.expiryDate, { color: isCritical ? colors.danger : colors.warning }]}>
                            {expDate ? formatDate(expDate) : '—'}
                          </Text>
                          {daysLeft !== null && (
                            <Text style={[styles.expiryDaysLeft, { color: isCritical ? colors.danger : colors.warning }]}>
                              {daysLeft <= 0 ? 'EXPIRED' : `${daysLeft}d left`}
                            </Text>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* View toggle + Search */}
              <View style={[styles.sectionCard, { marginTop: Spacing.lg }]}>
                <View style={styles.reportToolbar}>
                  {/* Toggle */}
                  <FilterChipGroup
                    options={RM_VIEW_MODES}
                    selectedIds={[rmViewMode]}
                    onSelect={setRmViewMode}
                    tone="solid"
                    size="sm"
                    wrap={false}
                    accessibilityLabel="Material view"
                  />
                  {/* Search */}
                  <View style={styles.rmSearchBox}>
                    <Ionicons name="search-outline" size={14} color={colors.text.muted} />
                    <TextInput
                      value={rmSearchText}
                      onChangeText={setRmSearchText}
                      placeholder="Search materials..."
                      accessibilityLabel="Search materials"
                      placeholderTextColor={colors.text.muted}
                      style={styles.reportCellText}
                    />
                  </View>
                </View>
                <View style={styles.divider} />

                {/* -------- Stock Summary View -------- */}
                {rmViewMode === 'summary' && (
                  <View>
                    <TableHeader banded columns={SUMMARY_COLUMNS} />

                    {filteredMaterials.length === 0 ? (
                      <View style={styles.centerPaddingLoose}>
                        <Ionicons name="leaf-outline" size={32} color={colors.text.secondary} />
                        <Text style={styles.emptyNote}>No raw materials found.</Text>
                      </View>
                    ) : (
                      filteredMaterials.map((rm, i) => {
                        const stock = rm.stockLevel || 0;
                        const matEntries = rawEntries.filter(e => {
                          const rmId = typeof e.rawMaterialId === 'object' ? e.rawMaterialId._id : e.rawMaterialId;
                          return rmId === rm._id && e.qty > 0;
                        });
                        const value = matEntries.reduce((s, e) => s + e.qty * (e.purchaseRate || 0), 0);
                        const isLow = stock <= rm.minReorder;
                        const batchCount = matEntries.length;

                        return (
                          <DetailRow
                            key={rm._id}
                            banded
                            striped={i % 2 === 1}
                            style={isLow ? styles.rmLowRow : undefined}
                          >
                            <View style={styles.flex25}>
                              <Text style={styles.rmMaterialName} numberOfLines={1}>{rm.name}</Text>
                              <Text style={styles.rmSkuLabel}>{rm.sku} · {batchCount} batch{batchCount !== 1 ? 'es' : ''}</Text>
                            </View>
                            <Text style={[styles.reportCellSecondary, { flex: 1, textAlign: 'right', color: isLow ? colors.danger : colors.text.primary, ...Typography.bodyStrong }]}>
                              {isIntegerQty(rm.unit, rm.category) ? formatNumber(stock, { maxDecimals: 0 }) : formatNumber(stock, { minDecimals: 2, maxDecimals: 2 })} {rm.unit}
                            </Text>
                            <Text style={[styles.reportCellSecondary, { flex: 1, textAlign: 'right' }]}>
                              {rm.minReorder} {rm.unit}
                            </Text>
                            <Money
                              value={value}
                              decimals={{ min: 0, max: 0 }}
                              style={[styles.reportCellSecondary, { flex: 1.3, textAlign: 'right', color: colors.success, ...Typography.bodyStrong }]}
                            />
                            <View style={styles.width56Center}>
                              {isLow ? (
                                <StatusPill  label={<>LOW</>} textStyle={{ ...Typography.caption, color: colors.danger }} />
                              ) : (
                                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                              )}
                            </View>
                          </DetailRow>
                        );
                      })
                    )}

                    {/* Total row */}
                    {filteredMaterials.length > 0 && (
                      <DetailRow banded style={styles.rmTotalRow}>
                        <Text style={styles.reportCellEmphasis}>TOTAL</Text>
                        <Text style={styles.flexFill} />
                        <Text style={styles.flexFill} />
                        <Money
                          value={totalStockValue}
                          decimals={{ min: 0, max: 0 }}
                          style={[styles.reportCellSecondary, { ...Typography.body, flex: 1.3, textAlign: 'right', color: colors.primary, ...Typography.bodyStrong }]}
                        />
                        <View style={styles.width56} />
                      </DetailRow>
                    )}
                  </View>
                )}

                {/* -------- Batch Register View -------- */}
                {rmViewMode === 'batches' && (() => {
                  const activeBatches = rawEntries
                    .filter(e => e.qty > 0)
                    .sort((a, b) => {
                      const nA = typeof a.rawMaterialId === 'object' ? a.rawMaterialId.name : '';
                      const nB = typeof b.rawMaterialId === 'object' ? b.rawMaterialId.name : '';
                      return nA.localeCompare(nB);
                    });

                  return (
                    <View>
                      <TableHeader banded columns={BATCH_COLUMNS} />

                      {activeBatches.length === 0 ? (
                        <View style={styles.centerPaddingLoose}>
                          <Ionicons name="layers-outline" size={32} color={colors.text.secondary} />
                          <Text style={styles.emptyNote}>No active stock batches.</Text>
                        </View>
                      ) : (
                        activeBatches.map((entry, i) => {
                          const rmName = typeof entry.rawMaterialId === 'object' ? entry.rawMaterialId.name : 'Unknown';
                          const rmUnit = typeof entry.rawMaterialId === 'object' ? entry.rawMaterialId.unit : '';
                          const expDate = entry.expiryDate ? new Date(entry.expiryDate) : null;
                          const daysLeft = expDate ? Math.floor((expDate.getTime() - Date.now()) / 86400000) : null;
                          const isNearExpiry = daysLeft !== null && daysLeft <= 90;
                          const isCritical = daysLeft !== null && daysLeft <= 30;
                          const batchValue = entry.qty * (entry.purchaseRate || 0);

                          return (
                            <DetailRow
                              key={entry._id}
                              banded
                              striped={i % 2 === 1}
                              style={isNearExpiry ? (isCritical ? styles.rmCriticalRow : styles.rmNearExpiryRow) : undefined}
                            >
                              <View style={styles.flex2}>
                                <Text style={styles.rmMaterialName} numberOfLines={1}>{rmName}</Text>
                                <View style={styles.reportMetaRow}>
                                  <StatusPill  label={<>{entry.batchNo}</>} textStyle={{ ...Typography.caption, color: colors.primary }} />
                                  {entry.vendorName ? (
                                    <Text style={styles.rmSkuLabel}>{entry.vendorName}</Text>
                                  ) : null}
                                </View>
                              </View>
                              <Text style={[styles.reportCellSecondary, { flex: 1, textAlign: 'right', ...Typography.bodyStrong, color: colors.text.primary }]}>
                                {entry.rawMaterialId && typeof entry.rawMaterialId === 'object' && isIntegerQty(entry.rawMaterialId.unit, entry.rawMaterialId.category) ? formatNumber(entry.qty, { maxDecimals: 0 }) : formatNumber(entry.qty, { minDecimals: 2, maxDecimals: 2 })} {rmUnit}
                              </Text>
                              <Money
                                value={entry.purchaseRate || 0}
                                style={[styles.reportCellSecondary, { flex: 1, textAlign: 'right' }]}
                              />
                              <Money
                                value={batchValue}
                                decimals={{ min: 0, max: 0 }}
                                style={[styles.reportCellSecondary, { flex: 1.2, textAlign: 'right', color: colors.success, ...Typography.bodyStrong }]}
                              />
                              <View style={styles.flexFill}>
                                {expDate ? (
                                  <>
                                    <Text style={[styles.reportCellSecondary, { color: isCritical ? colors.danger : isNearExpiry ? colors.warning : colors.text.muted, ...(isNearExpiry ? Bold : Regular) }]}>
                                      {formatDate(expDate, 'dayShortYear')}
                                    </Text>
                                    {daysLeft !== null && isNearExpiry && (
                                      <Text style={[styles.criticalEyebrow, isCritical ? styles.criticalEyebrowHigh : styles.criticalEyebrowLow]}>
                                        {daysLeft <= 0 ? 'EXPIRED' : `${daysLeft}d left`}
                                      </Text>
                                    )}
                                  </>
                                ) : (
                                  <Text style={[styles.reportCellSecondary, { color: colors.text.muted }]}>—</Text>
                                )}
                              </View>
                            </DetailRow>
                          );
                        })
                      )}
                    </View>
                  );
                })()}
              </View>
            </View>
          );
}

// Declared once: the header is the same on every render, and its last column is a figure,
// so the columns sit next to the rows that render them rather than inside the JSX.
const SUMMARY_COLUMNS: TableHeaderColumn[] = [
  { key: 'material', title: 'Material', flex: 2.5 },
  { key: 'stock', title: 'Stock', flex: 1, align: 'right' },
  { key: 'min', title: 'Min', flex: 1, align: 'right' },
  { key: 'value', title: 'Value (₹)', flex: 1.3, align: 'right' },
  { key: 'status', title: 'Status', width: 56, align: 'center' },
];

const BATCH_COLUMNS: TableHeaderColumn[] = [
  { key: 'material', title: 'Material / batch', flex: 2 },
  { key: 'qty', title: 'Qty', flex: 1, align: 'right' },
  { key: 'rate', title: 'Rate', flex: 1, align: 'right' },
  { key: 'value', title: 'Value', flex: 1.2, align: 'right' },
  { key: 'expiry', title: 'Expiry', flex: 1 },
];
