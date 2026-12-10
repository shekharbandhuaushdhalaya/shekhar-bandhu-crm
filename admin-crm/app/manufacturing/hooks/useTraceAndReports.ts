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
  confirm: any;
  genealogySearchQuery: string;
  loadData: any;
  setBatchCockpitData: Dispatch<SetStateAction<any>>;
  setBatchCockpitLoading: Dispatch<SetStateAction<boolean>>;
  setBatchCockpitVisible: Dispatch<SetStateAction<boolean>>;
  setBmrModalVisible: Dispatch<SetStateAction<boolean>>;
  setBmrReport: Dispatch<SetStateAction<any>>;
  setCoaData: Dispatch<SetStateAction<any>>;
  setCoaModalVisible: Dispatch<SetStateAction<boolean>>;
  setGenealogyData: Dispatch<SetStateAction<any>>;
  setGenealogyLoading: Dispatch<SetStateAction<boolean>>;
  setGenealogyModalVisible: Dispatch<SetStateAction<boolean>>;
  setGenealogySearchError: Dispatch<SetStateAction<string>>;
  setGenealogySearchQuery: Dispatch<SetStateAction<string>>;
  setGenealogyType: Dispatch<SetStateAction<'batch' | 'material'>>;
  setLoadingBmr: Dispatch<SetStateAction<boolean>>;
  setLoadingCoa: Dispatch<SetStateAction<boolean>>;
  setTraceLoading: Dispatch<SetStateAction<boolean>>;
  setTraceModalVisible: Dispatch<SetStateAction<boolean>>;
  setTraceResult: Dispatch<SetStateAction<any>>;
  showToast: any;
  traceBatchNo: string;
}

export function useTraceAndReports({ confirm, genealogySearchQuery, loadData, setBatchCockpitData, setBatchCockpitLoading, setBatchCockpitVisible, setBmrModalVisible, setBmrReport, setCoaData, setCoaModalVisible, setGenealogyData, setGenealogyLoading, setGenealogyModalVisible, setGenealogySearchError, setGenealogySearchQuery, setGenealogyType, setLoadingBmr, setLoadingCoa, setTraceLoading, setTraceModalVisible, setTraceResult, showToast, traceBatchNo }: Deps) {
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
  return { handleOpenGenealogy, handleExecuteGenealogySearch, handleUploadBatchDoc, handleDeleteBatchDoc, handleTrace, handleOpenBMR, handleOpenBatchCockpit, handleOpenCoA, handlePrintBMR };
}
