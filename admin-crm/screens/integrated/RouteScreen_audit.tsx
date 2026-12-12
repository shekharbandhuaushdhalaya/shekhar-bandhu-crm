import { formatDate } from '../../utils/format';
import { DataTable, Column } from '../../components/DataTable';
import { useLocalSearchParams } from 'expo-router';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { ListToolbar } from '../../components/ListToolbar';
import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { TableSkeleton } from '../../components/TableSkeleton';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useListState } from '../../utils/useListState';
import { View, StyleSheet, ScrollView, useWindowDimensions, RefreshControl, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { api } from '../../utils/api';
import { Spacing, Radius, LightColors, Typography } from '../../constants/theme';
import UnauthorizedScreen from '../../components/UnauthorizedScreen';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { AppModal } from '../../components/AppModal';

type AuditLogItem = {
  _id: string;
  userId: string | null;
  userName: string;
  userEmail: string;
  action: string;
  description: string;
  ipAddress: string;
  deviceInfo: string;
  details: any;
  createdAt: string;
};

export default function AuditLogsScreen() {
  const params = useLocalSearchParams<{ search?: string }>();
  const { user } = useAuth();
  const perm = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const requestSequence = useRef(0);
  const [searchText, setSearchText] = useListState('auditSearchText', '');
  const debouncedSearchText = useDebouncedValue(searchText, 300);
  const [searchVal, setSearchVal] = useListState('auditSearchVal', '');

  // Date range
  const [dateFrom, setDateFrom] = useListState('auditDateFrom', '');
  const [dateTo, setDateTo] = useListState('auditDateTo', '');

  // Pagination
  const [page, setPage] = useListState('auditPage', 1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  // Sorting
  const [sortField, setSortField] = useState<'timestamp' | 'user' | 'action'>('timestamp');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Selected Log detail Modal
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const sortedLogs = (() => {
    const sorted = [...logs].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'timestamp') cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      else if (sortField === 'user') cmp = (a.userName || '').localeCompare(b.userName || '');
      else if (sortField === 'action') cmp = a.action.localeCompare(b.action);
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return sorted;
  })();

  const fetchLogs = useCallback(async (pageNum: number, searchString: string) => {
    const requestId = ++requestSequence.current;
    try {
      if (pageNum === 1) setLoading(true); else setLoadingMore(true);
      setLoadError('');
      const data = await api.getAuditLogs(searchString, pageNum, 20, dateFrom || undefined, dateTo || undefined);
      if (requestId !== requestSequence.current) return;
      setLogs(previous => {
        if (pageNum === 1) return data.logs || [];
        const merged = new Map(previous.map(item => [item._id, item]));
        (data.logs || []).forEach((item: AuditLogItem) => merged.set(item._id, item));
        return Array.from(merged.values());
      });
      setTotalPages(data.pages || 1);
      setTotalItems(data.total || 0);
    } catch (err) {
      if (requestId === requestSequence.current) {
        console.error('Failed to fetch audit logs:', err);
        setLoadError(err instanceof Error ? err.message : 'Failed to load audit records. Please retry.');
      }
    } finally {
      if (requestId === requestSequence.current) { setLoading(false); setRefreshing(false); setLoadingMore(false); }
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    if (typeof params.search === 'string' && params.search.trim() && params.search !== searchVal) {
      setSearchText(params.search);
      setSearchVal(params.search);
      setPage(1);
    }
  }, [params.search, searchVal, setSearchText, setSearchVal, setPage]);

  const activeSearch = debouncedSearchText || searchVal;

  const handleLoadMore = useInfiniteScrollTrigger(
    () => setPage(value => value + 1),
    loading || loadingMore,
    page < totalPages,
  );

  useEffect(() => {
    if (perm.can('audit:view')) {
      fetchLogs(page, activeSearch);
    } else {
      setLoading(false);
    }
  }, [page, activeSearch, user, fetchLogs]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    setPage(1);
    await fetchLogs(1, searchVal);
  }, [searchVal, fetchLogs]);

  const handleSearchSubmit = () => {
    setPage(1);
    setSearchVal(searchText);
  };

  const handleClearSearch = () => {
    setSearchText('');
    setSearchVal('');
    setPage(1);
  };

  // Render Access Denied for non-admins
  if (!perm.can('audit:view')) {
    return (
      <UnauthorizedScreen
        title="Audit Logs Chamber Restricted"
        description="Administrative credentials are required for inspecting security logs, system events & audit trails."
        requiredPermission="audit:view"
      />
    );
  }


  const columns: Column<any>[] = [
    {
      key: 'timestamp',
      title: 'Timestamp',
      flex: 1.5,
      render: (item) => {
        const dateObj = new Date(item.createdAt || item.timestamp);
        const dateStr = formatDate(dateObj, 'dayNumeric');
        const timeStr = formatDate(dateObj, 'time');
        return (
          <View style={styles.cellCenterTight}>
            <Text style={styles.bodySmSecondary}>{dateStr} {timeStr}</Text>
          </View>
        );
      }
    },
    {
      key: 'user',
      title: 'User',
      flex: 2,
      render: (item) => (
        <View style={styles.cellCenterTight}>
          <Text style={styles.logUser}>{item.userName}</Text>
          <Text style={styles.logEmail}>{item.userEmail || 'anonymous'}</Text>
        </View>
      )
    },
    {
      key: 'action',
      title: 'Action',
      flex: 2,
      render: (item) => {
        let actionColor = colors.text.muted;
        const a = item.action.toUpperCase();
        if (a.includes('CREATE') || a.includes('ADD')) actionColor = colors.success;
        else if (a.includes('UPDATE') || a.includes('EDIT')) actionColor = colors.info;
        else if (a.includes('DELETE') || a.includes('REMOVE')) actionColor = colors.danger;
        else if (a.includes('LOGIN')) actionColor = colors.primary;

        return (
          <View style={styles.fillPaddingVerticalTightCenterStart}>
            <StatusPill label={<>{item.action}</>} textStyle={[styles.actionBadgeText, { color: actionColor }]} />
          </View>
        );
      }
    },
    {
      key: 'description',
      title: 'Description',
      flex: 4,
      render: (item) => (
        <View style={styles.cellCenterTight}>
          <Text style={styles.bodySmPrimary}>{item.description}</Text>
        </View>
      )
    },
    {
      key: 'ip',
      priority: 'secondary',
      title: 'IP & Detail',
      flex: 1.5,
      align: 'right',
      render: (item) => (
        <View style={styles.fillPaddingVerticalTightCenterEnd}>
          <Text style={styles.logIp}>{item.ipAddress || '—'}</Text>
          {item.details && (
            <Text style={styles.eyebrowColorPrimaryFontWeight600MarginTopXxs}>
              View detail
            </Text>
          )}
        </View>
      )
    }
  ];

  return (
    <View style={styles.screen}>

      {/* Filter and Search Bar */}
      <ListToolbar
        searchValue={searchText}
        onSearchChange={setSearchText}
        itemCount={totalItems}
        onSubmitEditing={handleSearchSubmit}
        searchPlaceholder="Search email, action, details..."
        renderFilters={() => (
          <View style={styles.rowGapSm}>
            <TextInput
              style={styles.dateInput}
              placeholder="From date"
              placeholderTextColor={colors.text.muted}
              value={dateFrom}
              onChangeText={(value: string) => { setDateFrom(value); setPage(1); }}
            />
            <TextInput
              style={styles.dateInput}
              placeholder="To date"
              placeholderTextColor={colors.text.muted}
              value={dateTo}
              onChangeText={(value: string) => { setDateTo(value); setPage(1); }}
            />
          </View>
        )}
        primaryAction={{
          label: 'Search',
          onPress: handleSearchSubmit
        }}
        containerStyle={{ paddingBottom: Spacing.md }}
      />

      {/* Log Feed */}
      {loadError ? <View style={styles.paddingMd}><Text accessibilityRole="alert" style={styles.colorDanger}>{loadError}</Text><TouchableOpacity onPress={() => fetchLogs(page, activeSearch)}><Text style={styles.colorPrimaryFontWeight600MarginTopTight}>Retry</Text></TouchableOpacity></View> : null}
      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <TableSkeleton rows={8} columns={5} />
        </View>
      ) : (
        <ScrollView
          style={styles.flexFill}
          contentContainerStyle={{ paddingBottom: Spacing.xl }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          scrollEventThrottle={300}
          onScroll={({ nativeEvent }) => {
            const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
            if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 160) handleLoadMore();
          }}
        >
          {logs.length === 0 ? (
            <EmptyState title={<>No audit log entries found</>}  />
          ) : (
            <View style={styles.logsContainer}>
              <DataTable 
                data={sortedLogs || []} 
                columns={columns} 
                keyExtractor={(item: any, index: number) => item._id || String(index)} 
                minWidth={900} 
                embedded 
                onRowPress={(item: any) => setSelectedLog(item)}
                renderTableHeader={() => (
                  <View style={styles.tableHeader}>
                    <TouchableOpacity style={styles.flex15RowCenterPaddingHorizontalCompact} onPress={() => { setSortField('timestamp'); setSortDir(d => d === 'asc' ? 'desc' : 'asc'); }}>
                      <Text style={styles.captionSecondary}>Timestamp</Text>
                      {sortField === 'timestamp' && <Ionicons name={sortDir === 'asc' ? 'arrow-up' : 'arrow-down'} size={10} color={colors.primary} style={styles.marginLeftXs} />}
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.flex2RowCenterPaddingHorizontalCompact} onPress={() => { setSortField('user'); setSortDir(d => d === 'asc' ? 'desc' : 'asc'); }}>
                      <Text style={styles.captionSecondary}>User</Text>
                      {sortField === 'user' && <Ionicons name={sortDir === 'asc' ? 'arrow-up' : 'arrow-down'} size={10} color={colors.primary} style={styles.marginLeftXs} />}
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.flex2RowCenterPaddingHorizontalCompact} onPress={() => { setSortField('action'); setSortDir(d => d === 'asc' ? 'desc' : 'asc'); }}>
                      <Text style={styles.captionSecondary}>Action</Text>
                      {sortField === 'action' && <Ionicons name={sortDir === 'asc' ? 'arrow-up' : 'arrow-down'} size={10} color={colors.primary} style={styles.marginLeftXs} />}
                    </TouchableOpacity>
                    <Text style={[styles.headerCell, { flex: 4, paddingHorizontal: Spacing.compact }]}>Description</Text>
                    <Text style={[styles.headerCell, { flex: 1.5, textAlign: 'right', paddingHorizontal: Spacing.compact }]}>IP & Detail</Text>
                  </View>
                )} 
              />
            </View>
          )}

          {loadingMore ? <View style={styles.padCompactCenter}><Text style={styles.captionMuted}>Loading more audit records…</Text></View> : null}
        </ScrollView>
      )}

      {/* Audit Detail Modal */}
      <AppModal visible={!!selectedLog} onClose={() => setSelectedLog(null)} title="Log Details" size="md">
        {selectedLog && (
          <View style={styles.modalScroll}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Timestamp</Text>
                  <Text style={styles.detailVal}>
                    {formatDate(selectedLog.createdAt, 'dateTime')}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Action Event</Text>
                  <Text style={[styles.detailVal, { fontWeight: '600', color: colors.primary }]}>
                    {selectedLog.action}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>User Operator</Text>
                  <Text style={styles.detailVal}>
                    {selectedLog.userName} ({selectedLog.userEmail || 'anonymous'})
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>IP Address</Text>
                  <Text style={styles.detailVal}>{selectedLog.ipAddress || '—'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Client User-Agent</Text>
                  <Text style={styles.detailVal}>{selectedLog.deviceInfo || '—'}</Text>
                </View>
                <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.detailLabel}>Description</Text>
                  <Text style={styles.detailVal}>{selectedLog.description}</Text>
                </View>

                {selectedLog.details && (
                  <View style={styles.jsonContainer}>
                    <Text style={styles.jsonLabel}>Payload Metadata</Text>
                    <View style={styles.jsonBox}>
                      <Text style={styles.jsonText}>
                        {JSON.stringify(selectedLog.details, null, 2)}
                      </Text>
                    </View>
                  </View>
                )}
              </View>
        )}
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg.primary,
  },
  header: {
    padding: Spacing.md,
    backgroundColor: colors.bg.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  subtitle: { ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xs },
  deniedContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
    backgroundColor: colors.bg.primary,
  },
  deniedCard: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.xl,
    alignItems: 'center',
    maxWidth: 500,
    gap: Spacing.md,
    ...Platform.select({
      web: {  }
    })
  },
  deniedTitle: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  deniedText: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' },
  searchBar: {
    flexDirection: 'row',
    padding: Spacing.lg,
    gap: Spacing.compact,
  },
  searchFieldContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.compact,
  },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.bodySm, flex: 1, height: 40, color: colors.text.primary },
  searchBtn: {
    backgroundColor: colors.primary,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.comfortable,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  dateInput: { ...Typography.bodySm, width: 110, height: 40, color: colors.text.primary, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.snug },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  emptyContainer: {
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.compact,
  },
  emptyText: { ...Typography.body, color: colors.text.muted },
  logsContainer: {
    paddingHorizontal: Spacing.lg,
  },
  table: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.02)',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: Spacing.compact,
    paddingHorizontal: Spacing.md,
  },
  headerCell: { ...Typography.caption, color: colors.text.secondary },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: Spacing.airy,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
  },
  cell: { ...Typography.bodySm, color: colors.text.primary },
  logUser: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  logEmail: { ...Typography.caption, color: colors.text.secondary },
  logIp: { ...Typography.bodySm, color: colors.text.secondary, fontWeight: '500' },
  actionBadge: {
    borderRadius: Radius.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
  },
  actionBadgeText: { ...Typography.eyebrow },
  logCard: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.md,
    marginBottom: Spacing.compact,
    gap: Spacing.sm,
  },
  logCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logCardTime: { ...Typography.caption, color: colors.text.secondary },
  logCardDesc: { ...Typography.bodySm, color: colors.text.primary },
  logCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.02)',
    paddingTop: Spacing.sm,
    marginTop: Spacing.xs,
  },
  logCardUser: { ...Typography.caption, color: colors.text.secondary },
  logCardIp: { ...Typography.caption, color: colors.text.secondary },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  pagerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    gap: Spacing.tight,
  },
  pagerBtnDisabled: {
    borderColor: colors.border,
    opacity: 0.5,
  },
  pagerText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },
  pageLabel: { ...Typography.bodySm, color: colors.text.secondary },
  modalScroll: {
    padding: Spacing.lg,
  },
  detailRow: {
    paddingVertical: Spacing.snug,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.03)',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.comfortable,
  },
  detailLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, width: 120 },
  detailVal: { ...Typography.bodySm, flex: 1, color: colors.text.primary, textAlign: 'right' },
  jsonContainer: {
    marginTop: Spacing.comfortable,
  },
  jsonLabel: { ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.sm },
  jsonBox: {
    backgroundColor: colors.bg.primary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.md,
  },
  jsonText: { ...Typography.bodySm, color: colors.text.primary },
  cellCenterTight: { flex: 1, paddingVertical: Spacing.tight, justifyContent: 'center' },
  bodySmSecondary: { ...Typography.bodySm, color: colors.text.secondary },
  fillPaddingVerticalTightCenterStart: { flex: 1, paddingVertical: Spacing.tight, justifyContent: 'center', alignItems: 'flex-start' },
  bodySmPrimary: { ...Typography.bodySm, color: colors.text.primary },
  fillPaddingVerticalTightCenterEnd: { flex: 1, paddingVertical: Spacing.tight, justifyContent: 'center', alignItems: 'flex-end' },
  eyebrowColorPrimaryFontWeight600MarginTopXxs: { ...Typography.eyebrow, color: colors.primary, fontWeight: '600', marginTop: Spacing.xxs },
  rowGapSm: { flexDirection: 'row', gap: Spacing.sm },
  paddingMd: { padding: Spacing.md },
  colorDanger: { color: colors.danger },
  colorPrimaryFontWeight600MarginTopTight: { color: colors.primary, fontWeight: '600', marginTop: Spacing.tight },
  flexFill: { flex: 1 },
  flex15RowCenterPaddingHorizontalCompact: { flex: 1.5, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.compact },
  captionSecondary: { ...Typography.caption, color: colors.text.secondary },
  marginLeftXs: { marginLeft: Spacing.xs },
  flex2RowCenterPaddingHorizontalCompact: { flex: 2, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.compact },
  padCompactCenter: { padding: Spacing.compact, alignItems: 'center' },
  captionMuted: { ...Typography.caption, color: colors.text.muted }
});
