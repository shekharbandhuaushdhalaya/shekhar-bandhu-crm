import { StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useMemo, useState } from 'react';
import { View, StyleSheet, Switch, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../utils/themeContext';
import { api, Product } from '../../utils/api';
import { LightColors, Spacing, Radius, Shadows, Typography, withAlpha, Semibold } from '../../constants/theme';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { useRetainedList } from '../../utils/useRetainedList';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { unwrapPage } from '../../utils/api/core';
import { messageOf } from '../../utils/errorMessage';
import { Screen } from '../../components/Screen';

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

const toPricingRow = (p: Product): PricingRow => ({
  _id: p._id, name: p.name, sku: p.sku, size: p.size || '', category: p.category || 'General',
  price: p.price ?? 0, discount: p.discount ?? 0, discountLabel: p.discountLabel ?? '', websitePromoActive: p.websitePromoActive ?? false,
  editPrice: String(p.price ?? 0), editDiscount: String(p.discount ?? 0), editLabel: p.discountLabel ?? '', editPromo: p.websitePromoActive ?? false,
  dirty: false, saving: false,
});
export default function PricingScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [saveAllLoading, setSaveAllLoading] = useState(false);

  const canEdit = perm.can('product:editPricing');

  const {
    rows: baseRows,
    extras,
    loading,
    loadingMore,
    hasMore,
    refreshing,
    refresh: onRefresh,
    loadMoreOnScroll: handleLoadMoreProducts,
    replaceRows,
  } = useRetainedList<PricingRow, { total: number }>(
    `pricing:${debouncedSearch}`,
    async page => {
      const res = unwrapPage(await api.getProducts(debouncedSearch, '', page, 50), page, 50);
      return { data: res.data.map(toPricingRow), page: res.page, totalPages: res.totalPages, extras: { total: res.total || 0 } };
    },
    'Failed to load products',
  );
  const totalProducts = extras.total ?? baseRows.length;

  // Unsaved edits live beside the fetched rows so a focus refetch cannot discard them.
  const [edits, setEdits] = useState<Record<string, PricingRow>>({});
  const rows = useMemo(() => baseRows.map(row => edits[row._id] ?? row), [baseRows, edits]);
  const setRows = (updater: (previous: PricingRow[]) => PricingRow[]) => {
    const next = updater(rows);
    setEdits(previous => {
      const merged = { ...previous };
      next.forEach(row => { if (row.dirty) merged[row._id] = row; else delete merged[row._id]; });
      return merged;
    });
    replaceRows(next);
  };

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
      const updated = await api.updateProductPricing(row._id, {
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
    } catch (e) {
      showToast(messageOf(e, 'Could not update pricing.'), 'error');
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
          <View style={styles.planPriceRow}>
            <StatusPill  label={<>{row.category}</>} textStyle={[styles.catBadgeText, { color: colors.primary }]} />
            {row.size ? (
              <StatusPill  label={<>{row.size}</>} textStyle={[styles.catBadgeText, { color: colors.info }]} />
            ) : null}
            {row.dirty ? <StatusPill label={<>Unsaved</>} tone="warning" /> : null}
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
      title: 'Promo label',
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
            accessibilityRole="button"
            accessibilityLabel="Save this row"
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
    <Screen>
      <View style={styles.container}>
      {/* Stats Strip with Integrated Save All Button */}
      <View style={styles.statsStrip}>
        <View style={styles.statCard}>
          <Ionicons name="cube-outline" size={18} color={colors.primary} />
          <Text style={styles.statValue}>{rows.length}</Text>
          <Text style={styles.statLabel}>Total products</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="pricetag-outline" size={18} color={colors.warning} />
          <Text style={styles.statValue}>{activePromoCount}</Text>
          <Text style={styles.statLabel}>Active promos</Text>
        </View>
        <View style={styles.statCard}>
          <Ionicons name="pencil-outline" size={18} color={colors.success} />
          <Text style={styles.statValue}>{dirtyCount}</Text>
          <Text style={styles.statLabel}>Unsaved changes</Text>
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
          ListEmptyComponent={
            <EmptyState title={<>No products match your search.</>} actionLabel="Clear search" onAction={() => setSearch('')} />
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
  </Screen>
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
  saveAllBtnText: { ...Typography.bodySm, color: colors.onPrimary, ...Semibold },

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
  statValue: { ...Typography.h3, ...Semibold, color: colors.text.primary },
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
  productName: { ...Typography.bodySm, ...Semibold, color: colors.text.primary },
  skuText: { ...Typography.eyebrow, color: colors.text.muted },
  catBadge: {
    borderRadius: Radius.sm,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  
  numInput: { ...Typography.bodySm, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, ...Semibold, color: colors.text.primary, textAlign: 'center' },
  discountActive: {
    borderColor: colors.warning,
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
    backgroundColor: colors.bg.card,
    borderTopWidth: 1,
    borderTopColor: withAlpha(colors.warning, 0.251),
  },
  readOnlyText: { ...Typography.bodySm, color: colors.warning, ...Semibold },
  planPriceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xs },
  stickyHeader: { zIndex: 1100, position: 'relative', marginBottom: Spacing.xs, marginHorizontal: Spacing.xxl },
  });
