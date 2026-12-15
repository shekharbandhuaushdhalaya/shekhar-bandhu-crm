import type { MutableRefObject } from 'react';
import { isPackagingMaterial } from '../manufacturingHelpers';
import type { Dispatch, SetStateAction } from 'react';

import { api, RawMaterial, RawMaterialEntry, BillOfMaterials, Product } from '../../../utils/api';


import { LightColors } from '../../../constants/theme';
import type { ShowToast } from '../../../utils/ToastContext';
import { messageOf } from '../../../utils/errorMessage';

interface Deps {
  boms: BillOfMaterials[];
  colors: typeof LightColors;
  computedTotalQty: number;
  entries: RawMaterialEntry[];
  loadedRef: MutableRefObject<Set<string>>;
  materialSearch: string;
  materials: RawMaterial[];
  prodBomId: string;
  prodJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  prodManufacturingUnitId: string;
  prodPackagingMode: 'packed_by_vendor' | 'self_packed';
  prodPlannedYields: { productId: string; plannedQty: string; size: string; enabled: boolean }[];
  prodProductId: string;
  prodProductionType: 'in_house' | 'job_work';
  products: Product[];
  setMrpCreatingPlan: Dispatch<SetStateAction<boolean>>;
  showToast: ShowToast;
  stockFilter: 'all' | 'low' | 'in_stock';
}

export function useManufacturingDerived({
  boms,
  colors,
  computedTotalQty,
  entries,
  loadedRef,
  materialSearch,
  materials,
  prodBomId,
  prodJobWorkMode,
  prodManufacturingUnitId,
  prodPackagingMode,
  prodPlannedYields,
  prodProductId,
  prodProductionType,
  products,
  setMrpCreatingPlan,
  showToast,
  stockFilter,
}: Deps) {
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
    const basis = Number(matchingBom.formulationBasis || 100);
    const basisUnit = normalizeFormulaUnit(matchingBom.formulationBasisUnit || 'ml');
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
    const FORMULATION_BASIS = matchingBom.formulationBasis || 100;
    const FORMULATION_BASIS_UNIT = (matchingBom.formulationBasisUnit || 'ml').toLowerCase();
    const scale = convertedFormulaScale;

    const getAvailable = (ingId: string) => {
      if (prodManufacturingUnitId) {
        return entries
          .filter(e => {
            const eRmId = typeof e.rawMaterialId === 'object' ? e.rawMaterialId._id : e.rawMaterialId;
            const eWhId = e.warehouseId;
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
            const bPid = b.productId && typeof b.productId === 'object' ? b.productId._id : b.productId;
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
    } catch (err) {
      showToast(messageOf(err, 'Failed to create production plan'), 'error');
    } finally {
      setMrpCreatingPlan(false);
    }
  };

  return { previewIngredients, formulaConversionError, getStatusColor, matchingBom, plannedVal, isDirectPurchaseJobWork, showFormulationPreview, showPackagingPreview, enabledYields, isMultiSize, parseSizeMl, normalizeFormulaUnit, parseFormulaSize, formulaConversionValid, materialQuery, filteredMaterials, filteredEntries, handleCreateProductionPlansFromMRP };
}
