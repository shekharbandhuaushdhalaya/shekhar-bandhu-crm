import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useCallback, useRef } from 'react';
import { View, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useRouter, useLocalSearchParams } from 'expo-router';

import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { useLatestRef } from '../../utils/useLatestRef';

import { api, Product, RawMaterial } from '../../utils/api';
import { refId } from '../../utils/api/refs';
import { messageOf } from '../../utils/errorMessage';
import { Spacing } from '../../constants/theme';

import { useBatchStageActions } from '../../features/manufacturing/hooks/useBatchStageActions';
import { useMaterialEditor } from '../../features/manufacturing/hooks/useMaterialEditor';
import { useProductionRunActions } from '../../features/manufacturing/hooks/useProductionRunActions';
import { useTraceAndReports } from '../../features/manufacturing/hooks/useTraceAndReports';
import { useManufacturingData } from '../../features/manufacturing/hooks/useManufacturingData';
import { useManufacturingDerived } from '../../features/manufacturing/hooks/useManufacturingDerived';
import { useManufacturingState } from '../../features/manufacturing/hooks/useManufacturingState';

// ── Extracted Modal Components ─────────────────────────────────────────────

import ManufacturingModals from '../../features/manufacturing/components/ManufacturingModals';

import { WorkspaceTabs, WorkspaceError } from '../../components/WorkspacePrimitives';
import { MANUFACTURING_TABS, parseManufacturingTab, type ManufacturingTab } from '../../constants/manufacturingTabs';

import { WorkspaceButton } from '../../components/WorkspaceButton';
import { useBatchTrace } from '../../features/manufacturing/useBatchTrace';
import ManufacturingTabContent from '../../features/manufacturing/components/ManufacturingTabContent';

import { isIntegerQty } from '../../features/manufacturing/manufacturingHelpers';
// Which datasets each tab needs. Module-level so the loader hooks can depend on
// it: rebuilt inline it changed identity every render and defeated every useCallback.
const TAB_DATA_REQUIREMENTS: Record<string, string[]> = {
  materials: ['materials', 'entries', 'mfgUnits', 'alerts', 'warehouses'],
  batches: ['batches', 'boms', 'products', 'mfgUnits', 'warehouses', 'vendors'],
  scheduler: ['batches', 'mfgUnits', 'analytics'],
  units: ['mfgUnits'],
  mrp: ['mrp'],
};

