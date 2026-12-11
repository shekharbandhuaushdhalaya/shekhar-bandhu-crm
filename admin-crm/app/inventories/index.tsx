import { formatNumber } from '../../utils/format';
import { PendingWritesBanner } from '../../components/PendingWritesBanner';
import { ListToolbar } from '../../components/ListToolbar';
import { DataTable } from '../../components/DataTable';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { WorkspaceTabs, WorkspaceError } from '../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { View, ScrollView, StyleSheet, Platform, Pressable, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { api, Warehouse, InventoryEntry, ConsolidatedInventory, Product, DeadStockItem } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { createStyles } from '../../features/inventories/inventoryStyles';
import { toTitleCase, compareSizes, getDisplayName, formatVendorDisplay } from '../../features/inventories/inventoryFormat';
import StockDisplay from '../../features/inventories/components/StockDisplay';
import InventoryRow from '../../features/inventories/components/InventoryRow';
import TransfersTab from '../../features/inventories/components/TransfersTab';
import WarehousesTab from '../../features/inventories/components/WarehousesTab';
import LedgerTab from '../../features/inventories/components/LedgerTab';
import InventoryModals from '../../features/inventories/components/InventoryModals';

// MAIN INVENTORIES SCREEN COMPONENT
export default function InventoriesScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { user } = useAuth();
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
  const [showStockActionsDropdown, setShowStockActionsDropdown] = useState(false);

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
  const [showTransfers, setShowTransfers] = useState(false);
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
      setProducts(prods);
      setVendors(vends);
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
  }, [selectedWarehouseId, debouncedSearch, showToast]);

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
  }, [loading, inventoryLoadingMore, inventoryHasMore, page, selectedWarehouseId, debouncedSearch, showToast]);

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
  }, [loading, transferLoadingMore, transferHasMore, transferPage, showToast]);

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
  }, [loading, deadStockLoadingMore, deadStockHasMore, deadStockPage, showToast]);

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
  const processedItems = useMemo(() => {
    // 1. Grouping Consolidated view
    if (selectedWarehouseId === 'all') {
      const map: Record<string, {
        productId: string;
        productType: string;
        size?: string;
        colour: string;
        shape: string;
        weight: string;
        hsnCode: string;
        totalBoxes: number;
        vendorName: string;
        warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
        vendorDetails: {
          vendorId: string;
          vendorName: string;
          packing: number;
          qtyBoxes: number;
          warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
          batchNo?: string;
          mfgDate?: string;
          expiryDate?: string;
          _id?: string;
          manufacturingUnitName?: string;
        }[];
      }> = {};

      consolidatedItems.forEach(item => {
        if (selectedVendorId !== 'all' && item.vendorId !== selectedVendorId) {
          return;
        }
        const key = item.productId;
        if (!map[key]) {
          map[key] = {
            productId: item.productId,
            productType: item.productType,
            size: item.size,
            colour: item.colour,
            shape: item.shape,
            weight: item.weight,
            hsnCode: item.hsnCode,
            totalBoxes: 0,
            vendorName: '',
            warehouses: [],
            vendorDetails: []
          };
        }
        const g = map[key];
        g.totalBoxes += item.totalBoxes;
        
        // Merge warehouses
        (item.warehouses || []).forEach(w => {
          const existingW = g.warehouses.find(x => x.warehouseId === w.warehouseId);
          if (existingW) {
            existingW.qtyBoxes += w.qtyBoxes;
          } else {
            g.warehouses.push({ ...w });
          }
        });

        // Add vendor details
        g.vendorDetails.push({
          vendorId: item.vendorId,
          vendorName: item.vendorName,
          packing: item.packing,
          qtyBoxes: item.totalBoxes,
          warehouses: item.warehouses,
          batchNo: item.batchNo || '',
          mfgDate: item.mfgDate || '',
          expiryDate: item.expiryDate || ''
        });
      });

      // Merge all products if showZero is true to include items that never had stock
      if (showZero) {
        products.forEach(p => {
          if (!map[p._id]) {
            map[p._id] = {
              productId: p._id,
              productType: p.productType || '',
              size: p.size || '',
              colour: p.colour || '',
              shape: p.shape || '',
              weight: p.weight || '',
              hsnCode: p.hsnCode || '',
              totalBoxes: 0,
              vendorName: '',
              warehouses: [],
              vendorDetails: []
            };
          }
        });
      }

      const consolidatedResult = Object.values(map);
      const filtered = showZero
        ? consolidatedResult.filter(item => (item as any).totalBoxes === 0)
        : consolidatedResult.filter(item => (item as any).totalBoxes > 0);
      return filtered.sort((a, b) => compareSizes(a.size, b.size));
    } 
    
    // 2. Grouping single godown entries
    else {
      const map: Record<string, {
        productId: string;
        productType: string;
        size?: string;
        colour: string;
        shape: string;
        weight: string;
        hsnCode: string;
        totalBoxes: number;
        vendorName: string;
        warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
        vendorDetails: {
          vendorId: string;
          vendorName: string;
          packing: number;
          qtyBoxes: number;
          warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
          _id: string;
          purchaseRate?: number;
          purchaseRateBasis?: 'unknown' | 'per_box' | 'per_piece';
          batchNo?: string;
          mfgDate?: string;
          expiryDate?: string;
          manufacturingUnitName?: string;
        }[];
      }> = {};

      warehouseEntries.forEach(entry => {
        if (selectedVendorId !== 'all' && entry.vendorId !== selectedVendorId) {
          return;
        }
        const key = entry.productId;
        if (!map[key]) {
          map[key] = {
            productId: entry.productId,
            productType: entry.productType,
            size: entry.size,
            colour: entry.colour,
            shape: entry.shape,
            weight: entry.weight,
            hsnCode: entry.hsnCode,
            totalBoxes: 0,
            vendorName: '',
            warehouses: [],
            vendorDetails: []
          };
        }
        const g = map[key];
        g.totalBoxes += entry.qtyBoxes;
        
        const existingW = g.warehouses.find(x => x.warehouseId === entry.warehouseId);
        if (existingW) {
          existingW.qtyBoxes += entry.qtyBoxes;
        } else {
          g.warehouses.push({ warehouseId: entry.warehouseId, warehouseName: entry.warehouseName, qtyBoxes: entry.qtyBoxes });
        }

        g.vendorDetails.push({
          vendorId: entry.vendorId || '',
          vendorName: entry.vendorName,
          packing: entry.packing,
          qtyBoxes: entry.qtyBoxes,
          warehouses: [{ warehouseId: entry.warehouseId, warehouseName: entry.warehouseName, qtyBoxes: entry.qtyBoxes }],
          _id: entry._id,
          purchaseRate: entry.purchaseRate || 0,
          purchaseRateBasis: entry.purchaseRateBasis || 'unknown',
          batchNo: entry.batchNo || '',
          mfgDate: entry.mfgDate || '',
          expiryDate: entry.expiryDate || '',
          manufacturingUnitName: entry.manufacturingUnitName || ''
        });
      });

      // Merge all products if showZero is true to include items that never had stock
      if (showZero) {
        products.forEach(p => {
          if (!map[p._id]) {
            map[p._id] = {
              productId: p._id,
              productType: p.productType || '',
              size: p.size || '',
              colour: p.colour || '',
              shape: p.shape || '',
              weight: p.weight || '',
              hsnCode: p.hsnCode || '',
              totalBoxes: 0,
              vendorName: '',
              warehouses: [],
              vendorDetails: []
            };
          }
        });
      }

      const result = Object.values(map);
      const filtered = showZero
        ? result.filter(item => (item as any).totalBoxes === 0)
        : result.filter(item => (item as any).totalBoxes > 0);
      return filtered.sort((a, b) => compareSizes(a.size, b.size));
    }
  }, [consolidatedItems, warehouseEntries, selectedWarehouseId, selectedVendorId, showZero, products]);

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
        <View style={{ zIndex: 1100, position: 'relative', marginTop: Spacing.compact, paddingHorizontal: Spacing.lg }}>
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
              containerStyle={{ paddingHorizontal: 0 }}
              searchPlaceholder="Search items..."
              itemCount={processedItems ? processedItems.length : 0}
              searchValue={search}
              onSearchChange={setSearch}
              renderFilters={() => (
                <View style={{ flexDirection: 'row', gap: Spacing.snug, flexWrap: 'wrap', alignItems: 'center' }}>
                  {/* View Toggles */}
                  <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                    <TouchableOpacity
                      style={{
                        paddingHorizontal: Spacing.compact,
                        height: 40,
                        borderRadius: Radius.md,
                        backgroundColor: (!showZero && !showDeadStock) ? colors.success + '15' : colors.bg.card,
                        borderWidth: 1,
                        borderColor: (!showZero && !showDeadStock) ? colors.success + '40' : colors.border,
                        justifyContent: 'center',
                        alignItems: 'center'
                      }}
                      onPress={() => {
                        setShowZero(false);
                        setShowDeadStock(false);
                      }}
                    >
                      <Text style={{ ...Typography.bodySm, fontWeight: (!showZero && !showDeadStock) ? '700' : '600', color: (!showZero && !showDeadStock) ? colors.success : colors.text.secondary }}>In-Stock</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={{
                        paddingHorizontal: Spacing.compact,
                        height: 40,
                        borderRadius: Radius.md,
                        backgroundColor: showZero ? colors.warning + '15' : colors.bg.card,
                        borderWidth: 1,
                        borderColor: showZero ? colors.warning + '40' : colors.border,
                        justifyContent: 'center',
                        alignItems: 'center'
                      }}
                      onPress={() => {
                        setShowZero(true);
                        setShowDeadStock(false);
                      }}
                    >
                      <Text style={{ ...Typography.bodySm, fontWeight: showZero ? '700' : '600', color: showZero ? colors.warning : colors.text.secondary }}>Zero Stock</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={{
                        paddingHorizontal: Spacing.compact,
                        height: 40,
                        borderRadius: Radius.md,
                        backgroundColor: showDeadStock ? colors.danger + '15' : colors.bg.card,
                        borderWidth: 1,
                        borderColor: showDeadStock ? colors.danger + '40' : colors.border,
                        justifyContent: 'center',
                        alignItems: 'center'
                      }}
                      onPress={() => {
                        setShowDeadStock(true);
                        setShowZero(false);
                      }}
                    >
                      <Text style={{ ...Typography.bodySm, fontWeight: showDeadStock ? '700' : '600', color: showDeadStock ? colors.danger : colors.text.secondary }}>Dead Stock</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Vendor Filter Button */}
                  <View style={{ position: 'relative', zIndex: showVendorFilterDropdown ? 1000 : 1 }}>
                    <TouchableOpacity
                      style={styles.filterDropdownButton}
                      onPress={() => {
                        setShowVendorFilterDropdown(!showVendorFilterDropdown);
                        setShowWarehouseFilterDropdown(false);
                      }}
                    >
                      <Ionicons name="business-outline" size={14} color={colors.success} />
                      <Text style={styles.filterDropdownButtonText}>
                        {currentVendorName}
                      </Text>
                      <Ionicons name={showVendorFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>

                    {showVendorFilterDropdown && (
                      <View style={[styles.vendorDropdownPanel, { top: 42, right: 0 }]}>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 250 }}>
                          <TouchableOpacity
                            style={[styles.filterDropdownItem, selectedVendorId === 'all' && styles.filterDropdownItemActive]}
                            onPress={() => {
                              setSelectedVendorId('all');
                              setShowVendorFilterDropdown(false);
                            }}
                          >
                            <Text style={[styles.filterDropdownItemText, selectedVendorId === 'all' && { fontWeight: '600', color: colors.primary }]}>
                              All Vendors
                            </Text>
                          </TouchableOpacity>

                          {vendors.map(v => (
                            <TouchableOpacity
                              key={v._id}
                              style={[styles.filterDropdownItem, selectedVendorId === v._id && styles.filterDropdownItemActive]}
                              onPress={() => {
                                setSelectedVendorId(v._id);
                                setShowVendorFilterDropdown(false);
                              }}
                            >
                              <Text style={[styles.filterDropdownItemText, selectedVendorId === v._id && { fontWeight: '600', color: colors.primary }]}>
                                {toTitleCase(v.displayName || v.name)}
                              </Text>
                              {v.company ? <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{v.company}</Text> : null}
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Warehouse Filter Button */}
                  <View style={{ position: 'relative', zIndex: showWarehouseFilterDropdown ? 1000 : 1 }}>
                    <TouchableOpacity
                      style={styles.filterDropdownButton}
                      onPress={() => {
                        setShowWarehouseFilterDropdown(!showWarehouseFilterDropdown);
                        setShowVendorFilterDropdown(false);
                      }}
                    >
                      <Ionicons name="location" size={14} color={colors.primary} />
                      <Text style={styles.filterDropdownButtonText}>
                        {currentWarehouseName}
                      </Text>
                      <Ionicons name={showWarehouseFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                    </TouchableOpacity>

                    {showWarehouseFilterDropdown && (
                      <View style={[styles.filterDropdownPanel, { top: 42, right: 0 }]}>
                        <ScrollView nestedScrollEnabled style={{ maxHeight: 250 }}>
                          <TouchableOpacity
                            style={[styles.filterDropdownItem, selectedWarehouseId === 'all' && styles.filterDropdownItemActive]}
                            onPress={() => {
                              setSelectedWarehouseId('all');
                              setShowWarehouseFilterDropdown(false);
                            }}
                          >
                            <Text style={[styles.filterDropdownItemText, selectedWarehouseId === 'all' && { fontWeight: '600', color: colors.primary }]}>
                              All Warehouses (Consolidated)
                            </Text>
                          </TouchableOpacity>

                          {warehouses.map(w => (
                            <View key={w._id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                              <TouchableOpacity
                                style={[styles.filterDropdownItem, { flex: 1, borderBottomWidth: 0 }, selectedWarehouseId === w._id && styles.filterDropdownItemActive]}
                                onPress={() => {
                                  setSelectedWarehouseId(w._id);
                                  setShowWarehouseFilterDropdown(false);
                                }}
                              >
                                <Text style={[styles.filterDropdownItemText, selectedWarehouseId === w._id && { fontWeight: '600', color: colors.primary }]}>
                                  {w.name}
                                </Text>
                                <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{w.city}, {w.state}</Text>
                              </TouchableOpacity>
                            </View>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>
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
              <View style={{ flex: 1 }} />
              {perm.can('inventory:edit') && (
                <WorkspaceButton label="Request Transfer" icon="add-circle" onPress={() => setAddTransferVisible(true)} style={{ alignSelf: 'center', marginVertical: Spacing.md, width: 200, marginTop: 0 }} />
              )}
            </View>
          )}
          
          {activeTab === 'warehouses' && (
            <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
              <View style={{ flex: 1 }} />
              {perm.can('inventory:edit') && (
                <WorkspaceButton label="Add Warehouse" icon="add-circle" onPress={() => {
                    setEditingWarehouse(null);
                    setAddWarehouseVisible(true);
                  }} style={{ alignSelf: 'center', marginVertical: Spacing.md, width: 200, marginTop: 0 }} />
              )}
            </View>
          )}

          {activeTab === 'ledger' && (
            <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>Click Ledger button on any stock item to view its history here.</Text>
              </View>
            </View>
          )}
        </View>

        {/* Inventory List / Table */}
        <View style={{ flex: 1, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg }}>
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
            <View style={{ flex: 1, marginTop: Spacing.md }}>
              {deadStockError ? <WorkspaceError message={deadStockError} onRetry={loadData} /> : null}
              <DataTable 
                data={deadStockItems} 
                keyExtractor={(item: any) => `${item.productId}:${item.warehouseId}`} 
                minWidth={900} 
                isRefreshing={refreshing}
                isLoading={loading}
                onRefresh={onRefresh}
                onLoadMore={handleLoadMoreDeadStock}
                hasMore={deadStockHasMore}
                isLoadingMore={deadStockLoadingMore}
                columns={[
                  {
                    key: 'product',
                    title: 'Product',
                    flex: 2.5,
                    render: (item: any) => (
                      <View>
                        <Text style={[styles.tableCell, { fontWeight: '600' }]}>{item.productName}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>SKU: {item.productSku} · Size: {item.size}</Text>
                      </View>
                    )
                  },
                  {
                    key: 'warehouse',
                    title: 'Warehouse',
                    flex: 1.8,
                    render: (item: any) => (
                      <Text style={styles.tableCell}>{item.warehouseName}</Text>
                    )
                  },
                  {
                    key: 'qty',
                    title: 'Qty (Boxes)',
                    flex: 1.2,
                    align: 'right',
                    render: (item: any) => (
                      <Text style={[styles.tableCell, { fontWeight: '600' }]}>{item.qtyBoxes}</Text>
                    )
                  },
                  {
                    key: 'stockValue',
                    title: 'Stock Value (₹)',
                    flex: 1.5,
                    align: 'right',
                    render: (item: any) => (
                      <Text style={[styles.tableCell, { color: colors.success, fontWeight: '600' }]}>₹{formatNumber(item.stockValue)}</Text>
                    )
                  },
                  {
                    key: 'inactiveDays',
                    title: 'Inactive Days',
                    flex: 1.2,
                    align: 'right',
                    render: (item: any) => (
                      <Text style={[styles.tableCell, { color: colors.danger, fontWeight: '600' }]}>{item.daysSinceMovement} Days</Text>
                    )
                  }
                ]}
              />

                  {!deadStockError && deadStockItems.length === 0 ? (
                    <View style={{ padding: Spacing.xl, alignItems: 'center' }}>
                      <Ionicons name="checkmark-circle-outline" size={36} color={colors.success} />
                      <Text style={{ ...Typography.bodySm, marginTop: Spacing.sm, color: colors.text.muted }}>All products have active stock movement!</Text>
                    </View>
                  ) : (
                    <View style={[styles.tableBodyRow, { backgroundColor: colors.danger + '0d', borderTopWidth: 2, borderTopColor: colors.danger }]}>
                      <View style={[styles.tableCellContainer, { flex: 2.5 }]}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.danger }}>Total dead stock</Text>
                      </View>
                      <View style={[styles.tableCellContainer, { flex: 1.8 }]} />
                      <View style={[styles.tableCellContainer, { flex: 1.2 }]}>
                        <Text style={[styles.tableCell, { textAlign: 'right', fontWeight: '600', color: colors.danger }]}>
                          {deadStockItems.reduce((s, a) => s + a.qtyBoxes, 0)}
                        </Text>
                      </View>
                      <View style={[styles.tableCellContainer, { flex: 1.5 }]}>
                        <Text style={[styles.tableCell, { textAlign: 'right', fontWeight: '600', color: colors.danger }]}>
                          ₹{formatNumber(deadStockItems.reduce((s, a) => s + a.stockValue, 0))}
                        </Text>
                      </View>
                      <View style={[styles.tableCellContainer, { flex: 1.2, borderRightWidth: 0 }]} />
                    </View>
                  )}
            </View>
          ) : activeTab === 'stock' && selectedWarehouseId === 'all' ? (
            // --- CONSOLIDATED VIEW TABLE ---
            <View style={{ flex: 1, marginTop: Spacing.md }}>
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
                  <View style={styles.tableHeaderRow}>
                    <View style={[styles.tableHeaderCellContainer, { width: 40 }]}><Text style={styles.tableHeaderCell}> </Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 2.5 }]}><Text style={styles.tableHeaderCell}>Item Name</Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 1.8 }]}><Text style={styles.tableHeaderCell}>Vendors</Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 2.2 }]}><Text style={styles.tableHeaderCell}>Godowns</Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 1.2, borderRightWidth: 0 }]}><Text style={styles.tableHeaderCell}>Total Stock</Text></View>
                  </View>
                )}
                renderMobileCard={(item: any) => (
                  <View style={{ gap: Spacing.sm }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, flex: 1 }} numberOfLines={1}>
                        {getDisplayName(item)}
                      </Text>
                      <StockDisplay qtyBoxes={item.totalBoxes} />
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                        {item.productType} • {formatVendorDisplay(item.vendorName)}
                      </Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                        {item.warehouses.length} Godown(s)
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs }}>
                       {perm.can('inventory:edit') && (
                         <TouchableOpacity onPress={() => { setAddStockInitialProductId(item.productId); setAddStockVisible(true); }} style={{ backgroundColor: colors.primary+'10', padding: Spacing.tight, borderRadius: Radius.sm }}>
                           <Text style={{ ...Typography.eyebrow, color: colors.primary, fontWeight: '600' }}>+ Add Stock</Text>
                         </TouchableOpacity>
                       )}
                       {perm.can('inventory:viewValue') && (
                         <TouchableOpacity onPress={() => { setSelectedLedgerProduct({ id: item.productId, name: getDisplayName(item) }); setLedgerVisible(true); }} style={{ backgroundColor: colors.bg.secondary, padding: Spacing.tight, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                           <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' }}>Ledger</Text>
                         </TouchableOpacity>
                       )}
                    </View>
                  </View>
                )}
                renderTableRow={(item: any) => (
                  <InventoryRow
                    key={item.productId}
                    item={item}
                    isExpanded={!!expandedProducts[item.productId]}
                    onToggleExpand={() => setExpandedProducts(prev => ({ ...prev, [item.productId]: !prev[item.productId] }))}
                    isConsolidated={true}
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
          ) : (
            // --- SINGLE GODOWN FILTERED TABLE ---
            <View style={{ flex: 1, marginTop: Spacing.md }}>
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
                  <View style={styles.tableHeaderRow}>
                    <View style={[styles.tableHeaderCellContainer, { width: 40 }]}><Text style={styles.tableHeaderCell}> </Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 2.5 }]}><Text style={styles.tableHeaderCell}>Item Name</Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 1.8 }]}><Text style={styles.tableHeaderCell}>Vendors</Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 2.2 }]}><Text style={styles.tableHeaderCell}>Godowns</Text></View>
                    <View style={[styles.tableHeaderCellContainer, { flex: 1.2, borderRightWidth: 0 }]}><Text style={styles.tableHeaderCell}>Total Stock</Text></View>
                  </View>
                )}
                renderMobileCard={(item: any) => (
                  <View style={{ gap: Spacing.sm }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, flex: 1 }} numberOfLines={1}>
                        {getDisplayName(item)}
                      </Text>
                      <StockDisplay qtyBoxes={item.totalBoxes} />
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                        {item.productType} • {formatVendorDisplay(item.vendorName)}
                      </Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                        {item.warehouses.length} Godown(s)
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs }}>
                       {perm.can('inventory:edit') && (
                         <TouchableOpacity onPress={() => { setAddStockInitialProductId(item.productId); setAddStockVisible(true); }} style={{ backgroundColor: colors.primary+'10', padding: Spacing.tight, borderRadius: Radius.sm }}>
                           <Text style={{ ...Typography.eyebrow, color: colors.primary, fontWeight: '600' }}>+ Add Stock</Text>
                         </TouchableOpacity>
                       )}
                       {perm.can('inventory:viewValue') && (
                         <TouchableOpacity onPress={() => { setSelectedLedgerProduct({ id: item.productId, name: getDisplayName(item) }); setLedgerVisible(true); }} style={{ backgroundColor: colors.bg.secondary, padding: Spacing.tight, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                           <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' }}>Ledger</Text>
                         </TouchableOpacity>
                       )}
                    </View>
                  </View>
                )}
                renderTableRow={(item: any) => (
                    <InventoryRow
                      key={item.productId}
                      item={item}
                      isExpanded={!!expandedProducts[item.productId]}
                      onToggleExpand={() => setExpandedProducts(prev => ({ ...prev, [item.productId]: !prev[item.productId] }))}
                      isConsolidated={false}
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
