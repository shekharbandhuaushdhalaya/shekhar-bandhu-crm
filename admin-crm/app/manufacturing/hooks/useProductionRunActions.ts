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
  confirm: any;
  enabledYields: any;
  loadData: any;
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
  selectedBatchRun: BatchProduction | null;
  selectedProdId: string;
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
  setEditingBomId: Dispatch<SetStateAction<string | null>>;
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
  setSelectedBatchRun: Dispatch<SetStateAction<BatchProduction | null>>;
  setSelectedProdId: Dispatch<SetStateAction<string>>;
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
  unitAddress: string;
  unitCity: string;
  unitCode: string;
  unitContact: string;
  unitName: string;
  unitPhone: string;
  unitPincode: string;
  unitState: string;
}

export function useProductionRunActions({ bomDefaultJobWorkMode, bomDefaultJobWorkerId, bomDefaultPackagingMode, bomDefaultProductionType, bomIngredients, bomIsActive, bomIsDefault, bomNotes, bomOverhead, bomRecipeName, bomStages, bomYield, confirm, enabledYields, loadData, materials, prodBatchNo, prodBomId, prodExpiryMonths, prodJobWorkMode, prodJobWorkerChallanRef, prodJobWorkerId, prodJobWorkerName, prodManufacturingUnitId, prodPackagingMode, prodPlannedQty, prodPlannedYields, prodProductId, prodProductionType, qcCoaDocumentRef, qcEnableSplit, qcJobWorkCharges, qcJobWorkerCertificateRef, qcNotes, qcPacking, qcWarehouseId, qcWasteQty, qcWasteReason, qcYieldQty, qcYields, selectedBatchRun, selectedProdId, setBomDefaultJobWorkMode, setBomDefaultJobWorkerId, setBomDefaultPackagingMode, setBomDefaultProductionType, setBomError, setBomIngredients, setBomIsActive, setBomIsDefault, setBomModalVisible, setBomNotes, setBomOverhead, setBomRecipeName, setBomStages, setBomYield, setEditingBomId, setProdBatchNo, setProdBomId, setProdError, setProdExpiryMonths, setProdJobWorkMode, setProdJobWorkerChallanRef, setProdJobWorkerId, setProdJobWorkerName, setProdManufacturingUnitId, setProdPackagingMode, setProdPlannedQty, setProdPlannedYields, setProdProductId, setProdProductionType, setProductionModalVisible, setQcCoaDocumentRef, setQcEnableSplit, setQcError, setQcJobWorkCharges, setQcJobWorkerCertificateRef, setQcModalVisible, setQcNotes, setQcPacking, setQcWarehouseId, setQcWasteQty, setQcWasteReason, setQcYieldQty, setQcYields, setSelectedBatchRun, setSelectedProdId, setUnitAddress, setUnitCity, setUnitCode, setUnitContact, setUnitError, setUnitModalVisible, setUnitName, setUnitPhone, setUnitPincode, setUnitState, showToast, unitAddress, unitCity, unitCode, unitContact, unitName, unitPhone, unitPincode, unitState }: Deps) {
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
  return { handleSaveBOM, handleStartProduction, handleSaveUnit, handleAddQcYieldRow, handleRemoveQcYieldRow, handleQcYieldChange, handleQcYieldQtyChange, handleCompleteProduction, handleCancelProduction };
}
