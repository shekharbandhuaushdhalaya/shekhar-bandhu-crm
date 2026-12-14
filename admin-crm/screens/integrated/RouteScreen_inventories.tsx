import { formatNumber } from '../../utils/format';
import { PendingWritesBanner } from '../../components/PendingWritesBanner';
import { ListToolbar } from '../../components/ListToolbar';
import { DataTable } from '../../components/DataTable';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { WorkspaceTabs, WorkspaceError, FilterChip } from '../../components/WorkspacePrimitives';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { View, StyleSheet, Platform, Pressable, DeviceEventEmitter } from 'react-native';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { api, Warehouse, InventoryEntry, ConsolidatedInventory, Product, DeadStockItem } from '../../utils/api';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { createStyles } from '../../features/inventories/inventoryStyles';
import { toTitleCase, formatVendorDisplay } from '../../features/inventories/inventoryFormat';
import { groupInventoryItems } from '../../features/inventories/groupInventoryItems';
import InventoryRow from '../../features/inventories/components/InventoryRow';
import { FilterDropdown } from '../../components/FilterDropdown';
import { DeadStockTable } from '../../features/inventories/components/DeadStockTable';
import StockMobileCard from '../../features/inventories/components/StockMobileCard';
import TransfersTab from '../../features/inventories/components/TransfersTab';
import WarehousesTab from '../../features/inventories/components/WarehousesTab';
import LedgerTab from '../../features/inventories/components/LedgerTab';
import InventoryModals from '../../features/inventories/components/InventoryModals';
import { unwrapList } from '../../utils/api/core';
import { DetailHeaderCell, DetailRow } from '../../components/DetailTable';

