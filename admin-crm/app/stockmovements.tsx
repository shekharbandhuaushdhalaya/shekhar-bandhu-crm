import { formatDate } from '../utils/format';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { AppText as Text } from './../components/AppText';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { api, StockMovement } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Spacing, Radius, Typography } from '../constants/theme';
import { DataTable, Column } from '../components/DataTable';
import { EmptyState, WorkspaceError, StatusPill, WorkspaceTabs, WorkspaceTransition } from './../components/WorkspacePrimitives';
import { ListToolbar } from '../components/ListToolbar';
import InventoryDispatchScreen from './inventorydispatch';

const typeLabel = (value?: string) => ({
  sale: 'Legacy sale', sample: 'Legacy sample', order: 'Legacy online order', return: 'Legacy return',
  purchase: 'Legacy purchase', transfer_out: 'Legacy transfer out', transfer_in: 'Legacy transfer in',
  damage: 'Damage / write-off', production: 'Legacy production receipt',
}[value || ''] || value || '—');

export default function StockMovementsArchive() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [tab, setTab] = useState<'archive' | 'dispatches'>('archive');
  const [rows, setRows] = useState<StockMovement[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const loadRequestRef = useRef(0);

  const load = useCallback(async (refresh = false, requestedPage = 1) => {
    const requestId = ++loadRequestRef.current;
    if (requestedPage === 1) {
      if (refresh) setRefreshing(true); else setLoading(true);
    } else {
      setLoadingMore(true);
    }
    setError('');
    try {
      const response = await api.getStockMovements({
        search: search.trim() || undefined,
        page: requestedPage,
        limit: 30,
      });
      if (requestId !== loadRequestRef.current) return;
      const result = Array.isArray(response)
        ? { items: response, totalPages: 1 }
        : response;
      setRows(current => requestedPage === 1 ? result.items : [
        ...current,
        ...result.items.filter(item => !current.some(existing => existing._id === item._id)),
      ]);
      setPage(requestedPage);
      setHasMore(requestedPage < result.totalPages);
    } catch (e: any) {
      if (requestId === loadRequestRef.current) setError(e.message || 'Unable to load historical stock movements');
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    }
  }, [search]);

  const loadMore = useCallback(() => {
    if (!loading && !loadingMore && hasMore) load(false, page + 1);
  }, [hasMore, load, loading, loadingMore, page]);

  useFocusEffect(useCallback(() => {
    load(false);
    return () => { loadRequestRef.current += 1; };
  }, [load]));

  const columns = useMemo<Column<StockMovement>[]>(() => [
    { key: 'docNo', title: 'Document', width: 150, render: (r) => <Text style={styles.strong}>{r.docNo}</Text> },
    { key: 'date', title: 'Date', width: 120, hideOnMobile: true, priority: 'secondary', render: (r) => <Text style={styles.text}>{formatDate(r.date)}</Text> },
    { key: 'type', title: 'Legacy type', width: 170, render: (r) => <Text style={styles.text}>{typeLabel(r.type)}</Text> },
    { key: 'partyName', title: 'Party / reference', flex: 1, render: (r) => <Text style={styles.text} numberOfLines={1}>{r.partyName || r.sourceDocType || '—'}</Text> },
    { key: 'warehouseName', title: 'Warehouse', width: 170, hideOnMobile: true, priority: 'secondary' },
    { key: 'status', title: 'Status', width: 110, hideOnMobile: true, render: (r) => <StatusPill  label={<>{r.status}</>} status={r.status} /> },
    { key: 'items', title: 'Items', width: 80, align: 'right', render: (r) => <Text style={styles.strong}>{r.items?.length || 0}</Text> },
  ], [styles]);

  if (tab === 'dispatches') return (
    <View style={styles.screen}>

      <WorkspaceTabs tabs={[{ id: 'archive', label: 'Movement Archive', icon: 'archive-outline' }, { id: 'dispatches', label: 'Dispatches', icon: 'car-outline' }]} value={tab} onChange={(v: string) => setTab(v as 'archive' | 'dispatches')} />
      <WorkspaceTransition value={tab} style={{ flex: 1 }}><InventoryDispatchScreen /></WorkspaceTransition>
    </View>
  );

  return (
    <View style={styles.screen}>

      <WorkspaceTabs tabs={[{ id: 'archive', label: 'Movement Archive', icon: 'archive-outline' }, { id: 'dispatches', label: 'Dispatches', icon: 'car-outline' }]} value={tab} onChange={(v: string) => setTab(v as 'archive' | 'dispatches')} />
      <WorkspaceTransition value={tab} style={styles.toolbar}>
        <ListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          itemCount={rows.length}
          searchPlaceholder="Search historical document or party"
        />
        <View style={styles.notice}>
          <Ionicons name="lock-closed-outline" size={15} color={colors.primary} />
          <Text style={styles.noticeText}>Archive is read-only</Text>
        </View>
      </WorkspaceTransition>
      {error ? <View style={styles.errorWrap}><WorkspaceError message={error} onRetry={() => load(false)} /></View> : null}
      {(!error || rows.length > 0) ? (
        <View style={styles.tableWrap}>
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(item) => item._id}
            isLoading={loading}
            isLoadingMore={loadingMore}
            onLoadMore={loadMore}
            hasMore={hasMore}
            isRefreshing={refreshing}
            onRefresh={() => load(true, 1)}
            ListEmptyComponent={!error ? <EmptyState icon="archive-outline" title="No historical stock movements" message="New physical transactions are recorded in their authoritative modules instead." /> : null}
          />
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, flexWrap: 'wrap' },
  searchBox: { flex: 1, minWidth: 260, maxWidth: 620, minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.lg, paddingHorizontal: Spacing.compact, backgroundColor: colors.bg.card },
  // borderWidth:0 + transparent bg opts this out of AppTextInput's own border/fill,
  // which would otherwise draw a second border inside the bordered `searchBox` wrapper.
  input: { ...Typography.bodySm, flex: 1, minHeight: 40, color: colors.text.primary, borderWidth: 0, backgroundColor: 'transparent' },
  notice: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, paddingHorizontal: Spacing.snug, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
  noticeText: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },
  tableWrap: { flex: 1, marginHorizontal: Spacing.md, marginBottom: Spacing.md },
  errorWrap: { paddingHorizontal: Spacing.lg },
  text: { ...Typography.bodySm, color: colors.text.secondary },
  strong: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  status: { alignSelf: 'flex-start', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.pill, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border },
  statusText: { ...Typography.eyebrow, color: colors.text.secondary, textTransform: 'capitalize' },
});
