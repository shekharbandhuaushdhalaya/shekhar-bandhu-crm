import { EmptyState } from '../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, Platform, Image, Pressable, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { Spacing, Radius, Semibold } from '../../constants/theme';
import { api, Product, getImageUrl } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useListState } from '../../utils/useListState';
import { DataTable, Column } from '../../components/DataTable';
import { useLocalSearchParams } from 'expo-router';
import { ListToolbar } from '../../components/ListToolbar';
import PricingScreen from '../pricing';
import { createStyles } from '../../features/products/productsStyles';
import ProductDetailModal from '../../features/products/modals/ProductDetailModal';
import AddEditProductModal from '../../features/products/modals/AddEditProductModal';
import { formatMoneyAuto } from '../../utils/format';
import { useDetailTableStyles } from '../../components/DetailTable';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { rowKey } from '../../utils/listKey';

const normalizeTitleCase = (str?: string) => {
  if (!str) return '';
  return str.trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
};

const normalizeWhitespace = (str?: string) => {
  if (!str) return '';
  return str.trim().replace(/\s+/g, ' ');
};

const toTitleCase = (str?: string | null): string => {
  if (!str) return '—';
  return str
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

export default function ProductsScreen() {
  const [topTab, setTopTab] = useListState<'products' | 'pricing'>('products_topTab', 'products');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useListState('products_search', '');
  const params = useLocalSearchParams<{ search?: string }>();
  
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
      setTopTab('products');
    }
  }, [params.search]);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedProd, setSelectedProd] = useState<Product | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [parentProductId, setParentProductId] = useState<string | null>(null);

  const [selectedTypeFilter, setSelectedTypeFilter] = useListState('products_typeFilter', '');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [availableTypes, setAvailableTypes] = useState(['Asava & Arishta', 'Syrups', 'Medicated Oils', 'Vati & Guggulu', 'Avaleha', 'Churn']);

  const { colors } = useTheme();
  const { user } = useAuth();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();
  const { showToast } = useToast();

  const [page, setPage] = useListState('products_page', 1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const loadRequestId = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    setLoadingMore(false);
    try {
      const res = await api.getProducts(search, '', 1, 50);
      if (requestId !== loadRequestId.current) return;
      const list = Array.isArray(res) ? res : (res?.data || []);
      const totalP = res && !Array.isArray(res) && res.totalPages ? res.totalPages : 1;
      setProducts(list);
      setPage(1);
      setHasMore(totalP > 1 || list.length === 50);
    } catch (e: any) {
      if (requestId === loadRequestId.current) {
        console.error('Failed to load products:', e);
        showToast(e?.message || 'Unable to load products. Please retry.', 'error');
      }
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [search, setPage, showToast]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    const requestId = loadRequestId.current;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await api.getProducts(search, '', nextPage, 50);
      const list = Array.isArray(res) ? res : (res?.data || []);
      if (requestId !== loadRequestId.current) return;
      const totalP = res && !Array.isArray(res) && res.totalPages ? res.totalPages : 1;
      setProducts(prev => {
        const existingIds = new Set(prev.map(p => String(p._id)));
        const nextItems = list.filter((p: any) => p && p._id && !existingIds.has(String(p._id)));
        return [...prev, ...nextItems];
      });
      setPage(nextPage);
      setHasMore(nextPage < totalP || list.length === 50);
    } catch (e: any) {
      if (requestId === loadRequestId.current) {
        console.error('Failed to load more products:', e);
        showToast(e?.message || 'Unable to load more products. Please retry.', 'error');
      }
    } finally {
      if (requestId === loadRequestId.current) setLoadingMore(false);
    }
  };

  useEffect(() => {
    const sub1 = DeviceEventEmitter.addListener('inventory_updated_event', () => load());
    const sub2 = DeviceEventEmitter.addListener('mfg_stage_updated_event', () => load());
    const sub3 = DeviceEventEmitter.addListener('mfg_batch_created_event', () => load());
    return () => {
      sub1.remove();
      sub2.remove();
      sub3.remove();
    };
  }, [load]);

  useEffect(() => {
    if (products.length > 0) {
      const foundTypes = products.map(p => p.productType).filter(Boolean) as string[];
      setAvailableTypes(prev => {
        const next = [...prev];
        foundTypes.forEach(t => {
          const norm = normalizeTitleCase(t);
          if (norm && !next.map(x => normalizeTitleCase(x)).includes(norm)) {
            next.push(norm);
          }
        });
        return Array.from(new Set(next.map(t => normalizeTitleCase(t))));
      });
    }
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

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      api.clearCache();
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const columns: Column<Product>[] = [
    {
      key: 'image',
      title: 'Image',
      width: 60,
      align: 'center',
      render: (item) => (
        item.image ? (
          <Image source={{ uri: getImageUrl(item.image) }} style={styles.width36Height36BorderRadiusPill} />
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
          <Text style={[detail.cellText, { ...Semibold, flex: 1 }]} numberOfLines={1}>{item.name}</Text>
        </View>
      )
    },
    {
      key: 'size',
      title: 'Size Variants',
      flex: 2,
      hideOnMobile: true,
      priority: 'secondary',
      render: (item) => {
        const children = products.filter(p => p.parentId === item._id);
        const allVariants = [item, ...children];
        return (
          <View style={styles.rowFlexWrapWrapGapTightCenter}>
            {allVariants.map((v, idx) => (
              <View key={rowKey(v, idx)} style={styles.smallChip}>
                <Text style={styles.eyebrowColorPrimary}>
                  {v.size || 'N/A'}{v.price !== undefined ? ` (${formatMoneyAuto(v.price)})` : ''}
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
      render: (item) => <Text style={[detail.cellText, { color: colors.primary, ...Semibold }]} numberOfLines={1}>{toTitleCase(item.productType)}</Text>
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
    <View style={styles.screen}>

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
          <View style={styles.innerContainer}>
            <View style={styles.aboveOverlay}>
              {showFilterDropdown && (
                <Pressable
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      zIndex: 900,
                      ...(Platform.OS === 'web' ? { position: 'fixed' as any } : {})
                    }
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
                  label: 'New Product',
                  icon: 'add',
                  onPress: () => { setSelectedProd(null); setIsEditing(false); setAddVisible(true); }
                } : undefined}
                renderFilters={() => (
                  <TouchableOpacity
                    style={[styles.filterDropdownButton, { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: Spacing.xs }]}
                    onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                  >
                    <Text style={styles.filterDropdownButtonText}>
                      {selectedTypeFilter || 'All Types'}
                    </Text>
                    <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                  </TouchableOpacity>
                )}
              />

              {showFilterDropdown && (
                <View style={styles.filterDropdownPanel}>
                  <ScrollView nestedScrollEnabled style={styles.maxHeight200}>
                    <TouchableOpacity
                      style={styles.filterDropdownItem}
                      onPress={() => {
                        setSelectedTypeFilter('');
                        setShowFilterDropdown(false);
                      }}
                    >
                      <Text style={styles.filterDropdownItemText}>All Types</Text>
                    </TouchableOpacity>
                    {availableTypes.map(t => (
                      <TouchableOpacity
                        key={t}
                        style={styles.filterDropdownItem}
                        onPress={() => {
                          setSelectedTypeFilter(t);
                          setShowFilterDropdown(false);
                        }}
                      >
                        <Text style={styles.filterDropdownItemText}>{t}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}
            </View>

            <View style={styles.flexFillGutter}>
              <DataTable
                data={filteredProducts.filter(p => !p.parentId)}
                columns={columns}
                keyExtractor={item => item._id}
                isLoading={loading}
                isRefreshing={refreshing}
                onRefresh={onRefresh}
                onLoadMore={hasMore ? handleLoadMore : undefined}
                hasMore={hasMore}
                isLoadingMore={loadingMore}
                ListEmptyComponent={
                  <EmptyState
                     icon="pricetag-outline"
                     title={search ? 'No products match your search' : 'No products found'}
                     message={search ? 'Try another product name or clear the search.' : 'Products available to your role will appear here.'}
                     actionLabel={search ? 'Clear Search' : perm.can('product:create') ? 'Add Product' : undefined}
                     onAction={search ? () => setSearch('') : perm.can('product:create') ? () => { setSelectedProd(null); setIsEditing(false); setAddVisible(true); } : undefined}
                   />
                }
              />
            </View>
          </View>

          <ProductDetailModal
            product={selectedProd}
            visible={detailVisible}
            onClose={() => { setDetailVisible(false); load(); }}
            onDeleted={load}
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
            onAddSizeVariant={(id) => {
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
            onSaved={load}
            product={isEditing ? selectedProd : null}
            products={products}
          />
        </>
      )}
    </View>
  );
}