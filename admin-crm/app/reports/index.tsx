import * as Print from 'expo-print';
import GstReturnsPage from '../gst-returns';
import RawMaterialsReportTab from '../../features/reports/RawMaterialsReportTab';
import { AppText as Text } from '../../components/AppText';
import { EmptyState, StatusPill } from '../../components/WorkspacePrimitives';
import { Invoice } from '../../utils/api';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { View, ScrollView, StyleSheet, RefreshControl, Pressable, Platform } from 'react-native';
import { formatDate, formatNumber } from '../../utils/format';
import UnauthorizedScreen from '../../components/UnauthorizedScreen';
import { useReportsWorkspace } from '../../features/reports/useReportsWorkspace';

export default function ReportsScreen() {
  const {
    colors,
    styles,
    isDesktop,
    activeTab,
    refreshing,
    perm,
    saleInvs,
    purchInvs,
    gstCollected,
    gstPaid,
    reportMonth,
    setReportMonth,
    reportYear,
    setReportYear,
    reportType,
    setReportType,
    showMonthDropdown,
    setShowMonthDropdown,
    showYearDropdown,
    setShowYearDropdown,
    showReportTypeDropdown,
    setShowReportTypeDropdown,
    mfgAnalytics,
    rawMaterials,
    rawEntries,
    expiryAlerts,
    rmSearchText,
    setRmSearchText,
    rmViewMode,
    setRmViewMode,
    dataError,
    onRefresh,
    today,
    agingData,
    handlePrintReport,
    handlePrintRawMaterialReport,
    netPayable,
    isItc,
    MONTHS_SHORT,
    MONTHS_FULL,
    renderReportSelector,
  } = useReportsWorkspace();

  if (perm.permissions && !perm.can('report:view')) {
    return (
      <UnauthorizedScreen
        title="Reports & Analytics Chamber Locked"
        description="Your account role does not hold the required Veda credentials for viewing financial statements, GST filings & operational reports."
        requiredPermission="report:view"
      />
    );
  }

  return (
    <View style={styles.screen}>

      {/* Content Area */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {dataError ? (
          <View style={{ padding: Spacing.compact, borderRadius: Radius.sm, backgroundColor: colors.danger + '12', marginBottom: Spacing.compact }}>
            <Text style={{ color: colors.danger }}>{dataError}</Text>
            <TouchableOpacity onPress={onRefresh} style={{ marginTop: Spacing.sm }}>
              <Text style={{ color: colors.primary, fontWeight: '600' }}>Retry loading report data</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {/* ==================== TAB 1: Monthly Accounting ==================== */}
        {activeTab === 'accounting' && (
          <View>
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: Spacing.compact }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="document-text" size={20} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>Monthly Accounting Report</Text>
                    <Text style={styles.sectionCardSubtitle}>Generate printable GST-compliant Sale / Purchase register PDF</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>

              <View style={[styles.divider]} />

              {/* Controls */}
              <View style={{ zIndex: 4000 }}>
                {(showReportTypeDropdown || showMonthDropdown || showYearDropdown) && (
                  <Pressable
                    style={[StyleSheet.absoluteFill, { zIndex: 2500, ...(Platform.OS === 'web' ? { position: 'fixed' as any } : {}) }]}
                    onPress={() => { setShowReportTypeDropdown(false); setShowMonthDropdown(false); setShowYearDropdown(false); }}
                  />
                )}

                <View style={[styles.controlsRow, { zIndex: 3000 }]}>
                  {/* Report Type */}
                  <View style={{ position: 'relative', zIndex: showReportTypeDropdown ? 2000 : 1 }}>
                    <TouchableOpacity
                      style={[styles.dropdownTrigger, { width: 160 }]}
                      onPress={() => { setShowReportTypeDropdown(!showReportTypeDropdown); setShowMonthDropdown(false); setShowYearDropdown(false); }}
                    >
                      <Text style={styles.dropdownTriggerText}>{reportType === 'sale' ? 'Sale Report' : 'Purchase Report'}</Text>
                      <Ionicons name={showReportTypeDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>
                    {showReportTypeDropdown && (
                      <View style={[styles.dropdownPanel, { width: 160 }]}>
                        {['sale', 'purchase'].map(type => (
                          <TouchableOpacity
                            key={type}
                            style={[styles.dropdownItem, reportType === type && styles.dropdownItemActive]}
                            onPress={() => { setReportType(type as 'sale' | 'purchase'); setShowReportTypeDropdown(false); }}
                          >
                            <Text style={[styles.dropdownItemText, reportType === type && { fontWeight: '600', color: colors.primary }]}>
                              {type === 'sale' ? 'Sale Report' : 'Purchase Report'}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>

                  {/* Month */}
                  <View style={{ position: 'relative', zIndex: showMonthDropdown ? 2000 : 1 }}>
                    <TouchableOpacity
                      style={[styles.dropdownTrigger, { width: 130 }]}
                      onPress={() => { setShowMonthDropdown(!showMonthDropdown); setShowYearDropdown(false); setShowReportTypeDropdown(false); }}
                    >
                      <Text style={styles.dropdownTriggerText}>{MONTHS_FULL[reportMonth]}</Text>
                      <Ionicons name={showMonthDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>
                    {showMonthDropdown && (
                      <View style={[styles.dropdownPanel, { width: 130 }]}>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 250 }}>
                          {MONTHS_FULL.map((m, idx) => (
                            <TouchableOpacity
                              key={m}
                              style={[styles.dropdownItem, reportMonth === idx && styles.dropdownItemActive]}
                              onPress={() => { setReportMonth(idx); setShowMonthDropdown(false); }}
                            >
                              <Text style={[styles.dropdownItemText, reportMonth === idx && { fontWeight: '600', color: colors.primary }]}>{m}</Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Year */}
                  <View style={{ position: 'relative', zIndex: showYearDropdown ? 2000 : 1 }}>
                    <TouchableOpacity
                      style={[styles.dropdownTrigger, { width: 90 }]}
                      onPress={() => { setShowYearDropdown(!showYearDropdown); setShowMonthDropdown(false); setShowReportTypeDropdown(false); }}
                    >
                      <Text style={styles.dropdownTriggerText}>{reportYear}</Text>
                      <Ionicons name={showYearDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>
                    {showYearDropdown && (
                      <View style={[styles.dropdownPanel, { width: 90 }]}>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 200 }}>
                          {[2023, 2024, 2025, 2026, 2027, 2028].map(y => (
                            <TouchableOpacity
                              key={y}
                              style={[styles.dropdownItem, reportYear === y && styles.dropdownItemActive]}
                              onPress={() => { setReportYear(y); setShowYearDropdown(false); }}
                            >
                              <Text style={[styles.dropdownItemText, reportYear === y && { fontWeight: '600', color: colors.primary }]}>{y}</Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Generate Button */}
                  <TouchableOpacity style={styles.generateBtn} onPress={handlePrintReport}>
                    <Ionicons name="print" size={16} color={colors.onPrimary} />
                    <Text style={styles.generateBtnText}>Generate & Print PDF</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Preview stats for selected month */}
              {(() => {
                const invs = reportType === 'sale' ? saleInvs : purchInvs;
                const filtered = invs.filter(i => {
                  if (!i.date) return false;
                  const d = new Date(i.date);
                  return d.getMonth() === reportMonth && d.getFullYear() === reportYear && (i.mode === 'regular' || (i.mode as any) === 'pakka');
                });
                const total = filtered.reduce((s, i) => s + (i.amount || 0), 0);
                const totalTax = filtered.reduce((s, i) => s + (i.cgst || 0) + (i.sgst || 0) + (i.igst || 0), 0);
                return (
                  <View style={[styles.previewGrid, { marginTop: Spacing.comfortable }]}>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>Invoices Found</Text>
                      <Text style={[styles.previewCellValue, { color: colors.primary }]}>{filtered.length}</Text>
                    </View>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>Total Value</Text>
                      <Text style={[styles.previewCellValue, { color: colors.text.primary }]}>₹{formatNumber(total)}</Text>
                    </View>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>GST in Period</Text>
                      <Text style={[styles.previewCellValue, { color: colors.warning }]}>₹{formatNumber(totalTax)}</Text>
                    </View>
                    <View style={styles.previewCell}>
                      <Text style={styles.previewCellLabel}>Report Period</Text>
                      <Text style={[styles.previewCellValue, { ...Typography.body, color: colors.text.secondary }]}>{MONTHS_SHORT[reportMonth]} {reportYear}</Text>
                    </View>
                  </View>
                );
              })()}
            </View>
          </View>
        )}

        {/* ==================== TAB 2: GST & ITC ==================== */}
        {activeTab === 'gst' && (
          <View>
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: Spacing.compact }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="calculator" size={20} color={colors.success} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>GST Tax Administration & ITC</Text>
                    <Text style={styles.sectionCardSubtitle}>Consolidated GST collected vs. paid, and net tax liability</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>
              <View style={styles.divider} />

              <View style={[styles.gstGrid, { flexDirection: isDesktop ? 'row' : 'column' }]}>
                <View style={[styles.gstGridItem, isDesktop && { borderRightWidth: 1, borderRightColor: colors.border }]}>
                  <Text style={styles.gstLabel}>GST Collected (Outward)</Text>
                  <Text style={[styles.gstValue, { color: colors.primary }]}>₹{formatNumber(gstCollected)}</Text>
                  <Text style={styles.gstSubtext}>From sale invoices (CGST + SGST / IGST)</Text>
                </View>
                <View style={[styles.gstGridItem, isDesktop && { borderRightWidth: 1, borderRightColor: colors.border }]}>
                  <Text style={styles.gstLabel}>GST Paid / ITC (Inward)</Text>
                  <Text style={[styles.gstValue, { color: colors.success }]}>₹{formatNumber(gstPaid)}</Text>
                  <Text style={styles.gstSubtext}>From purchase invoices / input credit</Text>
                </View>
                <View style={styles.gstGridItem}>
                  {isItc ? (
                    <View style={[styles.itcBanner, { backgroundColor: colors.success + '15', borderColor: colors.success }]}>
                      <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                      <View>
                        <Text style={[styles.itcBannerTitle, { color: colors.success }]}>Accumulated ITC</Text>
                        <Text style={styles.itcBannerValue}>₹{formatNumber(Math.abs(netPayable))}</Text>
                        <Text style={styles.itcBannerDesc}>Excess credits to offset liability.</Text>
                      </View>
                    </View>
                  ) : (
                    <View style={[styles.itcBanner, { backgroundColor: colors.warning + '15', borderColor: colors.warning }]}>
                      <Ionicons name="alert-circle" size={22} color={colors.warning} />
                      <View>
                        <Text style={[styles.itcBannerTitle, { color: colors.warning }]}>Net GST Payable</Text>
                        <Text style={styles.itcBannerValue}>₹{formatNumber(netPayable)}</Text>
                        <Text style={styles.itcBannerDesc}>Tax exceeds inward credits.</Text>
                      </View>
                    </View>
                  )}
                </View>
              </View>
            </View>

            {/* Embedded Official GSTR-1 & GSTR-3B Return Generator */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.iconBadge}>
                  <Ionicons name="document-attach" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionCardTitle}>Monthly Statutory GST Returns (GSTR-1 & GSTR-3B)</Text>
                  <Text style={styles.sectionCardSubtitle}>Official filing reports with Table 9B Credit/Debit Notes</Text>
                </View>
              </View>
              <View style={styles.divider} />

              <GstReturnsPage />
            </View>
          </View>
        )}

        {/* ==================== TAB 3: Receivables Aging ==================== */}
        {activeTab === 'aging' && (
          <View>
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: Spacing.compact }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="time" size={20} color={colors.warning} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>Receivables Aging Report</Text>
                    <Text style={styles.sectionCardSubtitle}>Outstanding unpaid invoice balances by overdue period</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>
              <View style={styles.divider} />

              <View style={styles.agingGrid}>
                {[
                  { label: 'NOT YET DUE', value: agingData.notDue, color: colors.success },
                  { label: '1–30 DAYS', value: agingData.days0_30, color: colors.warning },
                  { label: '31–60 DAYS', value: agingData.days31_60, color: colors.warning },
                  { label: '61–90 DAYS', value: agingData.days61_90, color: colors.danger },
                  { label: '> 90 DAYS', value: agingData.days90Plus, color: colors.danger },
                ].map(item => (
                  <View key={item.label} style={[styles.agingCard, { borderTopColor: item.color, borderTopWidth: 3 }]}>
                    <Text style={[styles.agingCardLabel, { color: item.color }]}>{item.label}</Text>
                    <Text style={[styles.agingCardValue, { color: item.color }]}>
                      ₹{formatNumber(item.value)}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={[styles.overdueAlert, { borderColor: colors.danger, backgroundColor: colors.danger + '10' }]}>
                <Ionicons name="alert-circle" size={20} color={colors.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.overdueAlertTitle, { color: colors.danger }]}>Total Overdue Receivables</Text>
                  <Text style={[styles.overdueAlertValue, { color: colors.danger }]}>₹{formatNumber(agingData.totalOverdue)}</Text>
                  <Text style={styles.overdueAlertDesc}>Total outstanding cash flow tied up in overdue invoices.</Text>
                </View>
              </View>
            </View>

            {/* Overdue Invoice Detail */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <Text style={styles.sectionCardTitle}>Overdue Invoice Breakdown</Text>
              <View style={styles.divider} />
              {saleInvs.filter(inv => {
                if (!inv.isFinalized || inv.status === 'paid') return false;
                let due = inv.dueDate ? new Date(inv.dueDate) : new Date(new Date(inv.date).getTime() + 30 * 86400000);
                due.setHours(0, 0, 0, 0);
                return today.getTime() > due.getTime();
              }).sort((a, b) => {
                const dA = a.dueDate ? new Date(a.dueDate) : new Date(new Date(a.date).getTime() + 30 * 86400000);
                const dB = b.dueDate ? new Date(b.dueDate) : new Date(new Date(b.date).getTime() + 30 * 86400000);
                return dA.getTime() - dB.getTime();
              }).slice(0, 15).map((inv, i) => {
                let due = inv.dueDate ? new Date(inv.dueDate) : new Date(new Date(inv.date).getTime() + 30 * 86400000);
                due.setHours(0, 0, 0, 0);
                const diffDays = Math.floor((today.getTime() - due.getTime()) / 86400000);
                const isHighRisk = diffDays > 60;
                return (
                  <View key={inv._id || i} style={[styles.overdueRow, i < 14 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.overdueRowParty} numberOfLines={1}>{inv.customerName || '—'}</Text>
                      <Text style={styles.overdueRowInvNo}>{inv.invoiceNo} · Due: {formatDate(due)}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.overdueRowAmt, { color: isHighRisk ? colors.danger : colors.warning }]}>
                        ₹{formatNumber((inv.amount || 0))}
                      </Text>
                      <Text style={[styles.overdueRowDays, { color: isHighRisk ? colors.danger : colors.warning }]}>
                        {diffDays}d overdue
                      </Text>
                    </View>
                  </View>
                );
              })}
              {saleInvs.filter(inv => {
                if (!inv.isFinalized || inv.status === 'paid') return false;
                let due = inv.dueDate ? new Date(inv.dueDate) : new Date(new Date(inv.date).getTime() + 30 * 86400000);
                due.setHours(0, 0, 0, 0);
                return today.getTime() > due.getTime();
              }).length === 0 && (
                  <EmptyState compact icon="checkmark-circle-outline" title="No overdue invoices — great work!" />
                )}
            </View>
          </View>
        )}

        {/* ==================== TAB 4: Manufacturing ==================== */}
        {activeTab === 'manufacturing' && (
          <View>
            {/* Asset Valuation */}
            <View style={styles.sectionCard}>
              <View style={[styles.sectionCardHeader, { flexWrap: 'wrap', gap: Spacing.compact }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.compact, flex: 1, minWidth: 260 }}>
                  <View style={styles.iconBadge}>
                    <Ionicons name="analytics" size={20} color={colors.purple || colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sectionCardTitle}>Manufacturing Asset Valuation</Text>
                    <Text style={styles.sectionCardSubtitle}>Live raw material & finished goods inventory value</Text>
                  </View>
                </View>
                {renderReportSelector()}
              </View>
              <View style={styles.divider} />

              <View style={[styles.mfgValGrid, { flexDirection: isDesktop ? 'row' : 'column' }]}>
                <View style={[styles.mfgValCard, { borderColor: colors.success }]}>
                  <View style={styles.mfgValIcon}>
                    <Ionicons name="leaf-outline" size={22} color={colors.success} />
                  </View>
                  <Text style={styles.mfgValLabel}>Raw Stock Valuation</Text>
                  <Text style={[styles.mfgValValue, { color: colors.success }]}>
                    {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber((mfgAnalytics?.netRawMaterialValue || 0), { minDecimals: 2 })}`}
                  </Text>
                  <Text style={styles.mfgValSub}>Active ingredient batches × purchase rate</Text>
                </View>
                <View style={[styles.mfgValCard, { borderColor: colors.primary }]}>
                  <View style={styles.mfgValIcon}>
                    <Ionicons name="cube-outline" size={22} color={colors.primary} />
                  </View>
                  <Text style={styles.mfgValLabel}>Finished Goods Value</Text>
                  <Text style={[styles.mfgValValue, { color: colors.primary }]}>
                    {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber((mfgAnalytics?.netFinishedGoodsValue || 0), { minDecimals: 2 })}`}
                  </Text>
                  <Text style={styles.mfgValSub}>Inventory boxes × product MRP</Text>
                </View>
                <View style={[styles.mfgValCard, { borderColor: colors.warning, backgroundColor: colors.primary + '03' }]}>
                  <View style={styles.mfgValIcon}>
                    <Ionicons name="wallet-outline" size={22} color={colors.warning} />
                  </View>
                  <Text style={styles.mfgValLabel}>Total Facility Assets</Text>
                  <Text style={[styles.mfgValValue, { color: colors.warning }]}>
                    {mfgAnalytics?.valuationHidden ? '—' : `₹${formatNumber(((mfgAnalytics?.netRawMaterialValue || 0) + (mfgAnalytics?.netFinishedGoodsValue || 0)), { minDecimals: 2 })}`}
                  </Text>
                  <Text style={styles.mfgValSub}>Raw stock + finished goods combined</Text>
                </View>
              </View>
            </View>

            {/* Yield Performance */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.iconBadge}>
                  <Ionicons name="bar-chart" size={20} color={colors.success} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionCardTitle}>Yield Performance & Efficiency</Text>
                  <Text style={styles.sectionCardSubtitle}>Last 10 completed production batch efficiency (actual vs. planned)</Text>
                </View>
              </View>
              <View style={styles.divider} />

              {mfgAnalytics?.yieldPerformance && mfgAnalytics.yieldPerformance.length > 0 ? (
                <View style={{ gap: Spacing.comfortable }}>
                  {mfgAnalytics.yieldPerformance.map((item: any, idx: number) => {
                    const isLow = item.efficiency < 95;
                    const barColor = isLow ? colors.warning : colors.success;
                    return (
                      <View key={idx}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.tight, alignItems: 'center' }}>
                          <View style={{ flex: 1, marginRight: Spacing.sm }}>
                            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                              Batch {item.batchNo} · {item.productName}
                            </Text>
                            <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xxs }}>
                              Yielded {item.actualYieldQty} / {item.plannedQty} planned units
                            </Text>
                          </View>
                          <StatusPill  label={<>{item.efficiency}%</>} textStyle={{ ...Typography.bodySm, fontWeight: '600', color: barColor }} />
                        </View>
                        <View style={{ height: 8, backgroundColor: colors.border, borderRadius: Radius.xs, overflow: 'hidden' }}>
                          <View style={{ height: '100%', width: `${Math.min(100, item.efficiency)}%`, backgroundColor: barColor, borderRadius: Radius.xs }} />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <EmptyState compact icon="bar-chart-outline" title="No completed yield batches to analyse yet." />
              )}
            </View>

            {/* Production Timeline Summary */}
            <View style={[styles.sectionCard, { marginTop: Spacing.md }]}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.iconBadge}>
                  <Ionicons name="calendar" size={20} color={colors.info || colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionCardTitle}>Production Run Timeline</Text>
                  <Text style={styles.sectionCardSubtitle}>Recent 20 production runs and their status</Text>
                </View>
              </View>
              <View style={styles.divider} />

              {mfgAnalytics?.timeline && mfgAnalytics.timeline.length > 0 ? (
                <View style={{ gap: Spacing.compact }}>
                  {mfgAnalytics.timeline.map((run: any, idx: number) => {
                    const statusColors: Record<string, string> = {
                      in_progress: colors.primary,
                      qc_hold: colors.warning,
                      completed: colors.success,
                      cancelled: colors.danger,
                    };
                    const statusColor = statusColors[run.status] || colors.text.muted;
                    const start = formatDate(run.startDate, 'shortDay');
                    const end = run.endDate ? formatDate(run.endDate, 'shortDay') : 'Ongoing';
                    return (
                      <View key={run.id || idx} style={[styles.timelineRow, { borderLeftColor: statusColor }]}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                              {run.batchNo}
                            </Text>
                            <StatusPill  label={<>{run.status.toUpperCase()}</>} textStyle={{ ...Typography.eyebrow, color: statusColor }} />
                          </View>
                          <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xxs }}>{run.productName}</Text>
                          <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>{start} → {end}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{run.actualYieldQty || run.plannedQty} units</Text>
                          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Planned: {run.plannedQty}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <EmptyState compact icon="calendar-outline" title="No production timeline data." />
              )}
            </View>
          </View>
        )}

        {activeTab === 'rawmaterials' && (
          <RawMaterialsReportTab
            rawMaterials={rawMaterials}
            rawEntries={rawEntries}
            expiryAlerts={expiryAlerts}
            rmSearchText={rmSearchText}
            setRmSearchText={setRmSearchText}
            rmViewMode={rmViewMode}
            setRmViewMode={setRmViewMode}
            handlePrintRawMaterialReport={handlePrintRawMaterialReport}
            renderReportSelector={renderReportSelector}
          />
        )}

        <View style={{ height: 40 }} />

      </ScrollView>
    </View>
  );
}
