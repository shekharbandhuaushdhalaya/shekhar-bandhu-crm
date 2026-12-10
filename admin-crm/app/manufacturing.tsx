import { AppTextInput as TextInput } from './../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, Modal, useWindowDimensions, RefreshControl, Pressable, Platform, Alert, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { Spacing, Radius, LightColors, Typography } from '../constants/theme';
import { FIRM_DETAILS } from '../constants/firm';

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

const isPackagingMaterial = (m: any) => m?.materialType === 'packaging' || ['Packaging', 'Packaging Material'].includes(m?.category);
const isIntegerQty = (unit?: string, category?: string, materialType?: string) => {
  const u = (unit || '').toLowerCase().trim();
  const c = (category || '').toLowerCase().trim();
  return u === 'pcs' && (materialType === 'packaging' || c === 'packing' || c === 'packaging');
};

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
  interface StageIngredient { rawMaterialId: string; rawMaterialEntryId?: string; lotNo?: string; qtyReserved?: number; name: string; unit: string; qtyTheoretical: number; actualQty: string; wastage: string; itemType?: string; qtyRequiredPerUnit?: number; stockAvailable?: number; }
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

  const fetchDataset = useCallback(async (key: string) => {
    if (loadedRef.current.has(key)) return;
    loadedRef.current.add(key);
    setDatasetErrors(previous => { const next = { ...previous }; delete next[key]; return next; });
    let materialsRequestId = 0;
    try {
      switch (key) {
        case 'materials': {
          materialsRequestId = ++materialsRequestRef.current;
          const res = await api.getRawMaterials(
            mfgUnitFilter === 'all' ? undefined : mfgUnitFilter,
            undefined,
            materialSearch ? materialSearch.trim() : undefined,
            1,
            50
          );
          if (materialsRequestId !== materialsRequestRef.current) return;
          const list = Array.isArray(res) ? res : (res?.data || []);
          const totalP = res && !Array.isArray(res) && res.totalPages ? res.totalPages : 1;
          setMaterials(list);
          setMaterialsPage(1);
          setMaterialsTotalPages(totalP);
          setHasMoreMaterials(1 < totalP || list.length === 50);
          break;
        }
        case 'entries': {
          const data = await api.getRawMaterialEntries();
          setEntries(data);
          break;
        }
        case 'mfgUnits': {
          const data = await api.getManufacturingUnits();
          setManufacturingUnits(data);
          if (data.length > 0) setProdManufacturingUnitId(prev => prev || data[0]._id);
          break;
        }
        case 'batches': {
          const batchSearch = typeof batchSearchParam === 'string' ? batchSearchParam.trim() : '';
          const res = await api.getBatchProductions(1, 50, batchSearch || undefined);
          if (res && res.data) {
            setBatches(res.data);
            setBatchesTotalPages(Math.ceil((res.total || 0) / 50) || 1);
            setBatchesPage(1);
          } else {
            setBatches(Array.isArray(res) ? res : []);
            setBatchesTotalPages(1);
            setBatchesPage(1);
          }
          break;
        }
        case 'boms': {
          const data = await api.getBOMs();
          setBoms(data);
          break;
        }
        case 'products': {
          const data = await api.getProducts();
          setProducts(data);
          break;
        }
        case 'alerts': {
          const data = await api.getRawMaterialExpiryAlerts();
          setExpiryAlerts(data);
          break;
        }
        case 'warehouses': {
          const data = await api.getWarehouses();
          setWarehouses(data);
          break;
        }
        case 'vendors': {
          const data = await api.getVendors();
          setVendors(data);
          break;
        }
        case 'analytics': {
          const data = await api.getManufacturingAnalytics();
          setMfgAnalytics(data);
          break;
        }
        case 'mrp': {
          setMrpLoading(true);
          try {
            const data = await api.getMaterialRequirementsPlan();
            setMrpData(data);
          } catch (err: any) {
            showToast(err.message || 'Failed to calculate Material Requirements Plan', 'error');
          } finally {
            setMrpLoading(false);
          }
          break;
        }
      }
    } catch (err: any) {
      if (key === 'materials' && materialsRequestId !== materialsRequestRef.current) return;
      loadedRef.current.delete(key); // allow retry on failure
      setDatasetErrors(previous => ({ ...previous, [key]: err?.message || `Unable to load manufacturing data: ${key}. Please retry.` }));
    }
  }, [mfgUnitFilter, materialSearch, showToast, batchSearchParam]);

  const fetchTabData = useCallback(async (tab: string) => {
    const needs = tabDataRequirements[tab] || [];
    await Promise.all(needs.map(key => fetchDataset(key)));
    setLoading(false);
    setRefreshing(false);
  }, [fetchDataset]);

  const loadMoreBatches = async () => {
    if (loadingBatchesRef.current || batchesPage >= batchesTotalPages) return;
    loadingBatchesRef.current = true;
    try {
      const nextPage = batchesPage + 1;
      const batchSearch = typeof batchSearchParam === 'string' ? batchSearchParam.trim() : '';
      const res = await api.getBatchProductions(nextPage, 50, batchSearch || undefined);
      if (res && res.data) {
        setBatches(prev => {
          const existingIds = new Set(prev.map(b => b._id));
          const newBatches = res.data.filter((b: any) => !existingIds.has(b._id));
          return [...prev, ...newBatches];
        });
        setBatchesPage(nextPage);
        setBatchPageError('');
      }
    } catch (err: any) {
      setBatchPageError(err?.message || 'Unable to load more production batches. Please retry.');
    } finally {
      loadingBatchesRef.current = false;
    }
  };

  const handleLoadMoreMaterials = async () => {
    if (loadingMoreMaterialsRef.current || !hasMoreMaterials) return;
    loadingMoreMaterialsRef.current = true;
    const requestId = materialsRequestRef.current;
    setLoadingMoreMaterials(true);
    try {
      const nextPage = materialsPage + 1;
      const res = await api.getRawMaterials(
        mfgUnitFilter === 'all' ? undefined : mfgUnitFilter,
        undefined,
        materialSearch ? materialSearch.trim() : undefined,
        nextPage,
        50
      );
      if (requestId !== materialsRequestRef.current) return;
      const list = Array.isArray(res) ? res : (res?.data || []);
      const totalP = res && !Array.isArray(res) && res.totalPages ? res.totalPages : 1;
      setMaterials(prev => {
        const existingIds = new Set(prev.map(m => String(m._id)));
        const nextItems = list.filter((m: any) => m && m._id && !existingIds.has(String(m._id)));
        return [...prev, ...nextItems];
      });
      setMaterialsPage(nextPage);
      setMaterialsTotalPages(totalP);
      setHasMoreMaterials(nextPage < totalP || list.length === 50);
      setMaterialPageError('');
    } catch (err: any) {
      if (requestId === materialsRequestRef.current) setMaterialPageError(err?.message || 'Unable to load more raw materials. Please retry.');
    } finally {
      loadingMoreMaterialsRef.current = false;
      setLoadingMoreMaterials(false);
    }
  };

  const handleLoadMoreBatches = useInfiniteScrollTrigger(loadMoreBatches, loading, batchesPage < batchesTotalPages);
  const triggerLoadMoreMaterials = useInfiniteScrollTrigger(handleLoadMoreMaterials, loading || loadingMoreMaterials, hasMoreMaterials);
  const fetchTabDataBackground = useCallback((tab: string) => {
    const needs = tabDataRequirements[tab] || [];
    needs.forEach(key => {
      if (!loadedRef.current.has(key)) {
        fetchDataset(key);
      }
    });
  }, [fetchDataset]);

  // On mount: fetch only the active tab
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
  const handleSaveMaterial = async () => {
    if (!rmName.trim()) {
      setRmError('Name is required.');
      return;
    }
    const targetStock = parseFloat(rmStockLevel);
    const isStockChanged = editingMaterialId && !isNaN(targetStock) && targetStock !== rmOriginalStockLevel;
    
    if (isStockChanged && !rmAdjustmentReason.trim()) {
      setRmError('Reason for stock adjustment is required.');
      return;
    }
    
    setRmError('');
    try {
      if (editingMaterialId) {
        if (isStockChanged) {
          await api.adjustRawMaterialStock(editingMaterialId, targetStock, rmAdjustmentReason.trim());
        }
        await api.updateRawMaterial(editingMaterialId, {
          name: rmName
          , materialType: rmMaterialType, packagingType: rmPackagingType, materialGrade: rmMaterialGrade, specification: rmSpecification.trim(),
          botanicalName: rmBotanicalName.trim(),
          acceptedScientificName: rmAcceptedScientificName.trim(), family: rmFamily.trim(), genus: rmGenus.trim(), species: rmSpecies.trim(), botanicalAuthority: rmBotanicalAuthority.trim(), taxonomicRank: rmTaxonomicRank.trim(), taxonomicStatus: rmTaxonomicStatus.trim(), botanicalSynonyms: rmBotanicalSynonyms, commonNames: rmCommonNames, taxonomySource: rmTaxonomySource.trim(), therapeuticUses: rmTherapeuticUses, rasa: rmRasa, virya: rmVirya.trim(), vipaka: rmVipaka.trim(), guna: rmGuna, dosage: rmDosage.trim(), botanicalDescription: rmBotanicalDescription.trim(),
          partUsed: rmPartUsed.trim(),
          unit: rmUnit,
          category: rmCategory,
          pharmacopoeialStandard: rmPharmacopoeialStandard,
          monographRef: rmMonographRef.trim(),
          isScheduleE1: rmIsScheduleE1,
          minReorder: Number(rmMinReorder) || 0,
          cleaningLossPercent: Number(rmCleaningLossPercent) || 0,
        });
      } else {
        await api.createRawMaterial({
          name: rmName
          , materialType: rmMaterialType, packagingType: rmPackagingType, materialGrade: rmMaterialGrade, specification: rmSpecification.trim(),
          botanicalName: rmBotanicalName.trim(),
          acceptedScientificName: rmAcceptedScientificName.trim(), family: rmFamily.trim(), genus: rmGenus.trim(), species: rmSpecies.trim(), botanicalAuthority: rmBotanicalAuthority.trim(), taxonomicRank: rmTaxonomicRank.trim(), taxonomicStatus: rmTaxonomicStatus.trim(), botanicalSynonyms: rmBotanicalSynonyms, commonNames: rmCommonNames, taxonomySource: rmTaxonomySource.trim(), therapeuticUses: rmTherapeuticUses, rasa: rmRasa, virya: rmVirya.trim(), vipaka: rmVipaka.trim(), guna: rmGuna, dosage: rmDosage.trim(), botanicalDescription: rmBotanicalDescription.trim(),
          partUsed: rmPartUsed.trim(),
          sku: rmSku.trim() || undefined,
          unit: rmUnit,
          category: rmCategory,
          pharmacopoeialStandard: rmPharmacopoeialStandard,
          monographRef: rmMonographRef.trim(),
          isScheduleE1: rmIsScheduleE1,
          minReorder: Number(rmMinReorder) || 0,
          cleaningLossPercent: Number(rmCleaningLossPercent) || 0,
        });
      }
      handleCloseMaterialModal();
      loadData();
    } catch (err: any) {
      setRmError(err.message || 'Failed to save material definition');
    }
  };

  const handleEditMaterial = (rm: RawMaterial) => {
    setEditingMaterialId(rm._id);
    setRmName(rm.name);
    setRmMaterialType((rm as any).materialType || ((isPackagingMaterial(rm) || rm.category === 'Packaging Material') ? 'packaging' : (rm.category === 'Excipient' ? 'excipient' : 'raw_material')));
    setRmPackagingType((rm as any).packagingType || '');
    setRmMaterialGrade((rm as any).materialGrade || '');
    setRmSpecification((rm as any).specification || '');
    setRmBotanicalName(rm.botanicalName || '');
    setRmAcceptedScientificName(rm.acceptedScientificName || ''); setRmFamily(rm.family || ''); setRmGenus(rm.genus || ''); setRmSpecies(rm.species || ''); setRmBotanicalAuthority(rm.botanicalAuthority || ''); setRmTaxonomicRank(rm.taxonomicRank || ''); setRmTaxonomicStatus(rm.taxonomicStatus || ''); setRmBotanicalSynonyms(rm.botanicalSynonyms || []); setRmCommonNames(rm.commonNames || []); setRmTaxonomySource(rm.taxonomySource || ''); setRmTherapeuticUses(rm.therapeuticUses || []); setRmRasa(rm.rasa || []); setRmVirya(rm.virya || ''); setRmVipaka(rm.vipaka || ''); setRmGuna(rm.guna || []); setRmDosage(rm.dosage || ''); setRmBotanicalDescription(rm.botanicalDescription || '');
    setRmPartUsed(rm.partUsed || '');
    setRmSku(rm.sku || '');
    setRmUnit(rm.unit);
    setRmCategory(rm.category || 'Dry Herb');
    setRmPharmacopoeialStandard(rm.pharmacopoeialStandard || 'API');
    setRmMonographRef(rm.monographRef || '');
    setRmIsScheduleE1(!!rm.isScheduleE1);
    setRmMinReorder(rm.minReorder !== undefined ? rm.minReorder.toString() : '0');
    setRmCleaningLossPercent(rm.cleaningLossPercent !== undefined ? rm.cleaningLossPercent.toString() : '0');
    const currentStock = (rm as any).stockLevel || 0;
    setRmStockLevel(currentStock.toString());
    setRmOriginalStockLevel(currentStock);
    setRmAdjustmentReason('');
    setRmError('');
    setMaterialModalVisible(true);
  };

  const handleCloseMaterialModal = () => {
    setRmName('');
    setRmMaterialType('raw_material');
    setRmPackagingType('');
    setRmMaterialGrade('');
    setRmSpecification('');
    setRmBotanicalName('');
    setRmAcceptedScientificName(''); setRmFamily(''); setRmGenus(''); setRmSpecies(''); setRmBotanicalAuthority(''); setRmTaxonomicRank(''); setRmTaxonomicStatus(''); setRmBotanicalSynonyms([]); setRmCommonNames([]); setRmTaxonomySource(''); setRmTherapeuticUses([]); setRmRasa([]); setRmVirya(''); setRmVipaka(''); setRmGuna([]); setRmDosage(''); setRmBotanicalDescription('');
    setRmPartUsed('');
    setRmSku('');
    setRmUnit('kg');
    setRmCategory('Dry Herb');
    setRmPharmacopoeialStandard('API');
    setRmMonographRef('');
    setRmIsScheduleE1(false);
    setRmMinReorder('10');
    setRmCleaningLossPercent('0');
    setEditingMaterialId(null);
    setRmStockLevel('');
    setRmOriginalStockLevel(0);
    setRmAdjustmentReason('');
    setRmError('');
    setMaterialModalVisible(false);
  };



  const handleVoidInward = (entryId: string) => {
    confirm({
      title: 'Void Stock Entry',
      description: 'Are you sure you want to void this stock entry? This will revert the raw stock inventory.',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteRawMaterialEntry(entryId);
          loadData();
        } catch (err: any) {
          showToast(err.message || 'Failed to void stock entry', 'error');
        }
      }
    });
  };

  // --- Handlers: BOM Formula ---
  const handleAddIngredientRow = () => {
    setBomIngredients([...bomIngredients, { rawMaterialId: '', qtyRequired: '', stageName: '', itemType: 'formulation' }]);
  };

  const handleRemoveIngredientRow = (index: number) => {
    setBomIngredients(bomIngredients.filter((_, idx) => idx !== index));
  };

  const handleIngredientChange = (index: number, key: 'rawMaterialId' | 'qtyRequired' | 'stageName' | 'itemType', value: string) => {
    const updated = bomIngredients.map((item, idx) => {
      if (idx === index) {
        return { ...item, [key]: value };
      }
      return item;
    });
    setBomIngredients(updated);
  };

  const handleStageChange = (index: number, key: 'name' | 'targetDurationDays', value: string) => {
    const updated = [...bomStages];
    updated[index][key] = value;
    setBomStages(updated);
  };

  const handleAddStageRow = () => {
    setBomStages([...bomStages, { name: '', targetDurationDays: '1' }]);
  };

  const handleRemoveStageRow = (index: number) => {
    if (bomStages.length <= 1) return;
    const updated = bomStages.filter((_, i) => i !== index);
    setBomStages(updated);
  };

  const handleSaveBOM = async () => {
    if (!selectedProdId || !bomYield) {
      setBomError('Finished product and standard batch size are required.');
      return;
    }
    const invalid = bomIngredients.some(ing => !ing.rawMaterialId || !ing.qtyRequired || isNaN(Number(ing.qtyRequired)));
    if (invalid) {
      setBomError('Please enter valid ingredients and quantities.');
      return;
    }
    const stageInvalid = bomStages.some(st => st.name.trim().length > 0 && (isNaN(Number(st.targetDurationDays)) || Number(st.targetDurationDays) <= 0));
    if (stageInvalid) {
      setBomError('Please enter valid target durations (in days) for all stages.');
      return;
    }
    setBomError('');

    const filteredStages = bomStages
      .filter(st => st.name.trim().length > 0)
      .map(st => ({
        name: st.name.trim(),
        targetDurationDays: parseFloat(st.targetDurationDays) || 1
      }));

    try {
      await api.configureBOM({
        productId: selectedProdId,
        batchYieldSize: Number(bomYield),
        ingredients: bomIngredients.map(ing => ({
          rawMaterialId: ing.rawMaterialId,
          qtyRequired: Number(ing.qtyRequired),
          itemType: ing.itemType || 'formulation',
          stageName: ing.stageName || ''
        })),
        isActive: bomIsActive,
        isDefault: bomIsDefault,
        recipeName: bomRecipeName.trim() || 'Standard Recipe',
        productionNotes: bomNotes.trim(),
        overheadCost: parseFloat(bomOverhead) || 0,
        stages: filteredStages,
        defaultProductionType: bomDefaultProductionType,
        defaultJobWorkMode: bomDefaultProductionType === 'job_work' ? bomDefaultJobWorkMode : 'none',
        defaultPackagingMode: bomDefaultProductionType === 'job_work' ? bomDefaultPackagingMode : 'self_packed',
        defaultJobWorkerId: bomDefaultProductionType === 'job_work' ? (bomDefaultJobWorkerId || null) : null
      });

      setSelectedProdId('');
      setBomYield('100');
      setBomIngredients([{ rawMaterialId: '', qtyRequired: '', stageName: '', itemType: 'formulation' }]);
      setBomIsActive(true);
      setBomIsDefault(true);
      setBomRecipeName('Standard Recipe');
      setBomNotes('');
      setBomOverhead('0');
      setBomDefaultProductionType('in_house');
      setBomDefaultJobWorkMode('none');
      setBomDefaultPackagingMode('self_packed');
      setBomDefaultJobWorkerId('');
      setBomStages([{ name: 'Packaging & Labeling', targetDurationDays: '1' }]);
      setEditingBomId(null);
      setBomModalVisible(false);
      loadData();
    } catch (err: any) {
      setBomError(err.message || 'Failed to configure recipe');
    }
  };

  const handleStartProduction = async () => {
    if (!prodProductId || !prodPlannedQty || !prodBatchNo.trim() || !prodManufacturingUnitId) {
      setProdError('Please fill in all launch requirements, including the manufacturing unit.');
      return;
    }
    setProdError('');
    try {
      let enabledYields = prodPlannedYields.filter(y => y.enabled && Number(y.plannedQty) > 0);
      // Deduplicate by productId (take first occurrence)
      const seenIds = new Set<string>();
      enabledYields = enabledYields.filter(y => {
        if (seenIds.has(y.productId)) return false;
        seenIds.add(y.productId);
        return true;
      });
      const payload: any = {
        productId: prodProductId,
        bomId: prodBomId || undefined,
        plannedQty: Number(prodPlannedQty),
        batchNo: prodBatchNo.trim().toUpperCase(),
        manufacturingUnitId: prodManufacturingUnitId,
        productionType: prodProductionType,
        jobWorkMode: prodProductionType === 'job_work' ? prodJobWorkMode : 'none',
        packagingMode: prodProductionType === 'in_house' ? 'self_packed' : prodPackagingMode,
        jobWorkerId: prodProductionType === 'job_work' ? (prodJobWorkerId || null) : null,
        jobWorkerName: prodProductionType === 'job_work' ? prodJobWorkerName : '',
        jobWorkerChallanRef: prodProductionType === 'job_work' ? prodJobWorkerChallanRef : '',
        shelfLifeMonths: parseInt(prodExpiryMonths, 10) || undefined,
        expiryDate: (() => {
          const months = parseInt(prodExpiryMonths, 10);
          if (!months || months <= 0) return undefined;
          const d = new Date();
          d.setMonth(d.getMonth() + months);
          return d.toISOString();
        })()
      };
      if (enabledYields.length > 0) {
        payload.plannedYields = enabledYields.map(y => ({
          productId: y.productId,
          plannedQty: Number(y.plannedQty),
          size: y.size
        }));
      }
      await api.startBatchProduction(payload);

      setProdProductId('');
      setProdBomId('');
      setProdPlannedQty('');
      setProdBatchNo('');
      setProdExpiryMonths('');
      setProdManufacturingUnitId('');
      setProdProductionType('in_house');
      setProdJobWorkMode('none');
      setProdPackagingMode('packed_by_vendor');
      setProdJobWorkerId('');
      setProdJobWorkerName('');
      setProdJobWorkerChallanRef('');
      setProdPlannedYields([]);
      setProductionModalVisible(false);
      loadData();
    } catch (err: any) {
      setProdError(err.message || 'Failed to launch production batch');
    }
  };

  const handleSaveUnit = async () => {
    if (!unitName.trim() || !unitCode.trim()) {
      setUnitError('Name and Code are required.');
      return;
    }
    setUnitError('');
    try {
      await api.createManufacturingUnit({
        name: unitName.trim(),
        code: unitCode.trim().toUpperCase(),
        addressLine1: unitAddress.trim(),
        city: unitCity.trim(),
        state: unitState.trim(),
        pincode: unitPincode.trim(),
        contactPerson: unitContact.trim(),
        phone: unitPhone.trim()
      });
      setUnitName('');
      setUnitCode('');
      setUnitAddress('');
      setUnitCity('');
      setUnitState('');
      setUnitPincode('');
      setUnitContact('');
      setUnitPhone('');
      setUnitModalVisible(false);
      loadData();
    } catch (err: any) {
      setUnitError(err.message || 'Failed to save manufacturing unit');
    }
  };

  const handleAddQcYieldRow = () => {
    setQcYields([...qcYields, { productId: '', actualYieldQty: '', packing: '1' }]);
  };

  const handleRemoveQcYieldRow = (index: number) => {
    if (qcYields.length <= 1) return;
    const updated = qcYields.filter((_, i) => i !== index);
    setQcYields(updated);
  };

  const handleQcYieldChange = (index: number, key: 'productId' | 'actualYieldQty' | 'packing', value: string) => {
    const updated = [...qcYields];
    updated[index][key] = value;
    setQcYields(updated);
    // Auto-calculate total yield from sum of split quantities
    const sum = updated.reduce((acc, y) => acc + (Number(y.actualYieldQty) || 0), 0);
    setQcYieldQty(String(sum || ''));
  };
  const handleQcYieldQtyChange = (val: string) => {
    setQcYieldQty(val);
    if (qcYields.length === 1) {
      setQcYields(prev => prev.map((y, idx) => idx === 0 ? { ...y, actualYieldQty: val } : y));
    }
  };

  const handleCompleteProduction = async () => {
    if (!selectedBatchRun) {
      setQcError('No active batch selected.');
      return;
    }
    if (!qcYieldQty || isNaN(Number(qcYieldQty)) || Number(qcYieldQty) <= 0) {
      setQcError('Please enter a valid positive number for Actual Output Yield Size.');
      return;
    }
    if (!qcWarehouseId) {
      setQcError('Target Storage Warehouse selection is mandatory.');
      return;
    }

    let yieldsPayload = undefined;
    if (qcEnableSplit) {
      const invalid = qcYields.some(y => !y.productId || !y.actualYieldQty || isNaN(Number(y.actualYieldQty)) || Number(y.actualYieldQty) < 0);
      if (invalid) {
        setQcError('Please enter valid product sizes and quantities for the split.');
        return;
      }
      yieldsPayload = qcYields.map(y => ({
        productId: y.productId,
        actualYieldQty: Number(y.actualYieldQty),
        packing: Number(y.packing) || 1
      }));
    }

    setQcError('');
    try {
      const payload: any = {
        actualYieldQty: Number(qcYieldQty),
        packing: Number(qcPacking) || undefined,
        qcNotes: qcNotes.trim(),
        yields: yieldsPayload,
        warehouseId: qcWarehouseId,
        jobWorkerCertificateRef: selectedBatchRun.productionType === 'job_work' ? qcJobWorkerCertificateRef.trim() : '',
        coaDocumentRef: selectedBatchRun.productionType === 'job_work' ? qcCoaDocumentRef.trim() : '',
        jobWorkCharges: selectedBatchRun.productionType === 'job_work' ? (parseFloat(qcJobWorkCharges) || 0) : 0
      };
      if (qcWasteQty) payload.wasteQty = Number(qcWasteQty);
      if (qcWasteReason.trim()) payload.wasteReason = qcWasteReason.trim();

      const result = await api.completeBatchProduction(selectedBatchRun._id, payload);
      const transferChallanNo = (result as any)?.challan?.challanNo;

      setSelectedBatchRun(null);
      showToast(`Batch completed! Transfer Challan (${transferChallanNo || 'N/A'}) created from the production house.`, 'success');
      setQcYieldQty('');
      setQcPacking('');
      setQcWarehouseId('');
      setQcWasteQty('');
      setQcWasteReason('');
      setQcNotes('');
      setQcJobWorkerCertificateRef('');
      setQcCoaDocumentRef('');
      setQcJobWorkCharges('');
      setQcEnableSplit(false);
      setQcYields([{ productId: '', actualYieldQty: '', packing: '1' }]);
      setQcModalVisible(false);
      loadData();
    } catch (err: any) {
      setQcError(err.message || 'Failed to complete batch QC');
    }
  };

  const handleCancelProduction = (batchId: string) => {
    confirm({
      title: 'Cancel Production Run',
      description: 'Are you sure you want to cancel this batch run? Consumed raw materials will be returned to stock.',
      destructive: true,
      iconName: 'close-circle',
      onConfirm: async () => {
        try {
          await api.cancelBatchProduction(batchId);
          loadData();
        } catch (err: any) {
          showToast(err.message || 'Failed to cancel production run', 'error');
        }
      }
    });
  };

  const handleAdvanceStage = (batchId: string, idx: number) => {
    setStageAction('advance');
    setStageBatchId(batchId);
    setStageIndex(idx);
    setStageOperator('Operator');
    setStageNotes('');
    setStageError('');
    setStageLossReason('');
    setStageDispensings([]);
    api.getMaterialDispensings(batchId).then(records => {
      setStageDispensings((records || []).filter((record: any) => Number(record.stageIndex) === idx));
    }).catch((err: any) => showToast(err?.message || 'Unable to load material dispensing history.', 'error'));

    const batch = batches.find(b => b._id === batchId);
    if (batch) {
      const stage = batch.stages[idx];
      const stageName = stage.name;
      const isPacking = stageName.trim().toLowerCase().includes('pack') || stageName.trim().toLowerCase().includes('label');
      setStageOutputYield(isPacking ? (batch.plannedQty ? batch.plannedQty.toString() : '10') : '');

      if (isPacking) {
        api.getProducts().then(prods => setProductsForYield(prods || [])).catch((err: any) => {
          showToast(err?.message || 'Unable to load products for yield calculation.', 'error');
        });
      } else {
        setStageYields([]);
      }

      const formulationBasis = (batch.bomSnapshot as any)?.formulationBasis || 100;
      const formulationBasisUnit = ((batch.bomSnapshot as any)?.formulationBasisUnit || 'ml').toLowerCase();
      const initialYields = (() => {
        if (!isPacking) return [];
        const mainPid = typeof batch.productId === 'string' ? batch.productId : (batch.productId as any)?._id || '';
        const allVariantPids = new Set<string>();
        if (mainPid) {
          allVariantPids.add(mainPid);
          (products || []).forEach(p => { if (p.parentId === mainPid) allVariantPids.add(p._id); });
        }
        const yieldMap = new Map<string, { actualYieldQty: number; packing: number; size: string }>();
        if ((batch as any).yields && (batch as any).yields.length > 0) {
          (batch as any).yields.forEach((y: any) => {
            const pid = typeof y.productId === 'string' ? y.productId : (y.productId as any)?._id || '';
            yieldMap.set(pid, { actualYieldQty: y.actualYieldQty || 0, packing: y.packing || 1, size: y.size || '' });
          });
        } else if ((batch as any).plannedYields && (batch as any).plannedYields.length > 0) {
          (batch as any).plannedYields.forEach((y: any) => {
            const pid = typeof y.productId === 'string' ? y.productId : (y.productId as any)?._id || '';
            yieldMap.set(pid, { actualYieldQty: y.plannedQty || 0, packing: 1, size: y.size || '' });
          });
        }
        return [...allVariantPids].map(pid => {
          const existing = yieldMap.get(pid);
          const prod = products.find(p => p._id === pid);
          return { productId: pid, actualYieldQty: existing?.actualYieldQty || 0, packing: existing?.packing || 1, size: existing?.size || prod?.size || '' };
        });
      })();
      setStageYields(initialYields);

      let scale = (batch.plannedQty || 0) / formulationBasis;
      const effectiveYields: any[] = isPacking ? initialYields : ((batch as any).plannedYields || []);
      if (effectiveYields.length > 0 && !isPacking) {
        let totalBatchVolume = 0;
        let allHaveSizes = true;
        for (const y of effectiveYields) {
          const sizeMl = parseSizeMl(y.size || '');
          if (sizeMl > 0) totalBatchVolume += sizeMl * (Number(y.plannedQty || y.actualYieldQty) || 0);
          else { allHaveSizes = false; break; }
        }
        if (allHaveSizes && totalBatchVolume > 0) {
          const totalInBasisUnit = formulationBasisUnit === 'l' ? totalBatchVolume / 1000 : totalBatchVolume;
          scale = totalInBasisUnit / formulationBasis;
        }
      }

      const ingredients = (batch.bomSnapshot?.ingredients || []).filter((ingredient: any) =>
        ingredient.stageName && ingredient.stageName.trim().toLowerCase() === stageName.trim().toLowerCase() &&
        (ingredient.itemType !== 'packaging' || (batch as any).packagingMode === 'self_packed')
      );
      const verifiedByMaterial = new Map<string, number>();
      (batch.ingredientsConsumed || []).forEach((consumed: any) => {
        if (consumed.stageIndex === null || consumed.stageIndex === undefined || Number(consumed.stageIndex) !== idx) return;
        const rmId = typeof consumed.rawMaterialId === 'string' ? consumed.rawMaterialId : consumed.rawMaterialId?._id || '';
        verifiedByMaterial.set(rmId, (verifiedByMaterial.get(rmId) || 0) + Number(consumed.qtyConsumed || 0));
      });
      const requiredByMaterial = new Map<string, any>();
      const totalOutputQty = initialYields.reduce((sum, yieldItem) => sum + Number(yieldItem.actualYieldQty || 0), 0) ||
        Number((batch as any).actualYieldQty || batch.plannedQty || 0);
      for (const ingredient of ingredients) {
        const rawMaterialId = typeof ingredient.rawMaterialId === 'string'
          ? ingredient.rawMaterialId
          : ingredient.rawMaterialId?._id || '';
        if (!rawMaterialId) continue;
        const itemType = ingredient.itemType || 'formulation';
        const requiredQty = itemType === 'packaging'
          ? Number(ingredient.qtyRequired || 0) * totalOutputQty
          : ((ingredient as any).qtyRequiredForBatch !== undefined && (ingredient as any).qtyRequiredForBatch !== null
            ? Number((ingredient as any).qtyRequiredForBatch)
            : Number(ingredient.qtyRequired || 0) * scale);
        const existing = requiredByMaterial.get(rawMaterialId) || {
          rawMaterialId, itemType, name: materials.find((material: any) => material._id === rawMaterialId)?.name || 'Unknown',
          unit: materials.find((material: any) => material._id === rawMaterialId)?.unit || 'kg',
          qtyRequiredPerUnit: Number(ingredient.qtyRequired || 0), requiredQty: 0
        };
        existing.requiredQty += requiredQty;
        requiredByMaterial.set(rawMaterialId, existing);
      }

      const computed: StageIngredient[] = [];
      for (const required of requiredByMaterial.values()) {
        let remaining = Math.max(0, required.requiredQty - (verifiedByMaterial.get(required.rawMaterialId) || 0));
        const reservations = ((batch as any).ingredientsReserved || []).filter((reservation: any) => {
          const reservedMaterialId = typeof reservation.rawMaterialId === 'string'
            ? reservation.rawMaterialId : reservation.rawMaterialId?._id || '';
          return reservedMaterialId === required.rawMaterialId &&
            (!reservation.stageName || reservation.stageName.trim().toLowerCase() === stageName.trim().toLowerCase()) &&
            Number(reservation.qtyReserved || 0) > 0.0001;
        });
        for (const reservation of reservations) {
          if (remaining <= 0.0001) break;
          const allocated = Math.min(remaining, Number(reservation.qtyReserved || 0));
          if (allocated <= 0.0001) continue;
          computed.push({
            rawMaterialId: required.rawMaterialId,
            rawMaterialEntryId: typeof reservation.rawMaterialEntryId === 'string'
              ? reservation.rawMaterialEntryId : reservation.rawMaterialEntryId?._id || '',
            lotNo: reservation.batchNo || '',
            qtyReserved: Number(reservation.qtyReserved || 0),
            name: required.name, unit: required.unit,
            qtyTheoretical: Number(allocated.toFixed(3)),
            actualQty: Number(allocated.toFixed(3)).toString(),
            wastage: '0', itemType: required.itemType,
            qtyRequiredPerUnit: required.qtyRequiredPerUnit,
            stockAvailable: Number(reservation.qtyReserved || 0)
          });
          remaining = Number((remaining - allocated).toFixed(3));
        }
        if (remaining > 0.0001) {
          computed.push({
            rawMaterialId: required.rawMaterialId, rawMaterialEntryId: '',
            lotNo: 'NO RESERVED LOT', qtyReserved: 0,
            name: required.name, unit: required.unit,
            qtyTheoretical: Number(remaining.toFixed(3)),
            actualQty: Number(remaining.toFixed(3)).toString(),
            wastage: '0', itemType: required.itemType,
            qtyRequiredPerUnit: required.qtyRequiredPerUnit,
            stockAvailable: 0
          });
        }
      }
      setStageIngredients(computed);
    } else {
      setStageIngredients([]);
    }
    setStageModalVisible(true);
  };

  const handleVerifyMaterialDispensing = async (dispensingId: string) => {
    if (!stageBatchId) return;
    try {
      await api.verifyMaterialDispensing(stageBatchId, dispensingId, stageNotes.trim());
      showToast('Material dispensing independently verified.', 'success');
      setStageModalVisible(false);
      setStageDispensings([]);
      setStageIngredients([]);
      await loadData();
    } catch (err: any) {
      setStageError(err.message || 'Unable to verify material dispensing. The reviewer must be different from the dispensing operator.');
    }
  };

  const handleSkipStage = (batchId: string, idx: number) => {
    setStageAction('skip');
    setStageBatchId(batchId);
    setStageIndex(idx);
    setStageOperator('Operator');
    setStageNotes('');
    setStageError('');
    setStageIngredients([]);
    setStageDispensings([]);
    setStageModalVisible(true);
  };

  const handleFailStage = (batchId: string, idx: number) => {
    setStageAction('fail');
    setStageBatchId(batchId);
    setStageIndex(idx);
    setStageOperator('QC Inspector');
    setStageNotes('');
    setStageError('');
    setStageIngredients([]);
    setStageDispensings([]);
    setStageModalVisible(true);
  };

  const handleSaveStageAction = async () => {
    if (!stageBatchId || stageIndex === null || !stageAction) return;
    if (!stageOperator.trim()) {
      setStageError('Operator name is required.');
      return;
    }
    const batch = batches.find(b => b._id === stageBatchId);
    const stage = batch?.stages[stageIndex || 0];
    const isPacking = (stage?.name || '').trim().toLowerCase().includes('pack') || (stage?.name || '').trim().toLowerCase().includes('label');

    const hasWastage = stageIngredients.some(si => parseFloat(si.wastage) > 0);
    if (hasWastage && !stageLossReason.trim()) {
      setStageError(isPacking 
        ? 'Please provide a reason for the extra damage / mismatched quantity of packaging materials.'
        : 'Loss / Wastage reason is required when there is a process loss.'
      );
      return;
    }

    // Check stock sufficiency for packaging materials
    if (isPacking) {
      const shortItems = stageIngredients
        .filter(si => si.itemType === 'packaging')
        .filter(si => {
          const needed = parseFloat(si.actualQty) || si.qtyTheoretical || 0;
          return (si.stockAvailable || 0) < needed;
        });
      if (shortItems.length > 0) {
        const msg = shortItems.map(si => `${si.name}: need ${(parseFloat(si.actualQty) || si.qtyTheoretical).toFixed(1)} ${si.unit}, have ${si.stockAvailable}`).join('\n');
        setStageError(`Insufficient packaging stock:\n${msg}`);
        return;
      }
    }

    // Volume validation: total yield volume must not exceed available batch volume
    if (isPacking && stageYields.length > 0) {
      const totalVolumeMl = stageYields.reduce((s, y) => {
        const prod = productsForYield.find(p => p._id === y.productId);
        return s + parseSizeMl(y.size || prod?.size || '') * (y.actualYieldQty || 0);
      }, 0);
      const availableMl = (() => {
        if (!batch) return 0;
        const py = (batch as any).plannedYields;
        if (py && py.length > 0) {
          return py.reduce((s: number, y: any) => {
            return s + parseSizeMl(y.size || '') * (y.plannedQty || 0);
          }, 0);
        }
        const qty = batch.plannedQty || 0;
        const unit = ((batch.bomSnapshot as any)?.formulationBasisUnit || 'ml').toLowerCase();
        const basisVolMl = unit === 'l' ? qty * 1000 : qty;
        const basis = (batch.bomSnapshot as any)?.formulationBasis || 100;
        return basis > 0 ? (basisVolMl / basis) * basis : 0;
      })();
      if (availableMl > 0 && totalVolumeMl > availableMl * 1.02) {
        setStageError(`Volume exceeded! Yield total ${totalVolumeMl} ml exceeds available ${availableMl} ml by ${(totalVolumeMl - availableMl).toFixed(0)} ml. Reduce bottle qty or adjust sizes.`);
        return;
      }
    }

    if ((stageAction === 'skip' || stageAction === 'fail') && !stageNotes.trim()) {
      setStageError(`Justification / failure reason is required when ${stageAction === 'fail' ? 'rejecting the batch' : 'skipping a stage'}.`);
      return;
    }
    setStageError('');

    try {
      if (stageAction === 'advance') {
        setCurrentInProgressStage({ batchId: stageBatchId, stageIndex: stageIndex });
      }
      let statusVal = 'completed';
      if (stageAction === 'skip') statusVal = 'skipped';
      if (stageAction === 'fail') statusVal = 'failed';

      if (stageAction === 'advance') {
        const currentRecords = await api.getMaterialDispensings(stageBatchId);
        const recordsForStage = (currentRecords || []).filter((record: any) => Number(record.stageIndex) === stageIndex);
        setStageDispensings(recordsForStage);
        const pendingRecords = recordsForStage.filter((record: any) => record.status === 'pending_verification');
        if (pendingRecords.length > 0) {
          setStageError('Material dispensing is awaiting independent verification. A different authorized user must verify the pending record before this stage can be completed.');
          return;
        }
        if (stageIngredients.length > 0) {
          const issueLines = stageIngredients.filter(si => (parseFloat(si.actualQty) || 0) > 0);
          if (issueLines.length === 0) {
            setStageError('Enter a positive weighed quantity for at least one reserved stock lot.');
            return;
          }
          const missingLot = issueLines.find(si => !si.rawMaterialEntryId || !si.lotNo || si.lotNo === 'NO RESERVED LOT');
          if (missingLot) {
            setStageError('A required material has no eligible batch reservation. Resolve the reservation before dispensing.');
            return;
          }
          const overReserved = issueLines.find(si => (parseFloat(si.actualQty) || 0) > Number(si.qtyReserved || 0) + 0.0001);
          if (overReserved) {
            setStageError('Weighed quantity exceeds the remaining reserved quantity for lot ' + (overReserved.lotNo || '') + '.');
            return;
          }
          const items = issueLines.map(si => ({
            rawMaterialId: si.rawMaterialId,
            rawMaterialEntryId: si.rawMaterialEntryId,
            qtyDispensed: Number((parseFloat(si.actualQty) || 0).toFixed(2)),
            qtyWasted: Number((parseFloat(si.wastage) || 0).toFixed(2)),
            wastageReason: (parseFloat(si.wastage) || 0) > 0 ? stageLossReason.trim() : '',
            unit: si.unit
          }));
          await api.createMaterialDispensing(stageBatchId, stageIndex, items);
          const refreshed = await api.getMaterialDispensings(stageBatchId);
          setStageDispensings((refreshed || []).filter((record: any) => Number(record.stageIndex) === stageIndex));
          showToast('Dispensing record submitted. Independent verification is required before stage completion.', 'success');
          return;
        }
      }
      const yieldsPayload = stageYields.length > 0 ? stageYields.map(y => ({
        productId: y.productId,
        actualYieldQty: y.actualYieldQty,
        packing: y.packing || 1,
        size: y.size || ''
      })) : undefined;
      await api.advanceStage(stageBatchId, stageIndex, {
        status: statusVal,
        completedBy: stageOperator.trim(),
        notes: stageNotes.trim(),
        lossReason: stageLossReason.trim(),
        ...(isPacking && stageOutputYield && !yieldsPayload ? { actualYieldQty: parseFloat(stageOutputYield) || 0 } : {}),
        ...(stageAction === 'advance' && yieldsPayload ? { yields: yieldsPayload } : {}),
      });
      setStageAction(null);
      setStageBatchId(null);
      setStageIndex(null);
      setStageOperator('Operator');
      setStageNotes('');
      setStageIngredients([]);
      setStageYields([]);
      setProductsForYield([]);
      setCurrentInProgressStage(null);
      setStageModalVisible(false);
      loadData();
    } catch (err: any) {
      setCurrentInProgressStage(null);
      setStageError(err.message || 'Failed to update stage');
    }
  };

  const handleStageIngredientChange = (index: number, field: 'wastage' | 'actualQty', value: string) => {
    setStageIngredients(prev => {
      const updated = [...prev];
      const item = updated[index];
      if (field === 'actualQty') {
        // User is editing "Taken from Stock" — auto-compute wastage as (actual - theoretical)
        const actualVal = parseFloat(value) || 0;
        const wastageVal = Math.max(0, actualVal - item.qtyTheoretical);
        updated[index] = { 
          ...item, 
          actualQty: value,
          wastage: wastageVal > 0 ? wastageVal.toFixed(3) : '0'
        };
      } else if (field === 'wastage') {
        // User is editing "Process Loss" — do NOT change actualQty.
        // Wastage is tracked independently as loss that occurred during the process.
        // The "Taken from Stock" remains whatever the user already set.
        updated[index] = {
          ...item,
          wastage: value,
        };
      } else {
        updated[index] = { ...item, [field]: value };
      }
      return updated;
    });
  };

  // Compute packaging material requirements per yield product using each product's BOM
  /** Parse a size string out of a material name, e.g. "200 ML Bottle" → 200, "450ML" → 450 */
  function parseSizeFromName(name: string): number {
    const s = (name || '').toLowerCase().trim();
    // Match patterns like "200ml", "200 ml", "200 ML", "200mL" etc.
    const m = s.match(/(\d+)\s*(ml|l)\b/);
    if (m) return parseFloat(m[1]) * (m[2] === 'l' ? 1000 : 1);
    // Also match just a number followed by ml
    const m2 = s.match(/(\d+)\s*ml/);
    if (m2) return parseFloat(m2[1]);
    return 0;
  }

  function computePackagingFromYields(ylds: { productId: string; actualYieldQty: number; size?: string }[], batch: any, existingPkg: any[]) {
    const pkgMap: Record<string, { rawMaterialId: string; name: string; unit: string; qtyTheoretical: number; qtyRequiredPerUnit: number; itemType: string; stockAvailable: number }> = {};
    for (const y of ylds) {
      if (!y.productId || !y.actualYieldQty) continue;
      // Determine the yield's size in ml for matching
      const yieldSizeMl = (() => {
        const prod = productsForYield.find(p => p._id === y.productId);
        return parseSizeMl(y.size || prod?.size || '');
      })();
      // Find BOM for this yield product
      let bom = boms.find(b => b.productId === y.productId || (b.productId as any)?._id === y.productId);
      if (!bom) {
        continue; // No BOM means no packaging requirement — user needs to set up BOM
      }
      const bomIngs = (bom as any).ingredients || [];
      const pkgIngs = bomIngs.filter((i: any) => i.itemType === 'packaging');
      for (const ing of pkgIngs) {
        const rmId = typeof ing.rawMaterialId === 'string' ? ing.rawMaterialId : (ing.rawMaterialId as any)?._id || '';
        const rm = materials.find(r => r._id === rmId);
        // Try to match packaging material by size: only apply to yields that match
        const matSizeMl = parseSizeFromName(rm?.name || '');
        // If the packaging material has a discernible size and the yield has a different size, skip
        if (matSizeMl > 0 && yieldSizeMl > 0 && Math.abs(matSizeMl - yieldSizeMl) > 1) {
          continue;
        }
        pkgMap[rmId] = {
          rawMaterialId: rmId,
          name: rm?.name || 'Unknown',
          unit: rm?.unit || 'pcs',
          qtyTheoretical: (pkgMap[rmId]?.qtyTheoretical || 0) + (ing.qtyRequired || 0) * y.actualYieldQty,
          qtyRequiredPerUnit: ing.qtyRequired || 0,
          itemType: 'packaging',
          stockAvailable: (rm as any)?.stockLevel || 0,
        };
      }
    }
    // Merge with existing packaging items (preserve user edits to actualQty/wastage)
    const result = existingPkg.filter(si => si.itemType !== 'packaging');
    for (const [, pkg] of Object.entries(pkgMap)) {
      const thStr = pkg.qtyTheoretical.toFixed(3);
      const th = parseFloat(thStr);
      const existing = existingPkg.find(si => si.itemType === 'packaging' && si.rawMaterialId === pkg.rawMaterialId);
      const existingVal = existing ? parseFloat(existing.actualQty) : 0;
      const preserveEdit = existing && Math.abs(existingVal - th) > 0.001;
      result.push({
        ...pkg,
        qtyTheoretical: th,
        actualQty: preserveEdit ? existing.actualQty : thStr,
        wastage: preserveEdit ? (existing.wastage || '0') : '0',
      });
    }
    return result;
  }

  const recalcPkgFromYields = (ylds: { productId: string; actualYieldQty: number }[], batch: any) => {
    setStageIngredients(prev => computePackagingFromYields(ylds, batch, prev));
  };

  const handleYieldQtyChange = (yIdx: number, val: string) => {
    setStageYields(prev => {
      const updated = [...prev];
      updated[yIdx] = { ...updated[yIdx], actualYieldQty: parseFloat(val) || 0 };
      // Recalculate packaging materials based on new yields
      const batch = batches.find(b => b._id === stageBatchId);
      if (batch) recalcPkgFromYields(updated, batch);
      return updated;
    });
  };

  const addYieldRow = () => {
    setShowYieldProductPicker(true);
  };

  const selectYieldProduct = (prod: any) => {
    setShowYieldProductPicker(false);
    setStageYields(prev => {
      const updated = [...prev, { productId: prod._id, actualYieldQty: 0, packing: 1, size: prod.size || '', productName: prod.name }];
      const batch = batches.find(b => b._id === stageBatchId);
      if (batch) recalcPkgFromYields(updated, batch);
      return updated;
    });
  };

  const removeYieldRow = (yIdx: number) => {
    setStageYields(prev => {
      const updated = prev.filter((_, i) => i !== yIdx);
      const batch = batches.find(b => b._id === stageBatchId);
      if (batch) recalcPkgFromYields(updated, batch);
      return updated;
    });
  };

  const handleOutputYieldChange = (yieldVal: string) => {
    setStageOutputYield(yieldVal);
  };

  const handleOpenGenealogy = async (type: 'batch' | 'material', id: string) => {
    try {
      setGenealogySearchQuery('');
      setGenealogySearchError('');
      setGenealogyType(type);
      setGenealogyLoading(true);
      setGenealogyModalVisible(true);
      const data = type === 'batch'
        ? await api.getBatchGenealogy(id)
        : await api.getRawMaterialGenealogy(id);
      setGenealogyData(data);
    } catch (err: any) {
      showToast(err.message || 'Failed to load genealogy data', 'error');
      setGenealogyModalVisible(false);
    } finally {
      setGenealogyLoading(false);
    }
  };

  const handleExecuteGenealogySearch = async () => {
    if (!genealogySearchQuery.trim()) return;
    try {
      setGenealogyLoading(true);
      setGenealogySearchError('');
      const res = await api.searchGenealogy(genealogySearchQuery.trim());
      if (res.type === 'batch') {
        setGenealogyType('batch');
        setGenealogyData(res.data);
      } else {
        setGenealogyType('material');
        setGenealogyData(res.data);
      }
    } catch (err: any) {
      setGenealogySearchError(err.message || 'No genealogy record found matching that search query');
    } finally {
      setGenealogyLoading(false);
    }
  };

  const handleUploadBatchDoc = async (batchId: string) => {
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*,application/pdf';
      input.onchange = async (e: any) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const dataUrl = reader.result as string;
              // Upload file once to Cloudinary and link it to batch
              const uploadRes = await api.uploadFile(dataUrl, file.name);
              await api.addDocument('batch', batchId, {
                name: uploadRes.name,
                url: uploadRes.url
              });
              loadData();
            } catch (err: any) {
              showToast(err.message || 'Failed to upload document', 'error');
            }
          };
          reader.readAsDataURL(file);
        } catch (err: any) {
          showToast('Failed to read file', 'error');
        }
      };
      input.click();
    } else {
      Alert.prompt(
        'Attach Document',
        'Enter document or certificate URL:',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Attach',
            onPress: async (url?: string) => {
              if (!url) return;
              try {
                await api.addDocument('batch', batchId, { name: 'Attached Certificate', url });
                loadData();
              } catch (err: any) {
                showToast(err.message || 'Failed to attach document', 'error');
              }
            }
          }
        ]
      );
    }
  };

  const handleDeleteBatchDoc = (batchId: string, url: string) => {
    confirm({
      title: 'Delete Document',
      description: 'Are you sure you want to delete this document?',
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteDocument('batch', batchId, url);
          loadData();
        } catch (err: any) {
          showToast(err.message || 'Failed to delete document', 'error');
        }
      }
    });
  };

  const handleTrace = async () => {
    if (!traceBatchNo.trim()) return;
    try {
      setTraceLoading(true);
      setTraceModalVisible(true);
      const data = await api.traceBatch(traceBatchNo.trim().toUpperCase());
      setTraceResult(data);
    } catch (err: any) {
      showToast(err.message || 'Trace lookup failed', 'error');
      setTraceModalVisible(false);
    } finally {
      setTraceLoading(false);
    }
  };

  const handleOpenBMR = async (batchId: string) => {
    try {
      setLoadingBmr(true);
      const report = await api.getBMRReport(batchId);
      setBmrReport(report);
      setBmrModalVisible(true);
    } catch (err: any) {
      showToast(err.message || 'Failed to retrieve batch manufacturing record.', 'error');
    } finally {
      setLoadingBmr(false);
    }
  };

  const handleOpenBatchCockpit = async (batchId: string) => {
    setBatchCockpitVisible(true);
    setBatchCockpitLoading(true);
    setBatchCockpitData(null);
    try {
      const data = await api.getBatchLifecycleCockpit(batchId);
      setBatchCockpitData(data);
    } catch (err: any) {
      showToast(err.message || 'Failed to load batch lifecycle evidence.', 'error');
      setBatchCockpitVisible(false);
    } finally {
      setBatchCockpitLoading(false);
    }
  };

  const handleOpenCoA = async (batchId: string) => {
    try {
      setLoadingCoa(true);
      const coa = await api.getBatchCoA(batchId);
      setCoaData(coa);
      setCoaModalVisible(true);
    } catch (err: any) {
      showToast(err.message || 'Failed to retrieve Certificate of Analysis.', 'error');
    } finally {
      setLoadingCoa(false);
    }
  };

  const handlePrintBMR = () => {
    if (Platform.OS === 'web') {
      window.print();
    } else {
      showToast('BMR Report formatted. Ready for printing!', 'success');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'in_progress': return colors.primary;
      case 'qc_hold': return colors.warning;
      case 'completed': return colors.success;
      case 'cancelled': return colors.danger;
      case 'rejected': return colors.danger;
      default: return colors.text.muted;
    }
  };
  const matchingBom = prodBomId
    ? boms.find(b => b._id === prodBomId)
    : boms.find(b => {
      const bPid = b.productId && typeof b.productId === 'object' ? b.productId._id : b.productId;
      return bPid === prodProductId;
    });

  const plannedVal = computedTotalQty;
  let previewIngredients: { name: string; qtyNeeded: number; unit: string; available: number; ratioLabel: string; itemType: 'formulation' | 'packaging' }[] = [];
  const isDirectPurchaseJobWork = prodProductionType === 'job_work' && prodJobWorkMode === 'direct_purchase';
  const showFormulationPreview = !isDirectPurchaseJobWork;
  const showPackagingPreview = prodPackagingMode === 'self_packed';
  const enabledYields = prodPlannedYields.filter(y => y.enabled && Number(y.plannedQty) > 0);
  const isMultiSize = enabledYields.length > 0;

  // Legacy volume helper retained for stage-yield and packaging workflows.
  const parseSizeMl = (sizeStr: string): number => {
    const s = (sizeStr || '').toLowerCase().trim();
    const numMatch = s.match(/([\d.]+)/);
    if (!numMatch) return 0;
    const numVal = parseFloat(numMatch[1]);
    if (isNaN(numVal) || numVal <= 0) return 0;
    if (s.includes('l') && !s.includes('ml')) return numVal * 1000;
    return numVal;
  };

  const normalizeFormulaUnit = (unit: string): string => {
    const value = String(unit || '').trim().toLowerCase().replace(/\./g, '');
    const aliases: Record<string, string> = {
      milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
      litre: 'l', litres: 'l', liter: 'l', liters: 'l',
      gram: 'g', grams: 'g', gm: 'g', gms: 'g',
      kilogram: 'kg', kilograms: 'kg', kilo: 'kg', kilos: 'kg',
      piece: 'pc', pieces: 'pc', unit: 'pc', units: 'pc', each: 'pc', no: 'pc', nos: 'pc',
      tablet: 'pc', tablets: 'pc', tab: 'pc', tabs: 'pc',
      capsule: 'pc', capsules: 'pc', cap: 'pc', caps: 'pc', vati: 'pc', pills: 'pc'
    };
    return aliases[value] || value;
  };
  const parseFormulaSize = (sizeStr: string) => {
    const match = String(sizeStr || '').trim().toLowerCase().match(/^([0-9]+(?:\.[0-9]+)?)\s*([a-z.]+)$/i);
    if (!match) return null;
    const unit = normalizeFormulaUnit(match[2]);
    const definitions: Record<string, { dimension: string; factor: number }> = {
      ml: { dimension: 'volume', factor: 1 }, l: { dimension: 'volume', factor: 1000 },
      g: { dimension: 'mass', factor: 1 }, kg: { dimension: 'mass', factor: 1000 },
      pc: { dimension: 'count', factor: 1 }, pcs: { dimension: 'count', factor: 1 }
    };
    const definition = definitions[unit];
    const value = Number(match[1]);
    if (!definition || !Number.isFinite(value) || value <= 0) return null;
    return { dimension: definition.dimension, baseValue: value * definition.factor };
  };

  let formulaConversionError = '';
  let convertedFormulaScale = 0;
  if (matchingBom && Number.isFinite(plannedVal) && plannedVal > 0) {
    const basis = Number((matchingBom as any).formulationBasis || 100);
    const basisUnit = normalizeFormulaUnit((matchingBom as any).formulationBasisUnit || 'ml');
    const definitions: Record<string, { dimension: string; factor: number }> = {
      ml: { dimension: 'volume', factor: 1 }, l: { dimension: 'volume', factor: 1000 },
      g: { dimension: 'mass', factor: 1 }, kg: { dimension: 'mass', factor: 1000 },
      pc: { dimension: 'count', factor: 1 }, pcs: { dimension: 'count', factor: 1 }
    };
    const basisDefinition = definitions[basisUnit];
    if (!Number.isFinite(basis) || basis <= 0 || !basisDefinition) {
      formulaConversionError = 'The selected BOM has an invalid formulation basis unit.';
    } else if (basisDefinition.dimension === 'count') {
      convertedFormulaScale = plannedVal / basis;
    } else {
      let totalOutputBase = 0;
      let conversionValid = true;
      if (isMultiSize) {
        for (const y of enabledYields) {
          const parsed = parseFormulaSize(y.size || '');
          if (!parsed || parsed.dimension !== basisDefinition.dimension) {
            conversionValid = false;
            break;
          }
          totalOutputBase += parsed.baseValue * Number(y.plannedQty);
        }
      } else {
        const selectedProduct = products.find(p => p._id === prodProductId);
        const parsed = parseFormulaSize(selectedProduct?.size || '');
        if (!parsed || parsed.dimension !== basisDefinition.dimension) conversionValid = false;
        else totalOutputBase = parsed.baseValue * plannedVal;
      }
      if (!conversionValid || totalOutputBase <= 0) {
        formulaConversionError = 'Selected product size must have a valid unit compatible with the BOM basis (' + basisUnit + ').';
      } else {
        convertedFormulaScale = totalOutputBase / (basis * basisDefinition.factor);
      }
    }
  }
  const formulaConversionValid = !formulaConversionError && convertedFormulaScale > 0;

  if (matchingBom && !isNaN(plannedVal) && plannedVal > 0 && (showFormulationPreview || showPackagingPreview)) {
    const FORMULATION_BASIS = (matchingBom as any).formulationBasis || 100;
    const FORMULATION_BASIS_UNIT = ((matchingBom as any).formulationBasisUnit || 'ml').toLowerCase();
    const scale = convertedFormulaScale;

    const getAvailable = (ingId: string) => {
      if (prodManufacturingUnitId) {
        return entries
          .filter(e => {
            const eRmId = typeof e.rawMaterialId === 'object' ? (e.rawMaterialId as any)._id || (e.rawMaterialId as any) : e.rawMaterialId;
            const eWhId = typeof (e as any).warehouseId === 'object' ? (e as any).warehouseId?._id : (e as any).warehouseId;
            return String(eRmId) === String(ingId) && String(eWhId) === String(prodManufacturingUnitId);
          })
          .reduce((sum, e) => sum + (e.qty || 0), 0);
      }
      const mat = materials.find(m => m._id === ingId);
      return mat ? (mat.stockLevel || 0) : 0;
    };

    if (isMultiSize) {
      // Use the same converted output-to-BOM-basis ratio as the server.
      const overallScale = convertedFormulaScale;

      // Formulation preview (when user provides raw materials)
      const formulationItems: typeof previewIngredients = [];
      if (showFormulationPreview && formulaConversionValid) {
        const formulationMap = new Map<string, { name: string; qtyNeeded: number; unit: string; available: number; ratioLabel: string; itemType: 'formulation' }>();
        for (const ing of matchingBom.ingredients) {
          const ingId = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId._id : ing.rawMaterialId;
          const mat = materials.find(m => m._id === ingId);
          const isPkg = ing.itemType === 'packaging' || (mat && isPackagingMaterial(mat));
          if (isPkg) continue;
          
          const qtyNeeded = ing.qtyRequired * overallScale;
          const key = ingId || ing.rawMaterialId.toString();
          const ingName = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.name : 'Unknown';
          const ingUnit = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.unit : 'kg';
          const ratioLabel = `${ing.qtyRequired} ${ingUnit} per ${FORMULATION_BASIS} ${FORMULATION_BASIS_UNIT.toUpperCase()}`;
          
          formulationMap.set(key, { name: ingName, qtyNeeded, unit: ingUnit, available: getAvailable(ingId), ratioLabel, itemType: 'formulation' });
        }
        formulationItems.push(...formulationMap.values());
      }

      // Packaging preview (when self-packed)
      const packagingItems: typeof previewIngredients = [];
      if (showPackagingPreview) {
        const packagingMap = new Map<string, { name: string; qtyNeeded: number; unit: string; available: number; ratioLabel: string; itemType: 'packaging' }>();
        for (const yieldItem of enabledYields) {
          const childBom = boms.find(b => {
            const bPid = b.productId && typeof b.productId === 'object' ? (b.productId as any)._id : b.productId;
            return bPid === yieldItem.productId;
          });
          if (!childBom) continue;
          for (const ing of childBom.ingredients) {
            const ingId = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId._id : ing.rawMaterialId;
            const mat = materials.find(m => m._id === ingId);
            const isPkg = ing.itemType === 'packaging' || (mat && isPackagingMaterial(mat));
            if (!isPkg) continue;
            const qtyNeeded = ing.qtyRequired * Number(yieldItem.plannedQty);
            const key = ingId || ing.rawMaterialId.toString();
            if (packagingMap.has(key)) {
              packagingMap.get(key)!.qtyNeeded += qtyNeeded;
            } else {
              const ingName = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.name : 'Unknown';
              const ingUnit = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.unit : 'pcs';
              const ratioLabel = `${ing.qtyRequired} ${ingUnit}/unit`;
              packagingMap.set(key, { name: ingName, qtyNeeded, unit: ingUnit, available: getAvailable(ingId), ratioLabel, itemType: 'packaging' });
            }
          }
        }
        packagingItems.push(...packagingMap.values());
      }

      previewIngredients = [...formulationItems, ...packagingItems];
    } else {
      // Single-size: ingredients from the parent BOM, filtered by preview flags
      previewIngredients = matchingBom.ingredients
        .filter(ing => {
          const ingId = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId._id : ing.rawMaterialId;
          const mat = materials.find(m => m._id === ingId);
          const isPkg = ing.itemType === 'packaging' || (mat && isPackagingMaterial(mat));
          if (isPkg) return showPackagingPreview;
          return showFormulationPreview && formulaConversionValid;
        })
        .map(ing => {
          const ingId = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId._id : ing.rawMaterialId;
          const ingName = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.name : 'Unknown Raw Material';
          const ingUnit = ing.rawMaterialId && typeof ing.rawMaterialId === 'object' ? ing.rawMaterialId.unit : 'kg';
          const mat = materials.find(m => m._id === ingId);
          const isPkg = ing.itemType === 'packaging' || (mat && isPackagingMaterial(mat));
          const qtyNeeded = isPkg ? ing.qtyRequired * plannedVal : ing.qtyRequired * scale;
          const ratioLabel = isPkg 
            ? `${ing.qtyRequired} ${ingUnit}/unit`
            : `${ing.qtyRequired} ${ingUnit} per ${FORMULATION_BASIS} ${FORMULATION_BASIS_UNIT.toUpperCase()}`;
          return {
            name: ingName,
            qtyNeeded,
            unit: ingUnit,
            available: getAvailable(ingId),
            ratioLabel,
            itemType: isPkg ? 'packaging' : 'formulation'
          };
        });
    }
  }
  if (loading) {
    return <View style={styles.screen} />;
  }

  const materialQuery = materialSearch.trim().toLowerCase();
  const filteredMaterials = materials.filter(rm => {
    const searchableValues = [
      rm.name,
      rm.sku,
      rm.category,
      rm.materialType,
      rm.botanicalName,
      rm.acceptedScientificName,
      rm.partUsed,
      ...(Array.isArray(rm.commonNames) ? rm.commonNames : []),
      ...(Array.isArray(rm.botanicalSynonyms) ? rm.botanicalSynonyms : [])
    ];
    const matchText = !materialQuery || searchableValues.some(value =>
      String(value || '').toLowerCase().includes(materialQuery)
    );
    if (!matchText) return false;
    if (stockFilter === 'low') {
      return (rm.stockLevel || 0) < (Number(rm.minReorder) || 0);
    }
    if (stockFilter === 'in_stock') {
      return (rm.stockLevel || 0) > 0;
    }
    return true;
  });

  const filteredEntries = entries.filter(e => {
    const name = e.rawMaterialId && typeof e.rawMaterialId === 'object' ? e.rawMaterialId.name : '';
    const matchText = name.toLowerCase().includes(materialSearch.toLowerCase()) ||
      (e.batchNo || '').toLowerCase().includes(materialSearch.toLowerCase());
    return matchText;
  });

  const handleCreateProductionPlansFromMRP = async (productIds?: string[]) => {
    try {
      setMrpCreatingPlan(true);
      const res = await api.createProductionPlansFromMRP(productIds);
      showToast(res.message || 'Draft production plan created successfully!', 'success');
      loadedRef.current.delete('batches');
    } catch (err: any) {
      showToast(err.message || 'Failed to create production plan', 'error');
    } finally {
      setMrpCreatingPlan(false);
    }
  };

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
          <Ionicons name="search-outline" size={14} color="#fff" />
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
                  console.log('Trace fetch error', e);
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

      {/* ── Modals (extracted into focused components) ─────────────────────────── */}

      <ManufacturingUnitModal
        visible={unitModalVisible}
        unitName={unitName} setUnitName={setUnitName}
        unitCode={unitCode} setUnitCode={setUnitCode}
        unitAddress={unitAddress} setUnitAddress={setUnitAddress}
        unitCity={unitCity} setUnitCity={setUnitCity}
        unitState={unitState} setUnitState={setUnitState}
        unitPincode={unitPincode} setUnitPincode={setUnitPincode}
        unitContact={unitContact} setUnitContact={setUnitContact}
        unitPhone={unitPhone} setUnitPhone={setUnitPhone}
        unitError={unitError}
        onClose={() => setUnitModalVisible(false)}
        onSave={handleSaveUnit}
      />

      <RawMaterialModal
        visible={materialModalVisible}
        editingMaterialId={editingMaterialId}
        rmName={rmName} setRmName={setRmName}
        rmMaterialType={rmMaterialType} setRmMaterialType={setRmMaterialType}
        rmPackagingType={rmPackagingType} setRmPackagingType={setRmPackagingType}
        rmMaterialGrade={rmMaterialGrade} setRmMaterialGrade={setRmMaterialGrade}
        rmSpecification={rmSpecification} setRmSpecification={setRmSpecification}
        rmBotanicalName={rmBotanicalName} setRmBotanicalName={setRmBotanicalName}
        rmAcceptedScientificName={rmAcceptedScientificName} setRmAcceptedScientificName={setRmAcceptedScientificName}
        rmFamily={rmFamily} setRmFamily={setRmFamily}
        rmGenus={rmGenus} setRmGenus={setRmGenus}
        rmSpecies={rmSpecies} setRmSpecies={setRmSpecies}
        rmBotanicalAuthority={rmBotanicalAuthority} setRmBotanicalAuthority={setRmBotanicalAuthority}
        rmTaxonomicRank={rmTaxonomicRank} setRmTaxonomicRank={setRmTaxonomicRank}
        rmTaxonomicStatus={rmTaxonomicStatus} setRmTaxonomicStatus={setRmTaxonomicStatus}
        rmBotanicalSynonyms={rmBotanicalSynonyms} setRmBotanicalSynonyms={setRmBotanicalSynonyms}
        rmCommonNames={rmCommonNames} setRmCommonNames={setRmCommonNames}
        rmTaxonomySource={rmTaxonomySource} setRmTaxonomySource={setRmTaxonomySource}
        rmTherapeuticUses={rmTherapeuticUses} setRmTherapeuticUses={setRmTherapeuticUses}
        rmRasa={rmRasa} setRmRasa={setRmRasa}
        rmVirya={rmVirya} setRmVirya={setRmVirya}
        rmVipaka={rmVipaka} setRmVipaka={setRmVipaka}
        rmGuna={rmGuna} setRmGuna={setRmGuna}
        rmDosage={rmDosage} setRmDosage={setRmDosage}
        rmBotanicalDescription={rmBotanicalDescription} setRmBotanicalDescription={setRmBotanicalDescription}
        rmPartUsed={rmPartUsed} setRmPartUsed={setRmPartUsed}
        rmSku={rmSku}
        rmUnit={rmUnit} setRmUnit={setRmUnit}
        rmCategory={rmCategory} setRmCategory={setRmCategory}
        rmPharmacopoeialStandard={rmPharmacopoeialStandard} setRmPharmacopoeialStandard={setRmPharmacopoeialStandard}
        rmMonographRef={rmMonographRef} setRmMonographRef={setRmMonographRef}
        rmIsScheduleE1={rmIsScheduleE1} setRmIsScheduleE1={setRmIsScheduleE1}
        rmMinReorder={rmMinReorder} setRmMinReorder={setRmMinReorder}
        rmCleaningLossPercent={rmCleaningLossPercent} setRmCleaningLossPercent={setRmCleaningLossPercent}
        rmError={rmError}
        rmStockLevel={rmStockLevel} setRmStockLevel={setRmStockLevel}
        rmOriginalStockLevel={rmOriginalStockLevel}
        rmAdjustmentReason={rmAdjustmentReason} setRmAdjustmentReason={setRmAdjustmentReason}
        onClose={handleCloseMaterialModal}
        onSave={handleSaveMaterial}
      />

      <BOMModal
        visible={bomModalVisible}
        editingBomId={editingBomId}
        selectedProdId={selectedProdId} setSelectedProdId={setSelectedProdId}
        bomYield={bomYield} setBomYield={setBomYield}
        bomIngredients={bomIngredients}
        bomError={bomError}
        bomIsActive={bomIsActive} setBomIsActive={setBomIsActive}
        bomIsDefault={bomIsDefault} setBomIsDefault={setBomIsDefault}
        bomRecipeName={bomRecipeName} setBomRecipeName={setBomRecipeName}
        bomNotes={bomNotes} setBomNotes={setBomNotes}
        bomOverhead={bomOverhead} setBomOverhead={setBomOverhead}
        bomDefaultProductionType={bomDefaultProductionType} setBomDefaultProductionType={setBomDefaultProductionType}
        bomDefaultJobWorkMode={bomDefaultJobWorkMode} setBomDefaultJobWorkMode={setBomDefaultJobWorkMode}
        bomDefaultPackagingMode={bomDefaultPackagingMode} setBomDefaultPackagingMode={setBomDefaultPackagingMode}
        bomDefaultJobWorkerId={bomDefaultJobWorkerId} setBomDefaultJobWorkerId={setBomDefaultJobWorkerId}
        bomStages={bomStages}
        products={products}
        materials={materials}
        vendors={vendors}
        onClose={() => setBomModalVisible(false)}
        onSave={handleSaveBOM}
        onAddIngredient={handleAddIngredientRow}
        onRemoveIngredient={handleRemoveIngredientRow}
        onIngredientChange={handleIngredientChange}
        onAddStage={handleAddStageRow}
        onRemoveStage={handleRemoveStageRow}
        onStageChange={handleStageChange}
      />

      <LaunchBatchModal
        visible={productionModalVisible}
        products={products}
        vendors={vendors}
        manufacturingUnits={manufacturingUnits}
        boms={boms}
        materials={materials}
        prodProductId={prodProductId} setProdProductId={setProdProductId}
        prodBomId={prodBomId} setProdBomId={setProdBomId}
        prodPlannedQty={prodPlannedQty} setProdPlannedQty={setProdPlannedQty}
        prodBatchNo={prodBatchNo} setProdBatchNo={setProdBatchNo}
        prodExpiryMonths={prodExpiryMonths} setProdExpiryMonths={setProdExpiryMonths}
        prodProductionType={prodProductionType} setProdProductionType={setProdProductionType}
        prodJobWorkMode={prodJobWorkMode} setProdJobWorkMode={setProdJobWorkMode}
        prodPackagingMode={prodPackagingMode} setProdPackagingMode={setProdPackagingMode}
        prodJobWorkerId={prodJobWorkerId} setProdJobWorkerId={setProdJobWorkerId}
        prodJobWorkerName={prodJobWorkerName} setProdJobWorkerName={setProdJobWorkerName}
        prodJobWorkerChallanRef={prodJobWorkerChallanRef} setProdJobWorkerChallanRef={setProdJobWorkerChallanRef}
        prodManufacturingUnitId={prodManufacturingUnitId} setProdManufacturingUnitId={setProdManufacturingUnitId}
        prodError={prodError}
        formulaConversionError={formulaConversionError}
        computedTotalQty={computedTotalQty}
        prodPlannedYields={prodPlannedYields} setProdPlannedYields={setProdPlannedYields}
        previewIngredients={previewIngredients}
        onClose={() => setProductionModalVisible(false)}
        onLaunch={handleStartProduction}
      />

      <QCSignoffModal
        visible={qcModalVisible}
        selectedBatchRun={selectedBatchRun}
        warehouses={warehouses}
        products={products}
        qcYieldQty={qcYieldQty} setQcYieldQty={handleQcYieldQtyChange}
        qcPacking={qcPacking} setQcPacking={setQcPacking}
        qcWasteQty={qcWasteQty} setQcWasteQty={setQcWasteQty}
        qcWasteReason={qcWasteReason} setQcWasteReason={setQcWasteReason}
        qcNotes={qcNotes} setQcNotes={setQcNotes}
        qcJobWorkerCertificateRef={qcJobWorkerCertificateRef} setQcJobWorkerCertificateRef={setQcJobWorkerCertificateRef}
        qcCoaDocumentRef={qcCoaDocumentRef} setQcCoaDocumentRef={setQcCoaDocumentRef}
        qcJobWorkCharges={qcJobWorkCharges} setQcJobWorkCharges={setQcJobWorkCharges}
        qcWarehouseId={qcWarehouseId} setQcWarehouseId={setQcWarehouseId}
        qcError={qcError}
        qcEnableSplit={qcEnableSplit} setQcEnableSplit={setQcEnableSplit}
        qcYields={qcYields}
        onClose={() => setQcModalVisible(false)}
        onComplete={handleCompleteProduction}
        onAddQcYieldRow={handleAddQcYieldRow}
        onRemoveQcYieldRow={handleRemoveQcYieldRow}
        onQcYieldChange={handleQcYieldChange}
      />

      <FinishedProductQcModal
        visible={qcWorkflowVisible}
        batch={qcWorkflowBatch}
        onClose={() => setQcWorkflowVisible(false)}
        onCompleted={() => {
          setQcWorkflowVisible(false);
          setQcWorkflowBatch(null);
          loadedRef.current.delete('batches');
          fetchDataset('batches');
        }}
      />

      <BatchLifecycleCockpitModal
        visible={batchCockpitVisible}
        loading={batchCockpitLoading}
        data={batchCockpitData}
        onClose={() => setBatchCockpitVisible(false)}
      />
      <BMRReportModal
        visible={bmrModalVisible}
        loadingBmr={loadingBmr}
        bmrReport={bmrReport}
        onClose={() => setBmrModalVisible(false)}
        onPrint={handlePrintBMR}
      />

      <CoAModal
        visible={coaModalVisible}
        loadingCoa={loadingCoa}
        coaData={coaData}
        onClose={() => setCoaModalVisible(false)}
      />

      <PharmacopoeiaModal
        visible={pharmacopoeiaModalVisible}
        onClose={() => setPharmacopoeiaModalVisible(false)}
        onRefreshMaterials={() => fetchDataset('materials')}
        showToast={showToast}
      />

      {/* ── Genealogy / Trace / Stage Modals ────────────────── */}
      <StockTraceModal
        visible={traceModalVisible}
        traceLoading={traceLoading}
        traceResult={traceResult}
        traceBatchNo={traceBatchNo}
        traceSearch={traceSearch}
        setTraceSearch={setTraceSearch}
        traceSubTab={traceSubTab}
        setTraceSubTab={setTraceSubTab}
        isDesktop={isDesktop}
        onClose={() => setTraceModalVisible(false)}
        isIntegerQty={isIntegerQty}
      />

      {/* ======================================================== */}
      {/* MODAL 9: STAGE ADVANCE / SKIP CONFIRMATION */}
      {/* ======================================================== */}
      <Modal visible={stageModalVisible} transparent animationType="fade" onRequestClose={() => { setStageModalVisible(false); setStageIngredients([]); setStageDispensings([]); setStageYields([]); setProductsForYield([]); setShowYieldProductPicker(false); }}>
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalBackdrop} onPress={() => { setStageModalVisible(false); setStageIngredients([]); setStageDispensings([]); setStageYields([]); setProductsForYield([]); setShowYieldProductPicker(false); }} />
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {stageAction === 'advance' ? 'Complete Manufacturing Stage' : 'Skip Manufacturing Stage'}
              </Text>
              <TouchableOpacity onPress={() => { setStageModalVisible(false); setStageIngredients([]); setStageDispensings([]); setStageYields([]); setProductsForYield([]); setShowYieldProductPicker(false); }}>
                <Ionicons name="close" size={20} color={colors.text.primary} />
              </TouchableOpacity>
            </View>
            {stageError ? <Text style={styles.modalError}>{stageError}</Text> : null}
            <ScrollView style={styles.modalForm}>
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginBottom: 12 }}>
                {stageAction === 'advance'
                  ? 'Confirm that this production stage has been successfully processed and completed.'
                  : 'Specify the justification reason for bypassing this manufacturing step.'}
              </Text>

              <FormField label="Operator / Signoff By" required>
                <TextInput
                  style={styles.input}
                  placeholder="Enter operator or supervisor name"
                  placeholderTextColor={colors.text.muted}
                  value={stageOperator}
                  onChangeText={setStageOperator}
                />
              </FormField>

              <Text style={styles.inputLabel}>
                {stageAction === 'advance' ? 'Process Notes / Observations (Optional)' : 'Reason for Skipping *'}
              </Text>
              <TextInput
                style={[styles.input, { height: 80, paddingVertical: Spacing.sm }]}
                placeholder={stageAction === 'advance' ? "e.g. Temperature stable, mixing completed in 40 mins" : "e.g. Stage not required for this specific formulation run"}
                placeholderTextColor={colors.text.muted}
                value={stageNotes}
                onChangeText={setStageNotes}
                multiline
                numberOfLines={3}
              />

              {stageAction === 'advance' && stageBatchId && (() => {
                const batch = batches.find(b => b._id === stageBatchId);
                if (!batch) return null;
                const stage = batch.stages[stageIndex || 0];
                if (!stage) return null;
                const isPacking = stage.name.trim().toLowerCase().includes('pack') || stage.name.trim().toLowerCase().includes('label');
                if (!isPacking) return null;
                return (
                  <View style={{ marginTop: 12, marginBottom: 12 }}>
                    <Text style={[styles.inputLabel, { color: colors.primary }]}>Production Yields (Bottle Split) *</Text>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.sm }}>
                      Set the actual bottle sizes and quantities filled. Packaging material requirements auto-update.
                    </Text>
                    {stageYields.map((y, yIdx) => {
                      const prod = productsForYield.find(p => p._id === y.productId);
                      return (
                        <View key={y.productId + yIdx} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, backgroundColor: colors.bg.card, borderRadius: Radius.sm, padding: Spacing.sm, borderWidth: 1, borderColor: colors.border }}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{prod?.name || 'Unknown'}</Text>
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{y.size || prod?.size || ''}</Text>
                          </View>
                          <TextInput
                            style={{ ...Typography.body, width: 80, height: 36, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, fontWeight: '600', color: colors.text.primary, textAlign: 'center', backgroundColor: colors.bg.primary }}
                            keyboardType="numeric"
                            value={y.actualYieldQty > 0 ? String(y.actualYieldQty) : ''}
                            onChangeText={v => handleYieldQtyChange(yIdx, v)}
                            placeholder="0"
                            placeholderTextColor={colors.text.muted}
                          />
                          <TouchableOpacity onPress={() => removeYieldRow(yIdx)} style={{ padding: Spacing.xs }}>
                            <Ionicons name="close-circle" size={20} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      );
                    })}
                    <WorkspaceButton label="Add Product / Size" icon="add-circle-outline" onPress={addYieldRow} variant="secondary" style={{ marginBottom: Spacing.xs }} />
                    {stageYields.length > 0 && (() => {
                      const totalUnits = stageYields.reduce((s, y) => s + (y.actualYieldQty || 0), 0);
                      const totalVolumeMl = stageYields.reduce((s, y) => {
                        const prod = productsForYield.find(p => p._id === y.productId);
                        return s + parseSizeMl(y.size || prod?.size || '') * (y.actualYieldQty || 0);
                      }, 0);
                      // Available volume = sum of planned yields × sizes
                      const batch2 = batches.find(b => b._id === stageBatchId);
                      const availableMl = (() => {
                        if (!batch2) return 0;
                        const py = (batch2 as any).plannedYields;
                        if (py && py.length > 0) {
                          return py.reduce((s: number, y: any) => {
                            return s + parseSizeMl(y.size || '') * (y.plannedQty || 0);
                          }, 0);
                        }
                        // Fallback: if single product, use plannedQty converted from basis unit
                        const qty = batch2.plannedQty || 0;
                        const unit = ((batch2.bomSnapshot as any)?.formulationBasisUnit || 'ml').toLowerCase();
                        const basisVolMl = unit === 'l' ? qty * 1000 : qty;
                        const basis = (batch2.bomSnapshot as any)?.formulationBasis || 100;
                        return basis > 0 ? (basisVolMl / basis) * basis : 0;
                      })();
                      const overVolume = availableMl > 0 && totalVolumeMl > availableMl;
                      return (
                        <View style={{ marginBottom: Spacing.xs }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                            <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>
                              Total: <Text style={{ fontWeight: '600', color: colors.primary }}>{totalUnits} units</Text>
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.xs }}>
                            <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                              Volume: <Text style={{ fontWeight: '600', color: overVolume ? colors.danger : colors.success }}>{totalVolumeMl} ml</Text>
                            </Text>
                            <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                              / {availableMl} ml available
                            </Text>
                            {overVolume && (
                              <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.danger }}>
                                 Over by {(totalVolumeMl - availableMl).toFixed(0)} ml
                              </Text>
                            )}
                          </View>
                        </View>
                      );
                    })()}
                  </View>
                );
              })()}

              {/* Product picker for adding yield items — only show size variants of the batch's main product */}
              {showYieldProductPicker && (() => {
                const batchP = batches.find(b => b._id === stageBatchId);
                const mainProdId = typeof batchP?.productId === 'string' ? batchP.productId : (batchP?.productId as any)?._id || '';
                const variantIds = new Set<string>();
                if (mainProdId) {
                  variantIds.add(mainProdId);
                  productsForYield.forEach(p => { if (p.parentId === mainProdId) variantIds.add(p._id); });
                }
                const availableVariants = productsForYield.filter(p => variantIds.has(p._id) && !stageYields.some(y => y.productId === p._id));
                return (
                  <View style={{ marginTop: Spacing.sm, marginBottom: 12, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.sm, borderWidth: 1, borderColor: colors.border }}>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>Select Product / Size</Text>
                    <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                      {availableVariants.map(prod => (
                        <TouchableOpacity
                          key={prod._id}
                          onPress={() => selectYieldProduct(prod)}
                          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border + '60' }}
                        >
                          <View>
                            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{prod.name}</Text>
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{prod.size || ''}</Text>
                          </View>
                          <Ionicons name="add" size={18} color={colors.primary} />
                        </TouchableOpacity>
                      ))}
                      {availableVariants.length === 0 && (
                        <Text style={{ ...Typography.bodySm, color: colors.text.muted, padding: Spacing.sm }}>All sizes added</Text>
                      )}
                    </ScrollView>
                    <TouchableOpacity onPress={() => setShowYieldProductPicker(false)} style={{ alignSelf: 'flex-end', padding: Spacing.xs, marginTop: Spacing.xs }}>
                      <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>Close</Text>
                    </TouchableOpacity>
                  </View>
                );
              })()}

              {stageAction === 'advance' && stageIngredients.length > 0 && (
                <View style={{ marginTop: Spacing.md }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.xs }}>
                    <Ionicons name="flask-outline" size={16} color={colors.primary} />
                    <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>
                      Raw Materials Added at This Stage
                    </Text>
                  </View>
                  <Text style={{ ...Typography.caption, color: colors.text.secondary, marginBottom: 12 }}>
                    Theoretical qty is auto-calculated from your formula. Enter the actual qty used — wastage is computed automatically.
                  </Text>
                  {stageIngredients.map((si, siIdx) => {
                    const actual = parseFloat(si.actualQty) || 0;
                    const theoretical = si.qtyTheoretical || 0;
                    const wastageNum = parseFloat(si.wastage) || 0;
                    const wastePct = theoretical > 0 ? ((wastageNum / theoretical) * 100).toFixed(1) : '0';
                    const isOverUsed = actual > theoretical * 1.01;
                    const isLoss = wastageNum > 0;
                    return (
                      <View
                        key={si.rawMaterialId + siIdx}
                        style={{
                          backgroundColor: colors.bg.card,
                          borderRadius: Radius.md,
                          padding: 12,
                          marginBottom: 12,
                          borderWidth: 1,
                          borderColor: isLoss ? colors.warning + '60' : colors.border,
                          borderLeftWidth: 4,
                          borderLeftColor: isLoss ? colors.warning : colors.success,
                        }}
                      >
                        {/* Header */}
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>{si.name}</Text>
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: 2 }}>Reserved lot: {si.lotNo || 'No reserved lot'} · Reserved: {si.qtyReserved || 0} {si.unit}</Text>
                            <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 1 }}>
                              Formula standard: <Text style={{ fontWeight: '600', color: colors.primary }}>{theoretical.toFixed(3)} {si.unit}</Text>
                            </Text>
                            {si.stockAvailable !== undefined && (
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: 2 }}>
                                <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Reserved:</Text>
                                <Text style={{ ...Typography.caption, fontWeight: '600', color: (si.stockAvailable || 0) >= theoretical ? colors.success : colors.danger }}>
                                  {si.stockAvailable} {si.unit}
                                </Text>
                                {(si.stockAvailable || 0) < theoretical && (
                                  <Text style={{ ...Typography.eyebrow, color: colors.danger }}> Short by {(theoretical - (si.stockAvailable || 0)).toFixed(2)}</Text>
                                )}
                              </View>
                            )}
                          </View>
                          {isLoss ? (
                            <View style={{ backgroundColor: colors.warning + '20', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.xs }}>
                              <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.warning }}>{wastePct}% process loss</Text>
                            </View>
                          ) : (
                            <View style={{ backgroundColor: colors.success + '20', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.xs }}>
                              <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.success }}>No loss</Text>
                            </View>
                          )}
                        </View>

                        {/* Two input fields side by side */}
                        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>
                               Weighed / issued ({si.unit})
                            </Text>
                            <TextInput
                              style={[styles.input, { height: 44, marginBottom: 0, borderColor: isOverUsed ? colors.danger : colors.border, fontWeight: '600' }]}
                              keyboardType="decimal-pad"
                              value={si.actualQty}
                              onChangeText={v => handleStageIngredientChange(siIdx, 'actualQty', v)}
                              placeholderTextColor={colors.text.muted}
                              placeholder={theoretical.toFixed(3)}
                            />
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: 2 }}>Submitted for independent stock issue</Text>
                            {isOverUsed && (
                              <Text style={{ ...Typography.eyebrow, color: colors.danger, marginTop: 2 }}> More than formula qty</Text>
                            )}
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ ...Typography.caption, color: colors.warning, marginBottom: Spacing.xs, fontWeight: '600' }}>
                               Process Loss ({si.unit})
                            </Text>
                            <TextInput
                              style={[styles.input, { height: 44, marginBottom: 0, borderColor: isLoss ? colors.warning + '80' : colors.border }]}
                              keyboardType="decimal-pad"
                              value={si.wastage}
                              onChangeText={v => handleStageIngredientChange(siIdx, 'wastage', v)}
                              placeholderTextColor={colors.text.muted}
                              placeholder="0"
                            />
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: 2 }}>Evaporation / spill / cleaning</Text>
                          </View>
                        </View>

                        {/* Output preview bar */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.sm, borderWidth: 1, borderColor: colors.border, flexWrap: 'wrap' }}>
                          <Text style={{ ...Typography.caption, color: colors.text.muted }}>Deducted:</Text>
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>{parseFloat(si.actualQty) || 0} {si.unit}</Text>
                          <Text style={{ ...Typography.caption, color: colors.text.muted }}>  −  Lost:</Text>
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.warning }}>{parseFloat(si.wastage) || 0} {si.unit}</Text>
                          <Text style={{ ...Typography.caption, color: colors.text.muted }}>  =  Into product:</Text>
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>
                            {Math.max(0, (parseFloat(si.actualQty) || 0) - (parseFloat(si.wastage) || 0)).toFixed(3)} {si.unit}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                  {stageIngredients.some(si => parseFloat(si.wastage) > 0) && (
                    <View style={{ marginBottom: Spacing.sm }}>
                      <Text style={[styles.inputLabel, { color: colors.warning }]}>Loss / Wastage Reason *</Text>
                      <TextInput
                        style={[styles.input, { height: 70, paddingVertical: Spacing.sm }]}
                        placeholder="e.g. Boiling evaporation, cleaning loss during Kwath preparation..."
                        placeholderTextColor={colors.text.muted}
                        value={stageLossReason}
                        onChangeText={setStageLossReason}
                        multiline
                        numberOfLines={2}
                      />
                    </View>
                  )}
                </View>
              )}
              {stageAction === 'advance' && stageDispensings.length > 0 && (
                <View style={{ marginTop: 12, padding: 10, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>Material dispensing history</Text>
                  {stageDispensings.map((record: any) => (
                    <View key={record._id} style={{ paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{record.dispensingNo} · {String(record.status || '').replace('_', ' ').toUpperCase()}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.secondary }}>{(record.items || []).map((item: any) => item.materialName + ' ' + item.qtyDispensed + ' ' + item.unit + (item.lotNo ? ' · ' + item.lotNo : '')).join(', ')}</Text>
                      {record.status === 'pending_verification' && (
                        <TouchableOpacity style={{ marginTop: 6, alignSelf: 'flex-start', backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: Spacing.sm, borderRadius: Radius.sm }} onPress={() => handleVerifyMaterialDispensing(record._id)}>
                          <Text style={{ ...Typography.caption, color: '#FFFFFF', fontWeight: '600' }}>Verify as independent reviewer</Text>
                        </TouchableOpacity>
                      )}
                      {record.status === 'verified' && <Text style={{ ...Typography.caption, color: colors.success, marginTop: Spacing.xs }}>Verified by {record.verifiedByName || 'recorded reviewer'}</Text>}
                    </View>
                  ))}
                </View>
              )}
              {stageAction === 'advance' && stageIngredients.length === 0 && (
                <View style={{ marginTop: 12, padding: 10, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
                  <Text style={{ ...Typography.bodySm, color: colors.text.secondary, flex: 1 }}>
                    All required material quantities are already verified, or no materials are assigned to this stage. You may complete the stage.
                  </Text>
                </View>
              )}
            </ScrollView>
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => { setStageModalVisible(false); setStageIngredients([]); setStageYields([]); setProductsForYield([]); setShowYieldProductPicker(false); }}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.submitBtn, stageAction === 'skip' ? { backgroundColor: colors.warning } : null]}
                onPress={handleSaveStageAction}
              >
                <Text style={styles.submitBtnText}>
                  {stageAction === 'advance' ? (stageIngredients.length > 0 ? 'Submit Dispensing for Verification' : 'Complete Stage') : 'Skip Stage'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Confirm Delete Raw Material / Ingredient Modal */}
      <ConfirmDeleteModal
        visible={deleteConfirmModalVisible}
        rawMaterial={materialToDelete}
        onClose={() => {
          setDeleteConfirmModalVisible(false);
          setMaterialToDelete(null);
        }}
        onConfirmDelete={handleConfirmDeleteMaterial}
      />
    </View>
  );
}

