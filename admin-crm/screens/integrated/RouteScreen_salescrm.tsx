import { formatDate, formatMoneyAuto } from '../../utils/format';
import { StatusPill, EmptyState, WorkspaceTabs, WorkspaceError } from '../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useState, useCallback } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Layout, withAlpha, Semibold, NumericText } from '../../constants/theme';
import { api, Complaint, Sample } from '../../utils/api';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useAuth } from '../../utils/auth';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useRetainedList } from '../../utils/useRetainedList';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { Money } from '../../components/Money';
import { rowKey } from '../../utils/listKey';
import { ComplaintModal } from '../../features/sales-crm/ComplaintModal';
import { ResolveComplaintModal } from '../../features/sales-crm/ResolveComplaintModal';
import { SampleModal } from '../../features/sales-crm/SampleModal';
import { TargetModal, TargetAgent } from '../../features/sales-crm/TargetModal';
import { messageOf } from '../../utils/errorMessage';
import { Screen } from '../../components/Screen';

type CRMTab = 'complaints' | 'samples' | 'targets';

const MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];

export default function SalesCRMScreen() {
  const perm = usePermission();
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [activeTab, setActiveTab] = useState<CRMTab>('complaints');
  const listPageSize = 25;
  const [cmpStatusFilter, setCmpStatusFilter] = useState('all');
  const [cmpTypeFilter, ] = useState('all');
  const [showCmpModal, setShowCmpModal] = useState(false);
  const [showSampleModal, setShowSampleModal] = useState(false);
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [resolvingCmp, setResolvingCmp] = useState<Complaint | null>(null);

  // ── Targets / Commission ──
  const [targetMonth, setTargetMonth] = useState(new Date().getMonth() + 1);
  const [targetYear, setTargetYear] = useState(new Date().getFullYear());
  const [commissionRate, setCommissionRate] = useState('5');

  const complaintsList = useRetainedList<Complaint>(
    `salescrm:complaints:${cmpStatusFilter}:${cmpTypeFilter}`,
    async (page) => {
      const result = await api.getComplaints(cmpStatusFilter, cmpTypeFilter, '', page, listPageSize) as { items: Complaint[]; totalPages: number; page?: number };
      return { data: result.items || [], page: result.page || page, totalPages: result.totalPages || 1 };
    },
    'Unable to load complaints',
  );
  const samplesList = useRetainedList<Sample>(
    'salescrm:samples',
    async (page) => {
      const result = await api.getSamples('all', '', page, listPageSize) as { items: Sample[]; totalPages: number; page?: number };
      return { data: result.items || [], page: result.page || page, totalPages: result.totalPages || 1 };
    },
    'Unable to load samples',
  );
  const targetsQuery = useRetainedQuery(
    `salescrm:targets:${targetMonth}:${targetYear}:${commissionRate}`,
    useCallback(async () => {
      const [t, u, c] = await Promise.all([
        api.getSalesTargets(targetMonth, targetYear),
        api.getUsers(),
        api.getCommissionReport(targetMonth, targetYear, parseFloat(commissionRate) || 5),
      ]);
      return { targets: t, users: (u as TargetAgent[]).filter(u2 => u2.role === 'agent' || u2.role === 'manager'), commission: c };
    }, [targetMonth, targetYear, commissionRate]),
    'Unable to load targets',
  );

  const complaints = complaintsList.rows;
  const samples = samplesList.rows;
  const targets = targetsQuery.data?.targets ?? [];
  const users = targetsQuery.data?.users ?? [];
  const commission = targetsQuery.data?.commission ?? null;
  const loadErrors: Record<string, string> = {};
  if (complaintsList.error) loadErrors.complaints = complaintsList.error;
  if (samplesList.error) loadErrors.samples = samplesList.error;
  if (targetsQuery.error) loadErrors.targets = targetsQuery.error;

  const { reload: reloadComplaints } = complaintsList;
  const { reload: reloadSamples } = samplesList;
  const { reload: reloadTargets } = targetsQuery;
  const load = useCallback(
    () => Promise.all([reloadComplaints(), reloadSamples(), reloadTargets()]),
    [reloadComplaints, reloadSamples, reloadTargets],
  );

  const activeListLoadingMore = activeTab === 'complaints' ? complaintsList.loadingMore : samplesList.loadingMore;
  const handleLoadMoreActiveList = activeTab === 'complaints' ? complaintsList.loadMoreOnScroll : samplesList.loadMoreOnScroll;

  const onRefresh = useCallback(async () => {
    api.clearCache();
    await load();
  }, [load]);
  const refreshing = complaintsList.refreshing || samplesList.refreshing;

  // ── Complaint handlers ──



  const handleDeleteComplaint = async (id: string) => {
    confirm({
      title: 'Delete complaint?',
      description: 'Are you sure you want to delete this complaint? This cannot be undone.',
      destructive: true,
      confirmLabel: 'Delete',
      iconName: 'trash-outline',
      onConfirm: async () => {
        try {
          await api.deleteComplaint(id);
          showToast('Complaint deleted', 'success');
          load();
        } catch (e) {
          showToast(messageOf(e, 'Could not delete the complaint'), 'error');
        }
      }
    });
  };

  // ── Sample handlers ──


  // ── Target handlers ──

  const statusColors: Record<string, string> = {
    open: colors.danger, in_progress: colors.warning, resolved: colors.success, closed: colors.text.muted,
  };
  const priorityColors: Record<string, string> = { low: colors.success, medium: colors.warning, high: colors.danger };
  const sampleStatusColors: Record<string, string> = {
    given: colors.primary, follow_up_done: colors.warning, converted: colors.success, no_response: colors.text.muted,
  };

  const TABS = [
    { id: 'complaints', label: 'Complaints & returns', icon: 'chatbubble-ellipses-outline' },
    { id: 'samples',    label: 'Sample management',    icon: 'gift-outline' },
    { id: 'targets',    label: 'Targets & commission', icon: 'trophy-outline' },
  ] as const;

  return (
    <Screen>

      <View style={styles.tabsContainer}>
        <WorkspaceTabs
          tabs={TABS.map(tab => ({ ...tab }))}
          value={activeTab}
          onChange={setActiveTab}
        />
      </View>

      <ScrollView style={styles.fill} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 320 &&
              (activeTab === 'complaints' || activeTab === 'samples')) handleLoadMoreActiveList();
        }}
        scrollEventThrottle={300}>

        {/* ===== TAB 1: COMPLAINTS ===== */}
        {activeTab === 'complaints' && (
          <View>
            {loadErrors.complaints ? <WorkspaceError message={loadErrors.complaints} onRetry={load} /> : null}
            {/* Stats */}
            <View style={styles.statsRow}>
              {[
                { label: 'Open', val: complaints.filter(c => c.status === 'open').length, color: colors.danger },
                { label: 'In progress', val: complaints.filter(c => c.status === 'in_progress').length, color: colors.warning },
                { label: 'Resolved', val: complaints.filter(c => c.status === 'resolved').length, color: colors.success },
                { label: 'Total', val: complaints.length, color: colors.primary },
              ].map(s => (
                <View key={s.label} style={styles.statCard}>
                  <Text style={[styles.statValue, { color: s.color }]}>{s.val}</Text>
                  <Text style={styles.statLabel}>{s.label}</Text>
                </View>
              ))}
            </View>

            {/* Filters + Add */}
            <View style={styles.card}>
              <View style={styles.filterBar}>
                <View style={styles.filterChipsRow}>
                  {(['all','open','in_progress','resolved','closed'] as const).map(s => (
                    <TouchableOpacity key={s} style={[styles.filterChip, cmpStatusFilter === s && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => setCmpStatusFilter(s)}>
                      <Text style={[styles.filterChipText, cmpStatusFilter === s && { color: colors.onPrimary }]}>{s === 'all' ? 'All' : s.replace('_',' ')}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <WorkspaceButton label="Log complaint" icon="add" onPress={() => setShowCmpModal(true)} variant="secondary" />
              </View>
            </View>

            {/* List */}
            {complaints.length === 0 && !loadErrors.complaints ? (
              <EmptyState title={<>No complaints found.</>}  />
            ) : complaints.map(cmp => (
              <View key={cmp._id} style={styles.card}>
                <View style={styles.cardTopRow}>
                  <View style={styles.fill}>
                    <View style={styles.cardBadgeRow}>
                      <Text style={styles.bodyStrong}>{cmp.complaintNo}</Text>
                      <StatusPill  label={<>{cmp.status.replace('_',' ').toUpperCase()}</>} textStyle={[styles.badgeText, { color: statusColors[cmp.status] }]} />
                      <StatusPill  label={<>{cmp.priority.toUpperCase()}</>} textStyle={[styles.badgeText, { color: priorityColors[cmp.priority] }]} />
                      <StatusPill  label={<>{cmp.type.toUpperCase()}</>} textStyle={[styles.badgeText, { color: colors.info }]} />
                    </View>
                    <Text style={styles.cardSubTitle}>{cmp.customerName}{cmp.customerPhone ? ` · ${cmp.customerPhone}` : ''}</Text>
                    {cmp.invoiceNo ? <Text style={styles.metaText}>Invoice: {cmp.invoiceNo}{cmp.productName ? ` · ${cmp.productName}` : ''}</Text> : null}
                  </View>
                  <View style={styles.cardActions}>
                    {(cmp.status === 'open' || cmp.status === 'in_progress') && (
                      <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.success, 0.251) }]} onPress={() => setResolvingCmp(cmp)} accessibilityRole="button" accessibilityLabel="Resolve complaint">
                        <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
                      </TouchableOpacity>
                    )}
                    {perm.can('quality:approve') && (
                      <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251) }]} onPress={() => handleDeleteComplaint(cmp._id)} accessibilityRole="button" accessibilityLabel="Delete complaint">
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
                <Text style={styles.descriptionText}>{cmp.description}</Text>
                {cmp.resolution ? (
                  <View style={[styles.resolutionBox, { backgroundColor: colors.bg.secondary, borderColor: colors.success }]}>
                    <Text style={styles.resolutionLabel}>Resolution</Text>
                    <Text style={styles.resolutionBody}>{cmp.resolution}</Text>
                    {cmp.resolvedBy ? <Text style={styles.metaSpaced}>By: {cmp.resolvedBy}</Text> : null}
                  </View>
                ) : null}
                <Text style={styles.dateText}>{formatDate(cmp.createdAt, 'dayNumeric')}</Text>
              </View>
            ))}
          </View>
        )}

        {/* ===== TAB 2: SAMPLES ===== */}
        {activeTab === 'samples' && (
          <View>
            {loadErrors.samples ? <WorkspaceError message={loadErrors.samples} onRetry={load} /> : null}
            {/* KPI */}
            <View style={styles.statsRow}>
              {[
                { label: 'Total samples', val: samples.length, color: colors.primary },
                { label: 'Converted', val: samples.filter(s => s.status === 'converted').length, color: colors.success },
                { label: 'Follow-up due', val: samples.filter(s => s.status === 'given' && s.followUpDate && new Date(s.followUpDate) < new Date()).length, color: colors.warning },
                { label: 'Total MRP', val: `${formatMoneyAuto(samples.reduce((s, x) => s + x.totalMrpValue, 0))}`, color: colors.danger, isText: true },
              ].map(s => (
                <View key={s.label} style={styles.statCard}>
                  <Text style={[styles.statValue, { color: s.color, fontSize: s.isText ? Typography.body.fontSize : Typography.h1.fontSize }]}>{s.val}</Text>
                  <Text style={styles.statLabel}>{s.label}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <View style={styles.rowEnd}>
                <WorkspaceButton label="Log sample" icon="add" onPress={() => setShowSampleModal(true)} variant="secondary" />
              </View>
            </View>

            {samples.length === 0 && !loadErrors.samples ? (
              <EmptyState title={<>No samples logged yet.</>}  />
            ) : samples.map(smp => (
              <View key={smp._id} style={styles.card}>
                <View style={styles.rowBetweenStart}>
                  <View style={styles.fill}>
                    <View style={styles.cardBadgeRow}>
                      <Text style={styles.bodyStrong}>{smp.sampleNo}</Text>
                      <StatusPill  label={<>{smp.status.replace('_',' ').toUpperCase()}</>} textStyle={[styles.badgeText, { color: sampleStatusColors[smp.status] }]} />
                    </View>
                    <Text style={styles.cardSubTitle}> To: {smp.givenTo}{smp.designation ? ` (${smp.designation})` : ''}</Text>
                    {smp.location ? <Text style={styles.metaText}> {smp.location}</Text> : null}
                    {smp.purpose ? <Text style={styles.metaText}>Purpose: {smp.purpose}</Text> : null}
                    <Text style={styles.metaText}>
                      By: {smp.givenBy} · {formatDate(smp.date)}
                    </Text>
                  </View>
                  <View style={styles.amountColumn}>
                    <Money value={smp.totalMrpValue} compact style={[styles.bodyStrong, { color: colors.success }]} />
                    {perm.can('inventory:delete') && (
                    <TouchableOpacity 
                      style={[styles.iconBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251) }]} 
                      accessibilityRole="button"
                      accessibilityLabel="Delete sample record"
                      onPress={() => {
                        confirm({
                          title: 'Delete sample record?',
                          description: 'Are you sure you want to delete this sample record?',
                          destructive: true,
                          confirmLabel: 'Delete',
                          iconName: 'trash-outline',
                          onConfirm: async () => {
                            await api.deleteSample(smp._id);
                            load();
                          }
                        });
                      }}
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                    </TouchableOpacity>
                    )}
                  </View>
                </View>
                <View style={styles.sampleItems}>
                  {smp.items.map((item, idx) => (
                    <View key={rowKey(item, idx)} style={[styles.metaRow, idx === 0 && styles.metaRowFirst]}>
                      <Text style={styles.sampleItemName}>{item.productName}{item.size ? ` (${item.size})` : ''}</Text>
                      <Text style={styles.secondaryText}>× {item.qty}</Text>
                      <Money value={item.mrp} compact style={styles.sampleItemAmount} />
                    </View>
                  ))}
                </View>
                <View style={styles.sampleStatusChips}>
                  {perm.can('inventory:edit') && (['given','follow_up_done','converted','no_response'] as const).map(s => (
                    <TouchableOpacity key={s} style={[styles.filterChip, smp.status === s && { backgroundColor: sampleStatusColors[s], borderColor: sampleStatusColors[s] }]}
                      onPress={() => { api.updateSample(smp._id, { status: s }).then(() => load()); }}>
                      <Text style={[styles.filterChipText, smp.status === s && { color: colors.onPrimary }]}>{s.replace('_',' ')}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}

        {/* ===== TAB 3: TARGETS & Commission ===== */}
        {activeTab === 'targets' && (
          <View>
            {Object.keys(loadErrors).length > 0 ? <WorkspaceError message={Object.values(loadErrors).join(' ')} onRetry={load} /> : null}
            {/* Month/Year selector */}
            <View style={styles.card}>
              <View style={styles.periodBar}>
                <View style={styles.periodControls}>
                  <Text style={styles.periodLabel}>Period:</Text>
                  <View style={styles.periodSelect}>
                    <ResponsiveSelect
                      value={String(targetMonth)}
                      onChange={v => setTargetMonth(parseInt(v, 10))}
                      options={MONTHS_FULL.map((m, i) => ({ value: String(i + 1), label: m }))}
                    />
                  </View>
                  <View style={styles.periodSelect}>
                    <ResponsiveSelect
                      value={String(targetYear)}
                      onChange={v => setTargetYear(parseInt(v, 10))}
                      options={[2024, 2025, 2026, 2027].map(y => ({ value: String(y), label: String(y) }))}
                    />
                  </View>
                  <View style={styles.commissionField}>
                    <Text style={styles.secondaryText}>Commission %:</Text>
                    <TextInput style={[styles.smallInput, { width: 60 }]} value={commissionRate} onChangeText={setCommissionRate} keyboardType="numeric" placeholder="5" />
                  </View>
                </View>
                <WorkspaceButton label="Set target" icon="add" onPress={() => setShowTargetModal(true)} variant="secondary" />
              </View>
            </View>

            {/* Commission Report */}
            {commission && commission.agents.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Commission Report — {MONTHS_FULL[targetMonth - 1]} {targetYear}</Text>
                <Text style={styles.reportCaption}>Commission Rate: {commission.commissionRate}% on finalized invoices</Text>
                {/* Table header */}
                <View style={[styles.tableHeader]}>
                  <Text style={[styles.th, { flex: 2 }]}>AGENT</Text>
                  <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>Invoices</Text>
                  <Text style={[styles.th, { flex: 1.2, textAlign: 'right' }]}>Total sales</Text>
                  <Text style={[styles.th, { flex: 1.2, textAlign: 'right' }]}>Commission</Text>
                </View>
                {commission.agents.map((ag, i) => {
                  const target = targets.find(t => t.agentName === ag.agentName);
                  const pct = target ? Math.min(100, Math.round((ag.totalSales / target.targetAmount) * 100)) : null;
                  return (
                    <View key={rowKey(ag, i)} style={[styles.tableRow, i % 2 === 1 && { backgroundColor: colors.bg.secondary }]}>
                      <View style={styles.flex2}>
                        <Text style={styles.bodySmStrong}>{ag.agentName}</Text>
                        {pct !== null && (
                          <View>
                            <Text style={styles.metaSpaced}>Target: <Money value={target!.targetAmount} compact /> ({pct}%)</Text>
                            <View style={styles.progressTrack}>
                              <View style={[styles.barFill, pct >= 100 ? styles.barFull : pct >= 75 ? styles.barNear : styles.barLow, { width: `${pct}%` }]} />
                            </View>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.bodySmSecondary, { flex: 1, textAlign: 'right' }]}>{ag.invoiceCount}</Text>
                      <Money value={ag.totalSales} compact style={[styles.bodySmSecondary, { flex: 1.2, textAlign: 'right', color: colors.primary, ...Semibold }]} />
                      <Money value={ag.commission} compact style={[styles.bodySmSecondary, { flex: 1.2, textAlign: 'right', color: colors.success, ...Semibold }]} />
                    </View>
                  );
                })}
                <View style={[styles.tableRow, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251), borderTopWidth: 2, borderTopColor: colors.primary }]}>
                  <Text style={styles.totalLabel}>TOTAL</Text>
                  <Text style={[styles.bodySmSecondary, { flex: 1, textAlign: 'right', ...Semibold, color: colors.primary }]}>{commission.agents.reduce((s, a) => s + a.invoiceCount, 0)}</Text>
                  <Money value={commission.agents.reduce((s, a) => s + a.totalSales, 0)} compact style={[styles.bodySmSecondary, { flex: 1.2, textAlign: 'right', ...Semibold, color: colors.primary }]} />
                  <Money value={commission.agents.reduce((s, a) => s + a.commission, 0)} compact style={[styles.bodySmSecondary, { flex: 1.2, textAlign: 'right', ...Semibold, color: colors.success }]} />
                </View>
              </View>
            )}
            {commission && commission.agents.length === 0 && (
              <EmptyState title={<>No finalized invoices found for this period.</>}  />
            )}

            {/* Targets list */}
            {targets.length > 0 && (
              <View style={[styles.card, { marginTop: Spacing.lg }]}>
                <Text style={styles.sectionTitle}>Targets Set for {MONTHS_FULL[targetMonth - 1]} {targetYear}</Text>
                {targets.map((t, i) => (
                  <View key={t._id} style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.md }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                    <Text style={styles.bodySmStrong}>{t.agentName}</Text>
                    <View style={styles.targetActions}>
                      <Money value={t.targetAmount} compact style={styles.targetAmount} />
                      {perm.can('settings:edit') && (
                      <TouchableOpacity onPress={async () => { await api.deleteSalesTarget(t._id); load(); }} accessibilityRole="button" accessibilityLabel="Delete target">
                        <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        <View style={styles.inputHeight} />
        {activeListLoadingMore ? <Text style={styles.loadingMoreText}>Loading more…</Text> : null}
      </ScrollView>

      <ComplaintModal visible={showCmpModal} onClose={() => setShowCmpModal(false)} onSaved={load} />
      <ResolveComplaintModal complaint={resolvingCmp} onClose={() => setResolvingCmp(null)} onSaved={load} />
      <SampleModal visible={showSampleModal} givenByDefault={user?.name || ''} onClose={() => setShowSampleModal(false)} onSaved={load} />
      <TargetModal
        visible={showTargetModal}
        agents={users}
        month={targetMonth}
        year={targetYear}
        monthLabel={MONTHS_FULL[targetMonth - 1]}
        onClose={() => setShowTargetModal(false)}
        onSaved={load}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  pageHeader: { paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
      content: { padding: Spacing.xxl, maxWidth: Layout.contentMaxWidth, alignSelf: 'center', width: '100%' },
  card: { backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.xxl, borderWidth: 0, marginBottom: Spacing.md },
  statsRow: { flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md, flexWrap: 'wrap' },
  statCard: { flex: 1, minWidth: 80, backgroundColor: 'transparent', borderRadius: Radius.md, padding: Spacing.md, borderWidth: 0, alignItems: 'center' },
  statValue: { ...Typography.h1, ...Semibold },
  statLabel: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  addBtnText: { ...Typography.bodySm, color: colors.onPrimary, ...Semibold },
  filterChip: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  filterChipText: { ...Typography.caption, color: colors.text.secondary },
  cardSubTitle: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  metaText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs },
  descriptionText: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xs },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.md, borderWidth: 1 },
  badgeText: { ...Typography.eyebrow },
  dateText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.sm },
  resolutionBox: { padding: Spacing.md, borderRadius: Radius.sm, borderWidth: 1, marginTop: Spacing.sm },
  iconBtn: { width: 30, height: 30, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
    emptyText: { ...Typography.bodySm, color: colors.text.muted },
  sectionTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary, marginBottom: Spacing.sm },
  tableHeader: { flexDirection: 'row', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  th: { ...Typography.eyebrow, color: colors.text.muted },
  tableRow: { flexDirection: 'row', paddingVertical: Spacing.md, paddingHorizontal: Spacing.xs, alignItems: 'center', borderRadius: Radius.sm },
    smallInput: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, color: colors.text.primary, width: 100 },
  // Modal styles
  modalForm: { padding: Spacing.lg, maxHeight: 420 },
  modalError: { borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251), ...Typography.bodySm, margin: Spacing.md, padding: Spacing.md, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, color: colors.danger, ...Semibold },
  inputLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary, marginBottom: Spacing.sm },
  input: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, color: colors.text.primary, marginBottom: Spacing.md },
  fill: { flex: 1 },
        inputHeight: { height: 40 },
      tabsContainer: { backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: Spacing.lg, minHeight: 46 },
  filterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center', justifyContent: 'space-between' },
  filterChipsRow: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm },
  cardBadgeRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', flexWrap: 'wrap', marginBottom: Spacing.xs },
  cardActions: { flexDirection: 'row', gap: Spacing.sm },
  resolutionLabel: { ...Typography.caption, color: colors.success },
  resolutionBody: { ...Typography.bodySm, color: colors.text.primary, marginTop: Spacing.xs },
  metaSpaced: { ...NumericText, ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs },
  amountColumn: { alignItems: 'flex-end', gap: Spacing.sm },
  sampleItems: { marginTop: Spacing.md, gap: Spacing.xs },
  sampleItemName: { ...Typography.bodySm, color: colors.text.primary, flex: 2 },
  secondaryText: { ...Typography.bodySm, color: colors.text.secondary },
  sampleItemAmount: { ...Typography.bodySm, color: colors.success, ...Semibold },
  sampleStatusChips: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md, flexWrap: 'wrap' },
  periodBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, alignItems: 'center', justifyContent: 'space-between' },
  periodControls: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  periodSelect: { minWidth: 120 },
  periodLabel: { ...Typography.bodySm, ...Semibold, color: colors.text.secondary },
  commissionField: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  reportCaption: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.md },
  bodyStrongText: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  progressTrack: { height: 4, backgroundColor: colors.border, borderRadius: Radius.sm, marginTop: Spacing.xs, overflow: 'hidden' },
  totalLabel: { ...Typography.bodySm, flex: 2, ...Semibold, color: colors.primary },
  targetActions: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  targetAmount: { ...Typography.body, ...Semibold, color: colors.primary },
  loadingMoreText: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center', padding: Spacing.lg },
  formRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
    itemRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
      primaryText: { ...Typography.bodySm, color: colors.text.primary },
  mutedEyebrow: { ...NumericText, ...Typography.eyebrow, color: colors.text.muted },
    
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
  metaRowFirst: { borderTopWidth: 0 },
    barFull: { backgroundColor: colors.success },
  barNear: { backgroundColor: colors.warning },
  barLow: { backgroundColor: colors.danger },
});
