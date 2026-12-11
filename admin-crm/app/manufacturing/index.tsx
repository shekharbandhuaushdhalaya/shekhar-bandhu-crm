import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useCallback } from 'react';
import { View, ScrollView, RefreshControl, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useRouter, useLocalSearchParams } from 'expo-router';

import { useDebouncedValue } from '../../utils/useDebouncedValue';

import { api } from '../../utils/api';
import { Spacing, Radius, Typography } from '../../constants/theme';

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

import RawMaterialsTab from '../../features/manufacturing/components/RawMaterialsTab';
import BatchProductionsTab from '../../features/manufacturing/components/BatchProductionsTab';
import ProductionSchedulerTab from '../../features/manufacturing/components/ProductionSchedulerTab';
import ManufacturingUnitsTab from '../../features/manufacturing/components/ManufacturingUnitsTab';
import MRPPlanTab from '../../features/manufacturing/components/MRPPlanTab';

import { WorkspaceButton } from '../../components/WorkspaceButton';

import { isIntegerQty } from '../../features/manufacturing/manufacturingHelpers';
export default function ManufacturingScreen() {
  const router = useRouter();
  const { tab: tabParam, search: batchSearchParam } = useLocalSearchParams<{ tab?: string; search?: string }>();
  const activeTab: ManufacturingTab = parseManufacturingTab(tabParam);
  const setActiveTab = useCallback((id: ManufacturingTab) => router.setParams({ tab: id }), [router]);

  const state = useManufacturingState({ activeTab, batchSearchParam });
  const { colors, styles, confirm, winWidth, showToast, mrpData, setMrpData, mrpLoading, setMrpLoading, mrpCreatingPlan, setMrpCreatingPlan, loading, setLoading, refreshing, setRefreshing, datasetErrors, setDatasetErrors, batchPageError, setBatchPageError, materialPageError, setMaterialPageError, materials, setMaterials, materialsPage, setMaterialsPage, materialsTotalPages, setMaterialsTotalPages, loadingMoreMaterials, setLoadingMoreMaterials, hasMoreMaterials, setHasMoreMaterials, loadingMoreMaterialsRef, materialsRequestRef, entries, setEntries, boms, setBoms, batches, setBatches, batchesPage, setBatchesPage, batchesTotalPages, setBatchesTotalPages, loadingBatchesRef, products, setProducts, vendors, setVendors, warehouses, setWarehouses, qcWarehouseId, setQcWarehouseId, manufacturingUnits, setManufacturingUnits, prodManufacturingUnitId, setProdManufacturingUnitId, expiryAlerts, setExpiryAlerts, mfgAnalytics, setMfgAnalytics, bmrReport, setBmrReport, bmrModalVisible, setBmrModalVisible, loadingBmr, setLoadingBmr, coaData, setCoaData, coaModalVisible, setCoaModalVisible, loadingCoa, setLoadingCoa, batchCockpitData, setBatchCockpitData, batchCockpitVisible, setBatchCockpitVisible, batchCockpitLoading, setBatchCockpitLoading, materialModalVisible, setMaterialModalVisible, deleteConfirmModalVisible, setDeleteConfirmModalVisible, materialToDelete, setMaterialToDelete, pharmacopoeiaModalVisible, setPharmacopoeiaModalVisible, bomModalVisible, setBomModalVisible, productionModalVisible, setProductionModalVisible, qcModalVisible, setQcModalVisible, qcWorkflowBatch, setQcWorkflowBatch, qcWorkflowVisible, setQcWorkflowVisible, setGenealogyModalVisible, setGenealogyData, setGenealogyLoading, setGenealogyType, genealogySearchQuery, setGenealogySearchQuery, setGenealogySearchError, traceModalVisible, setTraceModalVisible, traceBatchNo, setTraceBatchNo, traceResult, setTraceResult, traceLoading, setTraceLoading, traceSubTab, setTraceSubTab, traceSearch, setTraceSearch, setCurrentInProgressStage, stageAction, setStageAction, stageBatchId, setStageBatchId, stageIndex, setStageIndex, stageOperator, setStageOperator, mfgUnitFilter, setMfgUnitFilter, stageNotes, setStageNotes, stageModalVisible, setStageModalVisible, stageError, setStageError, stageIngredients, setStageIngredients, stageDispensings, setStageDispensings, stageLossReason, setStageLossReason, stageOutputYield, setStageOutputYield, stageYields, setStageYields, productsForYield, setProductsForYield, showYieldProductPicker, setShowYieldProductPicker, materialSearch, setMaterialSearch, stockFilter, setStockFilter, rmName, setRmName, rmMaterialType, setRmMaterialType, rmPackagingType, setRmPackagingType, rmMaterialGrade, setRmMaterialGrade, rmSpecification, setRmSpecification, rmBotanicalName, setRmBotanicalName, rmAcceptedScientificName, setRmAcceptedScientificName, rmFamily, setRmFamily, rmGenus, setRmGenus, rmSpecies, setRmSpecies, rmBotanicalAuthority, setRmBotanicalAuthority, rmTaxonomicRank, setRmTaxonomicRank, rmTaxonomicStatus, setRmTaxonomicStatus, rmBotanicalSynonyms, setRmBotanicalSynonyms, rmCommonNames, setRmCommonNames, rmTaxonomySource, setRmTaxonomySource, rmTherapeuticUses, setRmTherapeuticUses, rmRasa, setRmRasa, rmVirya, setRmVirya, rmVipaka, setRmVipaka, rmGuna, setRmGuna, rmDosage, setRmDosage, rmBotanicalDescription, setRmBotanicalDescription, rmPartUsed, setRmPartUsed, rmSku, setRmSku, rmUnit, setRmUnit, rmCategory, setRmCategory, rmPharmacopoeialStandard, setRmPharmacopoeialStandard, rmMonographRef, setRmMonographRef, rmIsScheduleE1, setRmIsScheduleE1, rmMinReorder, setRmMinReorder, rmCleaningLossPercent, setRmCleaningLossPercent, rmError, setRmError, editingMaterialId, setEditingMaterialId, rmStockLevel, setRmStockLevel, rmOriginalStockLevel, setRmOriginalStockLevel, rmAdjustmentReason, setRmAdjustmentReason, selectedProdId, setSelectedProdId, bomYield, setBomYield, bomIngredients, setBomIngredients, bomError, setBomError, bomIsActive, setBomIsActive, bomIsDefault, setBomIsDefault, bomRecipeName, setBomRecipeName, bomNotes, setBomNotes, bomOverhead, setBomOverhead, bomDefaultProductionType, setBomDefaultProductionType, bomDefaultJobWorkMode, setBomDefaultJobWorkMode, bomDefaultPackagingMode, setBomDefaultPackagingMode, bomDefaultJobWorkerId, setBomDefaultJobWorkerId, editingBomId, setEditingBomId, bomStages, setBomStages, prodProductId, setProdProductId, prodBomId, setProdBomId, prodPlannedQty, setProdPlannedQty, prodBatchNo, setProdBatchNo, prodExpiryMonths, setProdExpiryMonths, prodProductionType, setProdProductionType, prodJobWorkMode, setProdJobWorkMode, prodPackagingMode, setProdPackagingMode, prodJobWorkerId, setProdJobWorkerId, prodJobWorkerName, setProdJobWorkerName, prodJobWorkerChallanRef, setProdJobWorkerChallanRef, prodError, setProdError, prodPlannedYields, setProdPlannedYields, unitModalVisible, setUnitModalVisible, unitName, setUnitName, unitCode, setUnitCode, unitAddress, setUnitAddress, unitCity, setUnitCity, unitState, setUnitState, unitPincode, setUnitPincode, unitContact, setUnitContact, unitPhone, setUnitPhone, unitError, setUnitError, selectedBatchRun, setSelectedBatchRun, qcYieldQty, setQcYieldQty, qcPacking, setQcPacking, qcWasteQty, setQcWasteQty, qcWasteReason, setQcWasteReason, qcNotes, setQcNotes, qcJobWorkerCertificateRef, setQcJobWorkerCertificateRef, qcCoaDocumentRef, setQcCoaDocumentRef, qcJobWorkCharges, setQcJobWorkCharges, qcError, setQcError, qcYields, setQcYields, qcEnableSplit, setQcEnableSplit, expandedBatchIds, setExpandedBatchIds, loadedRef, prevTabRef, prevBatchSearchRef, inventoryDebounceRef } = state;
  
  
  
  
  const isDesktop = winWidth > 768;
  

  
  
  
  
  
  
  
  

  // Core Data Lists
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  
  
  
  
  
  

  
  
  

  const handleOpenDeleteMaterial = (rm: any) => {
    setMaterialToDelete(rm);
    setDeleteConfirmModalVisible(true);
  };

  const handleConfirmDeleteMaterial = async (rm: any) => {
    await api.deleteRawMaterial(rm._id);
    setMaterials(prev => prev.filter(m => m._id !== rm._id));
  };
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  // Search & Filter States — Raw Materials tab
  
  

  // Form States — Raw Material
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  
  
  
  
  

  // Form States — BOM Recipe
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  // Form States — Production Launch
  
  
  
  
  
  
  
  
  
  
  
  
  

  // When product changes, populate size variants for multi-size batch planning
  useEffect(() => {
    if (prodProductId) {
      const parent = products.find(p => p._id === prodProductId);
      const children = products.filter(p => p.parentId === prodProductId);
      // Include the parent product itself as the first size option,
      // since the parent also represents a producible size (e.g., "200 ml").
      // Deduplicate by _id to avoid any accidental duplicates in the list
      const allSizeMap = new Map<string, any>();
      if (parent) allSizeMap.set(parent._id, parent);
      children.forEach(c => { if (!allSizeMap.has(c._id)) allSizeMap.set(c._id, c); });
      const allSizes = [...allSizeMap.values()];
      if (allSizes.length > 0) {
        setProdPlannedYields(allSizes.map((s, i) => ({
          productId: s._id,
          plannedQty: i === 0 ? (prodPlannedQty || '100') : '',
          size: s.size || '',
          enabled: i === 0
        })));
      } else {
        setProdPlannedYields([]);
      }
    } else {
      setProdPlannedYields([]);
    }
  }, [prodProductId]);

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
  }, [prodPlannedYields]);

  // Form States — Manufacturing Unit Definition
  
  
  
  
  
  
  
  
  
  

  // Form States — QC Signoff
  
  
  
  
  
  
  
  
  
  
  
  

  // When QC modal opens with a selected batch, pre-populate split yields from plannedYields or actual yields
  useEffect(() => {
    if (selectedBatchRun && qcModalVisible) {
      const planned = (selectedBatchRun as any).plannedYields;
      const actualYieldQty = selectedBatchRun.actualYieldQty || 0;
      const existingYields = (selectedBatchRun as any).yields || [];
      
      if (planned && planned.length > 0) {
        const mapped = planned.map((y: any) => {
          const pId = typeof y.productId === 'object' ? (y.productId as any)._id || y.productId : y.productId;
          const matchingExist = existingYields.find((ey: any) => {
            const eyId = typeof ey.productId === 'object' ? (ey.productId as any)._id || ey.productId : ey.productId;
            return eyId === pId;
          });
          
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
        const sum = mapped.reduce((acc: number, y: any) => acc + (Number(y.actualYieldQty) || 0), 0);
        setQcYieldQty(String(sum || actualYieldQty || ''));
      } else {
        const val = actualYieldQty > 0 ? String(actualYieldQty) : '';
        const mainPId = typeof selectedBatchRun.productId === 'object'
          ? (selectedBatchRun.productId as any)?._id || ''
          : (selectedBatchRun.productId || '');
        setQcYields([{ productId: mainPId, actualYieldQty: val, packing: '1' }]);
        setQcEnableSplit(false);
        setQcYieldQty(val);
      }
    }
  }, [selectedBatchRun, qcModalVisible]);

  
  const toggleBatchExpanded = (id: string) => setExpandedBatchIds(prev => ({ ...prev, [id]: !prev[id] }));

  // ── Per-tab data loading ─────────────────────────────────────────
  // Which datasets each tab needs
  const tabDataRequirements: Record<string, string[]> = {
    materials: ['materials', 'entries', 'mfgUnits', 'alerts', 'warehouses'],
    batches: ['batches', 'boms', 'products', 'mfgUnits', 'warehouses', 'vendors'],
    scheduler: ['batches', 'mfgUnits', 'analytics'],
    units: ['mfgUnits'],
    mrp: ['mrp'],
  };

  // Track which datasets have been loaded (to avoid redundant fetches)
  

  const data = useManufacturingData({
    ...state,
    batchSearchParam,
    tabDataRequirements
  });
  const { fetchDataset, fetchTabData, loadMoreBatches, handleLoadMoreMaterials, handleLoadMoreBatches, triggerLoadMoreMaterials, fetchTabDataBackground } = data;

  useEffect(() => {
    fetchTabData(activeTab);
  }, []); // only on mount

  // On tab change: fetch data for the new tab if missing
  
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      fetchTabData(activeTab);
      prevTabRef.current = activeTab;
    }
  }, [activeTab, fetchTabData]);

  // Global search can deep-link directly to a batch number. Reload only the
  // batch dataset when that URL parameter changes, preserving other tab data.
  
  useEffect(() => {
    if (prevBatchSearchRef.current !== batchSearchParam && activeTab === 'batches') {
      loadedRef.current.delete('batches');
      fetchDataset('batches');
    }
    prevBatchSearchRef.current = batchSearchParam;
  }, [batchSearchParam, activeTab, fetchDataset]);

  // On mfgUnitFilter change: re-fetch materials + entries
  useEffect(() => {
    loadedRef.current.delete('materials');
    loadedRef.current.delete('entries');
    fetchDataset('materials');
    fetchDataset('entries');
  }, [mfgUnitFilter, fetchDataset]);

  const debouncedMaterialSearch = useDebouncedValue(materialSearch, 300);
  useEffect(() => {
    if (activeTab === 'materials') {
      loadedRef.current.delete('materials');
      fetchDataset('materials');
    }
  }, [debouncedMaterialSearch, fetchDataset, activeTab]);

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
      api.getRawMaterialExpiryAlerts().then(setExpiryAlerts).catch((err: any) => {
        showToast(err?.message || 'Unable to refresh raw-material expiry alerts.', 'error');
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
  }, [mfgUnitFilter, showToast, fetchDataset]);

  const refreshCurrentTab = useCallback(() => {
    loadedRef.current.clear();
    api.clearCache();
    fetchTabData(activeTab);
  }, [activeTab, fetchTabData]);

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

  if (loading) {
    return <View style={styles.screen} />;
  }

  return (
    <View style={styles.screen}>

      {((tabDataRequirements[activeTab] || []).filter((key: string) => datasetErrors[key])).map((key: string) => <WorkspaceError key={key} message={datasetErrors[key]} onRetry={() => { loadedRef.current.delete(key); fetchDataset(key); }} />)}
      <WorkspaceTabs
        tabs={MANUFACTURING_TABS.map(tab => ({ id: tab.id, label: tab.label, icon: tab.icon as any }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Trace Lookup Bar */}
      <View style={[styles.card, { margin: Spacing.lg, marginBottom: 0, padding: Spacing.snug, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }]}>
        <Ionicons name="git-network-outline" size={16} color={colors.text.secondary} />
        <TextInput
          style={{ ...Typography.bodySm, flex: 1, color: colors.text.primary, paddingVertical: Spacing.tight }}
          placeholder="Trace batch no. (raw or finished)..."
          placeholderTextColor={colors.text.muted}
          value={traceBatchNo}
          onChangeText={setTraceBatchNo}
          onSubmitEditing={handleTrace}
          returnKeyType="search"
        />
        <TouchableOpacity style={[styles.primaryBtn, { opacity: traceBatchNo.trim() ? 1 : 0.5 }]} disabled={!traceBatchNo.trim()} onPress={handleTrace}>
          <Ionicons name="search-outline" size={14} color={colors.onPrimary} />
          <Text style={styles.primaryBtnText}>Trace</Text>
        </TouchableOpacity>

        <WorkspaceButton label="Define Material" icon="add-circle-outline" onPress={() => setMaterialModalVisible(true)} />

        <TouchableOpacity
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            borderColor: colors.success,
            borderWidth: 1,
            borderRadius: Radius.sm,
            paddingHorizontal: Spacing.compact,
            paddingVertical: Spacing.sm,
            backgroundColor: colors.success + '12'
          }}
          onPress={() => setPharmacopoeiaModalVisible(true)}
        >
          <Ionicons name="book-outline" size={15} color={colors.success} style={{ marginRight: Spacing.xs }} />
          <Text style={{ ...Typography.bodySm, color: colors.success, fontWeight: '600' }}> Ayurvedic Library</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        scrollEventThrottle={400}
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 160;
          if (isCloseToBottom && activeTab === 'batches') handleLoadMoreBatches();
          if (isCloseToBottom && activeTab === 'materials') triggerLoadMoreMaterials();
        }}
      >
        {/* ======================================================== */}
        {activeTab === 'materials' && materialPageError ? <WorkspaceError message={materialPageError} onRetry={handleLoadMoreMaterials} /> : null}
        {activeTab === 'materials' && (
          <RawMaterialsTab
            expiryAlerts={expiryAlerts}
            manufacturingUnits={manufacturingUnits}
            mfgUnitFilter={mfgUnitFilter}
            setMfgUnitFilter={setMfgUnitFilter}
            materialSearch={materialSearch}
            setMaterialSearch={setMaterialSearch}
            stockFilter={stockFilter}
            setStockFilter={setStockFilter}
            filteredMaterials={filteredMaterials}
            isDesktop={isDesktop}
            isIntegerQty={isIntegerQty}
            onEditMaterial={handleEditMaterial}
            onDeleteMaterial={handleOpenDeleteMaterial}
            hasMore={hasMoreMaterials}
            loadingMore={loadingMoreMaterials}
            materialsPage={materialsPage}
            materialsTotalPages={materialsTotalPages}
            onLoadMore={handleLoadMoreMaterials}
            onTraceMaterial={async (rm) => {
              const rawName = rm.name ? rm.name.trim() : rm._id;
              setTraceBatchNo(rawName);
              setTraceModalVisible(true);
              setTraceLoading(true);
              setTraceResult(null);
              try {
                const data = await api.traceBatch(rawName);
                if (data && !data.materialSku && rm.sku) data.materialSku = rm.sku;
                setTraceResult(data);
              } catch (err: any) {
                try {
                  const data = await api.traceBatch(rm._id);
                  if (data && !data.materialSku && rm.sku) data.materialSku = rm.sku;
                  setTraceResult(data);
                } catch (e) {
                  showToast('Unable to trace this batch. Try again.', 'error');
                }
              } finally {
                setTraceLoading(false);
              }
            }}
          />
        )}

        {activeTab === 'batches' && (
          <BatchProductionsTab
            batches={batches}
            products={products}
            warehouses={warehouses}
            expandedBatchIds={expandedBatchIds}
            toggleBatchExpanded={toggleBatchExpanded}
            onStartProductionBatch={() => setProductionModalVisible(true)}
            onTraceBatch={async (batchNo) => {
              setTraceBatchNo(batchNo);
              setTraceLoading(true);
              setTraceModalVisible(true);
              try {
                const data = await api.traceBatch(batchNo.trim().toUpperCase());
                setTraceResult(data);
              } catch (err: any) {
                showToast(err.message || 'Trace lookup failed', 'error');
                setTraceModalVisible(false);
              } finally {
                setTraceLoading(false);
              }
            }}
            onAdvanceStage={handleAdvanceStage}
            onSkipStage={handleSkipStage}
            onFailStage={handleFailStage}
            onDeleteBatchDoc={handleDeleteBatchDoc}
            onUploadBatchDoc={handleUploadBatchDoc}
            onOpenBMR={handleOpenBMR}
            onOpenCockpit={handleOpenBatchCockpit}
            onOpenCoA={handleOpenCoA}
            onCancelProduction={handleCancelProduction}
            onQcSignOff={(batch) => {
              setSelectedBatchRun(batch);
              setQcWasteQty('');
              setQcWasteReason('');
              setQcNotes('');
              setQcError('');
              setQcModalVisible(true);
            }}
            onOpenQcWorkflow={(batch) => {
              setQcWorkflowBatch(batch);
              setQcWorkflowVisible(true);
            }}
            isIntegerQty={isIntegerQty}
            getStatusColor={getStatusColor}
          />
        )}

        {activeTab === 'batches' && batchPageError ? <WorkspaceError message={batchPageError} onRetry={loadMoreBatches} /> : null}
        {activeTab === 'batches' && batchesPage < batchesTotalPages && (
          <View style={{ padding: Spacing.comfortable, alignItems: 'center' }}>
            <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Loading more batches...</Text>
          </View>
        )}

        {activeTab === 'scheduler' && (
          <ProductionSchedulerTab
            mfgAnalytics={mfgAnalytics}
            onOpenBMR={handleOpenBMR}
            getStatusColor={getStatusColor}
          />
        )}

        {activeTab === 'units' && (
          <ManufacturingUnitsTab
            manufacturingUnits={manufacturingUnits}
            onAddUnit={() => setUnitModalVisible(true)}
          />
        )}

        {activeTab === 'mrp' && (
          <MRPPlanTab
            mrpData={mrpData}
            loading={mrpLoading}
            creatingPlan={mrpCreatingPlan}
            isDesktop={isDesktop}
            onRefresh={() => {
              loadedRef.current.delete('mrp');
              fetchDataset('mrp');
            }}
            onCreateProductionPlans={handleCreateProductionPlansFromMRP}
          />
        )}
      </ScrollView>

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

