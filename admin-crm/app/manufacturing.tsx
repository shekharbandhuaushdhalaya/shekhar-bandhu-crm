import { AppTextInput as TextInput } from './../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, useWindowDimensions, RefreshControl, Pressable, Platform, Alert, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from '../components/AppModal';
import { useTheme, useStyles } from '../utils/themeContext';
import { useRouter, useLocalSearchParams } from 'expo-router';
import AyurvedicLoader from '../components/AyurvedicLoader';
import { useToast } from '../utils/ToastContext';
import { useConfirm } from '../utils/ConfirmContext';
import { useDebouncedValue } from '../utils/useDebouncedValue';
import { useInfiniteScrollTrigger } from '../utils/useInfiniteScrollTrigger';
import {
  api,
  RawMaterial,
  RawMaterialEntry,
  BillOfMaterials,
  BatchProduction,
  Product,
  Vendor,
  Warehouse,
  ManufacturingUnit,
  MrpResponse
} from '../utils/api';
import { Spacing, Radius, Typography } from '../constants/theme';
import { FIRM_DETAILS } from '../constants/firm';
import { useBatchStageActions } from './manufacturing/hooks/useBatchStageActions';
import { useMaterialEditor } from './manufacturing/hooks/useMaterialEditor';
import { useProductionRunActions } from './manufacturing/hooks/useProductionRunActions';
import { useTraceAndReports } from './manufacturing/hooks/useTraceAndReports';
import { useManufacturingData } from './manufacturing/hooks/useManufacturingData';
import { useManufacturingDerived } from './manufacturing/hooks/useManufacturingDerived';

// ── Extracted Modal Components ─────────────────────────────────────────────
import RawMaterialModal from './manufacturing/modals/RawMaterialModal';
import BOMModal from './manufacturing/modals/BOMModal';
import LaunchBatchModal from './manufacturing/modals/LaunchBatchModal';
import QCSignoffModal from './manufacturing/modals/QCSignoffModal';
import FinishedProductQcModal from './manufacturing/modals/FinishedProductQcModal';
import BMRReportModal from './manufacturing/modals/BMRReportModal';
import CoAModal from './manufacturing/modals/CoAModal';
import BatchLifecycleCockpitModal from './manufacturing/modals/BatchLifecycleCockpitModal';
import PharmacopoeiaModal from './manufacturing/modals/PharmacopoeiaModal';
import ManufacturingUnitModal from './manufacturing/modals/ManufacturingUnitModal';
import type { StageIngredient } from './manufacturing/manufacturingTypes';
import ManufacturingModals from './manufacturing/components/ManufacturingModals';
import { createStyles } from './manufacturing/manufacturingStyles';
import { WorkspaceTabs, WorkspaceError } from '../components/WorkspacePrimitives';
import { MANUFACTURING_TABS, parseManufacturingTab, type ManufacturingTab } from '../constants/manufacturingTabs';

import RawMaterialsTab from './manufacturing/components/RawMaterialsTab';
import BatchProductionsTab from './manufacturing/components/BatchProductionsTab';
import ProductionSchedulerTab from './manufacturing/components/ProductionSchedulerTab';
import ManufacturingUnitsTab from './manufacturing/components/ManufacturingUnitsTab';
import MRPPlanTab from './manufacturing/components/MRPPlanTab';
import { FormField } from '../components/FormField';
import { HelpTooltip } from '../components/HelpTooltip';
import StockTraceModal from './manufacturing/modals/StockTraceModal';
import ConfirmDeleteModal from './manufacturing/modals/ConfirmDeleteModal';
import { WorkspaceButton } from '../components/WorkspaceButton';

