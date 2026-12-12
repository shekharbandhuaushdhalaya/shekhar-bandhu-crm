import { EmptyState, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { unwrapPage } from '../../utils/api/core';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions } from 'react-native';
import { Spacing, Radius, STAGES, LightColors, Typography } from '../../constants/theme';
import { api, Contact } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { usePermission } from '../../utils/permissions';
import { AddContactModal, ContactDetailModal } from '../contacts';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { ListToolbar } from '../../components/ListToolbar';
import { LeadPipelineColumn } from '../../components/LeadPipelineColumn';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { formatMoneyCompact } from '../../utils/format';

export default function LeadsScreen() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [summary, setSummary] = useState<any>({ totalLeads: 0, totalPipeline: 0, wonTotal: 0, byStage: {} });
  const [loadError, setLoadError] = useState('');
  const [movingLeadId, setMovingLeadId] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const refreshRequestRef = useRef(0);
  const [addVisible, setAddVisible] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const { width: winWidth } = useWindowDimensions();
  
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();

  // If winWidth is large (desktop), fit all columns side by side. Otherwise horizontal scroll.
  const columnWidth = winWidth > 1100 ? (winWidth - 32 - (Spacing.md * 5)) / 6 : 280;

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true); setLoadingMore(false); setHasMore(true); setPage(1); setLoadError('');
    try {
      const firstPage = unwrapPage(await api.getContacts(debouncedSearch, 'all', 1, 50), 1, 50);
      if (requestId === requestSequence.current) {
        setContacts(firstPage.data);
        setSummary(firstPage.summary || { totalLeads: firstPage.total, totalPipeline: 0, wonTotal: 0, byStage: {} });
        setPage(firstPage.page);
        setHasMore(firstPage.page < firstPage.totalPages);
      }
    } catch (err: any) {
      if (requestId === requestSequence.current) setLoadError(err.message || 'Failed to load leads. Please retry.');
    } finally { if (requestId === requestSequence.current) setLoading(false); }
  }, [debouncedSearch]);

  useEffect(() => { load(); }, [load]);
  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = requestSequence.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const nextPageData = unwrapPage(await api.getContacts(debouncedSearch, 'all', nextPage, 50), nextPage, 50);
      if (requestId !== requestSequence.current) return;
      setContacts(previous => {
        const ids = new Set(previous.map(contact => contact._id));
        return [...previous, ...nextPageData.data.filter((contact: Contact) => !ids.has(contact._id))];
      });
      setPage(nextPage);
      setHasMore(nextPage < nextPageData.totalPages);
      if (nextPageData.summary) setSummary(nextPageData.summary);
    } catch (err: any) {
      if (requestId === requestSequence.current) setLoadError(err.message || 'Failed to load more leads.');
    } finally {
      if (requestId === requestSequence.current) setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, page, debouncedSearch]);

  const handleLoadMore = useInfiniteScrollTrigger(loadMore, loading || loadingMore, hasMore);

  const onRefresh = useCallback(async () => {
    const refreshId = ++refreshRequestRef.current;
    setRefreshing(true);
    api.clearCache();
    try {
      await load();
    } finally {
      if (refreshId === refreshRequestRef.current) setRefreshing(false);
    }
  }, [load]);

  const handleMove = async (id: string, newStage: string) => {
    if (movingLeadId) return;
    setMovingLeadId(id);
    try { await api.updateContactStage(id, newStage); await load(); }
    catch (err: any) { setLoadError(err.message || 'Could not update the lead stage. Please retry.'); }
    finally { setMovingLeadId(null); }
  };

  // Filter contacts by search query
  const filteredContacts = contacts.filter(c => {
    if (!debouncedSearch) return true;
    const q = debouncedSearch.toLowerCase();
    return c.name.toLowerCase().includes(q) || (c.company && c.company.toLowerCase().includes(q)) || (c.email && c.email.toLowerCase().includes(q));
  });

  // Pipeline summary bar
  const totalPipeline = summary.totalPipeline ?? filteredContacts.filter(c => c.stage !== 'won' && c.stage !== 'lost').reduce((s, c) => s + c.dealValue, 0);
  const wonTotal = summary.wonTotal ?? filteredContacts.filter(c => c.stage === 'won').reduce((s, c) => s + c.dealValue, 0);

  return (
    <View style={styles.screen}>

      {loadError && contacts.length > 0 ? <View style={styles.paddingHorizontalLgPaddingVerticalSmGapXs}><Text accessibilityRole="alert" style={styles.colorDanger}>{loadError}</Text><WorkspaceButton label="Retry" onPress={load} variant="ghost" style={styles.alignSelfFlexstartPaddingHorizontal0} /></View> : null}
      {/* Summary Bar */}
      <View style={styles.summaryBar}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Active Pipeline</Text>
          <Text style={styles.summaryValue}>{formatMoneyCompact(totalPipeline)}</Text>
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Won Revenue</Text>
          <Text style={[styles.summaryValue, { color: colors.success }]}>{formatMoneyCompact(wonTotal)}</Text>
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Total Leads</Text>
          <Text style={styles.summaryValue}>{summary.totalLeads || filteredContacts.length}</Text>
        </View>
      </View>

      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        itemCount={filteredContacts ? filteredContacts.length : 0}
        totalCount={summary.totalLeads || contacts.length}
        searchPlaceholder="Search leads..."
        primaryAction={perm.can('contact:create') ? {
          label: 'Add Lead',
          icon: 'add',
          onPress: () => setAddVisible(true)
        } : undefined}
        containerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md }}
      />

      {/* Horizontal scrollable columns */}
      {loading && contacts.length === 0 ? (
        <WorkspaceLoading title="Loading leads…" message="Fetching the current sales pipeline." />
      ) : loadError && contacts.length === 0 ? (
        <WorkspaceError message={loadError} onRetry={load} />
      ) : contacts.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={debouncedSearch ? 'No leads match your search' : 'No leads yet'}
          message={debouncedSearch ? 'Try a different name, company or email.' : 'Add a lead to start building your sales pipeline.'}
          actionLabel={!debouncedSearch && perm.can('contact:create') ? 'Add first lead' : undefined}
          onAction={!debouncedSearch && perm.can('contact:create') ? () => setAddVisible(true) : undefined}
        />
      ) : (
        <ScrollView horizontal pagingEnabled={false} showsHorizontalScrollIndicator={winWidth <= 1100} style={styles.flexFill} contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          {STAGES.map(stage => (
            <LeadPipelineColumn key={stage} stage={stage} contacts={filteredContacts.filter(c => c.stage === stage)} onMoveContact={handleMove} onClickContact={(c) => { setSelectedContact(c); setDetailVisible(true); }} width={columnWidth} totalCount={summary.byStage?.[stage]?.count} totalValue={summary.byStage?.[stage]?.dealValue} hasMore={hasMore} loadingMore={loadingMore} onLoadMore={handleLoadMore} />
          ))}
        </ScrollView>
      )}

      <AddContactModal visible={addVisible} onClose={() => setAddVisible(false)} onSaved={load} />
      <ContactDetailModal contact={selectedContact} visible={detailVisible} onClose={() => { setDetailVisible(false); load(); }} onDeleted={load} />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.lg, marginTop: Spacing.md, marginBottom: Spacing.md, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg },
  summaryItem: { alignItems: 'center' },
  summaryLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  summaryValue: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  summaryDivider: { width: 1, height: 30, backgroundColor: colors.border },
  column: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, borderTopWidth: 3, paddingBottom: Spacing.md, marginTop: Spacing.sm },
  columnHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  columnTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  columnSub: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs },
  columnCount: { width: 30, height: 30, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  columnCountText: { ...Typography.bodySm, fontWeight: '600' },
  dealCard: { backgroundColor: colors.bg.secondary, borderRadius: Radius.lg, marginHorizontal: Spacing.md, marginTop: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderColor: colors.border },
  dealTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, marginBottom: Spacing.sm },
  dealAvatar: { width: 34, height: 34, borderRadius: Radius.xl, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.cardHover },
  dealAvatarText: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  dealName: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  dealCompany: { ...Typography.caption, color: colors.text.secondary },
  dealMid: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm },
  dealValue: { ...Typography.bodySm, color: colors.success, fontWeight: '600' },
  moveRow: { flexDirection: 'row', justifyContent: 'space-between' },
  moveBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.snug, paddingVertical: 5, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  moveBtnText: { ...Typography.eyebrow, color: colors.text.muted },
  emptyColumn: { alignItems: 'center', paddingTop: Spacing.lg },
  emptyColText: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.tight },
  
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.lg, marginBottom: Spacing.md },
  searchBar: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.compact, marginRight: Spacing.md },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 40, color: colors.text.primary, marginLeft: Spacing.sm },
  addBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, paddingHorizontal: Spacing.md, height: 40, borderRadius: Radius.md },
  addBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600', marginLeft: Spacing.tight },
  paddingHorizontalLgPaddingVerticalSmGapXs: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, gap: Spacing.xs },
  colorDanger: { color: colors.danger },
  alignSelfFlexstartPaddingHorizontal0: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  flexFill: { flex: 1 }
});
