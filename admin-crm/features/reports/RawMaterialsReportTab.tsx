import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, Typography } from '../../constants/theme';
import { formatDate, formatMoney, formatNumber } from '../../utils/format';
import { useTheme, useStyles } from '../../utils/themeContext';
import { createStyles } from './reportStyles';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { isIntegerQty } from '../reports/isIntegerQty';

interface Props {
  rawMaterials: any[];
  rawEntries: any[];
  expiryAlerts: any[];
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


          const filteredMaterials = rawMaterials.filter(rm =>
            rm.name.toLowerCase().includes(rmSearchText.toLowerCase()) ||
            rm.sku.toLowerCase().includes(rmSearchText.toLowerCase())
          );
          const totalStockValue = rawMaterials.reduce((sum, rm) => {
            const matEntries = rawEntries.filter(e => {
              const rmId = typeof e.rawMaterialId === 'object' ? (e.rawMaterialId as any)._id : e.rawMaterialId;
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
                <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: Spacing.compact }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact, flex: 1, minWidth: 260 }}>
                    <View style={styles.iconBadge}>
                      <Ionicons name="leaf" size={20} color={colors.success} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.sectionCardTitle}>Raw Materials Stock Report</Text>
                      <Text style={styles.sectionCardSubtitle}>Live inventory, batch register & expiry alerts</Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' }}>
                    <TouchableOpacity style={styles.generateBtn} onPress={handlePrintRawMaterialReport} activeOpacity={0.8}>
                      <Ionicons name="print" size={15} color={colors.onPrimary} />
                      <Text style={styles.generateBtnText}>Print PDF</Text>
                    </TouchableOpacity>
                    {renderReportSelector()}
                  </View>
                </View>
                <View style={styles.divider} />

                {/* KPI row */}
                <View style={styles.previewGrid}>
                  <View style={styles.previewCell}>
                    <Text style={styles.previewCellLabel}>Total Materials</Text>
                    <Text style={[styles.previewCellValue, { color: colors.primary }]}>{rawMaterials.length}</Text>
                  </View>
                  <View style={styles.previewCell}>
                    <Text style={styles.previewCellLabel}>Active Batches</Text>
                    <Text style={[styles.previewCellValue, { color: colors.text.primary }]}>{totalActiveBatches}</Text>
                  </View>
                  <View style={styles.previewCell}>
                    <Text style={styles.previewCellLabel}>Stock Value</Text>
                    <Text style={[styles.previewCellValue, { ...Typography.body, color: colors.success }]}>
                      ₹{formatNumber(totalStockValue, { maxDecimals: 0 })}
                    </Text>
                  </View>
                  <View style={[styles.previewCell, lowStockCount > 0 && { borderColor: colors.danger, borderWidth: 1 }]}>
                    <Text style={styles.previewCellLabel}>Low Stock</Text>
                    <Text style={[styles.previewCellValue, { color: lowStockCount > 0 ? colors.danger : colors.success }]}>
                      {lowStockCount} items
                    </Text>
                  </View>
                  <View style={[styles.previewCell, expiryAlerts.length > 0 && { borderColor: colors.warning, borderWidth: 1 }]}>
                    <Text style={styles.previewCellLabel}>Near Expiry</Text>
                    <Text style={[styles.previewCellValue, { color: expiryAlerts.length > 0 ? colors.warning : colors.success }]}>
                      {expiryAlerts.length} batches
                    </Text>
                  </View>
                </View>
              </View>

