import type { MutableRefObject } from 'react';
import type { StageIngredient } from '../manufacturingTypes';
import { isPackagingMaterial } from '../manufacturingHelpers';
import type { Dispatch, SetStateAction } from 'react';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, useWindowDimensions, RefreshControl, Pressable, Platform, Alert, DeviceEventEmitter } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from '../../../components/AppModal';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useRouter, useLocalSearchParams } from 'expo-router';
import AyurvedicLoader from '../../../components/AyurvedicLoader';
import { useToast } from '../../../utils/ToastContext';
import { useConfirm } from '../../../utils/ConfirmContext';
import { useDebouncedValue } from '../../../utils/useDebouncedValue';
import { useInfiniteScrollTrigger } from '../../../utils/useInfiniteScrollTrigger';
import { api, RawMaterial, RawMaterialEntry, BillOfMaterials, BatchProduction, Product, Vendor, Warehouse, ManufacturingUnit, MrpResponse } from '../../../utils/api';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { FIRM_DETAILS } from '../../../constants/firm';
import { WorkspaceTabs, WorkspaceError } from '../../../components/WorkspacePrimitives';
import { MANUFACTURING_TABS, parseManufacturingTab, type ManufacturingTab } from '../../../constants/manufacturingTabs';
import { FormField } from '../../../components/FormField';
import { HelpTooltip } from '../../../components/HelpTooltip';
import { WorkspaceButton } from '../../../components/WorkspaceButton';

