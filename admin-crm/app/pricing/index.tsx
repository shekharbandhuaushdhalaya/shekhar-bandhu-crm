import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useState, useEffect, useCallback, useRef } from 'react';
import { View, StyleSheet, Switch, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../utils/themeContext';
import { api } from '../../utils/api';
import { LightColors, Spacing, Radius, Shadows, Typography, withAlpha } from '../../constants/theme';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { unwrapPage } from '../../utils/api/core';

type PricingRow = {
  _id: string;
  name: string;
  sku: string;
  size: string;
  category: string;
  price: number;
  discount: number;
  discountLabel: string;
  websitePromoActive: boolean;
  // local edit state
  editPrice: string;
  editDiscount: string;
  editLabel: string;
  editPromo: boolean;
  dirty: boolean;
  saving: boolean;
};

const toPricingRow = (p: any): PricingRow => ({
  _id: p._id, name: p.name, sku: p.sku, size: p.size || '', category: p.category || 'General',
  price: p.price ?? 0, discount: p.discount ?? 0, discountLabel: p.discountLabel ?? '', websitePromoActive: p.websitePromoActive ?? false,
  editPrice: String(p.price ?? 0), editDiscount: String(p.discount ?? 0), editLabel: p.discountLabel ?? '', editPromo: p.websitePromoActive ?? false,
  dirty: false, saving: false,
});
export default function PricingScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { user } = useAuth();
  const perm = usePermission();
  const { showToast } = useToast();

  const [rows, setRows] = useState<PricingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalProducts, setTotalProducts] = useState(0);
  const [saveAllLoading, setSaveAllLoading] = useState(false);
  const loadRequestSequence = useRef(0);

  const canEdit = perm.can('product:editPricing');

  const fetchProducts = useCallback(async () => {
    const requestId = ++loadRequestSequence.current;
    setLoading(true); setLoadingMore(false); setHasMore(true); setPage(1);
    try {
      const result = unwrapPage(await api.getProducts(debouncedSearch, '', 1, 50), 1, 50);
      if (requestId !== loadRequestSequence.current) return;
      const firstPage = result.data.map(toPricingRow);
      setRows(previous => {
        const merged = new Map<string, PricingRow>(firstPage.map((row: PricingRow) => [row._id, row] as [string, PricingRow]));
        previous.filter(row => row.dirty).forEach(row => merged.set(row._id, row));
        return Array.from(merged.values());
      });
      setTotalProducts(result.total || 0);
      setPage(result.page || 1);
      setHasMore((result.page || 1) < (result.totalPages || 1));
    } catch (e: any) {
      if (requestId === loadRequestSequence.current) showToast(e.message || 'Failed to load products', 'error');
    } finally {
      if (requestId === loadRequestSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [debouncedSearch, showToast]);

  useEffect(() => {
    fetchProducts();
    return () => { loadRequestSequence.current += 1; };
  }, [fetchProducts]);
  const loadMoreProducts = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = loadRequestSequence.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const result = unwrapPage(await api.getProducts(debouncedSearch, '', nextPage, 50), nextPage, 50);
      if (requestId !== loadRequestSequence.current) return;
      setRows(previous => {
        const merged = new Map<string, PricingRow>(previous.map(row => [row._id, row] as [string, PricingRow]));
        result.data.map(toPricingRow).forEach((row: PricingRow) => { if (!merged.get(row._id)?.dirty) merged.set(row._id, row); });
        return Array.from(merged.values());
      });
      setPage(nextPage);
      setHasMore(nextPage < (result.totalPages || nextPage));
      setTotalProducts(result.total || totalProducts);
    } catch (e: any) {
      if (requestId === loadRequestSequence.current) showToast(e.message || 'Failed to load more products', 'error');
    } finally {
      if (requestId === loadRequestSequence.current) setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, page, debouncedSearch, totalProducts, showToast]);

  const handleLoadMoreProducts = useInfiniteScrollTrigger(loadMoreProducts, loading || loadingMore, hasMore);

  const onRefresh = () => { api.clearCache(); setRefreshing(true); fetchProducts(); };

  const updateRow = (id: string, fields: Partial<PricingRow>) => {
    setRows(prev => prev.map(r => r._id === id ? { ...r, ...fields, dirty: true } : r));
  };

  const saveRow = async (row: PricingRow) => {
    if (!canEdit) return;
    const priceVal = parseFloat(row.editPrice);
    const discVal = parseFloat(row.editDiscount);
    if (isNaN(priceVal) || priceVal < 0) {
      showToast('Please enter a valid price (≥ 0).', 'error');
      return;
    }
    if (isNaN(discVal) || discVal < 0 || discVal > 100) {
      showToast('Discount must be between 0 and 100.', 'error');
      return;
    }

    setRows(prev => prev.map(r => r._id === row._id ? { ...r, saving: true } : r));
    try {
      const updated = await (api as any).updateProductPricing(row._id, {
        price: priceVal,
        discount: discVal,
        discountLabel: row.editLabel,
        websitePromoActive: row.editPromo,
      });
      setRows(prev => prev.map(r => r._id === row._id ? {
        ...r,
        price: updated.price,
        discount: updated.discount ?? 0,
        discountLabel: updated.discountLabel ?? '',
        websitePromoActive: updated.websitePromoActive ?? false,
        editPrice: String(updated.price),
        editDiscount: String(updated.discount ?? 0),
        editLabel: updated.discountLabel ?? '',
        editPromo: updated.websitePromoActive ?? false,
        dirty: false,
        saving: false,
      } : r));
    } catch (e: any) {
      showToast(e.message || 'Could not update pricing.', 'error');
      setRows(prev => prev.map(r => r._id === row._id ? { ...r, saving: false } : r));
      return false;
    }
    return true;
  };

  const saveAll = async () => {
    const dirtyRows = rows.filter(r => r.dirty);
    if (!dirtyRows.length) {
      showToast('No unsaved changes detected.', 'info');
      return;
    }
    setSaveAllLoading(true);
    let savedCount = 0;
    try {
      for (const row of dirtyRows) {
        if (await saveRow(row)) savedCount += 1;
      }
    } finally {
      setSaveAllLoading(false);
    }
    if (savedCount === dirtyRows.length) {
      showToast(`${savedCount} product(s) updated successfully.`, 'success');
    } else {
      showToast(`${savedCount} of ${dirtyRows.length} product(s) updated. Review the remaining unsaved rows.`, 'error');
    }
  };

  const filteredRows = rows.filter(r =>
    r.name.toLowerCase().includes(search.toLowerCase()) ||
    r.sku.toLowerCase().includes(search.toLowerCase()) ||
    r.category.toLowerCase().includes(search.toLowerCase()) ||
    r.size.toLowerCase().includes(search.toLowerCase())
  );

  const dirtyCount = rows.filter(r => r.dirty).length;
  const activePromoCount = rows.filter(r => r.websitePromoActive).length;

  const columns: Column<PricingRow>[] = [
    {
      key: 'product',
      title: 'Product',
      flex: 2.5,
      render: (row) => (
        <View>
          <Text style={styles.productName} numberOfLines={1}>{row.name}</Text>
          <View style={styles.rowGapTightMarginTopXxs}>
            <StatusPill  label={<>{row.category}</>} textStyle={[styles.catBadgeText, { color: colors.primary }]} />
            {row.size ? (
              <StatusPill  label={<>{row.size}</>} textStyle={[styles.catBadgeText, { color: colors.info }]} />
            ) : null}
          </View>
        </View>
      )
    },
    {
      key: 'price',
      title: 'Price (₹)',
      flex: 1.2,
      align: 'center',
      render: (row) => (
        <TextInput
          style={[styles.numInput, !canEdit && styles.inputDisabled, { width: '100%', maxWidth: 100 }]}
          value={row.editPrice}
          onChangeText={v => updateRow(row._id, { editPrice: v })}
          keyboardType="decimal-pad"
          editable={canEdit}
          selectTextOnFocus
        />
      )
    },
    {
      key: 'discount',
      title: 'Disc %',
      flex: 1,
      align: 'center',
      render: (row) => (
        <TextInput
          style={[styles.numInput, !canEdit && styles.inputDisabled, row.editDiscount !== '0' && parseFloat(row.editDiscount) > 0 && styles.discountActive, { width: '100%', maxWidth: 80 }]}
          value={row.editDiscount}
          onChangeText={v => updateRow(row._id, { editDiscount: v })}
          keyboardType="decimal-pad"
          editable={canEdit}
          selectTextOnFocus
        />
      )
    },
    {
      key: 'promoLabel',
      title: 'Promo Label',
      flex: 1.8,
      hideOnMobile: true,
      priority: 'secondary',
      render: (row) => (
        <TextInput
          style={[styles.labelInput, !canEdit && styles.inputDisabled, { width: '100%' }]}
          value={row.editLabel}
          onChangeText={v => updateRow(row._id, { editLabel: v })}
          placeholder="e.g. Festive Sale"
          placeholderTextColor={colors.text.muted}
          editable={canEdit}
        />
      )
    },
    {
      key: 'promoActive',
      title: 'Live',
      flex: 0.9,
      align: 'center',
      hideOnMobile: true,
      render: (row) => (
        <Switch
          value={row.editPromo}
          onValueChange={v => { if (canEdit) updateRow(row._id, { editPromo: v }); }}
          trackColor={{ false: colors.border, true: withAlpha(colors.success, 0.502) }}
          thumbColor={row.editPromo ? colors.success : colors.text.muted}
          disabled={!canEdit}
        />
      )
    },
    {
      key: 'save',
      title: 'Save',
      flex: 0.8,
      align: 'center',
      render: (row) => (
        row.saving ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <TouchableOpacity
            style={[styles.saveRowBtn, !row.dirty && styles.saveRowBtnDisabled]}
            onPress={() => saveRow(row)}
            disabled={!row.dirty || !canEdit}
            activeOpacity={0.8}
          >
            <Ionicons
              name={row.dirty ? 'checkmark-circle' : 'checkmark-circle-outline'}
              size={22}
              color={row.dirty && canEdit ? colors.success : colors.text.muted}
            />
          </TouchableOpacity>
        )
      )
    }
  ];

  return (
    <View style={styles.container}>
      {/* Stats Strip with Integrated Save All Button */}
      <View style={styles.statsStrip}>
        <View style={styles.statCard}>
          <Ionicons name="cube-outline" size={18} color={colors.primary} />
          <Text style={styles.statValue}>{rows.length}</Text>
          <Text style={styles.statLabel}>Total Products</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="pricetag-outline" size={18} color={colors.warning} />
          <Text style={styles.statValue}>{activePromoCount}</Text>
          <Text style={styles.statLabel}>Active Promos</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="pencil-outline" size={18} color={colors.success} />
          <Text style={styles.statValue}>{dirtyCount}</Text>
          <Text style={styles.statLabel}>Unsaved Changes</Text>
        </View>

        {canEdit && (
          <TouchableOpacity
            style={[styles.saveAllBtn, saveAllLoading && { opacity: 0.7 }]}
            onPress={saveAll}
            disabled={saveAllLoading}
            activeOpacity={0.8}
          >
            {saveAllLoading
              ? <ActivityIndicator size="small" color={colors.onPrimary} />
              : <Ionicons name="save-outline" size={16} color={colors.onPrimary} />}
            <Text style={styles.saveAllBtnText}>
              {saveAllLoading ? 'Saving...' : `Save All${dirtyCount > 0 ? ` (${dirtyCount})` : ''}`}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Search */}
      <View style={styles.stickyHeader}>
        <ListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          itemCount={filteredRows.length}
          totalCount={totalProducts}
          searchPlaceholder="Search by name, SKU or category..."
        />
      </View>

      <View style={styles.flexFillGutter}>
        <DataTable 
          data={filteredRows}
          columns={columns}
          keyExtractor={item => item._id}
          isLoading={loading}
          isRefreshing={refreshing}
          onRefresh={onRefresh}
          onLoadMore={handleLoadMoreProducts}
          hasMore={hasMore}
          isLoadingMore={loadingMore}
          rowStyle={(item) => item.dirty ? { backgroundColor: withAlpha(colors.warning, 0.051) } : {}}
          ListEmptyComponent={
            <EmptyState title={<>No products match your search.</>}  />
          }
        />
      </View>

      {!canEdit && (
        <View style={styles.readOnlyBanner}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.warning} />
          <Text style={styles.readOnlyText}>View-only mode. Only Admins and Managers can edit pricing.</Text>
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.primary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg.primary },
  loadingText: { ...Typography.body, marginTop: Spacing.md, color: colors.text.muted },

  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xxl,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg.secondary,
  },
  pageTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  pageSubtitle: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs },
  saveAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: colors.primary,
    paddingHorizontal: Spacing.lg,
    minHeight: 44,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    ...Shadows.header,
  },
  saveAllBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },

  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.xxl,
    marginTop: Spacing.lg,
    paddingVertical: Spacing.lg,
    gap: Spacing.lg,
    flexWrap: 'wrap',
  },
  statCard: {
    flex: 1,
    minWidth: 110,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: 'transparent',
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 0,
  },
  statValue: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  statLabel: { ...Typography.eyebrow, color: colors.text.muted, flex: 1 },

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.xxl,
    marginVertical: Spacing.lg,
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, color: colors.text.primary, paddingVertical: 0 },

  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.sm,
    backgroundColor: colors.bg.primary,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  thCell: { ...Typography.eyebrow, color: colors.text.muted },

  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    minHeight: 64,
    gap: Spacing.sm,
  },
  tableRowDirty: {
    backgroundColor: withAlpha(colors.warning, 0.051),
  },

  productName: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  skuText: { ...Typography.eyebrow, color: colors.text.muted },
  catBadge: {
    borderRadius: Radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  catBadgeText: { ...Typography.eyebrow },

  numInput: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, fontWeight: '600', color: colors.text.primary, textAlign: 'center' },
  discountActive: {
    borderColor: colors.warning,
    backgroundColor: withAlpha(colors.warning, 0.063),
    color: colors.warning,
  },
  labelInput: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, color: colors.text.primary },
  inputDisabled: {
    opacity: 0.5,
  },

  saveRowBtn: { padding: Spacing.xs },
  saveRowBtnDisabled: { opacity: 0.3 },

  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.huge,
    gap: Spacing.md,
  },
  emptyText: { ...Typography.body, color: colors.text.muted },

  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: withAlpha(colors.warning, 0.082),
    borderTopWidth: 1,
    borderTopColor: withAlpha(colors.warning, 0.251),
  },
  readOnlyText: { ...Typography.bodySm, color: colors.warning, fontWeight: '600' },
  rowGapTightMarginTopXxs: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  stickyHeader: { zIndex: 1100, position: 'relative', marginBottom: Spacing.xs, marginHorizontal: Spacing.xxl },
  flexFillGutter: { flex: 1, marginHorizontal: Spacing.xxl, marginBottom: Spacing.lg }
});
