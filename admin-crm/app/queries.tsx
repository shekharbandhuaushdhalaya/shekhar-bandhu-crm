import { formatDate } from '../utils/format';
import { DataTable, Column } from '../components/DataTable';
import { StatusPill, EmptyState, WorkspaceButton } from './../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, Image, Modal, ActivityIndicator, Platform, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Shadows, Typography } from '../constants/theme';
import { api, ProductQuery, getImageUrl } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { useDebouncedValue } from '../utils/useDebouncedValue';
import { ListToolbar } from '../components/ListToolbar';
import { ResponsiveSelect } from '../components/ResponsiveSelect';
import { useInfiniteScrollTrigger } from '../utils/useInfiniteScrollTrigger';
import { useToast } from '../utils/ToastContext';

export default function QueriesScreen() {
  const { showToast } = useToast();
  const [queries, setQueries] = useState<ProductQuery[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'contacted' | 'converted' | 'closed'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalQueries, setTotalQueries] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({ all: 0, pending: 0, contacted: 0, converted: 0, closed: 0 });
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const loadRequestSequence = useRef(0);
  const refreshRequestSequence = useRef(0);

  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const load = useCallback(async () => {
    const requestId = ++loadRequestSequence.current;
    setLoading(true); setLoadingMore(false); setHasMore(true); setPage(1);
    try {
      const result = await api.getQueries(1, 50, debouncedSearch, activeTab);
      if (requestId === loadRequestSequence.current) {
        setQueries(result.items || []);
        setTotalQueries(result.total || 0);
        setPage(result.page || 1);
        setHasMore((result.page || 1) < (result.totalPages || 1));
        setStatusCounts(result.statusCounts || { all: result.total || 0, pending: 0, contacted: 0, converted: 0, closed: 0 });
      }
    } catch (err: any) {
      if (requestId === loadRequestSequence.current) {
        console.error(err);
        showToast('Failed to load queries: ' + err.message, 'error');
      }
    } finally {
      if (requestId === loadRequestSequence.current) setLoading(false);
    }
  }, [debouncedSearch, activeTab]);

  useEffect(() => {
    load();
    return () => { loadRequestSequence.current += 1; };
  }, [load]);
  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = loadRequestSequence.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const result = await api.getQueries(nextPage, 50, debouncedSearch, activeTab);
      if (requestId !== loadRequestSequence.current) return;
      setQueries(previous => {
        const ids = new Set(previous.map(query => query._id));
        return [...previous, ...(result.items || []).filter((query: ProductQuery) => !ids.has(query._id))];
      });
      setPage(nextPage);
      setHasMore(nextPage < (result.totalPages || nextPage));
      setTotalQueries(result.total || totalQueries);
      if (result.statusCounts) setStatusCounts(result.statusCounts);
    } catch (err: any) {
      if (requestId === loadRequestSequence.current) showToast('Failed to load more queries: ' + err.message, 'error');
    } finally {
      if (requestId === loadRequestSequence.current) setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, page, debouncedSearch, activeTab, totalQueries]);

  const handleLoadMore = useInfiniteScrollTrigger(loadMore, loading || loadingMore, hasMore);

  const onRefresh = useCallback(async () => {
    const refreshId = ++refreshRequestSequence.current;
    setRefreshing(true);
    api.clearCache();
    try {
      await load();
    } finally {
      if (refreshId === refreshRequestSequence.current) setRefreshing(false);
    }
  }, [load]);

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    setActionLoading(id);
    try {
      await api.updateQueryStatus(id, newStatus);
      await load();
    } catch (err: any) {
      showToast('Failed to update status: ' + err.message, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleConvertToLead = async (id: string) => {
    setActionLoading(id);
    try {
      const res = await api.convertQueryToLead(id);
      showToast(`Success: Converted successfully!\nLead created for ${res.lead.name} with product interest: ${res.lead.productInterest?.join(', ')}.`, 'success');
      await load();
    } catch (err: any) {
      showToast('Failed to convert to lead: ' + err.message, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const filteredQueries = queries.filter(q => {
    const matchesTab = activeTab === 'all' || q.status === activeTab;
    if (!matchesTab) return false;
    if (!debouncedSearch) return true;
    const lower = debouncedSearch.toLowerCase();
    return (
      q.name.toLowerCase().includes(lower) ||
      q.email.toLowerCase().includes(lower) ||
      q.phone.toLowerCase().includes(lower) ||
      q.productName.toLowerCase().includes(lower) ||
      q.query.toLowerCase().includes(lower)
    );
  });

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return colors.danger;
      case 'contacted': return colors.warning;
      case 'converted': return colors.success;
      case 'closed': return colors.text.muted;
      default: return colors.primary;
    }
  };

  return (
    <View style={styles.screen}>
      {/* Search Bar Container with Status Dropdown Inside */}
      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        itemCount={filteredQueries.length}
        totalCount={totalQueries}
        searchPlaceholder="Search queries by name, product, text..."
        renderFilters={() => (
          Platform.OS === 'web' ? (
            <select
              value={activeTab}
              onChange={(e: any) => setActiveTab(e.target.value)}
              style={{ ...Typography.bodySm, padding: '6px 12px', borderRadius: Radius.sm, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.secondary, color: colors.text.primary, fontWeight: '600', outline: 'none', height: 34, cursor: 'pointer' } as any}
            >
              <option value="all">All Statuses ({statusCounts.all || 0})</option>
              <option value="pending">Pending ({statusCounts.pending || 0})</option>
              <option value="contacted">Contacted ({statusCounts.contacted || 0})</option>
              <option value="converted">Converted ({statusCounts.converted || 0})</option>
              <option value="closed">Closed ({statusCounts.closed || 0})</option>
            </select>
          ) : (
            <View style={{ width: 180 }}>
              <ResponsiveSelect
                options={[
                  { label: `All Statuses (${queries.length})`, value: 'all' },
                  { label: `Pending (${queries.filter(q => q.status === 'pending').length})`, value: 'pending' },
                  { label: `Contacted (${queries.filter(q => q.status === 'contacted').length})`, value: 'contacted' },
                  { label: `Converted (${queries.filter(q => q.status === 'converted').length})`, value: 'converted' },
                  { label: `Closed (${queries.filter(q => q.status === 'closed').length})`, value: 'closed' },
                ]}
                value={activeTab}
                onChange={(val) => setActiveTab(val as any)}
                placeholder="Filter Status"
              />
            </View>
          )
        )}
      />

      {/* Query List */}
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.md }}
        data={filteredQueries}
        keyExtractor={(item) => item._id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        renderItem={({ item: q }) => (
          <View style={[styles.queryCard, { borderLeftColor: getStatusColor(q.status), borderLeftWidth: 4 }]}>
            {/* Header info */}
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.submitterName}>{q.name}</Text>
                <Text style={styles.submissionDate}>
                  {formatDate(q.createdAt, 'dateTime')}
                </Text>
              </View>
              <StatusPill  label={<>
                  {q.status.toUpperCase()}
                </>} color={getStatusColor(q.status)} />
            </View>

            {/* Product Interest banner */}
            <View style={styles.productBanner}>
              <Ionicons name="cube-outline" size={16} color={colors.primary} style={{ marginRight: Spacing.tight }} />
              <Text style={styles.productBannerText}>Inquiry Product: </Text>
              <Text style={styles.productNameText}>{q.productName}</Text>
            </View>

            {/* Contact details */}
            <View style={styles.contactRow}>
              <TouchableOpacity 
                style={styles.contactItem}
                onPress={() => Linking.openURL(`mailto:${q.email}`)}
                accessibilityRole="link"
                accessibilityLabel={`Email ${q.name} at ${q.email}`}
              >
                <Ionicons name="mail-outline" size={14} color={colors.text.secondary} />
                <Text style={styles.contactText}>{q.email}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.contactItem}
                onPress={() => Linking.openURL(`tel:${q.phone}`)}
                accessibilityRole="link"
                accessibilityLabel={`Call ${q.name} at ${q.phone}`}
              >
                <Ionicons name="call-outline" size={14} color={colors.text.secondary} />
                <Text style={styles.contactText}>{q.phone}</Text>
              </TouchableOpacity>
            </View>

            {/* Message/Query content */}
            <View style={styles.messageBox}>
              <Text style={styles.messageLabel}>Query Message:</Text>
              <Text style={styles.messageText}>{q.query}</Text>
            </View>

            {/* Attached Photo Preview */}
            {q.image ? (
              <View style={styles.attachmentBox}>
                <Text style={styles.attachmentLabel}>Attached Photo:</Text>
                <TouchableOpacity onPress={() => setSelectedImage(getImageUrl(q.image))} accessibilityRole="button" accessibilityLabel={`View attached photo from ${q.name}`}>
                  <Image 
                    source={{ uri: getImageUrl(q.image) }} 
                    style={styles.attachmentThumb} 
                    resizeMode="cover"
                  />
                  <View style={styles.zoomOverlay}>
                    <Ionicons name="search-outline" size={20} color={colors.onPrimary} />
                    <Text style={styles.zoomText}>View Photo</Text>
                  </View>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Footer Actions */}
            <View style={styles.cardActions}>
              {actionLoading === q._id ? (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: Spacing.sm }} />
              ) : (
                <>
                  {q.status === 'pending' && (
                    <WorkspaceButton label="Mark Contacted" icon="chatbubble-ellipses-outline" variant="secondary" color={colors.warning} onPress={() => handleUpdateStatus(q._id, 'contacted')} />
                  )}
                  {q.status !== 'converted' && q.status !== 'closed' && (
                    <WorkspaceButton label="Close Query" icon="close-circle-outline" variant="secondary" color={colors.text.muted} onPress={() => handleUpdateStatus(q._id, 'closed')} />
                  )}
                  {q.status !== 'converted' && (
                    <WorkspaceButton label="Convert to Lead" icon="person-add-outline" onPress={() => handleConvertToLead(q._id)} />
                  )}
                  {q.status === 'converted' && (
                    <View style={styles.successLabel}>
                      <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                      <Text style={styles.successLabelText}>Converted to CRM Lead</Text>
                    </View>
                  )}
                </>
              )}
            </View>
          </View>
        )}
        ListFooterComponent={loadingMore ? (
          <View style={{ padding: Spacing.airy, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.tight }}>Loading more queries…</Text>
          </View>
        ) : null}
        ListEmptyComponent={
          loading && queries.length === 0 ? (
            <View style={{ padding: Spacing.loose, alignItems: 'center' }}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.sm }}>Loading queries…</Text>
            </View>
          ) : (
  <EmptyState title={<>No Queries Found</>} message={<>
              {activeTab === 'all' 
                ? 'No inquiries have been submitted yet.' 
                : `No queries with status "${activeTab}" found.`}
            </>} />
          )
        }
      />

      {/* Image Overlay Modal */}
      <Modal visible={!!selectedImage} transparent animationType="fade" onRequestClose={() => setSelectedImage(null)}>
        <View style={styles.overlayContainer}>
          <TouchableOpacity style={styles.overlayCloseBtn} onPress={() => setSelectedImage(null)} accessibilityRole="button" accessibilityLabel="Close image preview">
            <Ionicons name="close" size={32} color={colors.onPrimary} />
          </TouchableOpacity>
          {selectedImage && (
            <Image 
              source={{ uri: selectedImage }} 
              style={styles.overlayImage} 
              accessibilityLabel="Full-size customer inquiry photo"
              resizeMode="contain" 
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  topBar: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.compact, height: 44 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: '100%', color: colors.text.primary, marginLeft: Spacing.sm },
  tabsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.tight, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.airy, borderRadius: Radius.md, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },
  tabBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  tabBtnTextActive: { color: colors.onPrimary, fontWeight: '600' },
  badge: { marginLeft: Spacing.tight, paddingHorizontal: Spacing.tight, paddingVertical: 1, borderRadius: Radius.md },
  badgeText: { ...Typography.eyebrow },
  queryCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg, borderWidth: 1, borderColor: colors.border, ...Shadows.card },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.compact },
  submitterName: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  submissionDate: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs },
  statusBadge: { borderWidth: 1, borderRadius: Radius.xs, paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xxs },
  productBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.primary, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.sm, borderRadius: Radius.sm, marginBottom: Spacing.compact },
  productBannerText: { ...Typography.bodySm, color: colors.text.secondary },
  productNameText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.compact },
  contactItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.tight },
  contactText: { ...Typography.bodySm, color: colors.text.secondary },
  messageBox: { backgroundColor: colors.bg.primary, padding: Spacing.compact, borderRadius: Radius.sm, borderLeftColor: colors.primary, borderLeftWidth: 2, marginBottom: Spacing.compact },
  messageLabel: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs },
  messageText: { ...Typography.bodySm, color: colors.text.primary },
  attachmentBox: { marginBottom: Spacing.md },
  attachmentLabel: { ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.tight },
  attachmentThumb: { width: '100%', height: 160, borderRadius: Radius.sm, backgroundColor: '#000' },
  zoomOverlay: { position: 'absolute', bottom: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.xs },
  zoomText: { ...Typography.caption, color: colors.onPrimary, fontWeight: '600' },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: Spacing.compact },
  successLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, paddingVertical: Spacing.tight },
  successLabelText: { ...Typography.bodySm, color: colors.success, fontWeight: '600' },
  emptyContainer: { alignItems: 'center', paddingVertical: Spacing.xxxl, gap: Spacing.compact },
  emptyTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  emptySubtitle: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', paddingHorizontal: Spacing.comfortable },
  overlayContainer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' },
  overlayImage: { width: '90%', height: '80%' },
  overlayCloseBtn: { position: 'absolute', top: 40, right: 24, zIndex: 10 }
});