// MAIN INVENTORIES SCREEN COMPONENT
export default function InventoriesScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const perm = usePermission();
  const styles = useStyles(createStyles);

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const getDisplayName = (item: any) => {
    const p = products.find(prod => prod._id === item.productId);
    if (p && p.name) {
      const sizeStr = (p.size && !p.name.toLowerCase().includes(p.size.toLowerCase())) ? ` (${p.size})` : '';
      return `${p.name}${sizeStr}`;
    }
    const name = item.name || item.itemName;
    if (name) {
      const sizeStr = (item.size && !name.toLowerCase().includes(item.size.toLowerCase())) ? ` (${item.size})` : '';
      return `${name}${sizeStr}`;
    }
    const parts = [
      item.size,
      item.shape,
      item.colour,
      item.weight
    ];
    const combined = parts.filter(Boolean).join(' ');
    return combined || item.productType || 'Unnamed Product';
  };
  const [vendors, setVendors] = useState<any[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('all');
  const [consolidatedItems, setConsolidatedItems] = useState<ConsolidatedInventory[]>([]);
  const [warehouseEntries, setWarehouseEntries] = useState<InventoryEntry[]>([]);
  const [search, setSearch] = useListState('inventory_search', '');
  
  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<'stock' | 'transfers' | 'warehouses' | 'ledger' | 'raw_material_ledger' | 'packing_material_ledger' | 'stock_movements'>('inventory_tab', 'stock');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [deadStockError, setDeadStockError] = useState('');
  const [transferError, setTransferError] = useState('');
  
  const [page, setPage] = useListState('inventory_page', 1);
  const [inventoryHasMore, setInventoryHasMore] = useState(false);
  const [inventoryLoadingMore, setInventoryLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Modals Visibility
  const [addWarehouseVisible, setAddWarehouseVisible] = useState(false);
  const [addStockVisible, setAddStockVisible] = useState(false);
  const [addStockInitialProductId, setAddStockInitialProductId] = useState('');
  const [adjustStockVisible, setAdjustStockVisible] = useState(false);
  const [costBasisVisible, setCostBasisVisible] = useState(false);
  const [ledgerVisible, setLedgerVisible] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(null);

  // Selected for modals
  const [selectedEntry, setSelectedEntry] = useState<InventoryEntry | null>(null);
  const [selectedCostEntry, setSelectedCostEntry] = useState<InventoryEntry | null>(null);
  const [selectedLedgerProduct, setSelectedLedgerProduct] = useState<{ id: string; name: string; packing?: number; vendorId?: string } | null>(null);

  // Selector Dropdowns visibility
  const [showWarehouseFilterDropdown, setShowWarehouseFilterDropdown] = useState(false);

  // Visual Mode and Filters
  const [selectedVendorId, setSelectedVendorId] = useState('all');
  const [showVendorFilterDropdown, setShowVendorFilterDropdown] = useState(false);
  const [expandedProducts, setExpandedProducts] = useState<Record<string, boolean>>({});
  const [showZero, setShowZero] = useState(false);
  const [showDeadStock, setShowDeadStock] = useState(false);
  const [deadStockItems, setDeadStockItems] = useState<DeadStockItem[]>([]);
  const [deadStockPage, setDeadStockPage] = useState(1);
  const [deadStockHasMore, setDeadStockHasMore] = useState(false);
  const [deadStockLoadingMore, setDeadStockLoadingMore] = useState(false);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [transferPage, setTransferPage] = useState(1);
  const [transferHasMore, setTransferHasMore] = useState(false);
  const [transferLoadingMore, setTransferLoadingMore] = useState(false);
  const [addTransferVisible, setAddTransferVisible] = useState(false);

  const loadRequestRef = useRef(0);
  const loadData = useCallback(async () => {
    setPage(1);
    setInventoryHasMore(true);
    setInventoryLoadingMore(false);
    setTransferPage(1);
    setTransferHasMore(true);
    setTransferLoadingMore(false);
    setDeadStockPage(1);
    setDeadStockHasMore(true);
    setDeadStockLoadingMore(false);
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError('');
    setDeadStockError('');
    setTransferError('');
    try {
      // 1. Fetch Warehouses, Products, Vendors, Dead Stock, and Transfers
      const [ws, prods, vends, dead, trs] = await Promise.all([
        api.getWarehouses(),
        api.getProducts(),
        api.getVendors(),
        api.getDeadStock(1, 50).catch((err: any) => {
          if (requestId === loadRequestRef.current) setDeadStockError(err?.message || 'Unable to load dead-stock report.');
          return null;
        }),
        api.getStockTransfers(1, 50).catch((err: any) => {
          if (requestId === loadRequestRef.current) setTransferError(err?.message || 'Unable to load stock transfers.');
          return null;
        })
      ]);
      if (requestId !== loadRequestRef.current) return;
      setWarehouses(ws);
      setProducts(unwrapList(prods));
      setVendors(unwrapList(vends));
      if (dead) {
        setDeadStockItems(dead.items || []);
        setDeadStockPage(dead.page || 1);
        setDeadStockHasMore((dead.page || 1) < (dead.totalPages || 1));
      }
      if (trs) {
        setTransfers(trs.items || []);
        setTransferPage(trs.page || 1);
        setTransferHasMore((trs.page || 1) < (trs.totalPages || 1));
      }

      // 2. Fetch inventory based on selected godown and current search.
      if (selectedWarehouseId === 'all') {
        const cons = await api.getConsolidatedInventory(debouncedSearch, 1, 50) as { items: ConsolidatedInventory[]; page: number; totalPages: number };
        if (requestId === loadRequestRef.current) {
          setConsolidatedItems(cons.items || []);
          setPage(1);
          setInventoryHasMore((cons.page || 1) < (cons.totalPages || 1));
        }
      } else {
        const result = await api.getInventoryEntries(selectedWarehouseId, debouncedSearch, false, 1, 50) as { items: InventoryEntry[]; page: number; totalPages: number };
        if (requestId === loadRequestRef.current) {
          setWarehouseEntries(result.items || []);
          setPage(1);
          setInventoryHasMore((result.page || 1) < (result.totalPages || 1));
        }
      }
    } catch (err: any) {
      if (requestId === loadRequestRef.current) {
        console.error('Error fetching inventories details:', err);
        setLoadError(err?.message || 'Unable to load inventory. Please retry.');
      }
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [selectedWarehouseId, debouncedSearch, showToast, setPage]);

  const loadMoreInventory = useCallback(async () => {
    if (loading || inventoryLoadingMore || !inventoryHasMore) return;
    const requestId = loadRequestRef.current;
    const nextPage = page + 1;
    setInventoryLoadingMore(true);
    try {
      if (selectedWarehouseId === 'all') {
        const result = await api.getConsolidatedInventory(debouncedSearch, nextPage, 50) as { items: ConsolidatedInventory[]; totalPages: number };
        if (requestId !== loadRequestRef.current) return;
        setLoadError('');
        setConsolidatedItems(previous => {
          const keyOf = (item: ConsolidatedInventory) => [item.productId, item.vendorId, item.packing, item.batchNo || ''].join(':');
          const ids = new Set(previous.map(keyOf));
          return [...previous, ...(result.items || []).filter(item => !ids.has(keyOf(item)))];
        });
        setInventoryHasMore(nextPage < (result.totalPages || nextPage));
      } else {
        const result = await api.getInventoryEntries(selectedWarehouseId, debouncedSearch, false, nextPage, 50) as { items: InventoryEntry[]; totalPages: number };
        if (requestId !== loadRequestRef.current) return;
        setLoadError('');
        setWarehouseEntries(previous => {
          const ids = new Set(previous.map(item => item._id));
          return [...previous, ...(result.items || []).filter(item => !ids.has(item._id))];
        });
        setInventoryHasMore(nextPage < (result.totalPages || nextPage));
      }
      setPage(nextPage);
    } catch (err: any) {
      if (requestId === loadRequestRef.current) setLoadError(err?.message || 'Unable to load more inventory records.');
    } finally {
      if (requestId === loadRequestRef.current) setInventoryLoadingMore(false);
    }
  }, [loading, inventoryLoadingMore, inventoryHasMore, page, selectedWarehouseId, debouncedSearch, showToast, setPage]);

  const handleLoadMoreInventory = useInfiniteScrollTrigger(loadMoreInventory, loading || inventoryLoadingMore, inventoryHasMore);
  const loadMoreTransfers = useCallback(async () => {
    if (loading || transferLoadingMore || !transferHasMore) return;
    const requestId = loadRequestRef.current;
    const nextPage = transferPage + 1;
    setTransferLoadingMore(true);
    try {
      const result = await api.getStockTransfers(nextPage, 50);
      if (requestId !== loadRequestRef.current) return;
      setTransferError('');
      setTransfers(previous => {
        const ids = new Set(previous.map(item => item._id));
        return [...previous, ...(result.items || []).filter(item => !ids.has(item._id))];
      });
      setTransferPage(nextPage);
      setTransferHasMore(nextPage < (result.totalPages || nextPage));
    } catch (err: any) {
      if (requestId === loadRequestRef.current) setTransferError(err?.message || 'Unable to load more stock transfers.');
    } finally {
      if (requestId === loadRequestRef.current) setTransferLoadingMore(false);
    }
  }, [loading, transferLoadingMore, transferHasMore, transferPage]);

  const handleLoadMoreTransfers = useInfiniteScrollTrigger(loadMoreTransfers, loading || transferLoadingMore, transferHasMore);
  const loadMoreDeadStock = useCallback(async () => {
    if (loading || deadStockLoadingMore || !deadStockHasMore) return;
    const requestId = loadRequestRef.current;
    const nextPage = deadStockPage + 1;
    setDeadStockLoadingMore(true);
    try {
      const result = await api.getDeadStock(nextPage, 50);
      if (requestId !== loadRequestRef.current) return;
      setDeadStockError('');
      setDeadStockItems(previous => {
        const ids = new Set(previous.map(item => `${item.productId}:${item.warehouseId}`));
        return [...previous, ...(result.items || []).filter(item => !ids.has(`${item.productId}:${item.warehouseId}`))];
      });
      setDeadStockPage(nextPage);
      setDeadStockHasMore(nextPage < (result.totalPages || nextPage));
    } catch (err: any) {
      if (requestId === loadRequestRef.current) setDeadStockError(err?.message || 'Unable to load more dead-stock records.');
    } finally {
      if (requestId === loadRequestRef.current) setDeadStockLoadingMore(false);
    }
  }, [loading, deadStockLoadingMore, deadStockHasMore, deadStockPage]);

  const handleLoadMoreDeadStock = useInfiniteScrollTrigger(loadMoreDeadStock, loading || deadStockLoadingMore, deadStockHasMore);
  useEffect(() => {
    loadData();
    return () => {
      loadRequestRef.current += 1;
    };
  }, [loadData]);
  useEffect(() => {
    const sub1 = DeviceEventEmitter.addListener('inventory_updated_event', () => loadData());
    const sub2 = DeviceEventEmitter.addListener('mfg_stage_updated_event', () => loadData());
    const sub3 = DeviceEventEmitter.addListener('mfg_batch_created_event', () => loadData());
    return () => {
      sub1.remove();
      sub2.remove();
      sub3.remove();
    };
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      api.clearCache();
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  const handleShipTransfer = (id: string) => {
    confirm({
      title: 'Ship Transfer?',
      description: 'Stock will be deducted from source warehouse.',
      confirmLabel: 'Ship Transfer',
      iconName: 'boat-outline',
      onConfirm: async () => {
        try {
          await api.shipStockTransfer(id);
          showToast('Transfer shipped successfully', 'success');
          loadData();
        } catch (err: any) {
          showToast(err.message || 'Failed to ship transfer', 'error');
        }
      }
    });
  };

  const handleReceiveTransfer = (id: string) => {
    confirm({
      title: 'Receive Transfer?',
      description: 'Stock will be added to target warehouse.',
      confirmLabel: 'Receive Transfer',
      iconName: 'download-outline',
      onConfirm: async () => {
        try {
          await api.receiveStockTransfer(id);
          showToast('Transfer received successfully', 'success');
          loadData();
        } catch (err: any) {
          showToast(err.message || 'Failed to receive transfer', 'error');
        }
      }
    });
  };

  const handleCancelTransfer = (id: string) => {
    confirm({
      title: 'Cancel Transfer?',
      description: 'Pending/Shipped stock will be reverted.',
      destructive: true,
      confirmLabel: 'Cancel Transfer',
      iconName: 'close-circle-outline',
      onConfirm: async () => {
        try {
          await api.cancelStockTransfer(id);
          showToast('Transfer cancelled successfully', 'success');
          loadData();
        } catch (err: any) {
          showToast(err.message || 'Failed to cancel transfer', 'error');
        }
      }
    });
  };

  // Grouping consolidatedItems or warehouseEntries by product specifications (unique by size, shape, colour, weight, productType)
  const processedItems = useMemo(
    () => groupInventoryItems({ consolidatedItems, warehouseEntries, selectedWarehouseId, selectedVendorId, showZero, products }),
    [consolidatedItems, warehouseEntries, selectedWarehouseId, selectedVendorId, showZero, products],
  );

  // Compute Metrics Summaries
  const totalWarehouses = warehouses.length;
  
  let totalStockPieces = 0;

  if (selectedWarehouseId === 'all') {
    consolidatedItems
      .filter(item => selectedVendorId === 'all' || item.vendorId === selectedVendorId)
      .forEach(item => {
        const packing = item.packing || 1;
        const totalPcs = Math.round(item.totalBoxes * packing);
        totalStockPieces += totalPcs;
      });
  } else {
    warehouseEntries
      .filter(item => selectedVendorId === 'all' || item.vendorId === selectedVendorId)
      .forEach(item => {
        const packing = item.packing || 1;
        const totalPcs = Math.round(item.qtyBoxes * packing);
        totalStockPieces += totalPcs;
      });
  }

  const uniqueItemsCount = processedItems.length;

  const currentWarehouseName = selectedWarehouseId === 'all'
    ? 'All Warehouses'
    : warehouses.find(w => w._id === selectedWarehouseId)?.name || 'Particular Godown';

  const currentVendorName = selectedVendorId === 'all'
    ? 'All Vendors'
    : vendors.find(v => v._id === selectedVendorId)?.displayName || vendors.find(v => v._id === selectedVendorId)?.name || 'Selected Vendor';

  return (
    <View style={styles.screen}>
      <View style={styles.innerContainer}>
        {/* Inventory section navigation stays above the page metrics and content. */}
        <View style={styles.sectionNavigation}>
          <WorkspaceTabs
            tabs={[
              { id: 'stock', label: 'Stock', icon: 'cube-outline' },
              { id: 'transfers', label: 'Transfers', icon: 'swap-horizontal-outline' },
              { id: 'warehouses', label: 'Warehouses', icon: 'business-outline' },
              { id: 'ledger', label: 'Ledger', icon: 'receipt-outline' },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />
        </View>

        {/* Compact inventory summary */}
        <View style={styles.summaryBar}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Total Warehouses</Text>
            <Text style={styles.summaryValue}>{totalWarehouses}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Active Stock</Text>
            <Text style={[styles.summaryValue, { color: totalStockPieces < 0 ? colors.danger : colors.success }]}>
              {formatNumber(totalStockPieces)} Pcs
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Unique Items</Text>
            <Text style={styles.summaryValue}>{uniqueItemsCount}</Text>
          </View>
        </View>

        {/* Controls Action & Filter Bar */}
        <View style={styles.controlsWrap}>
          {(showWarehouseFilterDropdown || showVendorFilterDropdown) && (
            <Pressable
              style={[
                StyleSheet.absoluteFill,
                { 
                  zIndex: 900,
                  ...(Platform.OS === 'web' ? { position: 'fixed' as any } : { position: 'absolute' as any })
                }
              ]}
              onPress={() => {
                setShowWarehouseFilterDropdown(false);
                setShowVendorFilterDropdown(false);
              }}
            />
          )}

          {activeTab === 'stock' && (
            <>
              <PendingWritesBanner />
            <ListToolbar
              containerStyle={styles.toolbarInset}
              searchPlaceholder="Search items..."
              itemCount={processedItems ? processedItems.length : 0}
              searchValue={search}
              onSearchChange={setSearch}
              renderFilters={() => (
                <View style={styles.filterRow}>
                  <View style={styles.chipGroup}>
                    <FilterChip
                      label="In-Stock"
                      selected={!showZero && !showDeadStock}
                      accessibilityLabel="Show in-stock items"
                      onPress={() => {
                        setShowZero(false);
                        setShowDeadStock(false);
                      }}
                    />
                    <FilterChip
                      label="Zero Stock"
                      selected={showZero}
                      accessibilityLabel="Show zero-stock items"
                      onPress={() => {
                        setShowZero(true);
                        setShowDeadStock(false);
                      }}
                    />
                    <FilterChip
                      label="Dead Stock"
                      selected={showDeadStock}
                      accessibilityLabel="Show dead-stock items"
                      onPress={() => {
                        setShowDeadStock(true);
                        setShowZero(false);
                      }}
                    />
                  </View>

                  <FilterDropdown
                    variant="bordered"
                    icon="business-outline"
                    iconColor={colors.success}
                    label={currentVendorName}
                    accessibilityLabel="Filter stock by vendor"
                    open={showVendorFilterDropdown}
                    onToggle={() => {
                      setShowVendorFilterDropdown(!showVendorFilterDropdown);
                      setShowWarehouseFilterDropdown(false);
                    }}
                    selectedId={selectedVendorId}
                    onSelect={id => { setSelectedVendorId(id); setShowVendorFilterDropdown(false); }}
                    options={[
                      { id: 'all', label: 'All Vendors' },
                      ...vendors.map(v => ({
                        id: v._id,
                        label: toTitleCase(v.displayName || v.name),
                        meta: v.company || undefined,
                      })),
                    ]}
                  />

                  <FilterDropdown
                    variant="bordered"
                    icon="location"
                    iconColor={colors.primary}
                    label={currentWarehouseName}
                    accessibilityLabel="Filter stock by godown"
                    open={showWarehouseFilterDropdown}
                    onToggle={() => {
                      setShowWarehouseFilterDropdown(!showWarehouseFilterDropdown);
                      setShowVendorFilterDropdown(false);
                    }}
                    selectedId={selectedWarehouseId}
                    onSelect={id => { setSelectedWarehouseId(id); setShowWarehouseFilterDropdown(false); }}
                    options={[
                      { id: 'all', label: 'All Warehouses (Consolidated)' },
                      ...warehouses.map(w => ({
                        id: w._id,
                        label: w.name,
                        meta: [w.city, w.state].filter(Boolean).join(', ') || undefined,
                      })),
                    ]}
                  />
                </View>
              )}
              {...(perm.can('inventory:edit') ? {
                primaryAction: {
                  label: 'Add Stock',
                  icon: 'add-circle' as any,
                  onPress: () => {
                    setAddStockInitialProductId('');
                    setAddStockVisible(true);
                  }
                }
              } : {})}
            />
            </>
          )}

          {activeTab === 'transfers' && (
            <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
              <View style={styles.flexSpacer} />
              {perm.can('inventory:edit') && (
                <WorkspaceButton label="Request Transfer" icon="add-circle" onPress={() => setAddTransferVisible(true)} style={styles.tabActionBtn} />
              )}
            </View>
          )}
          
          {activeTab === 'warehouses' && (
            <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
              <View style={styles.flexSpacer} />
              {perm.can('inventory:edit') && (
                <WorkspaceButton label="Add Warehouse" icon="add-circle" onPress={() => {
                    setEditingWarehouse(null);
                    setAddWarehouseVisible(true);
                  }} style={styles.tabActionBtn} />
              )}
            </View>
          )}

          {activeTab === 'ledger' && (
            <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
              <View style={styles.flexSpacer}>
                <Text style={styles.hintText}>Click Ledger button on any stock item to view its history here.</Text>
              </View>
            </View>
          )}
        </View>

        {/* Inventory List / Table */}
        <View style={styles.listContainer}>
          {activeTab === 'transfers' ? (
            <TransfersTab
              transfers={transfers}
              transferError={transferError}
              transferHasMore={transferHasMore}
              transferLoadingMore={transferLoadingMore}
              refreshing={refreshing}
              loading={loading}
              onRefresh={onRefresh}
              loadData={loadData}
              handleLoadMoreTransfers={handleLoadMoreTransfers}
              handleShipTransfer={handleShipTransfer}
              handleReceiveTransfer={handleReceiveTransfer}
              handleCancelTransfer={handleCancelTransfer}
              setAddTransferVisible={setAddTransferVisible}
              perm={perm}
            />
          ) : activeTab === 'stock' && showDeadStock ? (
            // --- DEAD STOCK REPORT VIEW ---
            <DeadStockTable
              items={deadStockItems}
              error={deadStockError}
              loading={loading}
              refreshing={refreshing}
              hasMore={deadStockHasMore}
              loadingMore={deadStockLoadingMore}
              onRefresh={onRefresh}
              onLoadMore={handleLoadMoreDeadStock}
              onRetry={loadData}
            />
          ) : (
            // --- STOCK TABLE: consolidated when every godown is selected ---
            <View style={styles.tableSection}>
              {loadError ? <WorkspaceError message={loadError} onRetry={loadData} /> : null}
              <DataTable 
                data={processedItems} 
                columns={[]} 
                keyExtractor={(item: any) => [item.productId, item.vendorId, item.packing, item.batchNo || ''].join(':')} 
                minWidth={900} 
                isRefreshing={refreshing}
                isLoading={loading}
                onRefresh={onRefresh}
                onLoadMore={handleLoadMoreInventory}
                hasMore={inventoryHasMore}
                isLoadingMore={inventoryLoadingMore}
                renderTableHeader={() => (
                  <DetailRow header>
                    <DetailHeaderCell style={styles.cellIcon} title=" " />
                    <DetailHeaderCell style={styles.cellProduct} title="Item Name" />
                    <DetailHeaderCell style={styles.cellVendors} title="Vendors" />
                    <DetailHeaderCell style={styles.cellWarehouses} title="Godowns" />
                    <DetailHeaderCell style={styles.cellTotal} title="Total Stock" last />
                  </DetailRow>
                )}
                renderMobileCard={(item: any) => (
                  <StockMobileCard
                    item={item}
                    styles={styles}
                    canEdit={perm.can('inventory:edit')}
                    canViewValue={perm.can('inventory:viewValue')}
                    onAddStock={(productId: string) => { setAddStockInitialProductId(productId); setAddStockVisible(true); }}
                    onShowLedger={(product: { id: string; name: string }) => { setSelectedLedgerProduct(product); setLedgerVisible(true); }}
                    getDisplayName={getDisplayName}
                    formatVendorDisplay={formatVendorDisplay}
                  />
                )}
                renderTableRow={(item: any) => (
                  <InventoryRow
                    key={item.productId}
                    item={item}
                    isExpanded={!!expandedProducts[item.productId]}
                    onToggleExpand={() => setExpandedProducts(prev => ({ ...prev, [item.productId]: !prev[item.productId] }))}
                    isConsolidated={selectedWarehouseId === 'all'}
                    products={products}
                    colors={colors}
                    styles={styles}
                    perm={perm}
                    onAddStock={(id: string) => { setAddStockInitialProductId(id); setAddStockVisible(true); }}
                    onAdjustStock={(vd: any) => { setSelectedEntry(vd); setAdjustStockVisible(true); }}
                    onEditCost={(vd: any) => { setSelectedCostEntry(vd); setCostBasisVisible(true); }}
                    onShowLedger={(prodInfo: any) => { setSelectedLedgerProduct(prodInfo); setLedgerVisible(true); }}
                    formatVendorDisplay={formatVendorDisplay}
                    getDisplayName={getDisplayName}
                    currentWarehouseName={currentWarehouseName}
                  />
                )}
              />
            </View>
          )}
          {activeTab === 'warehouses' && (
            <WarehousesTab
              warehouses={warehouses}
              refreshing={refreshing}
              loading={loading}
              onRefresh={onRefresh}
              setEditingWarehouse={setEditingWarehouse}
              setAddWarehouseVisible={setAddWarehouseVisible}
              perm={perm}
            />
          )}
          {activeTab === 'ledger' && <LedgerTab onGoToStock={() => setActiveTab('stock')} />}
</View>
      </View>

      <InventoryModals
        warehouses={warehouses}
        products={products}
        vendors={vendors}
        selectedWarehouseId={selectedWarehouseId}
        addWarehouseVisible={addWarehouseVisible}
        addStockVisible={addStockVisible}
        addStockInitialProductId={addStockInitialProductId}
        adjustStockVisible={adjustStockVisible}
        costBasisVisible={costBasisVisible}
        ledgerVisible={ledgerVisible}
        addTransferVisible={addTransferVisible}
        editingWarehouse={editingWarehouse}
        selectedEntry={selectedEntry}
        selectedCostEntry={selectedCostEntry}
        selectedLedgerProduct={selectedLedgerProduct}
        setAddWarehouseVisible={setAddWarehouseVisible}
        setEditingWarehouse={setEditingWarehouse}
        setAddStockVisible={setAddStockVisible}
        setAdjustStockVisible={setAdjustStockVisible}
        setCostBasisVisible={setCostBasisVisible}
        setLedgerVisible={setLedgerVisible}
        setAddTransferVisible={setAddTransferVisible}
        setSelectedEntry={setSelectedEntry}
        setSelectedCostEntry={setSelectedCostEntry}
        setSelectedLedgerProduct={setSelectedLedgerProduct}
        loadData={loadData}
      />
    </View>
  );
}