export default function ManufacturingScreen() {
  const router = useRouter();
  const { tab: tabParam, search: batchSearchParam } = useLocalSearchParams<{ tab?: string; search?: string }>();
  const activeTab: ManufacturingTab = parseManufacturingTab(tabParam);
  const setActiveTab = useCallback((id: ManufacturingTab) => router.setParams({ tab: id }), [router]);

  const state = useManufacturingState({ activeTab, batchSearchParam });
  const { colors, styles, winWidth, showToast, loading, datasetErrors, materials, setMaterials, entries, boms,
    batches, setBatches, products, vendors, warehouses, setExpiryAlerts, setMaterialModalVisible,
    setDeleteConfirmModalVisible, setMaterialToDelete, setPharmacopoeiaModalVisible, qcModalVisible,
    setTraceModalVisible, traceBatchNo, setTraceBatchNo, setTraceResult, setTraceLoading, mfgUnitFilter,
    materialSearch, prodProductId, prodPlannedQty, setProdPlannedQty, prodPlannedYields, setProdPlannedYields,
    selectedBatchRun, setQcYieldQty, setQcYields, setQcEnableSplit, setExpandedBatchIds, loadedRef,
    prevTabRef, prevBatchSearchRef, inventoryDebounceRef,
  } = state;
  
  
  
  
  const isDesktop = winWidth > 768;
  

  
  
  
  
  
  
  
  

  // Core Data Lists
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  
  
  
  
  
  

  
  
  

  const handleOpenDeleteMaterial = (rm: RawMaterial) => {
    setMaterialToDelete(rm);
    setDeleteConfirmModalVisible(true);
  };

  const handleConfirmDeleteMaterial = async (rm: RawMaterial) => {
    await api.deleteRawMaterial(rm._id);
    setMaterials(prev => prev.filter(m => m._id !== rm._id));
  };
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  // Search & Filter States — Raw Materials tab
  
  

  // Form States — Raw Material
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  
  
  
  
  

  // Form States — BOM Recipe
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  // Form States — Production Launch
  
  
  
  
  
  
  
  
  
  
  
  
  

  // When product changes, populate size variants for multi-size batch planning.
  // `products` arrives asynchronously, so this waits for it and remembers which
  // product it built for - a later refresh of the list must not wipe typed rows.
  const prodPlannedQtyRef = useLatestRef(prodPlannedQty);
  const yieldsBuiltForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!prodProductId) {
      yieldsBuiltForRef.current = null;
      setProdPlannedYields([]);
      return;
    }
    if (yieldsBuiltForRef.current === prodProductId) return;
    const parent = products.find(p => p._id === prodProductId);
    const children = products.filter(p => p.parentId === prodProductId);
    // Include the parent product itself as the first size option,
    // since the parent also represents a producible size (e.g., "200 ml").
    // Deduplicate by _id to avoid any accidental duplicates in the list
    const allSizeMap = new Map<string, Product>();
    if (parent) allSizeMap.set(parent._id, parent);
    children.forEach(c => { if (!allSizeMap.has(c._id)) allSizeMap.set(c._id, c); });
    const allSizes = [...allSizeMap.values()];
    if (allSizes.length === 0) return;
    yieldsBuiltForRef.current = prodProductId;
    setProdPlannedYields(allSizes.map((s, i) => ({
      productId: s._id,
      plannedQty: i === 0 ? (prodPlannedQtyRef.current || '100') : '',
      size: s.size || '',
      enabled: i === 0
    })));
  }, [prodProductId, products, prodPlannedQtyRef, setProdPlannedYields]);

  // Compute total planned qty from yields if multi-size, else use single input
  const computedTotalQty = prodPlannedYields.some(y => y.enabled)
    ? prodPlannedYields.filter(y => y.enabled).reduce((sum, y) => sum + (Number(y.plannedQty) || 0), 0)
    : (Number(prodPlannedQty) || 0);

  // Sync single planned qty input with total from yields
  useEffect(() => {
    if (prodPlannedYields.some(y => y.enabled)) {
      const total = prodPlannedYields.filter(y => y.enabled).reduce((sum, y) => sum + (Number(y.plannedQty) || 0), 0);
      if (total > 0) setProdPlannedQty(String(total));
    }
  }, [prodPlannedYields, setProdPlannedQty]);

  // Form States — Manufacturing Unit Definition
  
  
  
  
  
  
  
  
  
  

  // Form States — QC Signoff
  
  
  
  
  
  
  
  
  
  
  
  

  // When QC modal opens with a selected batch, pre-populate split yields from plannedYields or actual yields
  useEffect(() => {
    if (selectedBatchRun && qcModalVisible) {
      const planned = selectedBatchRun.plannedYields;
      const actualYieldQty = selectedBatchRun.actualYieldQty || 0;
      const existingYields = selectedBatchRun.yields || [];
      
      if (planned && planned.length > 0) {
        const mapped = planned.map((y) => {
          const pId = refId(y.productId);
          const matchingExist = existingYields.find((ey) => refId(ey.productId) === pId);
          
          let val = '';
          if (matchingExist && matchingExist.actualYieldQty !== undefined && matchingExist.actualYieldQty > 0) {
            val = String(matchingExist.actualYieldQty);
          } else if (planned.length === 1 && actualYieldQty > 0) {
            val = String(actualYieldQty);
          } else {
            val = String(y.plannedQty || '');
          }
          
          return {
            productId: pId,
            actualYieldQty: val,
            packing: '1'
          };
        });
        setQcYields(mapped);
        setQcEnableSplit(true);
        // Auto-calculate total yield from sum of split quantities
        const sum = mapped.reduce((acc, y) => acc + (Number(y.actualYieldQty) || 0), 0);
        setQcYieldQty(String(sum || actualYieldQty || ''));
      } else {
        const val = actualYieldQty > 0 ? String(actualYieldQty) : '';
        const mainPId = refId(selectedBatchRun.productId);
        setQcYields([{ productId: mainPId, actualYieldQty: val, packing: '1' }]);
        setQcEnableSplit(false);
        setQcYieldQty(val);
      }
    }
  }, [selectedBatchRun, qcModalVisible, setQcYields, setQcEnableSplit, setQcYieldQty]);

  
  const toggleBatchExpanded = (id: string) => setExpandedBatchIds(prev => ({ ...prev, [id]: !prev[id] }));

  // Track which datasets have been loaded (to avoid redundant fetches)
  

  const data = useManufacturingData({
    ...state,
    batchSearchParam,
    tabDataRequirements: TAB_DATA_REQUIREMENTS
  });
  const { fetchDataset, fetchTabData, loadMoreBatches, handleLoadMoreMaterials, handleLoadMoreBatches, triggerLoadMoreMaterials, fetchTabDataBackground } = data;

  // Mount-only: the first tab load must not repeat when the loader's own
  // dependencies (material search, unit filter) change.
  const fetchTabDataRef = useLatestRef(fetchTabData);
  const initialTabRef = useRef(activeTab);
  useEffect(() => {
    fetchTabDataRef.current(initialTabRef.current);
  }, [fetchTabDataRef]);

  // On tab change: fetch data for the new tab if missing
  
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      fetchTabData(activeTab);
      prevTabRef.current = activeTab;
    }
  }, [activeTab, fetchTabData, prevTabRef]);

  // Global search can deep-link directly to a batch number. Reload only the
  // batch dataset when that URL parameter changes, preserving other tab data.
  
  useEffect(() => {
    if (prevBatchSearchRef.current !== batchSearchParam && activeTab === 'batches') {
      loadedRef.current.delete('batches');
      fetchDataset('batches');
    }
    prevBatchSearchRef.current = batchSearchParam;
  }, [batchSearchParam, activeTab, fetchDataset, loadedRef, prevBatchSearchRef]);

  // On mfgUnitFilter change: re-fetch materials + entries
  useEffect(() => {
    loadedRef.current.delete('materials');
    loadedRef.current.delete('entries');
    fetchDataset('materials');
    fetchDataset('entries');
  }, [mfgUnitFilter, fetchDataset, loadedRef]);

  const debouncedMaterialSearch = useDebouncedValue(materialSearch, 300);
  useEffect(() => {
    if (activeTab === 'materials') {
      loadedRef.current.delete('materials');
      fetchDataset('materials');
    }
  }, [debouncedMaterialSearch, fetchDataset, activeTab, loadedRef]);

  // Socket handlers — selective state updates
  

  useEffect(() => {
    const sub1 = DeviceEventEmitter.addListener('mfg_stage_updated_event', (data) => {
      if (data?._id) setBatches(prev => prev.map(b => b._id === data._id ? data : b));
    });
    const sub2 = DeviceEventEmitter.addListener('mfg_batch_created_event', (data) => {
      if (data?._id) setBatches(prev => [data, ...prev]);
    });
    const sub3 = DeviceEventEmitter.addListener('mfg_batch_completed_event', (data) => {
      if (data?._id) setBatches(prev => prev.map(b => b._id === data._id ? data : b));
    });
    const sub4 = DeviceEventEmitter.addListener('mfg_batch_cancelled_event', (data) => {
      if (data?._id) setBatches(prev => prev.map(b => b._id === data._id ? data : b));
    });
    const sub5 = DeviceEventEmitter.addListener('qc_hold_alert_event', () => {
      api.getRawMaterialExpiryAlerts().then(setExpiryAlerts).catch((err: unknown) => {
        showToast(messageOf(err, 'Unable to refresh raw-material expiry alerts.'), 'error');
      });
    });
    const sub6 = DeviceEventEmitter.addListener('inventory_updated_event', () => {
      if (inventoryDebounceRef.current) clearTimeout(inventoryDebounceRef.current);
      inventoryDebounceRef.current = setTimeout(() => {
        loadedRef.current.delete('materials');
        loadedRef.current.delete('entries');
        Promise.all([
          fetchDataset('materials'),
          fetchDataset('entries'),
        ]);
      }, 800);
    });

    return () => {
      sub1.remove(); sub2.remove(); sub3.remove();
      sub4.remove(); sub5.remove(); sub6.remove();
      if (inventoryDebounceRef.current) clearTimeout(inventoryDebounceRef.current);
    };
  }, [mfgUnitFilter, showToast, fetchDataset, inventoryDebounceRef, loadedRef, setBatches, setExpiryAlerts]);

  const refreshCurrentTab = useCallback(() => {
    loadedRef.current.clear();
    api.clearCache();
    fetchTabData(activeTab);
  }, [activeTab, fetchTabData, loadedRef]);

  const handleRefresh = () => {
    refreshCurrentTab();
    fetchTabDataBackground(activeTab === 'materials' ? 'batches' : 'materials');
  };

  const loadData = refreshCurrentTab;

  // --- Handlers: Raw Material Definition ---
  const derived = useManufacturingDerived({
    ...state,
    ...data,
    computedTotalQty,
    loadData
  });
  const { previewIngredients, formulaConversionError, getStatusColor, parseSizeMl, filteredMaterials, handleCreateProductionPlansFromMRP } = derived;

  const stageActions = useBatchStageActions({
    ...state,
    ...data,
    ...derived,
    loadData
  });
  const { handleAdvanceStage, closeStageModal, handleVerifyMaterialDispensing, handleSkipStage, handleFailStage, handleSaveStageAction, handleStageIngredientChange, handleYieldQtyChange, addYieldRow, selectYieldProduct, removeYieldRow } = stageActions;
  const materialEditor = useMaterialEditor({
    ...state,
    ...data,
    ...derived,
    ...stageActions,
    loadData
  });
  const { handleSaveMaterial, handleEditMaterial, handleCloseMaterialModal, handleAddIngredientRow, handleRemoveIngredientRow, handleIngredientChange, handleStageChange, handleAddStageRow, handleRemoveStageRow } = materialEditor;
  const productionRun = useProductionRunActions({
    ...state,
    ...data,
    ...derived,
    ...stageActions,
    ...materialEditor,
    loadData
  });
  const { handleSaveBOM, handleStartProduction, handleSaveUnit, handleAddQcYieldRow, handleRemoveQcYieldRow, handleQcYieldChange, handleQcYieldQtyChange, handleCompleteProduction, handleCancelProduction } = productionRun;
  const traceReports = useTraceAndReports({
    ...state,
    ...data,
    ...derived,
    ...stageActions,
    ...materialEditor,
    ...productionRun,
    loadData
  });
  const { handleUploadBatchDoc, handleDeleteBatchDoc, handleTrace, handleOpenBMR, handleOpenBatchCockpit, handleOpenCoA, handlePrintBMR } = traceReports;
  const { traceMaterial, traceBatch } = useBatchTrace({
    setTraceBatchNo, setTraceModalVisible, setTraceLoading, setTraceResult, showToast,
  });

  if (loading) {
    return <View style={styles.screen} />;
  }

  return (
    <View style={styles.screen}>

      {((TAB_DATA_REQUIREMENTS[activeTab] || []).filter((key: string) => datasetErrors[key])).map((key: string) => <WorkspaceError key={key} message={datasetErrors[key]} onRetry={() => { loadedRef.current.delete(key); fetchDataset(key); }} />)}
      <WorkspaceTabs
        tabs={MANUFACTURING_TABS.map(tab => ({ id: tab.id, label: tab.label, icon: tab.icon }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Trace Lookup Bar */}
      <View style={[styles.card, { margin: Spacing.xxl, marginBottom: 0, padding: Spacing.md, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }]}>
        <Ionicons name="git-network-outline" size={16} color={colors.text.secondary} />
        <TextInput
          style={styles.traceInput}
          placeholder="Trace batch no. (raw or finished)..."
          placeholderTextColor={colors.text.muted}
          value={traceBatchNo}
          onChangeText={setTraceBatchNo}
          onSubmitEditing={handleTrace}
          returnKeyType="search"
        />
        <WorkspaceButton label="Trace" onPress={handleTrace} variant="secondary" icon="search-outline" disabled={!traceBatchNo.trim()} />

        <WorkspaceButton label="Define Material" icon="add-circle-outline" onPress={() => setMaterialModalVisible(true)} />

        <TouchableOpacity
          style={styles.libraryButton}
          onPress={() => setPharmacopoeiaModalVisible(true)}
        >
          <Ionicons name="book-outline" size={15} color={colors.success} style={styles.marginRightXs} />
          <Text style={styles.libraryButtonText}> Ayurvedic Library</Text>
        </TouchableOpacity>
      </View>

      <ManufacturingTabContent
        {...state}
        {...data}
        {...derived}
        {...stageActions}
        {...materialEditor}
        {...productionRun}
        {...traceReports}
        activeTab={activeTab}
        isDesktop={isDesktop}
        isIntegerQty={isIntegerQty}
        handleRefresh={handleRefresh}
        traceMaterial={traceMaterial}
        traceBatch={traceBatch}
        handleOpenDeleteMaterial={handleOpenDeleteMaterial}
        toggleBatchExpanded={toggleBatchExpanded}
      />

      <ManufacturingModals
        {...state}
        {...data}
        {...derived}
        {...stageActions}
        {...materialEditor}
        {...productionRun}
        {...traceReports}
        isIntegerQty={isIntegerQty}
        isDesktop={isDesktop}
        computedTotalQty={computedTotalQty}
        handleConfirmDeleteMaterial={handleConfirmDeleteMaterial}
      />

    </View>
  );
}

