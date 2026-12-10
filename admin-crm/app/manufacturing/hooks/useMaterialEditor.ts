import type { Dispatch, SetStateAction } from 'react';
import { isPackagingMaterial } from '../manufacturingHelpers';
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
  bomIngredients: { rawMaterialId: string; qtyRequired: string; stageName?: string; itemType?: 'formulation' | 'packaging' }[];
  bomStages: { name: string; targetDurationDays: string }[];
  confirm: any;
  editingMaterialId: string | null;
  loadData: any;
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
  setBomIngredients: Dispatch<SetStateAction<{ rawMaterialId: string; qtyRequired: string; stageName?: string; itemType?: 'formulation' | 'packaging' }[]>>;
  setBomStages: Dispatch<SetStateAction<{ name: string; targetDurationDays: string }[]>>;
  setEditingMaterialId: Dispatch<SetStateAction<string | null>>;
  setMaterialModalVisible: Dispatch<SetStateAction<boolean>>;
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
  showToast: any;
}

export function useMaterialEditor({ bomIngredients, bomStages, confirm, editingMaterialId, loadData, rmAcceptedScientificName, rmAdjustmentReason, rmBotanicalAuthority, rmBotanicalDescription, rmBotanicalName, rmBotanicalSynonyms, rmCategory, rmCleaningLossPercent, rmCommonNames, rmDosage, rmFamily, rmGenus, rmGuna, rmIsScheduleE1, rmMaterialGrade, rmMaterialType, rmMinReorder, rmMonographRef, rmName, rmOriginalStockLevel, rmPackagingType, rmPartUsed, rmPharmacopoeialStandard, rmRasa, rmSku, rmSpecies, rmSpecification, rmStockLevel, rmTaxonomicRank, rmTaxonomicStatus, rmTaxonomySource, rmTherapeuticUses, rmUnit, rmVipaka, rmVirya, setBomIngredients, setBomStages, setEditingMaterialId, setMaterialModalVisible, setRmAcceptedScientificName, setRmAdjustmentReason, setRmBotanicalAuthority, setRmBotanicalDescription, setRmBotanicalName, setRmBotanicalSynonyms, setRmCategory, setRmCleaningLossPercent, setRmCommonNames, setRmDosage, setRmError, setRmFamily, setRmGenus, setRmGuna, setRmIsScheduleE1, setRmMaterialGrade, setRmMaterialType, setRmMinReorder, setRmMonographRef, setRmName, setRmOriginalStockLevel, setRmPackagingType, setRmPartUsed, setRmPharmacopoeialStandard, setRmRasa, setRmSku, setRmSpecies, setRmSpecification, setRmStockLevel, setRmTaxonomicRank, setRmTaxonomicStatus, setRmTaxonomySource, setRmTherapeuticUses, setRmUnit, setRmVipaka, setRmVirya, showToast }: Deps) {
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
  return { handleSaveMaterial, handleEditMaterial, handleCloseMaterialModal, handleVoidInward, handleAddIngredientRow, handleRemoveIngredientRow, handleIngredientChange, handleStageChange, handleAddStageRow, handleRemoveStageRow };
}