interface Deps {
  batches: BatchProduction[];
  bomDefaultJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  bomDefaultJobWorkerId: string;
  bomDefaultPackagingMode: 'packed_by_vendor' | 'self_packed';
  bomDefaultProductionType: 'in_house' | 'job_work';
  bomIngredients: { rawMaterialId: string; qtyRequired: string; stageName?: string; itemType?: 'formulation' | 'packaging' }[];
  bomIsActive: boolean;
  bomIsDefault: boolean;
  bomNotes: string;
  bomOverhead: string;
  bomRecipeName: string;
  bomStages: { name: string; targetDurationDays: string }[];
  bomYield: string;
  boms: BillOfMaterials[];
  colors: any;
  computedTotalQty: any;
  confirm: any;
  editingMaterialId: string | null;
  entries: RawMaterialEntry[];
  genealogySearchQuery: string;
  loadData: any;
  loadedRef: MutableRefObject<Set<string>>;
  loading: boolean;
  materialSearch: string;
  materials: RawMaterial[];
  prodBatchNo: string;
  prodBomId: string;
  prodExpiryMonths: string;
  prodJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  prodJobWorkerChallanRef: string;
  prodJobWorkerId: string;
  prodJobWorkerName: string;
  prodManufacturingUnitId: string;
  prodPackagingMode: 'packed_by_vendor' | 'self_packed';
  prodPlannedQty: string;
  prodPlannedYields: { productId: string; plannedQty: string; size: string; enabled: boolean }[];
  prodProductId: string;
  prodProductionType: 'in_house' | 'job_work';
  products: Product[];
  productsForYield: any[];
  qcCoaDocumentRef: string;
  qcEnableSplit: boolean;
  qcJobWorkCharges: string;
  qcJobWorkerCertificateRef: string;
  qcNotes: string;
  qcPacking: string;
  qcWarehouseId: string;
  qcWasteQty: string;
  qcWasteReason: string;
  qcYieldQty: string;
  qcYields: { productId: string; actualYieldQty: string; packing: string }[];
  rmAcceptedScientificName: string;
  rmAdjustmentReason: string;
  rmBotanicalAuthority: string;
  rmBotanicalDescription: string;
  rmBotanicalName: string;
  rmBotanicalSynonyms: string[];
  rmCategory: string;
  rmCleaningLossPercent: string;
  rmCommonNames: string[];
  rmDosage: string;
  rmFamily: string;
  rmGenus: string;
  rmGuna: string[];
  rmIsScheduleE1: boolean;
  rmMaterialGrade: string;
  rmMaterialType: 'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other';
  rmMinReorder: string;
  rmMonographRef: string;
  rmName: string;
  rmOriginalStockLevel: number;
  rmPackagingType: string;
  rmPartUsed: string;
  rmPharmacopoeialStandard: string;
  rmRasa: string[];
  rmSku: string;
  rmSpecies: string;
  rmSpecification: string;
  rmStockLevel: string;
  rmTaxonomicRank: string;
  rmTaxonomicStatus: string;
  rmTaxonomySource: string;
  rmTherapeuticUses: string[];
  rmUnit: string;
  rmVipaka: string;
  rmVirya: string;
  selectedBatchRun: BatchProduction | null;
  selectedProdId: string;
  setBatchCockpitData: Dispatch<SetStateAction<any>>;
  setBatchCockpitLoading: Dispatch<SetStateAction<boolean>>;
  setBatchCockpitVisible: Dispatch<SetStateAction<boolean>>;
  setBmrModalVisible: Dispatch<SetStateAction<boolean>>;
  setBmrReport: Dispatch<SetStateAction<any>>;
  setBomDefaultJobWorkMode: Dispatch<SetStateAction<'raw_materials_supplied' | 'direct_purchase' | 'none'>>;
  setBomDefaultJobWorkerId: Dispatch<SetStateAction<string>>;
  setBomDefaultPackagingMode: Dispatch<SetStateAction<'packed_by_vendor' | 'self_packed'>>;
  setBomDefaultProductionType: Dispatch<SetStateAction<'in_house' | 'job_work'>>;
  setBomError: Dispatch<SetStateAction<string>>;
  setBomIngredients: Dispatch<SetStateAction<{ rawMaterialId: string; qtyRequired: string; stageName?: string; itemType?: 'formulation' | 'packaging' }[]>>;
  setBomIsActive: Dispatch<SetStateAction<boolean>>;
  setBomIsDefault: Dispatch<SetStateAction<boolean>>;
  setBomModalVisible: Dispatch<SetStateAction<boolean>>;
  setBomNotes: Dispatch<SetStateAction<string>>;
  setBomOverhead: Dispatch<SetStateAction<string>>;
  setBomRecipeName: Dispatch<SetStateAction<string>>;
  setBomStages: Dispatch<SetStateAction<{ name: string; targetDurationDays: string }[]>>;
  setBomYield: Dispatch<SetStateAction<string>>;
  setCoaData: Dispatch<SetStateAction<any>>;
  setCoaModalVisible: Dispatch<SetStateAction<boolean>>;
  setCurrentInProgressStage: Dispatch<SetStateAction<{ batchId: string; stageIndex: number } | null>>;
  setEditingBomId: Dispatch<SetStateAction<string | null>>;
  setEditingMaterialId: Dispatch<SetStateAction<string | null>>;
  setGenealogyData: Dispatch<SetStateAction<any>>;
  setGenealogyLoading: Dispatch<SetStateAction<boolean>>;
  setGenealogyModalVisible: Dispatch<SetStateAction<boolean>>;
  setGenealogySearchError: Dispatch<SetStateAction<string>>;
  setGenealogySearchQuery: Dispatch<SetStateAction<string>>;
  setGenealogyType: Dispatch<SetStateAction<'batch' | 'material'>>;
  setLoadingBmr: Dispatch<SetStateAction<boolean>>;
  setLoadingCoa: Dispatch<SetStateAction<boolean>>;
  setMaterialModalVisible: Dispatch<SetStateAction<boolean>>;
  setMrpCreatingPlan: Dispatch<SetStateAction<boolean>>;
  setProdBatchNo: Dispatch<SetStateAction<string>>;
  setProdBomId: Dispatch<SetStateAction<string>>;
  setProdError: Dispatch<SetStateAction<string>>;
  setProdExpiryMonths: Dispatch<SetStateAction<string>>;
  setProdJobWorkMode: Dispatch<SetStateAction<'raw_materials_supplied' | 'direct_purchase' | 'none'>>;
  setProdJobWorkerChallanRef: Dispatch<SetStateAction<string>>;
  setProdJobWorkerId: Dispatch<SetStateAction<string>>;
  setProdJobWorkerName: Dispatch<SetStateAction<string>>;
  setProdManufacturingUnitId: Dispatch<SetStateAction<string>>;
  setProdPackagingMode: Dispatch<SetStateAction<'packed_by_vendor' | 'self_packed'>>;
  setProdPlannedQty: Dispatch<SetStateAction<string>>;
  setProdPlannedYields: Dispatch<SetStateAction<{ productId: string; plannedQty: string; size: string; enabled: boolean }[]>>;
  setProdProductId: Dispatch<SetStateAction<string>>;
  setProdProductionType: Dispatch<SetStateAction<'in_house' | 'job_work'>>;
  setProductionModalVisible: Dispatch<SetStateAction<boolean>>;
  setProductsForYield: Dispatch<SetStateAction<any[]>>;
  setQcCoaDocumentRef: Dispatch<SetStateAction<string>>;
  setQcEnableSplit: Dispatch<SetStateAction<boolean>>;
  setQcError: Dispatch<SetStateAction<string>>;
  setQcJobWorkCharges: Dispatch<SetStateAction<string>>;
  setQcJobWorkerCertificateRef: Dispatch<SetStateAction<string>>;
  setQcModalVisible: Dispatch<SetStateAction<boolean>>;
  setQcNotes: Dispatch<SetStateAction<string>>;
  setQcPacking: Dispatch<SetStateAction<string>>;
  setQcWarehouseId: Dispatch<SetStateAction<string>>;
  setQcWasteQty: Dispatch<SetStateAction<string>>;
  setQcWasteReason: Dispatch<SetStateAction<string>>;
  setQcYieldQty: Dispatch<SetStateAction<string>>;
  setQcYields: Dispatch<SetStateAction<{ productId: string; actualYieldQty: string; packing: string }[]>>;
  setRmAcceptedScientificName: Dispatch<SetStateAction<string>>;
  setRmAdjustmentReason: Dispatch<SetStateAction<string>>;
  setRmBotanicalAuthority: Dispatch<SetStateAction<string>>;
  setRmBotanicalDescription: Dispatch<SetStateAction<string>>;
  setRmBotanicalName: Dispatch<SetStateAction<string>>;
  setRmBotanicalSynonyms: Dispatch<SetStateAction<string[]>>;
  setRmCategory: Dispatch<SetStateAction<string>>;
  setRmCleaningLossPercent: Dispatch<SetStateAction<string>>;
  setRmCommonNames: Dispatch<SetStateAction<string[]>>;
  setRmDosage: Dispatch<SetStateAction<string>>;
  setRmError: Dispatch<SetStateAction<string>>;
  setRmFamily: Dispatch<SetStateAction<string>>;
  setRmGenus: Dispatch<SetStateAction<string>>;
  setRmGuna: Dispatch<SetStateAction<string[]>>;
  setRmIsScheduleE1: Dispatch<SetStateAction<boolean>>;
  setRmMaterialGrade: Dispatch<SetStateAction<string>>;
  setRmMaterialType: Dispatch<SetStateAction<'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other'>>;
  setRmMinReorder: Dispatch<SetStateAction<string>>;
  setRmMonographRef: Dispatch<SetStateAction<string>>;
  setRmName: Dispatch<SetStateAction<string>>;
  setRmOriginalStockLevel: Dispatch<SetStateAction<number>>;
  setRmPackagingType: Dispatch<SetStateAction<string>>;
  setRmPartUsed: Dispatch<SetStateAction<string>>;
  setRmPharmacopoeialStandard: Dispatch<SetStateAction<string>>;
  setRmRasa: Dispatch<SetStateAction<string[]>>;
  setRmSku: Dispatch<SetStateAction<string>>;
  setRmSpecies: Dispatch<SetStateAction<string>>;
  setRmSpecification: Dispatch<SetStateAction<string>>;
  setRmStockLevel: Dispatch<SetStateAction<string>>;
  setRmTaxonomicRank: Dispatch<SetStateAction<string>>;
  setRmTaxonomicStatus: Dispatch<SetStateAction<string>>;
  setRmTaxonomySource: Dispatch<SetStateAction<string>>;
  setRmTherapeuticUses: Dispatch<SetStateAction<string[]>>;
  setRmUnit: Dispatch<SetStateAction<string>>;
  setRmVipaka: Dispatch<SetStateAction<string>>;
  setRmVirya: Dispatch<SetStateAction<string>>;
  setSelectedBatchRun: Dispatch<SetStateAction<BatchProduction | null>>;
  setSelectedProdId: Dispatch<SetStateAction<string>>;
  setShowYieldProductPicker: Dispatch<SetStateAction<boolean>>;
  setStageAction: Dispatch<SetStateAction<'advance' | 'skip' | 'fail' | null>>;
  setStageBatchId: Dispatch<SetStateAction<string | null>>;
  setStageDispensings: Dispatch<SetStateAction<any[]>>;
  setStageError: Dispatch<SetStateAction<string>>;
  setStageIndex: Dispatch<SetStateAction<number | null>>;
  setStageIngredients: Dispatch<SetStateAction<StageIngredient[]>>;
  setStageLossReason: Dispatch<SetStateAction<string>>;
  setStageModalVisible: Dispatch<SetStateAction<boolean>>;
  setStageNotes: Dispatch<SetStateAction<string>>;
  setStageOperator: Dispatch<SetStateAction<string>>;
  setStageOutputYield: Dispatch<SetStateAction<string>>;
  setStageYields: Dispatch<SetStateAction<{ productId: string; actualYieldQty: number; packing: number; size: string; productName?: string }[]>>;
  setTraceLoading: Dispatch<SetStateAction<boolean>>;
  setTraceModalVisible: Dispatch<SetStateAction<boolean>>;
  setTraceResult: Dispatch<SetStateAction<any>>;
  setUnitAddress: Dispatch<SetStateAction<string>>;
  setUnitCity: Dispatch<SetStateAction<string>>;
  setUnitCode: Dispatch<SetStateAction<string>>;
  setUnitContact: Dispatch<SetStateAction<string>>;
  setUnitError: Dispatch<SetStateAction<string>>;
  setUnitModalVisible: Dispatch<SetStateAction<boolean>>;
  setUnitName: Dispatch<SetStateAction<string>>;
  setUnitPhone: Dispatch<SetStateAction<string>>;
  setUnitPincode: Dispatch<SetStateAction<string>>;
  setUnitState: Dispatch<SetStateAction<string>>;
  showToast: any;
  stageAction: 'advance' | 'skip' | 'fail' | null;
  stageBatchId: string | null;
  stageIndex: number | null;
  stageIngredients: StageIngredient[];
  stageLossReason: string;
  stageNotes: string;
  stageOperator: string;
  stageOutputYield: string;
  stageYields: { productId: string; actualYieldQty: number; packing: number; size: string; productName?: string }[];
  stockFilter: 'all' | 'low' | 'in_stock';
  styles: any;
  traceBatchNo: string;
  unitAddress: string;
  unitCity: string;
  unitCode: string;
  unitContact: string;
  unitName: string;
  unitPhone: string;
  unitPincode: string;
  unitState: string;
}