import { isIntegerQty, isPackagingMaterial } from './manufacturing/manufacturingHelpers';
export default function ManufacturingScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const { showToast } = useToast();

  // The active tab lives in the URL (/manufacturing?tab=batches) so it can be linked, bookmarked,
  // opened from the sidebar, and restored with the browser Back button.
  const { tab: tabParam, search: batchSearchParam } = useLocalSearchParams<{ tab?: string; search?: string }>();
  const activeTab: ManufacturingTab = parseManufacturingTab(tabParam);
  const setActiveTab = useCallback((id: ManufacturingTab) => router.setParams({ tab: id }), [router]);
  const [mrpData, setMrpData] = useState<MrpResponse | null>(null);
  const [mrpLoading, setMrpLoading] = useState(false);
  const [mrpCreatingPlan, setMrpCreatingPlan] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [datasetErrors, setDatasetErrors] = useState<Record<string, string>>({});
  const [batchPageError, setBatchPageError] = useState('');
  const [materialPageError, setMaterialPageError] = useState('');

  // Core Data Lists
  const [materials, setMaterials] = useState<RawMaterial[]>([]);
  const [materialsPage, setMaterialsPage] = useState(1);
  const [materialsTotalPages, setMaterialsTotalPages] = useState(1);
  const [loadingMoreMaterials, setLoadingMoreMaterials] = useState(false);
  const [hasMoreMaterials, setHasMoreMaterials] = useState(false);
  const loadingMoreMaterialsRef = useRef(false);
  const materialsRequestRef = useRef(0);
  const [entries, setEntries] = useState<RawMaterialEntry[]>([]);
  const [boms, setBoms] = useState<BillOfMaterials[]>([]);
  const [batches, setBatches] = useState<BatchProduction[]>([]);
  const [batchesPage, setBatchesPage] = useState(1);
  const [batchesTotalPages, setBatchesTotalPages] = useState(1);
  const loadingBatchesRef = useRef(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [qcWarehouseId, setQcWarehouseId] = useState('');
  const [manufacturingUnits, setManufacturingUnits] = useState<ManufacturingUnit[]>([]);
  const [prodManufacturingUnitId, setProdManufacturingUnitId] = useState('');
  const [expiryAlerts, setExpiryAlerts] = useState<RawMaterialEntry[]>([]);
  const [mfgAnalytics, setMfgAnalytics] = useState<any>(null);
  const [bmrReport, setBmrReport] = useState<any>(null);
  const [bmrModalVisible, setBmrModalVisible] = useState(false);
  const [loadingBmr, setLoadingBmr] = useState(false);

  const [coaData, setCoaData] = useState<any>(null);
  const [coaModalVisible, setCoaModalVisible] = useState(false);
  const [loadingCoa, setLoadingCoa] = useState(false);
  const [batchCockpitData, setBatchCockpitData] = useState<any>(null);
  const [batchCockpitVisible, setBatchCockpitVisible] = useState(false);
  const [batchCockpitLoading, setBatchCockpitLoading] = useState(false);

  const [materialModalVisible, setMaterialModalVisible] = useState(false);
  const [deleteConfirmModalVisible, setDeleteConfirmModalVisible] = useState(false);
  const [materialToDelete, setMaterialToDelete] = useState<any>(null);

  const handleOpenDeleteMaterial = (rm: any) => {
    setMaterialToDelete(rm);
    setDeleteConfirmModalVisible(true);
  };

  const handleConfirmDeleteMaterial = async (rm: any) => {
    await api.deleteRawMaterial(rm._id);
    setMaterials(prev => prev.filter(m => m._id !== rm._id));
  };
  const [pharmacopoeiaModalVisible, setPharmacopoeiaModalVisible] = useState(false);
  const [bomModalVisible, setBomModalVisible] = useState(false);
  const [productionModalVisible, setProductionModalVisible] = useState(false);
  const [qcModalVisible, setQcModalVisible] = useState(false);
  const [qcWorkflowBatch, setQcWorkflowBatch] = useState<any>(null);
  const [qcWorkflowVisible, setQcWorkflowVisible] = useState(false);
  const [genealogyModalVisible, setGenealogyModalVisible] = useState(false);
  const [genealogyData, setGenealogyData] = useState<any>(null);
  const [genealogyLoading, setGenealogyLoading] = useState(false);
  const [genealogyType, setGenealogyType] = useState<'batch' | 'material'>('batch');
  const [genealogySearchQuery, setGenealogySearchQuery] = useState('');
  const [genealogySearchError, setGenealogySearchError] = useState('');
  const [traceModalVisible, setTraceModalVisible] = useState(false);
  const [traceBatchNo, setTraceBatchNo] = useState('');
  const [traceResult, setTraceResult] = useState<any>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceSubTab, setTraceSubTab] = useState<'in' | 'out'>('in');
  const [traceSearch, setTraceSearch] = useState('');
  const [expandedMaterials, setExpandedMaterials] = useState<Record<string, boolean>>({});
  const [currentInProgressStage, setCurrentInProgressStage] = useState<{ batchId: string; stageIndex: number } | null>(null);
  const [stageAction, setStageAction] = useState<'advance' | 'skip' | 'fail' | null>(null);
  const [stageBatchId, setStageBatchId] = useState<string | null>(null);
  const [stageIndex, setStageIndex] = useState<number | null>(null);
  const [stageOperator, setStageOperator] = useState('Operator');
  const [mfgUnitFilter, setMfgUnitFilter] = useState('all');
  const [stageNotes, setStageNotes] = useState('');
  const [stageModalVisible, setStageModalVisible] = useState(false);
  const [stageError, setStageError] = useState('');
  const [stageIngredients, setStageIngredients] = useState<StageIngredient[]>([]);
  const [stageDispensings, setStageDispensings] = useState<any[]>([]);
  const [stageLossReason, setStageLossReason] = useState('');
  const [stageOutputYield, setStageOutputYield] = useState('');
  const [stageYields, setStageYields] = useState<{ productId: string; actualYieldQty: number; packing: number; size: string; productName?: string }[]>([]);
  const [productsForYield, setProductsForYield] = useState<any[]>([]);
  const [showYieldProductPicker, setShowYieldProductPicker] = useState(false);

  // Search & Filter States — Raw Materials tab
  const [materialSearch, setMaterialSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'in_stock'>('all');

  // Form States — Raw Material
  const [rmName, setRmName] = useState('');
  const [rmMaterialType, setRmMaterialType] = useState<'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other'>('raw_material');
  const [rmPackagingType, setRmPackagingType] = useState('');
  const [rmMaterialGrade, setRmMaterialGrade] = useState('');
  const [rmSpecification, setRmSpecification] = useState('');
  const [rmBotanicalName, setRmBotanicalName] = useState('');
  const [rmAcceptedScientificName, setRmAcceptedScientificName] = useState('');
  const [rmFamily, setRmFamily] = useState('');
  const [rmGenus, setRmGenus] = useState('');
  const [rmSpecies, setRmSpecies] = useState('');
  const [rmBotanicalAuthority, setRmBotanicalAuthority] = useState('');
  const [rmTaxonomicRank, setRmTaxonomicRank] = useState('');
  const [rmTaxonomicStatus, setRmTaxonomicStatus] = useState('');
  const [rmBotanicalSynonyms, setRmBotanicalSynonyms] = useState<string[]>([]);
  const [rmCommonNames, setRmCommonNames] = useState<string[]>([]);
  const [rmTaxonomySource, setRmTaxonomySource] = useState('');
  const [rmTherapeuticUses, setRmTherapeuticUses] = useState<string[]>([]);
  const [rmRasa, setRmRasa] = useState<string[]>([]);
  const [rmVirya, setRmVirya] = useState('');
  const [rmVipaka, setRmVipaka] = useState('');
  const [rmGuna, setRmGuna] = useState<string[]>([]);
  const [rmDosage, setRmDosage] = useState('');
  const [rmBotanicalDescription, setRmBotanicalDescription] = useState('');
  const [rmPartUsed, setRmPartUsed] = useState('');
  const [rmSku, setRmSku] = useState('');
  const [rmUnit, setRmUnit] = useState('kg');
  const [rmCategory, setRmCategory] = useState<string>('Dry Herb');
  const [rmPharmacopoeialStandard, setRmPharmacopoeialStandard] = useState('API');
  const [rmMonographRef, setRmMonographRef] = useState('');
  const [rmIsScheduleE1, setRmIsScheduleE1] = useState(false);
  const [rmMinReorder, setRmMinReorder] = useState('10');
  const [rmCleaningLossPercent, setRmCleaningLossPercent] = useState('0');

  const [rmError, setRmError] = useState('');
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [rmStockLevel, setRmStockLevel] = useState('');
  const [rmOriginalStockLevel, setRmOriginalStockLevel] = useState(0);
  const [rmAdjustmentReason, setRmAdjustmentReason] = useState('');



  // Form States — BOM Recipe
  const [selectedProdId, setSelectedProdId] = useState('');
  const [bomYield, setBomYield] = useState('100');
  const [bomIngredients, setBomIngredients] = useState<{ rawMaterialId: string; qtyRequired: string; stageName?: string; itemType?: 'formulation' | 'packaging' }[]>([
    { rawMaterialId: '', qtyRequired: '', itemType: 'formulation' }
  ]);
  const [bomError, setBomError] = useState('');
  const [bomIsActive, setBomIsActive] = useState(true);
  const [bomIsDefault, setBomIsDefault] = useState(true);
  const [bomRecipeName, setBomRecipeName] = useState('Standard Recipe');
  const [bomNotes, setBomNotes] = useState('');
  const [bomOverhead, setBomOverhead] = useState('0');
  const [bomDefaultProductionType, setBomDefaultProductionType] = useState<'in_house' | 'job_work'>('in_house');
  const [bomDefaultJobWorkMode, setBomDefaultJobWorkMode] = useState<'raw_materials_supplied' | 'direct_purchase' | 'none'>('none');
  const [bomDefaultPackagingMode, setBomDefaultPackagingMode] = useState<'packed_by_vendor' | 'self_packed'>('self_packed');
  const [bomDefaultJobWorkerId, setBomDefaultJobWorkerId] = useState('');
  const [editingBomId, setEditingBomId] = useState<string | null>(null);
  const [bomStages, setBomStages] = useState<{ name: string; targetDurationDays: string }[]>([
    { name: 'Packaging & Labeling', targetDurationDays: '1' }
  ]);

  // Form States — Production Launch
  const [prodProductId, setProdProductId] = useState('');
  const [prodBomId, setProdBomId] = useState('');
  const [prodPlannedQty, setProdPlannedQty] = useState('');
  const [prodBatchNo, setProdBatchNo] = useState('');
  const [prodExpiryMonths, setProdExpiryMonths] = useState('');
  const [prodProductionType, setProdProductionType] = useState<'in_house' | 'job_work'>('in_house');
  const [prodJobWorkMode, setProdJobWorkMode] = useState<'raw_materials_supplied' | 'direct_purchase' | 'none'>('none');
  const [prodPackagingMode, setProdPackagingMode] = useState<'packed_by_vendor' | 'self_packed'>('packed_by_vendor');
  const [prodJobWorkerId, setProdJobWorkerId] = useState('');
  const [prodJobWorkerName, setProdJobWorkerName] = useState('');
  const [prodJobWorkerChallanRef, setProdJobWorkerChallanRef] = useState('');
  const [prodError, setProdError] = useState('');
  const [prodPlannedYields, setProdPlannedYields] = useState<{ productId: string; plannedQty: string; size: string; enabled: boolean }[]>([]);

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
  const [unitModalVisible, setUnitModalVisible] = useState(false);
  const [unitName, setUnitName] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [unitAddress, setUnitAddress] = useState('');
  const [unitCity, setUnitCity] = useState('');
  const [unitState, setUnitState] = useState('');
  const [unitPincode, setUnitPincode] = useState('');
  const [unitContact, setUnitContact] = useState('');
  const [unitPhone, setUnitPhone] = useState('');
  const [unitError, setUnitError] = useState('');

  // Form States — QC Signoff
  const [selectedBatchRun, setSelectedBatchRun] = useState<BatchProduction | null>(null);
  const [qcYieldQty, setQcYieldQty] = useState('');
  const [qcPacking, setQcPacking] = useState('');
  const [qcWasteQty, setQcWasteQty] = useState('');
  const [qcWasteReason, setQcWasteReason] = useState('');
  const [qcNotes, setQcNotes] = useState('');
  const [qcJobWorkerCertificateRef, setQcJobWorkerCertificateRef] = useState('');
  const [qcCoaDocumentRef, setQcCoaDocumentRef] = useState('');
  const [qcJobWorkCharges, setQcJobWorkCharges] = useState('');
  const [qcError, setQcError] = useState('');
  const [qcYields, setQcYields] = useState<{ productId: string; actualYieldQty: string; packing: string }[]>([
    { productId: '', actualYieldQty: '', packing: '' }
  ]);
  const [qcEnableSplit, setQcEnableSplit] = useState(false);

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

  const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});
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
  const loadedRef = useRef<Set<string>>(new Set());

  const { fetchDataset, fetchTabData, loadMoreBatches, handleLoadMoreMaterials, handleLoadMoreBatches, triggerLoadMoreMaterials, fetchTabDataBackground } = useManufacturingData({
    batchSearchParam,
    batches,
    batchesPage,
    batchesTotalPages,
    boms,
    entries,
    hasMoreMaterials,
    loadedRef,
    loading,
    loadingBatchesRef,
    loadingMoreMaterials,
    loadingMoreMaterialsRef,
    materialSearch,
    materials,
    materialsPage,
    materialsRequestRef,
    mfgUnitFilter,
    products,
    setBatchPageError,
    setBatches,
    setBatchesPage,
    setBatchesTotalPages,
    setBoms,
    setDatasetErrors,
    setEntries,
    setExpiryAlerts,
    setHasMoreMaterials,
    setLoading,
    setLoadingMoreMaterials,
    setManufacturingUnits,
    setMaterialPageError,
    setMaterials,
    setMaterialsPage,
    setMaterialsTotalPages,
    setMfgAnalytics,
    setMrpData,
    setMrpLoading,
    setProdManufacturingUnitId,
    setProducts,
    setRefreshing,
    setVendors,
    setWarehouses,
    showToast,
    tabDataRequirements,
    vendors,
    warehouses
  });

  useEffect(() => {
    fetchTabData(activeTab);
  }, []); // only on mount

  // On tab change: fetch data for the new tab if missing
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      fetchTabData(activeTab);
      prevTabRef.current = activeTab;
    }
  }, [activeTab, fetchTabData]);

  // Global search can deep-link directly to a batch number. Reload only the
  // batch dataset when that URL parameter changes, preserving other tab data.
  const prevBatchSearchRef = useRef(batchSearchParam);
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
  const inventoryDebounceRef = useRef<NodeJS.Timeout | null>(null);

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
  if (loading) {
    return <View style={styles.screen} />;
  }

  const { previewIngredients, formulaConversionError, getStatusColor, matchingBom, plannedVal, isDirectPurchaseJobWork, showFormulationPreview, showPackagingPreview, enabledYields, isMultiSize, parseSizeMl, normalizeFormulaUnit, parseFormulaSize, formulaConversionValid, materialQuery, filteredMaterials, filteredEntries, handleCreateProductionPlansFromMRP } = useManufacturingDerived({
    batches,
    bomDefaultJobWorkMode,
    bomDefaultJobWorkerId,
    bomDefaultPackagingMode,
    bomDefaultProductionType,
    bomIngredients,
    bomIsActive,
    bomIsDefault,
    bomNotes,
    bomOverhead,
    bomRecipeName,
    bomStages,
    bomYield,
    boms,
    colors,
    computedTotalQty,
    confirm,
    editingMaterialId,
    entries,
    genealogySearchQuery,
    loadData,
    loadedRef,
    loading,
    materialSearch,
    materials,
    prodBatchNo,
    prodBomId,
    prodExpiryMonths,
    prodJobWorkMode,
    prodJobWorkerChallanRef,
    prodJobWorkerId,
    prodJobWorkerName,
    prodManufacturingUnitId,
    prodPackagingMode,
    prodPlannedQty,
    prodPlannedYields,
    prodProductId,
    prodProductionType,
    products,
    productsForYield,
    qcCoaDocumentRef,
    qcEnableSplit,
    qcJobWorkCharges,
    qcJobWorkerCertificateRef,
    qcNotes,
    qcPacking,
    qcWarehouseId,
    qcWasteQty,
    qcWasteReason,
    qcYieldQty,
    qcYields,
    rmAcceptedScientificName,
    rmAdjustmentReason,
    rmBotanicalAuthority,
    rmBotanicalDescription,
    rmBotanicalName,
    rmBotanicalSynonyms,
    rmCategory,
    rmCleaningLossPercent,
    rmCommonNames,
    rmDosage,
    rmFamily,
    rmGenus,
    rmGuna,
    rmIsScheduleE1,
    rmMaterialGrade,
    rmMaterialType,
    rmMinReorder,
    rmMonographRef,
    rmName,
    rmOriginalStockLevel,
    rmPackagingType,
    rmPartUsed,
    rmPharmacopoeialStandard,
    rmRasa,
    rmSku,
    rmSpecies,
    rmSpecification,
    rmStockLevel,
    rmTaxonomicRank,
    rmTaxonomicStatus,
    rmTaxonomySource,
    rmTherapeuticUses,
    rmUnit,
    rmVipaka,
    rmVirya,
    selectedBatchRun,
    selectedProdId,
    setBatchCockpitData,
    setBatchCockpitLoading,
    setBatchCockpitVisible,
    setBmrModalVisible,
    setBmrReport,
    setBomDefaultJobWorkMode,
    setBomDefaultJobWorkerId,
    setBomDefaultPackagingMode,
    setBomDefaultProductionType,
    setBomError,
    setBomIngredients,
    setBomIsActive,
    setBomIsDefault,
    setBomModalVisible,
    setBomNotes,
    setBomOverhead,
    setBomRecipeName,
    setBomStages,
    setBomYield,
    setCoaData,
    setCoaModalVisible,
    setCurrentInProgressStage,
    setEditingBomId,
    setEditingMaterialId,
    setGenealogyData,
    setGenealogyLoading,
    setGenealogyModalVisible,
    setGenealogySearchError,
    setGenealogySearchQuery,
    setGenealogyType,
    setLoadingBmr,
    setLoadingCoa,
    setMaterialModalVisible,
    setMrpCreatingPlan,
    setProdBatchNo,
    setProdBomId,
    setProdError,
    setProdExpiryMonths,
    setProdJobWorkMode,
    setProdJobWorkerChallanRef,
    setProdJobWorkerId,
    setProdJobWorkerName,
    setProdManufacturingUnitId,
    setProdPackagingMode,
    setProdPlannedQty,
    setProdPlannedYields,
    setProdProductId,
    setProdProductionType,
    setProductionModalVisible,
    setProductsForYield,
    setQcCoaDocumentRef,
    setQcEnableSplit,
    setQcError,
    setQcJobWorkCharges,
    setQcJobWorkerCertificateRef,
    setQcModalVisible,
    setQcNotes,
    setQcPacking,
    setQcWarehouseId,
    setQcWasteQty,
    setQcWasteReason,
    setQcYieldQty,
    setQcYields,
    setRmAcceptedScientificName,
    setRmAdjustmentReason,
    setRmBotanicalAuthority,
    setRmBotanicalDescription,
    setRmBotanicalName,
    setRmBotanicalSynonyms,
    setRmCategory,
    setRmCleaningLossPercent,
    setRmCommonNames,
    setRmDosage,
    setRmError,
    setRmFamily,
    setRmGenus,
    setRmGuna,
    setRmIsScheduleE1,
    setRmMaterialGrade,
    setRmMaterialType,
    setRmMinReorder,
    setRmMonographRef,
    setRmName,
    setRmOriginalStockLevel,
    setRmPackagingType,
    setRmPartUsed,
    setRmPharmacopoeialStandard,
    setRmRasa,
    setRmSku,
    setRmSpecies,
    setRmSpecification,
    setRmStockLevel,
    setRmTaxonomicRank,
    setRmTaxonomicStatus,
    setRmTaxonomySource,
    setRmTherapeuticUses,
    setRmUnit,
    setRmVipaka,
    setRmVirya,
    setSelectedBatchRun,
    setSelectedProdId,
    setShowYieldProductPicker,
    setStageAction,
    setStageBatchId,
    setStageDispensings,
    setStageError,
    setStageIndex,
    setStageIngredients,
    setStageLossReason,
    setStageModalVisible,
    setStageNotes,
    setStageOperator,
    setStageOutputYield,
    setStageYields,
    setTraceLoading,
    setTraceModalVisible,
    setTraceResult,
    setUnitAddress,
    setUnitCity,
    setUnitCode,
    setUnitContact,
    setUnitError,
    setUnitModalVisible,
    setUnitName,
    setUnitPhone,
    setUnitPincode,
    setUnitState,
    showToast,
    stageAction,
    stageBatchId,
    stageIndex,
    stageIngredients,
    stageLossReason,
    stageNotes,
    stageOperator,
    stageOutputYield,
    stageYields,
    stockFilter,
    styles,
    traceBatchNo,
    unitAddress,
    unitCity,
    unitCode,
    unitContact,
    unitName,
    unitPhone,
    unitPincode,
    unitState
  });

  const { handleAdvanceStage, closeStageModal, handleVerifyMaterialDispensing, handleSkipStage, handleFailStage, handleSaveStageAction, handleStageIngredientChange, recalcPkgFromYields, handleYieldQtyChange, addYieldRow, selectYieldProduct, removeYieldRow, handleOutputYieldChange } = useBatchStageActions({
    batches,
    boms,
    entries,
    loadData,
    materials,
    parseSizeMl,
    products,
    productsForYield,
    setCurrentInProgressStage,
    setProductsForYield,
    setShowYieldProductPicker,
    setStageAction,
    setStageBatchId,
    setStageDispensings,
    setStageError,
    setStageIndex,
    setStageIngredients,
    setStageLossReason,
    setStageModalVisible,
    setStageNotes,
    setStageOperator,
    setStageOutputYield,
    setStageYields,
    showToast,
    stageAction,
    stageBatchId,
    stageIndex,
    stageIngredients,
    stageLossReason,
    stageNotes,
    stageOperator,
    stageOutputYield,
    stageYields
  });
  const { handleSaveMaterial, handleEditMaterial, handleCloseMaterialModal, handleVoidInward, handleAddIngredientRow, handleRemoveIngredientRow, handleIngredientChange, handleStageChange, handleAddStageRow, handleRemoveStageRow } = useMaterialEditor({
    bomIngredients,
    bomStages,
    confirm,
    editingMaterialId,
    loadData,
    rmAcceptedScientificName,
    rmAdjustmentReason,
    rmBotanicalAuthority,
    rmBotanicalDescription,
    rmBotanicalName,
    rmBotanicalSynonyms,
    rmCategory,
    rmCleaningLossPercent,
    rmCommonNames,
    rmDosage,
    rmFamily,
    rmGenus,
    rmGuna,
    rmIsScheduleE1,
    rmMaterialGrade,
    rmMaterialType,
    rmMinReorder,
    rmMonographRef,
    rmName,
    rmOriginalStockLevel,
    rmPackagingType,
    rmPartUsed,
    rmPharmacopoeialStandard,
    rmRasa,
    rmSku,
    rmSpecies,
    rmSpecification,
    rmStockLevel,
    rmTaxonomicRank,
    rmTaxonomicStatus,
    rmTaxonomySource,
    rmTherapeuticUses,
    rmUnit,
    rmVipaka,
    rmVirya,
    setBomIngredients,
    setBomStages,
    setEditingMaterialId,
    setMaterialModalVisible,
    setRmAcceptedScientificName,
    setRmAdjustmentReason,
    setRmBotanicalAuthority,
    setRmBotanicalDescription,
    setRmBotanicalName,
    setRmBotanicalSynonyms,
    setRmCategory,
    setRmCleaningLossPercent,
    setRmCommonNames,
    setRmDosage,
    setRmError,
    setRmFamily,
    setRmGenus,
    setRmGuna,
    setRmIsScheduleE1,
    setRmMaterialGrade,
    setRmMaterialType,
    setRmMinReorder,
    setRmMonographRef,
    setRmName,
    setRmOriginalStockLevel,
    setRmPackagingType,
    setRmPartUsed,
    setRmPharmacopoeialStandard,
    setRmRasa,
    setRmSku,
    setRmSpecies,
    setRmSpecification,
    setRmStockLevel,
    setRmTaxonomicRank,
    setRmTaxonomicStatus,
    setRmTaxonomySource,
    setRmTherapeuticUses,
    setRmUnit,
    setRmVipaka,
    setRmVirya,
    showToast
  });
  const { handleSaveBOM, handleStartProduction, handleSaveUnit, handleAddQcYieldRow, handleRemoveQcYieldRow, handleQcYieldChange, handleQcYieldQtyChange, handleCompleteProduction, handleCancelProduction } = useProductionRunActions({
    bomDefaultJobWorkMode,
    bomDefaultJobWorkerId,
    bomDefaultPackagingMode,
    bomDefaultProductionType,
    bomIngredients,
    bomIsActive,
    bomIsDefault,
    bomNotes,
    bomOverhead,
    bomRecipeName,
    bomStages,
    bomYield,
    confirm,
    enabledYields,
    loadData,
    materials,
    prodBatchNo,
    prodBomId,
    prodExpiryMonths,
    prodJobWorkMode,
    prodJobWorkerChallanRef,
    prodJobWorkerId,
    prodJobWorkerName,
    prodManufacturingUnitId,
    prodPackagingMode,
    prodPlannedQty,
    prodPlannedYields,
    prodProductId,
    prodProductionType,
    qcCoaDocumentRef,
    qcEnableSplit,
    qcJobWorkCharges,
    qcJobWorkerCertificateRef,
    qcNotes,
    qcPacking,
    qcWarehouseId,
    qcWasteQty,
    qcWasteReason,
    qcYieldQty,
    qcYields,
    selectedBatchRun,
    selectedProdId,
    setBomDefaultJobWorkMode,
    setBomDefaultJobWorkerId,
    setBomDefaultPackagingMode,
    setBomDefaultProductionType,
    setBomError,
    setBomIngredients,
    setBomIsActive,
    setBomIsDefault,
    setBomModalVisible,
    setBomNotes,
    setBomOverhead,
    setBomRecipeName,
    setBomStages,
    setBomYield,
    setEditingBomId,
    setProdBatchNo,
    setProdBomId,
    setProdError,
    setProdExpiryMonths,
    setProdJobWorkMode,
    setProdJobWorkerChallanRef,
    setProdJobWorkerId,
    setProdJobWorkerName,
    setProdManufacturingUnitId,
    setProdPackagingMode,
    setProdPlannedQty,
    setProdPlannedYields,
    setProdProductId,
    setProdProductionType,
    setProductionModalVisible,
    setQcCoaDocumentRef,
    setQcEnableSplit,
    setQcError,
    setQcJobWorkCharges,
    setQcJobWorkerCertificateRef,
    setQcModalVisible,
    setQcNotes,
    setQcPacking,
    setQcWarehouseId,
    setQcWasteQty,
    setQcWasteReason,
    setQcYieldQty,
    setQcYields,
    setSelectedBatchRun,
    setSelectedProdId,
    setUnitAddress,
    setUnitCity,
    setUnitCode,
    setUnitContact,
    setUnitError,
    setUnitModalVisible,
    setUnitName,
    setUnitPhone,
    setUnitPincode,
    setUnitState,
    showToast,
    unitAddress,
    unitCity,
    unitCode,
    unitContact,
    unitName,
    unitPhone,
    unitPincode,
    unitState
  });
  const { handleOpenGenealogy, handleExecuteGenealogySearch, handleUploadBatchDoc, handleDeleteBatchDoc, handleTrace, handleOpenBMR, handleOpenBatchCockpit, handleOpenCoA, handlePrintBMR } = useTraceAndReports({
    confirm,
    genealogySearchQuery,
    loadData,
    setBatchCockpitData,
    setBatchCockpitLoading,
    setBatchCockpitVisible,
    setBmrModalVisible,
    setBmrReport,
    setCoaData,
    setCoaModalVisible,
    setGenealogyData,
    setGenealogyLoading,
    setGenealogyModalVisible,
    setGenealogySearchError,
    setGenealogySearchQuery,
    setGenealogyType,
    setLoadingBmr,
    setLoadingCoa,
    setTraceLoading,
    setTraceModalVisible,
    setTraceResult,
    showToast,
    traceBatchNo
  });

  return (
    <View style={styles.screen}>

      {((tabDataRequirements[activeTab] || []).filter((key: string) => datasetErrors[key])).map((key: string) => <WorkspaceError key={key} message={datasetErrors[key]} onRetry={() => { loadedRef.current.delete(key); fetchDataset(key); }} />)}
      <WorkspaceTabs
        tabs={MANUFACTURING_TABS.map(tab => ({ id: tab.id, label: tab.label, icon: tab.icon as any }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Trace Lookup Bar */}
      <View style={[styles.card, { margin: Spacing.lg, marginBottom: 0, padding: 10, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }]}>
        <Ionicons name="git-network-outline" size={16} color={colors.text.secondary} />
        <TextInput
          style={{ ...Typography.bodySm, flex: 1, color: colors.text.primary, paddingVertical: 6 }}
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
            paddingHorizontal: 12,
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
          <View style={{ padding: 20, alignItems: 'center' }}>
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
        addYieldRow={addYieldRow}
        batchCockpitData={batchCockpitData}
        batchCockpitLoading={batchCockpitLoading}
        batchCockpitVisible={batchCockpitVisible}
        batches={batches}
        bmrModalVisible={bmrModalVisible}
        bmrReport={bmrReport}
        bomDefaultJobWorkMode={bomDefaultJobWorkMode}
        bomDefaultJobWorkerId={bomDefaultJobWorkerId}
        bomDefaultPackagingMode={bomDefaultPackagingMode}
        bomDefaultProductionType={bomDefaultProductionType}
        bomError={bomError}
        bomIngredients={bomIngredients}
        bomIsActive={bomIsActive}
        bomIsDefault={bomIsDefault}
        bomModalVisible={bomModalVisible}
        bomNotes={bomNotes}
        bomOverhead={bomOverhead}
        bomRecipeName={bomRecipeName}
        bomStages={bomStages}
        bomYield={bomYield}
        boms={boms}
        closeStageModal={closeStageModal}
        coaData={coaData}
        coaModalVisible={coaModalVisible}
        computedTotalQty={computedTotalQty}
        deleteConfirmModalVisible={deleteConfirmModalVisible}
        editingBomId={editingBomId}
        editingMaterialId={editingMaterialId}
        fetchDataset={fetchDataset}
        formulaConversionError={formulaConversionError}
        handleAddIngredientRow={handleAddIngredientRow}
        handleAddQcYieldRow={handleAddQcYieldRow}
        handleAddStageRow={handleAddStageRow}
        handleCloseMaterialModal={handleCloseMaterialModal}
        handleCompleteProduction={handleCompleteProduction}
        handleConfirmDeleteMaterial={handleConfirmDeleteMaterial}
        handleIngredientChange={handleIngredientChange}
        handlePrintBMR={handlePrintBMR}
        handleQcYieldChange={handleQcYieldChange}
        handleQcYieldQtyChange={handleQcYieldQtyChange}
        handleRemoveIngredientRow={handleRemoveIngredientRow}
        handleRemoveQcYieldRow={handleRemoveQcYieldRow}
        handleRemoveStageRow={handleRemoveStageRow}
        handleSaveBOM={handleSaveBOM}
        handleSaveMaterial={handleSaveMaterial}
        handleSaveStageAction={handleSaveStageAction}
        handleSaveUnit={handleSaveUnit}
        handleStageChange={handleStageChange}
        handleStageIngredientChange={handleStageIngredientChange}
        handleStartProduction={handleStartProduction}
        handleVerifyMaterialDispensing={handleVerifyMaterialDispensing}
        handleYieldQtyChange={handleYieldQtyChange}
        isDesktop={isDesktop}
        isIntegerQty={isIntegerQty}
        loadedRef={loadedRef}
        loadingBmr={loadingBmr}
        loadingCoa={loadingCoa}
        manufacturingUnits={manufacturingUnits}
        materialModalVisible={materialModalVisible}
        materialToDelete={materialToDelete}
        materials={materials}
        parseSizeMl={parseSizeMl}
        pharmacopoeiaModalVisible={pharmacopoeiaModalVisible}
        previewIngredients={previewIngredients}
        prodBatchNo={prodBatchNo}
        prodBomId={prodBomId}
        prodError={prodError}
        prodExpiryMonths={prodExpiryMonths}
        prodJobWorkMode={prodJobWorkMode}
        prodJobWorkerChallanRef={prodJobWorkerChallanRef}
        prodJobWorkerId={prodJobWorkerId}
        prodJobWorkerName={prodJobWorkerName}
        prodManufacturingUnitId={prodManufacturingUnitId}
        prodPackagingMode={prodPackagingMode}
        prodPlannedQty={prodPlannedQty}
        prodPlannedYields={prodPlannedYields}
        prodProductId={prodProductId}
        prodProductionType={prodProductionType}
        productionModalVisible={productionModalVisible}
        products={products}
        productsForYield={productsForYield}
        qcCoaDocumentRef={qcCoaDocumentRef}
        qcEnableSplit={qcEnableSplit}
        qcError={qcError}
        qcJobWorkCharges={qcJobWorkCharges}
        qcJobWorkerCertificateRef={qcJobWorkerCertificateRef}
        qcModalVisible={qcModalVisible}
        qcNotes={qcNotes}
        qcPacking={qcPacking}
        qcWarehouseId={qcWarehouseId}
        qcWasteQty={qcWasteQty}
        qcWasteReason={qcWasteReason}
        qcWorkflowBatch={qcWorkflowBatch}
        qcWorkflowVisible={qcWorkflowVisible}
        qcYieldQty={qcYieldQty}
        qcYields={qcYields}
        removeYieldRow={removeYieldRow}
        rmAcceptedScientificName={rmAcceptedScientificName}
        rmAdjustmentReason={rmAdjustmentReason}
        rmBotanicalAuthority={rmBotanicalAuthority}
        rmBotanicalDescription={rmBotanicalDescription}
        rmBotanicalName={rmBotanicalName}
        rmBotanicalSynonyms={rmBotanicalSynonyms}
        rmCategory={rmCategory}
        rmCleaningLossPercent={rmCleaningLossPercent}
        rmCommonNames={rmCommonNames}
        rmDosage={rmDosage}
        rmError={rmError}
        rmFamily={rmFamily}
        rmGenus={rmGenus}
        rmGuna={rmGuna}
        rmIsScheduleE1={rmIsScheduleE1}
        rmMaterialGrade={rmMaterialGrade}
        rmMaterialType={rmMaterialType}
        rmMinReorder={rmMinReorder}
        rmMonographRef={rmMonographRef}
        rmName={rmName}
        rmOriginalStockLevel={rmOriginalStockLevel}
        rmPackagingType={rmPackagingType}
        rmPartUsed={rmPartUsed}
        rmPharmacopoeialStandard={rmPharmacopoeialStandard}
        rmRasa={rmRasa}
        rmSku={rmSku}
        rmSpecies={rmSpecies}
        rmSpecification={rmSpecification}
        rmStockLevel={rmStockLevel}
        rmTaxonomicRank={rmTaxonomicRank}
        rmTaxonomicStatus={rmTaxonomicStatus}
        rmTaxonomySource={rmTaxonomySource}
        rmTherapeuticUses={rmTherapeuticUses}
        rmUnit={rmUnit}
        rmVipaka={rmVipaka}
        rmVirya={rmVirya}
        selectYieldProduct={selectYieldProduct}
        selectedBatchRun={selectedBatchRun}
        selectedProdId={selectedProdId}
        setBatchCockpitVisible={setBatchCockpitVisible}
        setBmrModalVisible={setBmrModalVisible}
        setBomDefaultJobWorkMode={setBomDefaultJobWorkMode}
        setBomDefaultJobWorkerId={setBomDefaultJobWorkerId}
        setBomDefaultPackagingMode={setBomDefaultPackagingMode}
        setBomDefaultProductionType={setBomDefaultProductionType}
        setBomIsActive={setBomIsActive}
        setBomIsDefault={setBomIsDefault}
        setBomModalVisible={setBomModalVisible}
        setBomNotes={setBomNotes}
        setBomOverhead={setBomOverhead}
        setBomRecipeName={setBomRecipeName}
        setBomYield={setBomYield}
        setCoaModalVisible={setCoaModalVisible}
        setDeleteConfirmModalVisible={setDeleteConfirmModalVisible}
        setMaterialToDelete={setMaterialToDelete}
        setPharmacopoeiaModalVisible={setPharmacopoeiaModalVisible}
        setProdBatchNo={setProdBatchNo}
        setProdBomId={setProdBomId}
        setProdExpiryMonths={setProdExpiryMonths}
        setProdJobWorkMode={setProdJobWorkMode}
        setProdJobWorkerChallanRef={setProdJobWorkerChallanRef}
        setProdJobWorkerId={setProdJobWorkerId}
        setProdJobWorkerName={setProdJobWorkerName}
        setProdManufacturingUnitId={setProdManufacturingUnitId}
        setProdPackagingMode={setProdPackagingMode}
        setProdPlannedQty={setProdPlannedQty}
        setProdPlannedYields={setProdPlannedYields}
        setProdProductId={setProdProductId}
        setProdProductionType={setProdProductionType}
        setProductionModalVisible={setProductionModalVisible}
        setQcCoaDocumentRef={setQcCoaDocumentRef}
        setQcEnableSplit={setQcEnableSplit}
        setQcJobWorkCharges={setQcJobWorkCharges}
        setQcJobWorkerCertificateRef={setQcJobWorkerCertificateRef}
        setQcModalVisible={setQcModalVisible}
        setQcNotes={setQcNotes}
        setQcPacking={setQcPacking}
        setQcWarehouseId={setQcWarehouseId}
        setQcWasteQty={setQcWasteQty}
        setQcWasteReason={setQcWasteReason}
        setQcWorkflowBatch={setQcWorkflowBatch}
        setQcWorkflowVisible={setQcWorkflowVisible}
        setRmAcceptedScientificName={setRmAcceptedScientificName}
        setRmAdjustmentReason={setRmAdjustmentReason}
        setRmBotanicalAuthority={setRmBotanicalAuthority}
        setRmBotanicalDescription={setRmBotanicalDescription}
        setRmBotanicalName={setRmBotanicalName}
        setRmBotanicalSynonyms={setRmBotanicalSynonyms}
        setRmCategory={setRmCategory}
        setRmCleaningLossPercent={setRmCleaningLossPercent}
        setRmCommonNames={setRmCommonNames}
        setRmDosage={setRmDosage}
        setRmFamily={setRmFamily}
        setRmGenus={setRmGenus}
        setRmGuna={setRmGuna}
        setRmIsScheduleE1={setRmIsScheduleE1}
        setRmMaterialGrade={setRmMaterialGrade}
        setRmMaterialType={setRmMaterialType}
        setRmMinReorder={setRmMinReorder}
        setRmMonographRef={setRmMonographRef}
        setRmName={setRmName}
        setRmPackagingType={setRmPackagingType}
        setRmPartUsed={setRmPartUsed}
        setRmPharmacopoeialStandard={setRmPharmacopoeialStandard}
        setRmRasa={setRmRasa}
        setRmSpecies={setRmSpecies}
        setRmSpecification={setRmSpecification}
        setRmStockLevel={setRmStockLevel}
        setRmTaxonomicRank={setRmTaxonomicRank}
        setRmTaxonomicStatus={setRmTaxonomicStatus}
        setRmTaxonomySource={setRmTaxonomySource}
        setRmTherapeuticUses={setRmTherapeuticUses}
        setRmUnit={setRmUnit}
        setRmVipaka={setRmVipaka}
        setRmVirya={setRmVirya}
        setSelectedProdId={setSelectedProdId}
        setShowYieldProductPicker={setShowYieldProductPicker}
        setStageLossReason={setStageLossReason}
        setStageNotes={setStageNotes}
        setStageOperator={setStageOperator}
        setTraceModalVisible={setTraceModalVisible}
        setTraceSearch={setTraceSearch}
        setTraceSubTab={setTraceSubTab}
        setUnitAddress={setUnitAddress}
        setUnitCity={setUnitCity}
        setUnitCode={setUnitCode}
        setUnitContact={setUnitContact}
        setUnitModalVisible={setUnitModalVisible}
        setUnitName={setUnitName}
        setUnitPhone={setUnitPhone}
        setUnitPincode={setUnitPincode}
        setUnitState={setUnitState}
        showToast={showToast}
        showYieldProductPicker={showYieldProductPicker}
        stageAction={stageAction}
        stageBatchId={stageBatchId}
        stageDispensings={stageDispensings}
        stageError={stageError}
        stageIndex={stageIndex}
        stageIngredients={stageIngredients}
        stageLossReason={stageLossReason}
        stageModalVisible={stageModalVisible}
        stageNotes={stageNotes}
        stageOperator={stageOperator}
        stageYields={stageYields}
        traceBatchNo={traceBatchNo}
        traceLoading={traceLoading}
        traceModalVisible={traceModalVisible}
        traceResult={traceResult}
        traceSearch={traceSearch}
        traceSubTab={traceSubTab}
        unitAddress={unitAddress}
        unitCity={unitCity}
        unitCode={unitCode}
        unitContact={unitContact}
        unitError={unitError}
        unitModalVisible={unitModalVisible}
        unitName={unitName}
        unitPhone={unitPhone}
        unitPincode={unitPincode}
        unitState={unitState}
        vendors={vendors}
        warehouses={warehouses}
      />

    </View>
  );
}

