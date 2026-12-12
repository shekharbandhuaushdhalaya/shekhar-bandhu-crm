import { formatDate, formatNumber } from '../../utils/format';
import { StatusPill, EmptyState, WorkspaceTabs, WorkspaceError } from '../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Layout } from '../../constants/theme';
import { api, Complaint, Sample, SampleItem, SalesTarget, CommissionReport, Product } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useAuth } from '../../utils/auth';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { AppModal } from '../../components/AppModal';
import { FormField } from '../../components/FormField';
import { WorkspaceButton } from '../../components/WorkspaceButton';

type CRMTab = 'complaints' | 'samples' | 'targets';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];

export default function SalesCRMScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [activeTab, setActiveTab] = useState<CRMTab>('complaints');
  const [refreshing, setRefreshing] = useState(false);
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});

  // ── Complaints ──
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [complaintPage, setComplaintPage] = useState(1);
  const [complaintHasMore, setComplaintHasMore] = useState(true);
  const [complaintLoadingMore, setComplaintLoadingMore] = useState(false);
  const [samplePage, setSamplePage] = useState(1);
  const [sampleHasMore, setSampleHasMore] = useState(true);
  const [sampleLoadingMore, setSampleLoadingMore] = useState(false);
  const listPageSize = 25;
  const [cmpStatusFilter, setCmpStatusFilter] = useState('all');
  const [cmpTypeFilter, setCmpTypeFilter] = useState('all');
  const [showCmpModal, setShowCmpModal] = useState(false);
  const [editingCmp, setEditingCmp] = useState<Complaint | null>(null);
  const [cmpCustomerName, setCmpCustomerName] = useState('');
  const [cmpCustomerPhone, setCmpCustomerPhone] = useState('');
  const [cmpType, setCmpType] = useState<'complaint' | 'return' | 'exchange'>('complaint');
  const [cmpInvoiceNo, setCmpInvoiceNo] = useState('');
  const [cmpProductName, setCmpProductName] = useState('');
  const [cmpDescription, setCmpDescription] = useState('');
  const [cmpPriority, setCmpPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [cmpError, setCmpError] = useState('');
  const [showResolveModal, setShowResolveModal] = useState(false);
  const [resolvingCmp, setResolvingCmp] = useState<Complaint | null>(null);
  const [resolutionText, setResolutionText] = useState('');
  const [resolvedBy, setResolvedBy] = useState('');

  // ── Samples ──
  const [samples, setSamples] = useState<Sample[]>([]);
  const [showSampleModal, setShowSampleModal] = useState(false);
  const [smpGivenTo, setSmpGivenTo] = useState('');
  const [smpDesignation, setSmpDesignation] = useState('');
  const [smpPhone, setSmpPhone] = useState('');
  const [smpLocation, setSmpLocation] = useState('');
  const [smpPurpose, setSmpPurpose] = useState('');
  const [smpGivenBy, setSmpGivenBy] = useState(user?.name || '');
  const [smpDate, setSmpDate] = useState(new Date().toISOString().split('T')[0]);
  const [smpFollowUp, setSmpFollowUp] = useState('');
  const [smpNotes, setSmpNotes] = useState('');
  const [smpItems, setSmpItems] = useState<SampleItem[]>([{ productName: '', qty: 1, mrp: 0 }]);
  const [smpError, setSmpError] = useState('');
  const [smpProductResults, setSmpProductResults] = useState<Product[]>([]);
  const [smpProductDropdownIdx, setSmpProductDropdownIdx] = useState<number | null>(null);

  // ── Targets / Commission ──
  const [targets, setTargets] = useState<SalesTarget[]>([]);
  const [commission, setCommission] = useState<CommissionReport | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [targetMonth, setTargetMonth] = useState(new Date().getMonth() + 1);
  const [targetYear, setTargetYear] = useState(new Date().getFullYear());
  const [commissionRate, setCommissionRate] = useState('5');
  const [showTargetModal, setShowTargetModal] = useState(false);
  const [tgtAgentId, setTgtAgentId] = useState('');
  const [tgtAgentName, setTgtAgentName] = useState('');
  const [tgtAmount, setTgtAmount] = useState('');
  const [tgtError, setTgtError] = useState('');

  const loadRequestRef = useRef(0);
  const refreshRequestRef = useRef(0);
  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setComplaintPage(1);
    setSamplePage(1);
    setComplaintLoadingMore(false);
    setSampleLoadingMore(false);
    const results = await Promise.allSettled([
      api.getComplaints(cmpStatusFilter, cmpTypeFilter, '', 1, listPageSize),
      api.getSamples('all', '', 1, listPageSize),
      api.getSalesTargets(targetMonth, targetYear),
      api.getUsers(),
      api.getCommissionReport(targetMonth, targetYear, parseFloat(commissionRate) || 5),
    ]);
    if (requestId !== loadRequestRef.current) return;

    const keys = ['complaints', 'samples', 'targets', 'users', 'commission'];
    setLoadErrors(previous => {
      const next = { ...previous };
      results.forEach((result, index) => {
        if (result.status === 'rejected') next[keys[index]] = result.reason?.message || `Unable to load ${keys[index]}.`;
        else delete next[keys[index]];
      });
      return next;
    });

    if (results[0].status === 'fulfilled') {
      const pageResult = results[0].value as { items: Complaint[]; totalPages: number; page: number };
      setComplaints(pageResult.items || []);
      setComplaintPage(1);
      setComplaintHasMore((pageResult.page || 1) < (pageResult.totalPages || 1));
    }
    if (results[1].status === 'fulfilled') {
      const pageResult = results[1].value as { items: Sample[]; totalPages: number; page: number };
      setSamples(pageResult.items || []);
      setSamplePage(1);
      setSampleHasMore((pageResult.page || 1) < (pageResult.totalPages || 1));
    }
    if (results[2].status === 'fulfilled') setTargets(results[2].value);
    if (results[3].status === 'fulfilled') {
      setUsers(results[3].value.filter((u: any) => u.role === 'agent' || u.role === 'manager'));
    }
    if (results[4].status === 'fulfilled') setCommission(results[4].value);
  }, [cmpStatusFilter, cmpTypeFilter, targetMonth, targetYear, commissionRate, showToast]);

  const loadMoreActiveList = useCallback(async () => {
    const isComplaints = activeTab === 'complaints';
    const hasMore = isComplaints ? complaintHasMore : sampleHasMore;
    const isLoadingMore = isComplaints ? complaintLoadingMore : sampleLoadingMore;
    if (!hasMore || isLoadingMore) return;
    const requestId = loadRequestRef.current;
    const nextPage = (isComplaints ? complaintPage : samplePage) + 1;
    if (isComplaints) setComplaintLoadingMore(true);
    else setSampleLoadingMore(true);
    try {
      if (isComplaints) {
        const result = await api.getComplaints(cmpStatusFilter, cmpTypeFilter, '', nextPage, listPageSize) as { items: Complaint[]; totalPages: number };
        if (requestId !== loadRequestRef.current) return;
        setComplaints(prev => {
          const ids = new Set(prev.map(item => item._id));
          return [...prev, ...(result.items || []).filter(item => !ids.has(item._id))];
        });
        setComplaintPage(nextPage);
        setComplaintHasMore(nextPage < (result.totalPages || nextPage));
      } else {
        const result = await api.getSamples('all', '', nextPage, listPageSize) as { items: Sample[]; totalPages: number };
        if (requestId !== loadRequestRef.current) return;
        setSamples(prev => {
          const ids = new Set(prev.map(item => item._id));
          return [...prev, ...(result.items || []).filter(item => !ids.has(item._id))];
        });
        setSamplePage(nextPage);
        setSampleHasMore(nextPage < (result.totalPages || nextPage));
      }
    } catch (error: any) {
      showToast(error?.message || 'Unable to load more records', 'error');
    } finally {
      if (isComplaints) setComplaintLoadingMore(false);
      else setSampleLoadingMore(false);
    }
  }, [activeTab, complaintHasMore, sampleHasMore, complaintLoadingMore, sampleLoadingMore, complaintPage, samplePage, cmpStatusFilter, cmpTypeFilter, showToast]);

  const activeListHasMore = activeTab === 'complaints' ? complaintHasMore : activeTab === 'samples' ? sampleHasMore : false;
  const activeListLoadingMore = activeTab === 'complaints' ? complaintLoadingMore : sampleLoadingMore;
  const handleLoadMoreActiveList = useInfiniteScrollTrigger(loadMoreActiveList, activeListLoadingMore, activeListHasMore);

  useEffect(() => { load(); }, [load]);
  const onRefresh = useCallback(async () => {
    const refreshId = ++refreshRequestRef.current;
    api.clearCache();
    setRefreshing(true);
    try {
      await load();
    } finally {
      if (refreshId === refreshRequestRef.current) setRefreshing(false);
    }
  }, [load]);

  // ── Complaint handlers ──
  const resetCmpForm = () => {
    setCmpCustomerName(''); setCmpCustomerPhone(''); setCmpType('complaint');
    setCmpInvoiceNo(''); setCmpProductName(''); setCmpDescription('');
    setCmpPriority('medium'); setCmpError(''); setEditingCmp(null);
  };

  const handleSaveComplaint = async () => {
    if (!cmpCustomerName.trim() || !cmpDescription.trim()) {
      setCmpError('Customer name and description are required.'); return;
    }
    try {
      await api.createComplaint({
        customerName: cmpCustomerName, customerPhone: cmpCustomerPhone,
        type: cmpType, invoiceNo: cmpInvoiceNo, productName: cmpProductName,
        description: cmpDescription, priority: cmpPriority,
      });
      setShowCmpModal(false); resetCmpForm(); load();
    } catch (e: any) { setCmpError(e.message); }
  };

  const handleResolve = async () => {
    if (!resolvingCmp) return;
    try {
      await api.updateComplaint(resolvingCmp._id, {
        status: 'resolved', resolution: resolutionText, resolvedBy,
      });
      setShowResolveModal(false); setResolvingCmp(null); setResolutionText(''); setResolvedBy(''); load();
    } catch (e: any) { showToast(e?.message || 'Unable to load the sales target.', 'error'); }
  };

  const handleDeleteComplaint = async (id: string) => {
    confirm({
      title: 'Delete Complaint?',
      description: 'Are you sure you want to delete this complaint? This cannot be undone.',
      destructive: true,
      confirmLabel: 'Delete',
      iconName: 'trash-outline',
      onConfirm: async () => {
        try {
          await api.deleteComplaint(id);
          showToast('Complaint deleted', 'success');
          load();
        } catch (e: any) {
          showToast(e.message, 'error');
        }
      }
    });
  };

  // ── Sample handlers ──
  const resetSampleForm = () => {
    setSmpGivenTo(''); setSmpDesignation(''); setSmpPhone(''); setSmpLocation('');
    setSmpPurpose(''); setSmpGivenBy(user?.name || ''); setSmpDate(new Date().toISOString().split('T')[0]);
    setSmpFollowUp(''); setSmpNotes(''); setSmpItems([{ productName: '', qty: 1, mrp: 0 }]); setSmpError('');
    setSmpProductResults([]); setSmpProductDropdownIdx(null);
  };

  const handleSaveSample = async () => {
    if (!smpGivenTo.trim()) { setSmpError('Recipient name is required.'); return; }
    if (smpItems.some(i => !i.productName.trim())) { setSmpError('All items must have a product name.'); return; }
    try {
      await api.createSample({
        givenTo: smpGivenTo, designation: smpDesignation, phone: smpPhone,
        location: smpLocation, purpose: smpPurpose, givenBy: smpGivenBy,
        date: smpDate, followUpDate: smpFollowUp || undefined, notes: smpNotes, items: smpItems,
      });
      setShowSampleModal(false); resetSampleForm(); load();
    } catch (e: any) { setSmpError(e.message); }
  };

  // ── Target handlers ──
  const handleSaveTarget = async () => {
    if (!tgtAgentId || !tgtAmount) { setTgtError('Select an agent and enter target amount.'); return; }
    try {
      await api.setSalesTarget({ agentId: tgtAgentId, agentName: tgtAgentName, month: targetMonth, year: targetYear, targetAmount: parseFloat(tgtAmount) });
      setShowTargetModal(false); setTgtAgentId(''); setTgtAgentName(''); setTgtAmount(''); setTgtError(''); load();
    } catch (e: any) { setTgtError(e.message); }
  };

  const statusColors: Record<string, string> = {
    open: colors.danger, in_progress: colors.warning, resolved: colors.success, closed: colors.text.muted,
  };
  const priorityColors: Record<string, string> = { low: colors.success, medium: colors.warning, high: colors.danger };
  const sampleStatusColors: Record<string, string> = {
    given: colors.primary, follow_up_done: colors.warning, converted: colors.success, no_response: colors.text.muted,
  };

  const TABS = [
    { id: 'complaints', label: 'Complaints & Returns', icon: 'chatbubble-ellipses-outline' },
    { id: 'samples',    label: 'Sample Management',    icon: 'gift-outline' },
    { id: 'targets',    label: 'Targets & Commission', icon: 'trophy-outline' },
  ] as const;

  return (
    <View style={styles.screen}>

      <View style={styles.tabBar}>
        <WorkspaceTabs
          tabs={TABS.map(tab => ({ ...tab }))}
          value={activeTab}
          onChange={setActiveTab}
        />
      </View>

      <ScrollView style={styles.fill} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        onScroll={(event: any) => {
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
                { label: 'In Progress', val: complaints.filter(c => c.status === 'in_progress').length, color: colors.warning },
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
                <WorkspaceButton label="Log Complaint" icon="add" onPress={() => { resetCmpForm(); setShowCmpModal(true); }} variant="secondary" />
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
                      <Text style={styles.cardTitle}>{cmp.complaintNo}</Text>
                      <StatusPill  label={<>{cmp.status.replace('_',' ').toUpperCase()}</>} textStyle={[styles.badgeText, { color: statusColors[cmp.status] }]} />
                      <StatusPill  label={<>{cmp.priority.toUpperCase()}</>} textStyle={[styles.badgeText, { color: priorityColors[cmp.priority] }]} />
                      <StatusPill  label={<>{cmp.type.toUpperCase()}</>} textStyle={[styles.badgeText, { color: colors.info }]} />
                    </View>
                    <Text style={styles.cardSubTitle}>{cmp.customerName}{cmp.customerPhone ? ` · ${cmp.customerPhone}` : ''}</Text>
                    {cmp.invoiceNo ? <Text style={styles.metaText}>Invoice: {cmp.invoiceNo}{cmp.productName ? ` · ${cmp.productName}` : ''}</Text> : null}
                  </View>
                  <View style={styles.cardActions}>
                    {(cmp.status === 'open' || cmp.status === 'in_progress') && (
                      <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.success + '15' }]} onPress={() => { setResolvingCmp(cmp); setResolutionText(''); setResolvedBy(''); setShowResolveModal(true); }}>
                        <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.danger + '15' }]} onPress={() => handleDeleteComplaint(cmp._id)}>
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
                <Text style={styles.descriptionText}>{cmp.description}</Text>
                {cmp.resolution ? (
                  <View style={[styles.resolutionBox, { backgroundColor: colors.success + '10', borderColor: colors.success }]}>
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
                { label: 'Total Samples', val: samples.length, color: colors.primary },
                { label: 'Converted', val: samples.filter(s => s.status === 'converted').length, color: colors.success },
                { label: 'Follow-up Due', val: samples.filter(s => s.status === 'given' && s.followUpDate && new Date(s.followUpDate) < new Date()).length, color: colors.warning },
                { label: 'Total MRP', val: `₹${formatNumber(samples.reduce((s, x) => s + x.totalMrpValue, 0))}`, color: colors.danger, isText: true },
              ].map(s => (
                <View key={s.label} style={styles.statCard}>
                  <Text style={[styles.statValue, { color: s.color, fontSize: s.isText ? Typography.body.fontSize : Typography.h1.fontSize }]}>{s.val}</Text>
                  <Text style={styles.statLabel}>{s.label}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <View style={styles.rowEnd}>
                <WorkspaceButton label="Log Sample" icon="add" onPress={() => { resetSampleForm(); setShowSampleModal(true); }} variant="secondary" />
              </View>
            </View>

            {samples.length === 0 && !loadErrors.samples ? (
              <EmptyState title={<>No samples logged yet.</>}  />
            ) : samples.map(smp => (
              <View key={smp._id} style={styles.card}>
                <View style={styles.rowBetweenStart}>
                  <View style={styles.fill}>
                    <View style={styles.cardBadgeRow}>
                      <Text style={styles.cardTitle}>{smp.sampleNo}</Text>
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
                    <Text style={[styles.cardTitle, { color: colors.success }]}>₹{formatNumber(smp.totalMrpValue)}</Text>
                    <TouchableOpacity 
                      style={[styles.iconBtn, { backgroundColor: colors.danger + '15' }]} 
                      onPress={() => {
                        confirm({
                          title: 'Delete Sample Record?',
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
                  </View>
                </View>
                <View style={styles.sampleItems}>
                  {smp.items.map((item, idx) => (
                    <View key={idx} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs, borderTopWidth: idx === 0 ? 0 : 1, borderTopColor: colors.border }}>
                      <Text style={styles.sampleItemName}>{item.productName}{item.size ? ` (${item.size})` : ''}</Text>
                      <Text style={styles.secondaryText}>× {item.qty}</Text>
                      <Text style={styles.sampleItemAmount}>₹{item.mrp}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.sampleStatusChips}>
                  {(['given','follow_up_done','converted','no_response'] as const).map(s => (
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
                  {Platform.OS === 'web' ? (
                    <>
                      <select value={targetMonth} onChange={(e: any) => setTargetMonth(parseInt(e.target.value))} style={{ ...Typography.bodySm, padding: '6px 10px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.secondary, color: colors.text.primary }}>
                        {MONTHS_FULL.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                      </select>
                      <select value={targetYear} onChange={(e: any) => setTargetYear(parseInt(e.target.value))} style={{ ...Typography.bodySm, padding: '6px 10px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.secondary, color: colors.text.primary }}>
                        {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </>
                  ) : (
                    <TextInput style={styles.smallInput} value={`${targetMonth}/${targetYear}`} onChangeText={v => {}} placeholder="MM/YYYY" />
                  )}
                  <View style={styles.commissionField}>
                    <Text style={styles.secondaryText}>Commission %:</Text>
                    <TextInput style={[styles.smallInput, { width: 60 }]} value={commissionRate} onChangeText={setCommissionRate} keyboardType="numeric" placeholder="5" />
                  </View>
                </View>
                <WorkspaceButton label="Set Target" icon="add" onPress={() => { setTgtAgentId(''); setTgtAgentName(''); setTgtAmount(''); setTgtError(''); setShowTargetModal(true); }} variant="secondary" />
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
                    <View key={i} style={[styles.tableRow, i % 2 === 1 && { backgroundColor: colors.bg.secondary }]}>
                      <View style={styles.fillWide}>
                        <Text style={styles.bodyStrongText}>{ag.agentName}</Text>
                        {pct !== null && (
                          <View>
                            <Text style={styles.metaSpaced}>Target: ₹{formatNumber(target!.targetAmount)} ({pct}%)</Text>
                            <View style={styles.progressTrack}>
                              <View style={{ height: '100%', width: `${pct}%`, backgroundColor: pct >= 100 ? colors.success : pct >= 75 ? colors.warning : colors.danger, borderRadius: Radius.xs }} />
                            </View>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.td, { flex: 1, textAlign: 'right' }]}>{ag.invoiceCount}</Text>
                      <Text style={[styles.td, { flex: 1.2, textAlign: 'right', color: colors.primary, fontWeight: '600' }]}>₹{formatNumber(ag.totalSales)}</Text>
                      <Text style={[styles.td, { flex: 1.2, textAlign: 'right', color: colors.success, fontWeight: '600' }]}>₹{formatNumber(ag.commission)}</Text>
                    </View>
                  );
                })}
                <View style={[styles.tableRow, { backgroundColor: colors.primary + '08', borderTopWidth: 2, borderTopColor: colors.primary }]}>
                  <Text style={styles.totalLabel}>TOTAL</Text>
                  <Text style={[styles.td, { flex: 1, textAlign: 'right', fontWeight: '600', color: colors.primary }]}>{commission.agents.reduce((s, a) => s + a.invoiceCount, 0)}</Text>
                  <Text style={[styles.td, { flex: 1.2, textAlign: 'right', fontWeight: '600', color: colors.primary }]}>₹{formatNumber(commission.agents.reduce((s, a) => s + a.totalSales, 0))}</Text>
                  <Text style={[styles.td, { flex: 1.2, textAlign: 'right', fontWeight: '600', color: colors.success }]}>₹{formatNumber(commission.agents.reduce((s, a) => s + a.commission, 0))}</Text>
                </View>
              </View>
            )}
            {commission && commission.agents.length === 0 && (
              <EmptyState title={<>No finalized invoices found for this period.</>}  />
            )}

            {/* Targets list */}
            {targets.length > 0 && (
              <View style={[styles.card, { marginTop: Spacing.md }]}>
                <Text style={styles.sectionTitle}>Targets Set for {MONTHS_FULL[targetMonth - 1]} {targetYear}</Text>
                {targets.map((t, i) => (
                  <View key={t._id} style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.compact }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                    <Text style={styles.bodyStrongText}>{t.agentName}</Text>
                    <View style={styles.targetActions}>
                      <Text style={styles.targetAmount}>₹{formatNumber(t.targetAmount)}</Text>
                      <TouchableOpacity onPress={async () => { await api.deleteSalesTarget(t._id); load(); }}>
                        <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        <View style={styles.inputHeight} />
        {(activeTab === 'complaints' && complaintLoadingMore) || (activeTab === 'samples' && sampleLoadingMore) ? <Text style={styles.loadingMoreText}>Loading more…</Text> : null}
      </ScrollView>

      {/* ===== MODAL: ADD COMPLAINT ===== */}
      <AppModal
        visible={showCmpModal}
        onClose={() => setShowCmpModal(false)}
        title="Log Complaint / Return"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setShowCmpModal(false) },
          { label: 'Save', variant: 'primary', onPress: handleSaveComplaint },
        ]}
      >
            {cmpError ? <Text style={styles.modalError}>{cmpError}</Text> : null}
        <View style={styles.modalForm}>
          <Text style={styles.inputLabel}>Type *</Text>
          <View style={styles.formRow}>
            {(['complaint','return','exchange'] as const).map(t => (
              <TouchableOpacity key={t} style={[styles.filterChip, cmpType === t && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => setCmpType(t)}>
                <Text style={[styles.filterChipText, cmpType === t && { color: colors.onPrimary }]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <FormField label="Customer Name" required>
            <TextInput value={cmpCustomerName} onChangeText={setCmpCustomerName} placeholder="Customer name" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Phone">
            <TextInput value={cmpCustomerPhone} onChangeText={setCmpCustomerPhone} placeholder="Phone number" placeholderTextColor={colors.text.muted} keyboardType="phone-pad" />
          </FormField>
          <FormField label="Invoice No.">
            <TextInput value={cmpInvoiceNo} onChangeText={setCmpInvoiceNo} placeholder="e.g. INV-001" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Product">
            <TextInput value={cmpProductName} onChangeText={setCmpProductName} placeholder="Product name" placeholderTextColor={colors.text.muted} />
          </FormField>
          <Text style={styles.inputLabel}>Priority</Text>
          <View style={styles.formRow}>
            {(['low','medium','high'] as const).map(p => (
              <TouchableOpacity key={p} style={[styles.filterChip, cmpPriority === p && { backgroundColor: priorityColors[p], borderColor: priorityColors[p] }]} onPress={() => setCmpPriority(p)}>
                <Text style={[styles.filterChipText, cmpPriority === p && { color: colors.onPrimary }]}>{p}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <FormField label="Description" required>
            <TextInput style={styles.textareaTall}value={cmpDescription} onChangeText={setCmpDescription} placeholder="Describe the issue..." placeholderTextColor={colors.text.muted} multiline />
          </FormField>
        </View>
      </AppModal>

      {/* ===== MODAL: RESOLVE COMPLAINT ===== */}
      <AppModal
        visible={showResolveModal}
        onClose={() => setShowResolveModal(false)}
        title={`Resolve ${resolvingCmp?.complaintNo}`}
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setShowResolveModal(false) },
          { label: 'Mark Resolved', variant: 'primary', onPress: handleResolve },
        ]}
      >
        <View style={styles.modalForm}>
          <FormField label="Resolution Details" required>
            <TextInput style={styles.textareaTall}value={resolutionText} onChangeText={setResolutionText} placeholder="What action was taken?" placeholderTextColor={colors.text.muted} multiline />
          </FormField>
          <FormField label="Resolved By">
            <TextInput value={resolvedBy} onChangeText={setResolvedBy} placeholder="Staff name" placeholderTextColor={colors.text.muted} />
          </FormField>
        </View>
      </AppModal>

      {/* ===== MODAL: ADD SAMPLE ===== */}
      <AppModal
        visible={showSampleModal}
        onClose={() => setShowSampleModal(false)}
        title="Log Sample Distribution"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setShowSampleModal(false) },
          { label: 'Save Sample', variant: 'primary', onPress: handleSaveSample },
        ]}
      >
            {smpError ? <Text style={styles.modalError}>{smpError}</Text> : null}
        <View style={styles.modalForm}>
          <FormField label="Given To" required>
            <TextInput value={smpGivenTo} onChangeText={setSmpGivenTo} placeholder="Doctor/Distributor name" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Designation">
            <TextInput value={smpDesignation} onChangeText={setSmpDesignation} placeholder="e.g. Doctor, Distributor" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Phone">
            <TextInput value={smpPhone} onChangeText={setSmpPhone} placeholder="Contact number" placeholderTextColor={colors.text.muted} keyboardType="phone-pad" />
          </FormField>
          <FormField label="Location">
            <TextInput value={smpLocation} onChangeText={setSmpLocation} placeholder="City / Area" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Purpose">
            <TextInput value={smpPurpose} onChangeText={setSmpPurpose} placeholder="e.g. Demo, Trial, New Launch" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Given By">
            <TextInput value={smpGivenBy} onChangeText={setSmpGivenBy} placeholder="Your name" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Date">
            <TextInput value={smpDate} onChangeText={setSmpDate} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Follow-up Date (optional)">
            <TextInput value={smpFollowUp} onChangeText={setSmpFollowUp} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Notes">
            <TextInput style={styles.textareaShort}value={smpNotes} onChangeText={setSmpNotes} placeholder="Additional notes..." placeholderTextColor={colors.text.muted} multiline />
          </FormField>
          <Text style={[styles.inputLabel, { marginTop: Spacing.sm }]}>Products Given:</Text>
          {smpItems.map((item, idx) => (
            <View key={idx} style={styles.itemField}>
              <View style={styles.itemRow}>
                <View style={styles.fillWide}>
                  <TextInput style={[styles.input, { marginBottom: 0 }]} value={item.productName} onChangeText={v => {
                    const n = [...smpItems];
                    n[idx].productName = v;
                    n[idx].productId = undefined;
                    n[idx].mrp = 0;
                    n[idx].size = undefined;
                    setSmpItems(n);
                    if (v.length >= 2) {
                      api.getProducts(v).then(res => { setSmpProductResults(res); setSmpProductDropdownIdx(idx); }).catch(() => {});
                    } else { setSmpProductResults([]); setSmpProductDropdownIdx(null); }
                  }} placeholder="Search product..." placeholderTextColor={colors.text.muted} />
                  {smpProductDropdownIdx === idx && smpProductResults.length > 0 && (
                    <View style={styles.productDropdown}>
                      {smpProductResults.slice(0, 8).map(p => (
                        <TouchableOpacity key={p._id} style={styles.productOption}
                          onPress={() => {
                            const n = [...smpItems];
                            n[idx].productName = p.name;
                            n[idx].productId = p._id;
                            n[idx].mrp = p.price;
                            n[idx].size = p.size;
                            setSmpItems(n);
                            setSmpProductResults([]);
                            setSmpProductDropdownIdx(null);
                          }}>
                          <Text style={styles.primaryText}>{p.name}</Text>
                          <Text style={styles.mutedEyebrow}>MRP: ₹{p.price} | {p.size || 'N/A'}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
                <TextInput style={[styles.input, { flex: 0.6, marginBottom: 0 }]} value={String(item.qty)} onChangeText={v => { const n = [...smpItems]; n[idx].qty = parseInt(v) || 1; setSmpItems(n); }} placeholder="Qty" keyboardType="numeric" placeholderTextColor={colors.text.muted} />
                <TextInput style={[styles.input, { flex: 0.8, marginBottom: 0 }]} value={String(item.mrp)} onChangeText={v => { const n = [...smpItems]; n[idx].mrp = parseFloat(v) || 0; setSmpItems(n); }} placeholder="MRP" keyboardType="numeric" placeholderTextColor={colors.text.muted} />
                {smpItems.length > 1 && <TouchableOpacity onPress={() => { setSmpItems(smpItems.filter((_, i) => i !== idx)); setSmpProductDropdownIdx(null); }}><Ionicons name="remove-circle" size={20} color={colors.danger} /></TouchableOpacity>}
              </View>
            </View>
          ))}
          <WorkspaceButton label="Add Product" icon="add-circle-outline" onPress={() => setSmpItems([...smpItems, { productName: '', qty: 1, mrp: 0 }])} variant="secondary" style={styles.addProductButton} />
        </View>
      </AppModal>

      {/* ===== MODAL: SET TARGET ===== */}
      <AppModal
        visible={showTargetModal}
        onClose={() => setShowTargetModal(false)}
        title="Set Sales Target"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setShowTargetModal(false) },
          { label: 'Save Target', variant: 'primary', onPress: handleSaveTarget },
        ]}
      >
            {tgtError ? <Text style={styles.modalError}>{tgtError}</Text> : null}
        <View style={styles.modalForm}>
          <Text style={styles.inputLabel}>Select Agent *</Text>
          {Platform.OS === 'web' ? (
            <select value={tgtAgentId} onChange={(e: any) => { setTgtAgentId(e.target.value); setTgtAgentName(users.find(u => u._id === e.target.value)?.name || ''); }} style={{ ...Typography.bodySm, padding: '8px 10px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.secondary, color: colors.text.primary, marginBottom: Spacing.compact, width: '100%' }}>
              <option value="">-- Select Agent --</option>
              {users.map(u => <option key={u._id} value={u._id}>{u.name} ({u.role})</option>)}
            </select>
          ) : (
            <TextInput style={styles.input} value={tgtAgentName} onChangeText={setTgtAgentName} placeholder="Agent name" placeholderTextColor={colors.text.muted} />
          )}
          <FormField label="Target Amount (₹)" required>
            <TextInput value={tgtAmount} onChangeText={setTgtAmount} placeholder="e.g. 100000" keyboardType="numeric" placeholderTextColor={colors.text.muted} />
          </FormField>
          <Text style={styles.periodNote}>Period: {MONTHS_FULL[targetMonth - 1]} {targetYear}</Text>
        </View>
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  pageHeader: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  pageTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  pageSubtitle: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xxs },
  tabBarScroll: { backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border, flexGrow: 0 },
  tabBarContent: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.snug, gap: Spacing.sm, flexDirection: 'row' },
  tabPill: { flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, paddingHorizontal: Spacing.airy, paddingVertical: Spacing.sm, borderRadius: Radius.xl, backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border },
  tabPillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabPillText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  tabPillTextActive: { color: colors.onPrimary, fontWeight: '600' },
  content: { padding: Spacing.lg, maxWidth: Layout.contentMaxWidth, alignSelf: 'center', width: '100%' },
  card: { backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.lg, borderWidth: 0, marginBottom: Spacing.compact },
  statsRow: { flexDirection: 'row', gap: Spacing.snug, marginBottom: Spacing.compact, flexWrap: 'wrap' },
  statCard: { flex: 1, minWidth: 80, backgroundColor: 'transparent', borderRadius: Radius.md, padding: Spacing.compact, borderWidth: 0, alignItems: 'center' },
  statValue: { ...Typography.h1, fontWeight: '600' },
  statLabel: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' },
  addBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  filterChip: { paddingHorizontal: Spacing.snug, paddingVertical: Spacing.tight, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  filterChipText: { ...Typography.caption, color: colors.text.secondary },
  cardTitle: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  cardSubTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  metaText: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs },
  descriptionText: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xs },
  badge: { paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs, borderRadius: Radius.md, borderWidth: 1 },
  badgeText: { ...Typography.eyebrow },
  dateText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.sm },
  resolutionBox: { padding: Spacing.snug, borderRadius: Radius.sm, borderWidth: 1, marginTop: Spacing.sm },
  iconBtn: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  emptyBox: { alignItems: 'center', padding: Spacing.xl, gap: Spacing.sm },
  emptyText: { ...Typography.bodySm, color: colors.text.muted },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm },
  tableHeader: { flexDirection: 'row', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, marginBottom: Spacing.xs },
  th: { ...Typography.eyebrow, color: colors.text.muted },
  tableRow: { flexDirection: 'row', paddingVertical: Spacing.compact, paddingHorizontal: Spacing.xs, alignItems: 'center', borderRadius: Radius.sm },
  td: { ...Typography.bodySm, color: colors.text.secondary },
  smallInput: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.snug, paddingVertical: Spacing.tight, color: colors.text.primary, width: 100 },
  // Modal styles
  modalForm: { padding: Spacing.md, maxHeight: 420 },
  modalError: { ...Typography.bodySm, margin: Spacing.compact, padding: Spacing.snug, backgroundColor: colors.danger + '15', borderRadius: Radius.sm, color: colors.danger, fontWeight: '600' },
  inputLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: Spacing.tight },
  input: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.snug, color: colors.text.primary, marginBottom: Spacing.compact },
  fill: { flex: 1 },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end' },
  rowBetweenStart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  fillWide: { flex: 2 },
  inputHeight: { height: 40 },
  textareaTall: { height: 80, textAlignVertical: 'top' },
  textareaShort: { height: 60, textAlignVertical: 'top' },
  tabBar: { backgroundColor: colors.bg.card, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: Spacing.md, minHeight: 46 },
  filterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignItems: 'center', justifyContent: 'space-between' },
  filterChipsRow: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm },
  cardBadgeRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', flexWrap: 'wrap', marginBottom: Spacing.xs },
  cardActions: { flexDirection: 'row', gap: Spacing.tight },
  resolutionLabel: { ...Typography.caption, color: colors.success },
  resolutionBody: { ...Typography.bodySm, color: colors.text.primary, marginTop: Spacing.xxs },
  metaSpaced: { ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs },
  amountColumn: { alignItems: 'flex-end', gap: Spacing.tight },
  sampleItems: { marginTop: Spacing.snug, gap: Spacing.xs },
  sampleItemName: { ...Typography.bodySm, color: colors.text.primary, flex: 2 },
  secondaryText: { ...Typography.bodySm, color: colors.text.secondary },
  sampleItemAmount: { ...Typography.bodySm, color: colors.success, fontWeight: '600' },
  sampleStatusChips: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.snug, flexWrap: 'wrap' },
  periodBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.compact, alignItems: 'center', justifyContent: 'space-between' },
  periodControls: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', flexWrap: 'wrap' },
  periodLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  commissionField: { flexDirection: 'row', alignItems: 'center', gap: Spacing.tight },
  reportCaption: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.compact },
  bodyStrongText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  progressTrack: { height: 4, backgroundColor: colors.border, borderRadius: Radius.xs, marginTop: Spacing.xs, overflow: 'hidden' },
  totalLabel: { ...Typography.bodySm, flex: 2, fontWeight: '600', color: colors.primary },
  targetActions: { flexDirection: 'row', gap: Spacing.compact, alignItems: 'center' },
  targetAmount: { ...Typography.body, fontWeight: '600', color: colors.primary },
  loadingMoreText: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center', padding: Spacing.md },
  formRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.compact },
  itemField: { marginBottom: Spacing.sm },
  itemRow: { flexDirection: 'row', gap: Spacing.tight, alignItems: 'flex-start' },
  productDropdown: { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, marginTop: Spacing.xxs },
  productOption: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.tight, borderBottomWidth: 1, borderBottomColor: colors.border },
  primaryText: { ...Typography.bodySm, color: colors.text.primary },
  mutedEyebrow: { ...Typography.eyebrow, color: colors.text.muted },
  addProductButton: { marginTop: Spacing.xs },
  periodNote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs }
});
