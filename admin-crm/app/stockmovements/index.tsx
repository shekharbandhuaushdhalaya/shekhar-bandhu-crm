import { formatDate } from '../../utils/format';
import { AppText as Text } from '../../components/AppText';
import React, { useMemo, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, StockMovement } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Spacing, Radius, Typography, Semibold } from '../../constants/theme';
import { DataTable, Column } from '../../components/DataTable';
import { EmptyState, WorkspaceError, StatusPill, WorkspaceTabs, WorkspaceTransition } from '../../components/WorkspacePrimitives';
import { ListToolbar } from '../../components/ListToolbar';
import InventoryDispatchScreen from '../inventorydispatch';
import { useRetainedList } from '../../utils/useRetainedList';
import { Screen } from '../../components/Screen';

const typeLabel = (value?: string) => ({
  sale: 'Legacy sale', sample: 'Legacy sample', order: 'Legacy online order', return: 'Legacy return',
  purchase: 'Legacy purchase', transfer_out: 'Legacy transfer out', transfer_in: 'Legacy transfer in',
  damage: 'Damage / write-off', production: 'Legacy production receipt',
}[value || ''] || value || '—');

export default function StockMovementsArchive() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [tab, setTab] = useState<'archive' | 'dispatches'>('archive');
  const [search, setSearch] = useState('');

  const list = useRetainedList<StockMovement>(
    `stock-movements:${search.trim()}`,
    async (page) => {
      const response = await api.getStockMovements({ search: search.trim() || undefined, page, limit: 30 });
      const result = Array.isArray(response) ? { items: response, totalPages: 1 } : response;
      return { data: result.items, page, totalPages: result.totalPages ?? 1 };
    },
    'Unable to load historical stock movements',
  );
  const rows = list.rows;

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
    <Screen>

      <WorkspaceTabs tabs={[{ id: 'archive', label: 'Movement archive', icon: 'archive-outline' }, { id: 'dispatches', label: 'Dispatches', icon: 'car-outline' }]} value={tab} onChange={(v: string) => setTab(v as 'archive' | 'dispatches')} />
      <WorkspaceTransition value={tab} style={styles.flexFill}><InventoryDispatchScreen /></WorkspaceTransition>
    </Screen>
  );

  return (
    <Screen>

      <WorkspaceTabs tabs={[{ id: 'archive', label: 'Movement archive', icon: 'archive-outline' }, { id: 'dispatches', label: 'Dispatches', icon: 'car-outline' }]} value={tab} onChange={(v: string) => setTab(v as 'archive' | 'dispatches')} />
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
      {list.error ? <View style={styles.errorWrap}><WorkspaceError message={list.error} onRetry={list.refresh} /></View> : null}
      {(!list.error || rows.length > 0) ? (
        <View style={styles.tableWrap}>
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={(item) => item._id}
            isLoading={list.loading}
            isLoadingMore={list.loadingMore}
            onLoadMore={list.loadMore}
            hasMore={list.hasMore}
            isRefreshing={list.refreshing}
            onRefresh={list.refresh}
            ListEmptyComponent={!list.error ? <EmptyState icon="archive-outline" title="No historical stock movements" message="New physical transactions are recorded in their authoritative modules instead." /> : null}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.lg, flexWrap: 'wrap' },
  searchBox: { flex: 1, minWidth: 260, maxWidth: 620, minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, backgroundColor: colors.bg.card },
  // borderWidth:0 + transparent bg opts this out of AppTextInput's own border/fill,
  // which would otherwise draw a second border inside the bordered `searchBox` wrapper.
  input: { ...Typography.bodySm, flex: 1, minHeight: 40, color: colors.text.primary, borderWidth: 0, backgroundColor: 'transparent' },
  notice: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary },
 noticeText: { ...Typography.caption, color: colors.text.secondary },
  tableWrap: { flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.lg },
  errorWrap: { paddingHorizontal: Spacing.xxl },
  text: { ...Typography.bodySm, color: colors.text.secondary },
  strong: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  status: { alignSelf: 'flex-start', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.pill, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border },
  statusText: { ...Typography.eyebrow, color: colors.text.secondary, textTransform: 'capitalize' },
});
