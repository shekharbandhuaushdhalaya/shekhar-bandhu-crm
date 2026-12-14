

import { useState, useRef } from 'react';
import { useWindowDimensions } from 'react-native';

import { useTheme, useStyles } from '../../../utils/themeContext';

import { useToast } from '../../../utils/ToastContext';
import { useConfirm } from '../../../utils/ConfirmContext';

import { RawMaterial, RawMaterialEntry, BillOfMaterials, BatchProduction, Product, Vendor, Warehouse, ManufacturingUnit, MrpResponse } from '../../../utils/api';
import type {
  BMRReport,
  BatchGenealogy,
  BatchLifecycleCockpit,
  CertificateOfAnalysis,
  ManufacturingAnalytics,
  RawMaterialGenealogy,
  TraceResult,
} from '../../../utils/api';

import type { StageIngredient } from '../../manufacturing/manufacturingTypes';

import { createStyles } from '../../manufacturing/manufacturingStyles';

import type { ManufacturingTab } from '../../../constants/manufacturingTabs';

export function useManufacturingState({ activeTab, batchSearchParam }: { activeTab: ManufacturingTab; batchSearchParam?: string }) {
const { colors } = useTheme();
const styles = useStyles(createStyles);
const { confirm } = useConfirm();
const { width: winWidth } = useWindowDimensions();
const { showToast } = useToast();
const [mrpData, setMrpData] = useState<MrpResponse | null>(null);
const [mrpLoading, setMrpLoading] = useState(false);
const [mrpCreatingPlan, setMrpCreatingPlan] = useState(false);
const [loading, setLoading] = useState(true);
const [refreshing, setRefreshing] = useState(false);
const [datasetErrors, setDatasetErrors] = useState<Record<string, string>>({});
const [batchPageError, setBatchPageError] = useState('');
const [materialPageError, setMaterialPageError] = useState('');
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
const [mfgAnalytics, setMfgAnalytics] = useState<ManufacturingAnalytics | null>(null);
const [bmrReport, setBmrReport] = useState<BMRReport | null>(null);
const [bmrModalVisible, setBmrModalVisible] = useState(false);
const [loadingBmr, setLoadingBmr] = useState(false);
const [coaData, setCoaData] = useState<CertificateOfAnalysis | null>(null);
const [coaModalVisible, setCoaModalVisible] = useState(false);
const [loadingCoa, setLoadingCoa] = useState(false);
const [batchCockpitData, setBatchCockpitData] = useState<BatchLifecycleCockpit | null>(null);
const [batchCockpitVisible, setBatchCockpitVisible] = useState(false);
const [batchCockpitLoading, setBatchCockpitLoading] = useState(false);
const [materialModalVisible, setMaterialModalVisible] = useState(false);
const [deleteConfirmModalVisible, setDeleteConfirmModalVisible] = useState(false);
const [materialToDelete, setMaterialToDelete] = useState<RawMaterial | null>(null);
const [pharmacopoeiaModalVisible, setPharmacopoeiaModalVisible] = useState(false);
const [bomModalVisible, setBomModalVisible] = useState(false);
const [productionModalVisible, setProductionModalVisible] = useState(false);
const [qcModalVisible, setQcModalVisible] = useState(false);
const [qcWorkflowBatch, setQcWorkflowBatch] = useState<BatchProduction | null>(null);
const [qcWorkflowVisible, setQcWorkflowVisible] = useState(false);
const [genealogyModalVisible, setGenealogyModalVisible] = useState(false);
const [genealogyData, setGenealogyData] = useState<BatchGenealogy | RawMaterialGenealogy | null>(null);
const [genealogyLoading, setGenealogyLoading] = useState(false);
const [genealogyType, setGenealogyType] = useState<'batch' | 'material'>('batch');
const [genealogySearchQuery, setGenealogySearchQuery] = useState('');
const [genealogySearchError, setGenealogySearchError] = useState('');
const [traceModalVisible, setTraceModalVisible] = useState(false);
const [traceBatchNo, setTraceBatchNo] = useState('');
const [traceResult, setTraceResult] = useState<TraceResult | null>(null);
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
const [materialSearch, setMaterialSearch] = useState('');
const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'in_stock'>('all');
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
const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});
const loadedRef = useRef<Set<string>>(new Set());
const prevTabRef = useRef(activeTab);
const prevBatchSearchRef = useRef(batchSearchParam);
const inventoryDebounceRef = useRef<NodeJS.Timeout | null>(null);
  return { colors, styles, confirm, winWidth, showToast, batchSearchParam, mrpData, setMrpData, mrpLoading, setMrpLoading, mrpCreatingPlan, setMrpCreatingPlan, loading, setLoading, refreshing, setRefreshing, datasetErrors, setDatasetErrors, batchPageError, setBatchPageError, materialPageError, setMaterialPageError, materials, setMaterials, materialsPage, setMaterialsPage, materialsTotalPages, setMaterialsTotalPages, loadingMoreMaterials, setLoadingMoreMaterials, hasMoreMaterials, setHasMoreMaterials, loadingMoreMaterialsRef, materialsRequestRef, entries, setEntries, boms, setBoms, batches, setBatches, batchesPage, setBatchesPage, batchesTotalPages, setBatchesTotalPages, loadingBatchesRef, products, setProducts, vendors, setVendors, warehouses, setWarehouses, qcWarehouseId, setQcWarehouseId, manufacturingUnits, setManufacturingUnits, prodManufacturingUnitId, setProdManufacturingUnitId, expiryAlerts, setExpiryAlerts, mfgAnalytics, setMfgAnalytics, bmrReport, setBmrReport, bmrModalVisible, setBmrModalVisible, loadingBmr, setLoadingBmr, coaData, setCoaData, coaModalVisible, setCoaModalVisible, loadingCoa, setLoadingCoa, batchCockpitData, setBatchCockpitData, batchCockpitVisible, setBatchCockpitVisible, batchCockpitLoading, setBatchCockpitLoading, materialModalVisible, setMaterialModalVisible, deleteConfirmModalVisible, setDeleteConfirmModalVisible, materialToDelete, setMaterialToDelete, pharmacopoeiaModalVisible, setPharmacopoeiaModalVisible, bomModalVisible, setBomModalVisible, productionModalVisible, setProductionModalVisible, qcModalVisible, setQcModalVisible, qcWorkflowBatch, setQcWorkflowBatch, qcWorkflowVisible, setQcWorkflowVisible, genealogyModalVisible, setGenealogyModalVisible, genealogyData, setGenealogyData, genealogyLoading, setGenealogyLoading, genealogyType, setGenealogyType, genealogySearchQuery, setGenealogySearchQuery, genealogySearchError, setGenealogySearchError, traceModalVisible, setTraceModalVisible, traceBatchNo, setTraceBatchNo, traceResult, setTraceResult, traceLoading, setTraceLoading, traceSubTab, setTraceSubTab, traceSearch, setTraceSearch, expandedMaterials, setExpandedMaterials, currentInProgressStage, setCurrentInProgressStage, stageAction, setStageAction, stageBatchId, setStageBatchId, stageIndex, setStageIndex, stageOperator, setStageOperator, mfgUnitFilter, setMfgUnitFilter, stageNotes, setStageNotes, stageModalVisible, setStageModalVisible, stageError, setStageError, stageIngredients, setStageIngredients, stageDispensings, setStageDispensings, stageLossReason, setStageLossReason, stageOutputYield, setStageOutputYield, stageYields, setStageYields, productsForYield, setProductsForYield, showYieldProductPicker, setShowYieldProductPicker, materialSearch, setMaterialSearch, stockFilter, setStockFilter, rmName, setRmName, rmMaterialType, setRmMaterialType, rmPackagingType, setRmPackagingType, rmMaterialGrade, setRmMaterialGrade, rmSpecification, setRmSpecification, rmBotanicalName, setRmBotanicalName, rmAcceptedScientificName, setRmAcceptedScientificName, rmFamily, setRmFamily, rmGenus, setRmGenus, rmSpecies, setRmSpecies, rmBotanicalAuthority, setRmBotanicalAuthority, rmTaxonomicRank, setRmTaxonomicRank, rmTaxonomicStatus, setRmTaxonomicStatus, rmBotanicalSynonyms, setRmBotanicalSynonyms, rmCommonNames, setRmCommonNames, rmTaxonomySource, setRmTaxonomySource, rmTherapeuticUses, setRmTherapeuticUses, rmRasa, setRmRasa, rmVirya, setRmVirya, rmVipaka, setRmVipaka, rmGuna, setRmGuna, rmDosage, setRmDosage, rmBotanicalDescription, setRmBotanicalDescription, rmPartUsed, setRmPartUsed, rmSku, setRmSku, rmUnit, setRmUnit, rmCategory, setRmCategory, rmPharmacopoeialStandard, setRmPharmacopoeialStandard, rmMonographRef, setRmMonographRef, rmIsScheduleE1, setRmIsScheduleE1, rmMinReorder, setRmMinReorder, rmCleaningLossPercent, setRmCleaningLossPercent, rmError, setRmError, editingMaterialId, setEditingMaterialId, rmStockLevel, setRmStockLevel, rmOriginalStockLevel, setRmOriginalStockLevel, rmAdjustmentReason, setRmAdjustmentReason, selectedProdId, setSelectedProdId, bomYield, setBomYield, bomIngredients, setBomIngredients, bomError, setBomError, bomIsActive, setBomIsActive, bomIsDefault, setBomIsDefault, bomRecipeName, setBomRecipeName, bomNotes, setBomNotes, bomOverhead, setBomOverhead, bomDefaultProductionType, setBomDefaultProductionType, bomDefaultJobWorkMode, setBomDefaultJobWorkMode, bomDefaultPackagingMode, setBomDefaultPackagingMode, bomDefaultJobWorkerId, setBomDefaultJobWorkerId, editingBomId, setEditingBomId, bomStages, setBomStages, prodProductId, setProdProductId, prodBomId, setProdBomId, prodPlannedQty, setProdPlannedQty, prodBatchNo, setProdBatchNo, prodExpiryMonths, setProdExpiryMonths, prodProductionType, setProdProductionType, prodJobWorkMode, setProdJobWorkMode, prodPackagingMode, setProdPackagingMode, prodJobWorkerId, setProdJobWorkerId, prodJobWorkerName, setProdJobWorkerName, prodJobWorkerChallanRef, setProdJobWorkerChallanRef, prodError, setProdError, prodPlannedYields, setProdPlannedYields, unitModalVisible, setUnitModalVisible, unitName, setUnitName, unitCode, setUnitCode, unitAddress, setUnitAddress, unitCity, setUnitCity, unitState, setUnitState, unitPincode, setUnitPincode, unitContact, setUnitContact, unitPhone, setUnitPhone, unitError, setUnitError, selectedBatchRun, setSelectedBatchRun, qcYieldQty, setQcYieldQty, qcPacking, setQcPacking, qcWasteQty, setQcWasteQty, qcWasteReason, setQcWasteReason, qcNotes, setQcNotes, qcJobWorkerCertificateRef, setQcJobWorkerCertificateRef, qcCoaDocumentRef, setQcCoaDocumentRef, qcJobWorkCharges, setQcJobWorkCharges, qcError, setQcError, qcYields, setQcYields, qcEnableSplit, setQcEnableSplit, expandedBatchIds, setExpandedBatchIds, loadedRef, prevTabRef, prevBatchSearchRef, inventoryDebounceRef };
}
