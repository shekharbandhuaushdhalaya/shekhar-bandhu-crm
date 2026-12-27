import { EmptyState } from '../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, Image, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { webFixedOverlay } from '../../utils/webOverlay';
import { api, Product, getImageUrl } from '../../utils/api';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useListState } from '../../utils/useListState';
import { DataTable, Column } from '../../components/DataTable';
import { useLocalSearchParams } from 'expo-router';
import { ListToolbar } from '../../components/ListToolbar';
import { FilterDropdown } from '../../components/FilterDropdown';
import PricingScreen from '../pricing';
import { createStyles } from '../../features/products/productsStyles';
import ProductDetailModal from '../../features/products/modals/ProductDetailModal';
import AddEditProductModal from '../../features/products/modals/AddEditProductModal';
import {  } from '../../utils/format';
import { useDetailTableStyles } from '../../components/DetailTable';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { rowKey } from '../../utils/listKey';
import * as appEvents from '../../utils/appEvents';
import { useRetainedList } from '../../utils/useRetainedList';
import { Screen } from '../../components/Screen';

const normalizeTitleCase = (str?: string) => {
  if (!str) return '';
  return str.trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
};


const BASE_PRODUCT_TYPES = ['Asava & Arishta', 'Syrups', 'Medicated Oils', 'Vati & Guggulu', 'Avaleha', 'Churn'];

