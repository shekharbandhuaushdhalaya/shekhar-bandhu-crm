import { WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { unwrapPage } from '../../utils/api/core';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions } from 'react-native';
import { Spacing, Radius, STAGES, LightColors, Typography } from '../../constants/theme';
import { api, Contact } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LeadPipelineColumn } from '../../components/LeadPipelineColumn';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { InlineAlert } from '../../components/InlineAlert';
import { formatMoneyCompact } from '../../utils/format';

export default function PipelineScreen() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [summary, setSummary] = useState<any>({ totalLeads: 0, totalPipeline: 0, wonTotal: 0, byStage: {} });
  const [loadError, setLoadError] = useState('');
  const requestSequence = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRequestRef = useRef(0);
  const { width: winWidth } = useWindowDimensions();
  
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  // If winWidth is large (desktop), fit all columns side by side. Otherwise horizontal scroll.
  const columnWidth = winWidth > 1100 ? (winWidth - 32 - (Spacing.md * 5)) / 6 : 280;

  const load = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true); setLoadingMore(false); setHasMore(true); setPage(1); setLoadError('');
    try {
      const firstPage = unwrapPage(await api.getContacts('', 'all', 1, 50), 1, 50);
      if (requestId === requestSequence.current) {
        setContacts(firstPage.data);
        setSummary(firstPage.summary || { totalLeads: firstPage.total, totalPipeline: 0, wonTotal: 0, byStage: {} });
        setPage(firstPage.page);
        setHasMore(firstPage.page < firstPage.totalPages);
      }
    } catch (err: any) {
      if (requestId === requestSequence.current) setLoadError(err.message || 'Unable to load pipeline deals.');
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = requestSequence.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const nextPageData = unwrapPage(await api.getContacts('', 'all', nextPage, 50), nextPage, 50);
      if (requestId !== requestSequence.current) return;
      setContacts(previous => {
        const ids = new Set(previous.map(contact => contact._id));
        return [...previous, ...nextPageData.data.filter((contact: Contact) => !ids.has(contact._id))];
      });
      setPage(nextPage);
      setHasMore(nextPage < nextPageData.totalPages);
      if (nextPageData.summary) setSummary(nextPageData.summary);
    } catch (err: any) {
      if (requestId === requestSequence.current) setLoadError(err.message || 'Unable to load more deals.');
    } finally {
      if (requestId === requestSequence.current) setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, page]);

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
    await api.updateContactStage(id, newStage);
    await load();
  };

  // Pipeline summary bar
  const totalPipeline = summary.totalPipeline ?? contacts.filter(c => c.stage !== 'won' && c.stage !== 'lost').reduce((s, c) => s + c.dealValue, 0);
  const wonTotal = summary.wonTotal ?? contacts.filter(c => c.stage === 'won').reduce((s, c) => s + c.dealValue, 0);

  return (
    <View style={styles.screen}>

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
          <Text style={styles.summaryLabel}>Total Deals</Text>
          <Text style={styles.summaryValue}>{summary.totalLeads || contacts.length}</Text>
        </View>
      </View>

      {loadError ? <InlineAlert message={loadError} style={styles.marginHorizontalLg} /> : null}
      {/* Horizontal scrollable columns */}
      {loading && contacts.length === 0 ? <WorkspaceLoading /> : null}
      <ScrollView horizontal pagingEnabled={false} showsHorizontalScrollIndicator={winWidth <= 1100} style={styles.flexFill} contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        {STAGES.map(stage => (
          <LeadPipelineColumn key={stage} stage={stage} contacts={contacts.filter(c => c.stage === stage)} onMoveContact={handleMove} width={columnWidth} totalCount={summary.byStage?.[stage]?.count} totalValue={summary.byStage?.[stage]?.dealValue} hasMore={hasMore} loadingMore={loadingMore} onLoadMore={handleLoadMore} />
        ))}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.lg, marginTop: Spacing.md, marginBottom: Spacing.md, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.md },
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
  marginHorizontalLg: { marginHorizontal: Spacing.lg },
  flexFill: { flex: 1 }
});
