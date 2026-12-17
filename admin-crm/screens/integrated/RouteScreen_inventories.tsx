import { DataTable } from '../../components/DataTable';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { WorkspaceTabs, WorkspaceTabBar, WorkspaceError, EmptyState } from '../../components/WorkspacePrimitives';
import { useEffect, useState, useCallback, useMemo } from 'react';
import { View, DeviceEventEmitter } from 'react-native';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { api, Warehouse, InventoryEntry, ConsolidatedInventory, DeadStockItem, StockTransfer } from '../../utils/api';
import type { GroupedInventoryItem, GroupedVendorDetail, StockEntryRef } from '../../features/inventories/groupInventoryItems';
import { messageOf } from '../../utils/errorMessage';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useRetainedList } from '../../utils/useRetainedList';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { createStyles } from '../../features/inventories/inventoryStyles';
import { formatVendorDisplay, getDisplayName as formatInventoryName } from '../../features/inventories/inventoryFormat';
import { groupInventoryItems } from '../../features/inventories/groupInventoryItems';
import InventoryRow from '../../features/inventories/components/InventoryRow';
import { DeadStockTable } from '../../features/inventories/components/DeadStockTable';
import StockMobileCard from '../../features/inventories/components/StockMobileCard';
import TransfersTab from '../../features/inventories/components/TransfersTab';
import WarehousesTab from '../../features/inventories/components/WarehousesTab';
import LedgerTab from '../../features/inventories/components/LedgerTab';
import InventoryModals from '../../features/inventories/components/InventoryModals';
import { InventoryControlsBar } from '../../features/inventories/components/InventoryControlsBar';
import { InventorySummaryBar } from '../../features/inventories/components/InventorySummaryBar';
import { unwrapList } from '../../utils/api/core';
import { DetailHeaderCell, DetailRow } from '../../components/DetailTable';
import { Screen } from '../../components/Screen';