export function useManufacturingDerived({ batches, bomDefaultJobWorkMode, bomDefaultJobWorkerId, bomDefaultPackagingMode, bomDefaultProductionType, bomIngredients, bomIsActive, bomIsDefault, bomNotes, bomOverhead, bomRecipeName, bomStages, bomYield, boms, colors, computedTotalQty, confirm, editingMaterialId, entries, genealogySearchQuery, loadData, loadedRef, loading, materialSearch, materials, prodBatchNo, prodBomId, prodExpiryMonths, prodJobWorkMode, prodJobWorkerChallanRef, prodJobWorkerId, prodJobWorkerName, prodManufacturingUnitId, prodPackagingMode, prodPlannedQty, prodPlannedYields, prodProductId, prodProductionType, products, productsForYield, qcCoaDocumentRef, qcEnableSplit, qcJobWorkCharges, qcJobWorkerCertificateRef, qcNotes, qcPacking, qcWarehouseId, qcWasteQty, qcWasteReason, qcYieldQty, qcYields, rmAcceptedScientificName, rmAdjustmentReason, rmBotanicalAuthority, rmBotanicalDescription, rmBotanicalName, rmBotanicalSynonyms, rmCategory, rmCleaningLossPercent, rmCommonNames, rmDosage, rmFamily, rmGenus, rmGuna, rmIsScheduleE1, rmMaterialGrade, rmMaterialType, rmMinReorder, rmMonographRef, rmName, rmOriginalStockLevel, rmPackagingType, rmPartUsed, rmPharmacopoeialStandard, rmRasa, rmSku, rmSpecies, rmSpecification, rmStockLevel, rmTaxonomicRank, rmTaxonomicStatus, rmTaxonomySource, rmTherapeuticUses, rmUnit, rmVipaka, rmVirya, selectedBatchRun, selectedProdId, setBatchCockpitData, setBatchCockpitLoading, setBatchCockpitVisible, setBmrModalVisible, setBmrReport, setBomDefaultJobWorkMode, setBomDefaultJobWorkerId, setBomDefaultPackagingMode, setBomDefaultProductionType, setBomError, setBomIngredients, setBomIsActive, setBomIsDefault, setBomModalVisible, setBomNotes, setBomOverhead, setBomRecipeName, setBomStages, setBomYield, setCoaData, setCoaModalVisible, setCurrentInProgressStage, setEditingBomId, setEditingMaterialId, setGenealogyData, setGenealogyLoading, setGenealogyModalVisible, setGenealogySearchError, setGenealogySearchQuery, setGenealogyType, setLoadingBmr, setLoadingCoa, setMaterialModalVisible, setMrpCreatingPlan, setProdBatchNo, setProdBomId, setProdError, setProdExpiryMonths, setProdJobWorkMode, setProdJobWorkerChallanRef, setProdJobWorkerId, setProdJobWorkerName, setProdManufacturingUnitId, setProdPackagingMode, setProdPlannedQty, setProdPlannedYields, setProdProductId, setProdProductionType, setProductionModalVisible, setProductsForYield, setQcCoaDocumentRef, setQcEnableSplit, setQcError, setQcJobWorkCharges, setQcJobWorkerCertificateRef, setQcModalVisible, setQcNotes, setQcPacking, setQcWarehouseId, setQcWasteQty, setQcWasteReason, setQcYieldQty, setQcYields, setRmAcceptedScientificName, setRmAdjustmentReason, setRmBotanicalAuthority, setRmBotanicalDescription, setRmBotanicalName, setRmBotanicalSynonyms, setRmCategory, setRmCleaningLossPercent, setRmCommonNames, setRmDosage, setRmError, setRmFamily, setRmGenus, setRmGuna, setRmIsScheduleE1, setRmMaterialGrade, setRmMaterialType, setRmMinReorder, setRmMonographRef, setRmName, setRmOriginalStockLevel, setRmPackagingType, setRmPartUsed, setRmPharmacopoeialStandard, setRmRasa, setRmSku, setRmSpecies, setRmSpecification, setRmStockLevel, setRmTaxonomicRank, setRmTaxonomicStatus, setRmTaxonomySource, setRmTherapeuticUses, setRmUnit, setRmVipaka, setRmVirya, setSelectedBatchRun, setSelectedProdId, setShowYieldProductPicker, setStageAction, setStageBatchId, setStageDispensings, setStageError, setStageIndex, setStageIngredients, setStageLossReason, setStageModalVisible, setStageNotes, setStageOperator, setStageOutputYield, setStageYields, setTraceLoading, setTraceModalVisible, setTraceResult, setUnitAddress, setUnitCity, setUnitCode, setUnitContact, setUnitError, setUnitModalVisible, setUnitName, setUnitPhone, setUnitPincode, setUnitState, showToast, stageAction, stageBatchId, stageIndex, stageIngredients, stageLossReason, stageNotes, stageOperator, stageOutputYield, stageYields, stockFilter, styles, traceBatchNo, unitAddress, unitCity, unitCode, unitContact, unitName, unitPhone, unitPincode, unitState }: Deps) {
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




  return { previewIngredients, formulaConversionError, getStatusColor, matchingBom, plannedVal, isDirectPurchaseJobWork, showFormulationPreview, showPackagingPreview, enabledYields, isMultiSize, parseSizeMl, normalizeFormulaUnit, parseFormulaSize, formulaConversionValid, materialQuery, filteredMaterials, filteredEntries, handleCreateProductionPlansFromMRP };
}