const toTitleCase = (str?: string | null): string => {
  if (!str) return '—';
  return str
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

export default function ProductsScreen() {
  const [topTab, setTopTab] = useListState<'products' | 'pricing'>('products_topTab', 'products');
  const [search, setSearch] = useListState('products_search', '');
  const params = useLocalSearchParams<{ search?: string }>();

  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
      setTopTab('products');
    }
  }, [params.search, search, setSearch, setTopTab]);
  const [selectedProd, setSelectedProd] = useState<Product | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [, setParentProductId] = useState<string | null>(null);

  const [selectedTypeFilter, setSelectedTypeFilter] = useListState('products_typeFilter', '');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);

  const { colors } = useTheme();
  const perm = usePermission();
  const canSeePricing = perm.can('product:viewPricing');
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();

  const {
    rows: products,
    loading,
    refreshing,
    hasMore,
    loadingMore,
    loadMore: handleLoadMore,
    reload,
    refresh,
  } = useRetainedList<Product>(
    `products:${search}`,
    async (page) => {
      const res = await api.getProducts(search, '', page, 50);
      const list = Array.isArray(res) ? res : (res?.data || []);
      const totalPages = res && !Array.isArray(res) && res.totalPages ? res.totalPages : 1;
      return { data: list, page, totalPages };
    },
    'Unable to load products. Please retry.',
  );

  useEffect(() => {
    const sub1 = appEvents.on('inventory_updated_event', () => { void reload(); });
    const sub2 = appEvents.on('mfg_stage_updated_event', () => { void reload(); });
    const sub3 = appEvents.on('mfg_batch_created_event', () => { void reload(); });
    return () => {
      sub1.remove();
      sub2.remove();
      sub3.remove();
    };
  }, [reload]);

  const availableTypes = useMemo(() => {
    const seen = new Map<string, string>();
    BASE_PRODUCT_TYPES.forEach(t => seen.set(normalizeTitleCase(t), normalizeTitleCase(t)));
    products.forEach(p => {
      const norm = normalizeTitleCase(p.productType);
      if (norm) seen.set(norm, norm);
    });
    return Array.from(seen.values());
  }, [products]);

  const filteredProducts = products.filter(item => {
    if (!selectedTypeFilter) return true;
    return normalizeTitleCase(item.productType) === normalizeTitleCase(selectedTypeFilter);
  }).sort((a, b) => {
    const nameA = (a.name || '').toLowerCase();
    const nameB = (b.name || '').toLowerCase();
    if (nameA < nameB) return -1;
    if (nameA > nameB) return 1;
    const sizeA = parseFloat(a.size || '0') || 0;
    const sizeB = parseFloat(b.size || '0') || 0;
    return sizeA - sizeB;
  });

  const columns: Column<Product>[] = [
    {
      key: 'image',
      title: 'Image',
      width: 60,
      align: 'center',
      render: (item) => (
        item.image ? (
          <Image source={{ uri: getImageUrl(item.image) }} style={styles.productThumb} />
        ) : (
          <View style={styles.iconCircle}>
            <Ionicons name="cube" size={18} color={colors.primary} />
          </View>
        )
      )
    },
    {
      key: 'name',
      title: 'Name',
      flex: 2.5,
      render: (item) => (
        <View style={styles.rowCenterFill}>
          {item.parentId ? (
            <Ionicons name="git-branch-outline" size={14} color={colors.text.muted} style={styles.marginRightTight} />
          ) : null}
          <Text style={[detail.cellText, { ...Typography.bodyStrong, flex: 1 }]} numberOfLines={1}>{item.name}</Text>
        </View>
      )
    },
    {
      key: 'size',
      title: 'Size variants',
      flex: 2,
      hideOnMobile: true,
      priority: 'secondary',
      render: (item) => {
        const children = products.filter(p => p.parentId === item._id);
        const allVariants = [item, ...children];
        return (
          <View style={styles.productTagRow}>
            {allVariants.map((v, idx) => (
              <View key={rowKey(v, idx)} style={styles.smallChip}>
                <Text style={styles.eyebrowColorPrimary}>
                  {v.size || 'N/A'}{canSeePricing && v.price !== undefined ? <> (<Money value={v.price} compact />)</> : null}
                </Text>
              </View>
            ))}
          </View>
        );
      }
    },
    {
      key: 'type',
      title: 'Type',
      flex: 1.5,
      hideOnMobile: true,
      render: (item) => <Text style={[detail.cellText, { color: colors.primary, ...Typography.bodyStrong }]} numberOfLines={1}>{toTitleCase(item.productType)}</Text>
    },
    {
      key: 'action',
      title: 'Action',
      width: 100,
      align: 'center',
      render: (item) => (
        <WorkspaceButton label="View" onPress={() => { setSelectedProd(item); setDetailVisible(true); }} variant="primary" />
      )
    }
  ];

  return (
    <Screen>
      {/* Top Sub-tab pills */}
      <View style={styles.listCard}>
        <TouchableOpacity
          style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, borderRadius: Radius.sm }, topTab === 'products' && { backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border }]}
          onPress={() => setTopTab('products')}
        >
          <Ionicons name="cube-outline" size={16} color={topTab === 'products' ? colors.primary : colors.text.secondary} />
          <Text style={[styles.tabLabel, topTab === 'products' && styles.tabLabelActive]}>
            Product Catalog
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, borderRadius: Radius.sm }, topTab === 'pricing' && { backgroundColor: colors.bg.primary, borderWidth: 1, borderColor: colors.border }]}
          onPress={() => setTopTab('pricing')}
        >
          <Ionicons name="pricetag-outline" size={16} color={topTab === 'pricing' ? colors.primary : colors.text.secondary} />
          <Text style={[styles.tabLabel, topTab === 'pricing' && styles.tabLabelActive]}>
            Pricing &amp; Discounts
          </Text>
        </TouchableOpacity>
      </View>

      {topTab === 'pricing' ? (
        <PricingScreen />
      ) : (
        <>
          <View style={styles.aboveOverlay}>
              {showFilterDropdown && (
                <Pressable
                  style={[
                    StyleSheet.absoluteFill,
                    webFixedOverlay(900)
                  ]}
                  onPress={() => setShowFilterDropdown(false)}
                />
              )}
              <ListToolbar
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search products..."
                itemCount={filteredProducts.filter(p => !p.parentId).length}
                totalCount={products.filter(p => !p.parentId).length}
                primaryAction={perm.can('product:create') ? {
                  label: 'New product',
                  icon: 'add',
                  onPress: () => { setSelectedProd(null); setIsEditing(false); setAddVisible(true); }
                } : undefined}
                renderFilters={() => (
                  <FilterDropdown
                    label={selectedTypeFilter || 'All types'}
                    accessibilityLabel="Filter products by type"
                    open={showFilterDropdown}
                    onToggle={() => setShowFilterDropdown(!showFilterDropdown)}
                    selectedId={selectedTypeFilter}
                    onSelect={id => {
                      setSelectedTypeFilter(id);
                      setShowFilterDropdown(false);
                    }}
                    width={220}
                    maxHeight={200}
                    options={[
                      { id: '', label: 'All types' },
                      ...availableTypes.map(t => ({ id: t, label: t })),
                    ]}
                  />
                )}
              />
            </View>

            <View style={styles.flexFillGutter}>
              <DataTable
                data={filteredProducts.filter(p => !p.parentId)}
                columns={columns}
                keyExtractor={item => item._id}
                isLoading={loading}
                isRefreshing={refreshing}
                onRefresh={() => { void refresh(); }}
                onLoadMore={hasMore ? handleLoadMore : undefined}
                hasMore={hasMore}
                isLoadingMore={loadingMore}
                ListEmptyComponent={
                  <EmptyState
                     icon="pricetag-outline"
                     title={search ? 'No products match your search' : 'No products found'}
                     message={search ? 'Try another product name or clear the search.' : 'Products available to your role will appear here.'}
                     actionLabel={search ? 'Clear search' : perm.can('product:create') ? 'Add product' : undefined}
                     onAction={search ? () => setSearch('') : perm.can('product:create') ? () => { setSelectedProd(null); setIsEditing(false); setAddVisible(true); } : undefined}
                   />
                }
              />
            </View>

          <ProductDetailModal
            product={selectedProd}
            visible={detailVisible}
            onClose={() => { setDetailVisible(false); void reload(); }}
            onDeleted={() => { void reload(); }}
            products={products}
            onEdit={() => {
              setDetailVisible(false);
              const target = selectedProd && selectedProd.parentId
                ? products.find(p => p._id === selectedProd.parentId) || selectedProd
                : selectedProd;
              setSelectedProd(target);
              setIsEditing(true);
              setAddVisible(true);
            }}
            onAddSizeVariant={()=> {
              setDetailVisible(false);
              const target = selectedProd && selectedProd.parentId
                ? products.find(p => p._id === selectedProd.parentId) || selectedProd
                : selectedProd;
              setSelectedProd(target);
              setIsEditing(true);
              setAddVisible(true);
            }}
          />

          <AddEditProductModal
            visible={addVisible}
            onClose={() => {
              setAddVisible(false);
              setSelectedProd(null);
              setIsEditing(false);
              setParentProductId(null);
            }}
            onSaved={() => { void reload(); }}
            product={isEditing ? selectedProd : null}
            products={products}
          />
        </>
      )}
    </Screen>
  );
}