              {/* Expiry Alerts */}
              {expiryAlerts.length > 0 && (
                <View style={[styles.sectionCard, { marginTop: Spacing.md, borderColor: colors.danger, borderWidth: 1.5 }]}>
                  <View style={styles.sectionCardHeader}>
                    <View style={styles.iconBadge}>
                      <Ionicons name="warning" size={20} color={colors.danger} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.sectionCardTitle, { color: colors.danger }]}>
                        Expiry Alerts — {expiryAlerts.length} Batch{expiryAlerts.length > 1 ? 'es' : ''} Expiring Within 90 Days
                      </Text>
                      <Text style={styles.sectionCardSubtitle}>Use or transfer these batches before expiry</Text>
                    </View>
                  </View>
                  <View style={styles.divider} />
                  {expiryAlerts.map((alert, i) => {
                    const rmName = typeof alert.rawMaterialId === 'object' ? (alert.rawMaterialId as any).name : 'Unknown';
                    const rmUnit = typeof alert.rawMaterialId === 'object' ? (alert.rawMaterialId as any).unit : '';
                    const expDate = alert.expiryDate ? new Date(alert.expiryDate) : null;
                    const daysLeft = expDate ? Math.floor((expDate.getTime() - Date.now()) / 86400000) : null;
                    const isCritical = daysLeft !== null && daysLeft <= 30;
                    return (
                      <View
                        key={alert._id}
                        style={[
                          styles.expiryRow,
                          i < expiryAlerts.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                          isCritical && { backgroundColor: colors.danger + '08' }
                        ]}
                      >
                        <View style={[styles.expiryDot, { backgroundColor: isCritical ? colors.danger : colors.warning }]} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.expiryMaterialName}> {rmName}</Text>
                          <Text style={styles.expiryBatchInfo}>
                            Batch: <Text style={{ fontWeight: '600' }}>{alert.batchNo}</Text>
                            {'  ·  '}Stock: {alert.rawMaterialId && typeof alert.rawMaterialId === 'object' && isIntegerQty(alert.rawMaterialId.unit, alert.rawMaterialId.category) ? formatNumber(alert.qty, { maxDecimals: 0 }) : formatNumber(alert.qty, { minDecimals: 2, maxDecimals: 2 })} {rmUnit}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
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
              <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.airy, flexWrap: 'wrap', gap: Spacing.snug }}>
                  {/* Toggle */}
                  <View style={styles.toggleGroup}>
                    {(['summary', 'batches'] as const).map(mode => (
                      <TouchableOpacity
                        key={mode}
                        style={[styles.toggleBtn, rmViewMode === mode && styles.toggleBtnActive]}
                        onPress={() => setRmViewMode(mode)}
                        activeOpacity={0.7}
                      >
                        <Ionicons
                          name={mode === 'summary' ? 'list-outline' : 'layers-outline'}
                          size={14}
                          color={rmViewMode === mode ? colors.onPrimary : colors.text.secondary}
                        />
                        <Text style={[styles.toggleBtnText, rmViewMode === mode && styles.toggleBtnTextActive]}>
                          {mode === 'summary' ? 'Stock Summary' : 'Batch Register'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {/* Search */}
                  <View style={styles.rmSearchBox}>
                    <Ionicons name="search-outline" size={14} color={colors.text.muted} />
                    <TextInput
                      value={rmSearchText}
                      onChangeText={setRmSearchText}
                      placeholder="Search materials..."
                      placeholderTextColor={colors.text.muted}
                      style={{ ...Typography.bodySm, color: colors.text.primary, flex: 1, paddingVertical: Spacing.xxs }}
                    />
                  </View>
                </View>
                <View style={styles.divider} />

                {/* -------- Stock Summary View -------- */}
                {rmViewMode === 'summary' && (
                  <View>
                    {/* Table header */}
                    <View style={styles.rmTableHeader}>
                      <Text style={[styles.rmTh, { flex: 2.5 }]}>Material</Text>
                      <Text style={[styles.rmTh, { flex: 1, textAlign: 'right' }]}>STOCK</Text>
                      <Text style={[styles.rmTh, { flex: 1, textAlign: 'right' }]}>MIN</Text>
                      <Text style={[styles.rmTh, { flex: 1.3, textAlign: 'right' }]}>VALUE (₹)</Text>
                      <Text style={[styles.rmTh, { width: 56, textAlign: 'center' }]}>Status</Text>
                    </View>

                    {filteredMaterials.length === 0 ? (
                      <View style={{ alignItems: 'center', padding: Spacing.loose }}>
                        <Ionicons name="leaf-outline" size={32} color={colors.text.secondary} />
                        <Text style={{ color: colors.text.muted, marginTop: Spacing.sm }}>No raw materials found.</Text>
                      </View>
                    ) : (
                      filteredMaterials.map((rm, i) => {
                        const stock = rm.stockLevel || 0;
                        const matEntries = rawEntries.filter(e => {
                          const rmId = typeof e.rawMaterialId === 'object' ? (e.rawMaterialId as any)._id : e.rawMaterialId;
                          return rmId === rm._id && e.qty > 0;
                        });
                        const value = matEntries.reduce((s, e) => s + e.qty * (e.purchaseRate || 0), 0);
                        const isLow = stock <= rm.minReorder;
                        const batchCount = matEntries.length;

                        return (
                          <View
                            key={rm._id}
                            style={[
                              styles.rmSummaryRow,
                              i % 2 === 1 && { backgroundColor: colors.bg.secondary },
                              isLow && { backgroundColor: colors.danger + '08' },
                              i < filteredMaterials.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }
                            ]}
                          >
                            <View style={{ flex: 2.5 }}>
                              <Text style={styles.rmMaterialName} numberOfLines={1}>{rm.name}</Text>
                              <Text style={styles.rmSkuLabel}>{rm.sku} · {batchCount} batch{batchCount !== 1 ? 'es' : ''}</Text>
                            </View>
                            <Text style={[styles.rmTd, { flex: 1, textAlign: 'right', color: isLow ? colors.danger : colors.text.primary, fontWeight: '600' }]}>
                              {isIntegerQty(rm.unit, rm.category) ? formatNumber(stock, { maxDecimals: 0 }) : formatNumber(stock, { minDecimals: 2, maxDecimals: 2 })} {rm.unit}
                            </Text>
                            <Text style={[styles.rmTd, { flex: 1, textAlign: 'right' }]}>
                              {rm.minReorder} {rm.unit}
                            </Text>
                            <Text style={[styles.rmTd, { flex: 1.3, textAlign: 'right', color: colors.success, fontWeight: '600' }]}>
                              ₹{formatNumber(value, { maxDecimals: 0 })}
                            </Text>
                            <View style={{ width: 56, alignItems: 'center' }}>
                              {isLow ? (
                                <StatusPill  label={<>LOW</>} textStyle={{ ...Typography.eyebrow, color: colors.danger }} />
                              ) : (
                                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                              )}
                            </View>
                          </View>
                        );
                      })
                    )}

                    {/* Total row */}
                    {filteredMaterials.length > 0 && (
                      <View style={[styles.rmSummaryRow, { backgroundColor: colors.primary + '08', borderTopWidth: 2, borderTopColor: colors.primary }]}>
                        <Text style={{ ...Typography.bodySm, flex: 2.5, fontWeight: '600', color: colors.primary }}>TOTAL</Text>
                        <Text style={{ flex: 1 }} />
                        <Text style={{ flex: 1 }} />
                        <Text style={[styles.rmTd, { ...Typography.body, flex: 1.3, textAlign: 'right', color: colors.primary, fontWeight: '600' }]}>
                          ₹{formatNumber(totalStockValue, { maxDecimals: 0 })}
                        </Text>
                        <View style={{ width: 56 }} />
                      </View>
                    )}
                  </View>
                )}

                {/* -------- Batch Register View -------- */}
                {rmViewMode === 'batches' && (() => {
                  const activeBatches = rawEntries
                    .filter(e => e.qty > 0)
                    .sort((a, b) => {
                      const nA = typeof a.rawMaterialId === 'object' ? (a.rawMaterialId as any).name : '';
                      const nB = typeof b.rawMaterialId === 'object' ? (b.rawMaterialId as any).name : '';
                      return nA.localeCompare(nB);
                    });

                  return (
                    <View>
                      {/* Table header */}
                      <View style={styles.rmTableHeader}>
                        <Text style={[styles.rmTh, { flex: 2 }]}>Material / batch</Text>
                        <Text style={[styles.rmTh, { flex: 1, textAlign: 'right' }]}>QTY</Text>
                        <Text style={[styles.rmTh, { flex: 1, textAlign: 'right' }]}>RATE</Text>
                        <Text style={[styles.rmTh, { flex: 1.2, textAlign: 'right' }]}>VALUE</Text>
                        <Text style={[styles.rmTh, { flex: 1 }]}>Expiry</Text>
                      </View>

                      {activeBatches.length === 0 ? (
                        <View style={{ alignItems: 'center', padding: Spacing.loose }}>
                          <Ionicons name="layers-outline" size={32} color={colors.text.secondary} />
                          <Text style={{ color: colors.text.muted, marginTop: Spacing.sm }}>No active stock batches.</Text>
                        </View>
                      ) : (
                        activeBatches.map((entry, i) => {
                          const rmName = typeof entry.rawMaterialId === 'object' ? (entry.rawMaterialId as any).name : 'Unknown';
                          const rmUnit = typeof entry.rawMaterialId === 'object' ? (entry.rawMaterialId as any).unit : '';
                          const expDate = entry.expiryDate ? new Date(entry.expiryDate) : null;
                          const daysLeft = expDate ? Math.floor((expDate.getTime() - Date.now()) / 86400000) : null;
                          const isNearExpiry = daysLeft !== null && daysLeft <= 90;
                          const isCritical = daysLeft !== null && daysLeft <= 30;
                          const batchValue = entry.qty * (entry.purchaseRate || 0);

                          return (
                            <View
                              key={entry._id}
                              style={[
                                styles.rmBatchRow,
                                i % 2 === 1 && { backgroundColor: colors.bg.secondary },
                                isNearExpiry && { backgroundColor: isCritical ? colors.danger + '08' : colors.warning + '08' },
                                i < activeBatches.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }
                              ]}
                            >
                              <View style={{ flex: 2 }}>
                                <Text style={styles.rmMaterialName} numberOfLines={1}>{rmName}</Text>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginTop: Spacing.xxs }}>
                                  <StatusPill  label={<>{entry.batchNo}</>} textStyle={{ ...Typography.eyebrow, color: colors.primary }} />
                                  {entry.vendorName ? (
                                    <Text style={styles.rmSkuLabel}>{entry.vendorName}</Text>
                                  ) : null}
                                </View>
                              </View>
                              <Text style={[styles.rmTd, { flex: 1, textAlign: 'right', fontWeight: '600', color: colors.text.primary }]}>
                                {entry.rawMaterialId && typeof entry.rawMaterialId === 'object' && isIntegerQty(entry.rawMaterialId.unit, entry.rawMaterialId.category) ? formatNumber(entry.qty, { maxDecimals: 0 }) : formatNumber(entry.qty, { minDecimals: 2, maxDecimals: 2 })} {rmUnit}
                              </Text>
                              <Text style={[styles.rmTd, { flex: 1, textAlign: 'right' }]}>
                                {formatMoney(entry.purchaseRate || 0)}
                              </Text>
                              <Text style={[styles.rmTd, { flex: 1.2, textAlign: 'right', color: colors.success, fontWeight: '600' }]}>
                                ₹{formatNumber(batchValue, { maxDecimals: 0 })}
                              </Text>
                              <View style={{ flex: 1 }}>
                                {expDate ? (
                                  <>
                                    <Text style={[styles.rmTd, { color: isCritical ? colors.danger : isNearExpiry ? colors.warning : colors.text.muted, fontWeight: isNearExpiry ? '700' : '400' }]}>
                                      {formatDate(expDate, 'dayShortYear')}
                                    </Text>
                                    {daysLeft !== null && isNearExpiry && (
                                      <Text style={{ ...Typography.eyebrow, color: isCritical ? colors.danger : colors.warning }}>
                                        {daysLeft <= 0 ? 'EXPIRED' : `${daysLeft}d left`}
                                      </Text>
                                    )}
                                  </>
                                ) : (
                                  <Text style={[styles.rmTd, { color: colors.text.muted }]}>—</Text>
                                )}
                              </View>
                            </View>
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