// MAIN INVENTORIES SCREEN COMPONENT
export default function InventoriesScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const perm = usePermission();
  const styles = useStyles(createStyles);

  const [selectedWarehouseId, setSelectedWarehouseId] = useState('all');
  const [search, setSearch] = useListState('inventory_search', '');
  
  const params = useLocalSearchParams<{ search?: string }>();

  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<'stock' | 'transfers' | 'warehouses' | 'ledger' | 'raw_material_ledger' | 'packing_material_ledger' | 'stock_movements'>('inventory_tab', 'stock');
  

  // Modals Visibility
  const [addWarehouseVisible, setAddWarehouseVisible] = useState(false);
  const [addStockVisible, setAddStockVisible] = useState(false);
  const [addStockInitialProductId, setAddStockInitialProductId] = useState('');
  const [adjustStockVisible, setAdjustStockVisible] = useState(false);
  const [costBasisVisible, setCostBasisVisible] = useState(false);
  const [ledgerVisible, setLedgerVisible] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<Warehouse | null>(null);

  // Selected for modals
  const [selectedEntry, setSelectedEntry] = useState<StockEntryRef | null>(null);
  const [selectedCostEntry, setSelectedCostEntry] = useState<StockEntryRef | null>(null);
  const [selectedLedgerProduct, setSelectedLedgerProduct] = useState<{ id: string; name: string; packing?: number; vendorId?: string } | null>(null);

  // Selector Dropdowns visibility
  const [showWarehouseFilterDropdown, setShowWarehouseFilterDropdown] = useState(false);

  const openAdjustStock = (row: GroupedVendorDetail) => {
    if (!row._id) return;
    setSelectedEntry({ ...row, _id: row._id });
    setAdjustStockVisible(true);
  };

  const openCostBasis = (row: GroupedVendorDetail) => {
    if (!row._id) return;
    setSelectedCostEntry({ ...row, _id: row._id });
    setCostBasisVisible(true);
  };

  const openLedger = (product: { id: string; name: string; packing?: number; vendorId?: string }) => {
    setSelectedLedgerProduct(product);
    setLedgerVisible(true);
  };

  // Visual Mode and Filters
  const [selectedVendorId, setSelectedVendorId] = useState('all');
  const [showVendorFilterDropdown, setShowVendorFilterDropdown] = useState(false);
  const [expandedProducts, setExpandedProducts] = useState<Record<string, boolean>>({});
  const [showZero, setShowZero] = useState(false);
  const [showDeadStock, setShowDeadStock] = useState(false);
  const [addTransferVisible, setAddTransferVisible] = useState(false);

  const pickers = useRetainedQuery(
    'inventories:pickers',
    useCallback(async () => {
      const [ws, prods, vends] = await Promise.all([api.getWarehouses(), api.getProducts(), api.getVendors()]);
      return { warehouses: ws, products: unwrapList(prods), vendors: unwrapList(vends) };
    }, []),
    'Unable to load inventory. Please retry.',
  );
  const stockList = useRetainedList<ConsolidatedInventory | InventoryEntry>(
    `inventories:stock:${selectedWarehouseId}:${debouncedSearch}`,
    async (page) => {
      if (selectedWarehouseId === 'all') {
        const cons = await api.getConsolidatedInventory(debouncedSearch, page, 50) as { items: ConsolidatedInventory[]; page: number; totalPages: number };
        return { data: cons.items || [], page: cons.page || page, totalPages: cons.totalPages || 1 };
      }
      const result = await api.getInventoryEntries(selectedWarehouseId, debouncedSearch, false, page, 50) as { items: InventoryEntry[]; page: number; totalPages: number };
      return { data: result.items || [], page: result.page || page, totalPages: result.totalPages || 1 };
    },
    'Unable to load inventory. Please retry.',
    row => (selectedWarehouseId === 'all'
      ? [row.productId, row.vendorId, row.packing, row.batchNo || ''].join(':')
      : row._id),
  );
  const transfersList = useRetainedList<StockTransfer>(
    'inventories:transfers',
    async (page) => {
      const result = await api.getStockTransfers(page, 50) as { items: StockTransfer[]; page: number; totalPages: number };
      return { data: result.items || [], page: result.page || page, totalPages: result.totalPages || 1 };
    },
    'Unable to load stock transfers.',
  );
  const deadStockList = useRetainedList<DeadStockItem>(
    'inventories:dead-stock',
    async (page) => {
      const result = await api.getDeadStock(page, 50) as { items: DeadStockItem[]; page: number; totalPages: number };
      return { data: result.items || [], page: result.page || page, totalPages: result.totalPages || 1 };
    },
    'Unable to load dead-stock report.',
    item => `${item.productId}:${item.warehouseId}`,
  );

  const warehouses = pickers.data?.warehouses ?? [];
  const products = useMemo(() => pickers.data?.products ?? [], [pickers.data]);
  const vendors = pickers.data?.vendors ?? [];
  const getDisplayName = (item: Parameters<typeof formatInventoryName>[0]) => formatInventoryName(item, products);
  const consolidatedItems = useMemo(
    () => (selectedWarehouseId === 'all' ? stockList.rows as ConsolidatedInventory[] : []),
    [selectedWarehouseId, stockList.rows],
  );
  const warehouseEntries = useMemo(
    () => (selectedWarehouseId === 'all' ? [] : stockList.rows as InventoryEntry[]),
    [selectedWarehouseId, stockList.rows],
  );
  const transfers = transfersList.rows;
  const deadStockItems = deadStockList.rows;
  const loading = pickers.loading || stockList.loading;
  const refreshing = stockList.loading && stockList.rows.length > 0;
  const loadError = pickers.error || stockList.error;
  const transferError = transfersList.error;
  const deadStockError = deadStockList.error;
  const inventoryLoadingMore = stockList.loadingMore;
  const inventoryHasMore = stockList.hasMore;
  const transferLoadingMore = transfersList.loadingMore;
  const transferHasMore = transfersList.hasMore;
  const deadStockLoadingMore = deadStockList.loadingMore;
  const deadStockHasMore = deadStockList.hasMore;
  const handleLoadMoreInventory = stockList.loadMoreOnScroll;
  const handleLoadMoreTransfers = transfersList.loadMoreOnScroll;
  const handleLoadMoreDeadStock = deadStockList.loadMoreOnScroll;

  const { reload: reloadPickers } = pickers;
  const { reload: reloadStock } = stockList;
  const { reload: reloadTransfers } = transfersList;
  const { reload: reloadDeadStock } = deadStockList;
  const loadData = useCallback(
    () => Promise.all([reloadPickers(), reloadStock(), reloadTransfers(), reloadDeadStock()]),
    [reloadPickers, reloadStock, reloadTransfers, reloadDeadStock],
  );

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

  // A deep link seeds the search box once; typing afterwards is not overwritten.
  const [appliedSearchParam, setAppliedSearchParam] = useState(params.search);
  if (params.search && params.search !== appliedSearchParam) {
    setAppliedSearchParam(params.search);
    if (params.search && params.search !== search) setSearch(params.search);
  }

  const onRefresh = useCallback(async () => {
    api.clearCache();
    await loadData();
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
        } catch (err: unknown) {
          showToast(messageOf(err, 'Failed to ship transfer'), 'error');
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
        } catch (err: unknown) {
          showToast(messageOf(err, 'Failed to receive transfer'), 'error');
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
        } catch (err: unknown) {
          showToast(messageOf(err, 'Failed to cancel transfer'), 'error');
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
    <Screen>
        {/* Inventory section navigation stays above the page metrics and content. */}
        <WorkspaceTabBar>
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
        </WorkspaceTabBar>

        <InventorySummaryBar
          totalWarehouses={totalWarehouses}
          totalStockPieces={totalStockPieces}
          uniqueItemsCount={uniqueItemsCount}
        />

        <InventoryControlsBar
          activeTab={activeTab}
          canEdit={perm.can('inventory:edit')}
          onAddStock={() => { setAddStockInitialProductId(''); setAddStockVisible(true); }}
          onAddTransfer={() => setAddTransferVisible(true)}
          onAddWarehouse={() => { setEditingWarehouse(null); setAddWarehouseVisible(true); }}
          stock={{
            search,
            onSearchChange: setSearch,
            itemCount: processedItems.length,
            stockMode: showDeadStock ? 'dead' : showZero ? 'zero' : 'in-stock',
            onSelectStockMode: mode => {
              setShowZero(mode === 'zero');
              setShowDeadStock(mode === 'dead');
            },
            vendors,
            selectedVendorId,
            onSelectVendor: id => { setSelectedVendorId(id); setShowVendorFilterDropdown(false); },
            currentVendorName,
            warehouses,
            selectedWarehouseId,
            onSelectWarehouse: id => { setSelectedWarehouseId(id); setShowWarehouseFilterDropdown(false); },
            currentWarehouseName,
            vendorDropdownOpen: showVendorFilterDropdown,
            warehouseDropdownOpen: showWarehouseFilterDropdown,
            onToggleVendorDropdown: () => {
              setShowVendorFilterDropdown(!showVendorFilterDropdown);
              setShowWarehouseFilterDropdown(false);
            },
            onToggleWarehouseDropdown: () => {
              setShowWarehouseFilterDropdown(!showWarehouseFilterDropdown);
              setShowVendorFilterDropdown(false);
            },
          }}
        />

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
                keyExtractor={(item: GroupedInventoryItem) => [item.productId, item.vendorDetails[0]?.vendorId, item.vendorDetails[0]?.packing, item.vendorDetails[0]?.batchNo || ''].join(':')} 
                minWidth={900} 
                isRefreshing={refreshing}
                isLoading={loading}
                onRefresh={onRefresh}
                onLoadMore={handleLoadMoreInventory}
                hasMore={inventoryHasMore}
                isLoadingMore={inventoryLoadingMore}
                ListEmptyComponent={<EmptyState title="No stock found" message="No inventory matches the current search and filters." />}
                renderTableHeader={() => (
                  <DetailRow header>
                    <DetailHeaderCell style={styles.cellIcon} title=" " />
                    <DetailHeaderCell style={styles.cellProduct} title="Item name" />
                    <DetailHeaderCell style={styles.cellVendors} title="Vendors" />
                    <DetailHeaderCell style={styles.cellWarehouses} title="Godowns" />
                    <DetailHeaderCell style={styles.cellTotal} title="Total stock" last />
                  </DetailRow>
                )}
                renderMobileCard={(item: GroupedInventoryItem) => (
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
                renderTableRow={(item: GroupedInventoryItem) => (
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
                    onAdjustStock={openAdjustStock}
                    onEditCost={openCostBasis}
                    onShowLedger={openLedger}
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
    </Screen>
  );
}
