import { PageHeader } from './../components/PageHeader';
import { DataTable, Column } from '../components/DataTable';
import { StatusPill, EmptyState } from './../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, Image, Modal, ActivityIndicator, Alert, Platform, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Shadows, Typography } from '../constants/theme';
import { api, ProductQuery, getImageUrl } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { useDebouncedValue } from '../utils/useDebouncedValue';
import { ListToolbar } from '../components/ListToolbar';
import { ResponsiveSelect } from '../components/ResponsiveSelect';
import { useInfiniteScrollTrigger } from '../utils/useInfiniteScrollTrigger';

export default function QueriesScreen() {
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
        alert('Failed to load queries: ' + err.message);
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
      if (requestId === loadRequestSequence.current) alert('Failed to load more queries: ' + err.message);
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
      alert('Failed to update status: ' + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleConvertToLead = async (id: string) => {
    setActionLoading(id);
    try {
      const res = await api.convertQueryToLead(id);
      Alert.alert(
        'Success', 
        `Converted successfully!\nLead created for ${res.lead.name} with product interest: ${res.lead.productInterest?.join(', ')}.`
      );
      await load();
    } catch (err: any) {
      alert('Failed to convert to lead: ' + err.message);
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
      <PageHeader 
        title="Customer Queries" 
        subtitle="Manage leads, inquiries, and customer support tickets."
      />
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
              style={{ ...Typography.bodySm, padding: '6px 12px', borderRadius: 6, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.secondary, color: colors.text.primary, fontWeight: '600', outline: 'none', height: 34, cursor: 'pointer' } as any}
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
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        scrollEventThrottle={300}
        onScroll={({ nativeEvent }) => { const { layoutMeasurement, contentOffset, contentSize } = nativeEvent; if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 220) handleLoadMore(); }}
      >
        {filteredQueries.map(q => (
          <View key={q._id} style={[styles.queryCard, { borderLeftColor: getStatusColor(q.status), borderLeftWidth: 4 }]}>
            {/* Header info */}
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.submitterName}>{q.name}</Text>
                <Text style={styles.submissionDate}>
                  {new Date(q.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                </Text>
              </View>
              <StatusPill  label={<>
                  {q.status.toUpperCase()}
                </>} textStyle={[styles.statusBadgeText, { color: getStatusColor(q.status) }]} />
            </View>

            {/* Product Interest banner */}
            <View style={styles.productBanner}>
              <Ionicons name="cube-outline" size={16} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={styles.productBannerText}>Inquiry Product: </Text>
              <Text style={styles.productNameText}>{q.productName}</Text>
            </View>

            {/* Contact details */}
            <View style={styles.contactRow}>
              <TouchableOpacity 
                style={styles.contactItem}
                onPress={() => Linking.openURL(`mailto:${q.email}`)}
              >
                <Ionicons name="mail-outline" size={14} color={colors.text.secondary} />
                <Text style={styles.contactText}>{q.email}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.contactItem}
                onPress={() => Linking.openURL(`tel:${q.phone}`)}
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
                <TouchableOpacity onPress={() => setSelectedImage(getImageUrl(q.image))}>
                  <Image 
                    source={{ uri: getImageUrl(q.image) }} 
                    style={styles.attachmentThumb} 
                    resizeMode="cover"
                  />
                  <View style={styles.zoomOverlay}>
                    <Ionicons name="search-outline" size={20} color="#fff" />
                    <Text style={styles.zoomText}>View Photo</Text>
                  </View>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Footer Actions */}
            <View style={styles.cardActions}>
              {actionLoading === q._id ? (
                <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 8 }} />
              ) : (
                <>
                  {q.status === 'pending' && (
                    <TouchableOpacity 
                      style={[styles.actionBtn, { borderColor: colors.warning }]} 
                      onPress={() => handleUpdateStatus(q._id, 'contacted')}
                    >
                      <Ionicons name="chatbubble-ellipses-outline" size={14} color={colors.warning} />
                      <Text style={[styles.actionBtnText, { color: colors.warning }]}>Mark Contacted</Text>
                    </TouchableOpacity>
                  )}
                  {q.status !== 'converted' && q.status !== 'closed' && (
                    <TouchableOpacity 
                      style={[styles.actionBtn, { borderColor: colors.text.muted }]} 
                      onPress={() => handleUpdateStatus(q._id, 'closed')}
                    >
                      <Ionicons name="close-circle-outline" size={14} color={colors.text.muted} />
                      <Text style={[styles.actionBtnText, { color: colors.text.muted }]}>Close Query</Text>
                    </TouchableOpacity>
                  )}
                  {q.status !== 'converted' && (
                    <TouchableOpacity 
                      style={[styles.primaryActionBtn, { backgroundColor: colors.primary }]} 
                      onPress={() => handleConvertToLead(q._id)}
                    >
                      <Ionicons name="person-add-outline" size={14} color="#fff" />
                      <Text style={styles.primaryActionBtnText}>Convert to Lead</Text>
                    </TouchableOpacity>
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
        ))}

        {loading && queries.length === 0 ? <View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 8 }}>Loading queries…</Text></View> : null}
        {loadingMore ? <View style={{ padding: 14, alignItems: 'center' }}><ActivityIndicator size="small" color={colors.primary} /><Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 6 }}>Loading more queries…</Text></View> : null}
        {!loading && filteredQueries.length === 0 && (
          <EmptyState title={<>No Queries Found</>} message={<>
              {activeTab === 'all' 
                ? 'No inquiries have been submitted yet.' 
                : `No queries with status "${activeTab}" found.`}
            </>} />
        )}
      </ScrollView>

      {/* Image Overlay Modal */}
      <Modal visible={!!selectedImage} transparent animationType="fade" onRequestClose={() => setSelectedImage(null)}>
        <View style={styles.overlayContainer}>
          <TouchableOpacity style={styles.overlayCloseBtn} onPress={() => setSelectedImage(null)}>
            <Ionicons name="close" size={32} color="#fff" />
          </TouchableOpacity>
          {selectedImage && (
            <Image 
              source={{ uri: selectedImage }} 
              style={styles.overlayImage} 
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
  topBar: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, height: 44 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: '100%', color: colors.text.primary, marginLeft: 8 },
  tabsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },
  tabBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  tabBtnTextActive: { color: '#fff', fontWeight: '700' },
  badge: { marginLeft: 6, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 10 },
  badgeText: { ...Typography.eyebrow, fontWeight: '700' },
  queryCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg, borderWidth: 1, borderColor: colors.border, ...Shadows.card },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  submitterName: { ...Typography.h3, fontWeight: '800', color: colors.text.primary },
  submissionDate: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
  statusBadge: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  statusBadgeText: { ...Typography.eyebrow, fontWeight: '800' },
  productBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.primary, paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.sm, marginBottom: 12 },
  productBannerText: { ...Typography.bodySm, color: colors.text.secondary },
  productNameText: { ...Typography.bodySm, fontWeight: '700', color: colors.text.primary },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 12 },
  contactItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  contactText: { ...Typography.bodySm, color: colors.text.secondary },
  messageBox: { backgroundColor: colors.bg.primary, padding: 12, borderRadius: Radius.sm, borderLeftColor: colors.primary, borderLeftWidth: 2, marginBottom: 12 },
  messageLabel: { ...Typography.caption, fontWeight: '700', color: colors.text.muted, marginBottom: 4 },
  messageText: { ...Typography.bodySm, color: colors.text.primary },
  attachmentBox: { marginBottom: 16 },
  attachmentLabel: { ...Typography.caption, fontWeight: '700', color: colors.text.muted, marginBottom: 6 },
  attachmentThumb: { width: '100%', height: 160, borderRadius: Radius.sm, backgroundColor: '#000' },
  zoomOverlay: { position: 'absolute', bottom: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  zoomText: { ...Typography.caption, color: '#fff', fontWeight: '600' },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.sm, borderWidth: 1, backgroundColor: 'rgba(255,255,255,0.02)' },
  actionBtnText: { ...Typography.bodySm, fontWeight: '700' },
  primaryActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 7, borderRadius: Radius.sm },
  primaryActionBtnText: { ...Typography.bodySm, color: '#fff', fontWeight: '700' },
  successLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  successLabelText: { ...Typography.bodySm, color: colors.success, fontWeight: '700' },
  emptyContainer: { alignItems: 'center', paddingVertical: 80, gap: 12 },
  emptyTitle: { ...Typography.h2, fontWeight: '800', color: colors.text.primary },
  emptySubtitle: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', paddingHorizontal: 20 },
  overlayContainer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' },
  overlayImage: { width: '90%', height: '80%' },
  overlayCloseBtn: { position: 'absolute', top: 40, right: 24, zIndex: 10 }
});
