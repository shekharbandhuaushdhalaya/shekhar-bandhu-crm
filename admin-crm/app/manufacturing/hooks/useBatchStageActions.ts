import type { Dispatch, SetStateAction } from 'react';
import type { StageIngredient } from '../manufacturingTypes';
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
  boms: BillOfMaterials[];
  entries: RawMaterialEntry[];
  loadData: any;
  materials: RawMaterial[];
  parseSizeMl: (sizeStr: string) => number;
  products: Product[];
  productsForYield: any[];
  setCurrentInProgressStage: Dispatch<SetStateAction<{ batchId: string; stageIndex: number } | null>>;
  setProductsForYield: Dispatch<SetStateAction<any[]>>;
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
}

export function useBatchStageActions({ batches, boms, entries, loadData, materials, parseSizeMl, products, productsForYield, setCurrentInProgressStage, setProductsForYield, setShowYieldProductPicker, setStageAction, setStageBatchId, setStageDispensings, setStageError, setStageIndex, setStageIngredients, setStageLossReason, setStageModalVisible, setStageNotes, setStageOperator, setStageOutputYield, setStageYields, showToast, stageAction, stageBatchId, stageIndex, stageIngredients, stageLossReason, stageNotes, stageOperator, stageOutputYield, stageYields }: Deps) {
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

  const closeStageModal = () => {
    setStageModalVisible(false);
    setStageIngredients([]);
    setStageDispensings([]);
    setStageYields([]);
    setProductsForYield([]);
    setShowYieldProductPicker(false);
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
  return { handleAdvanceStage, closeStageModal, handleVerifyMaterialDispensing, handleSkipStage, handleFailStage, handleSaveStageAction, handleStageIngredientChange, recalcPkgFromYields, handleYieldQtyChange, addYieldRow, selectYieldProduct, removeYieldRow, handleOutputYieldChange };
}
