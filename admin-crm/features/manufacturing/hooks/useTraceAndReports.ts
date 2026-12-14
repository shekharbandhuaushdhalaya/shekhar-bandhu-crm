import type { Dispatch, SetStateAction } from 'react';

import { Platform, Alert } from 'react-native';

import { api } from '../../../utils/api';
import type {
  BMRReport,
  BatchGenealogy,
  BatchLifecycleCockpit,
  CertificateOfAnalysis,
  RawMaterialGenealogy,
  TraceResult,
} from '../../../utils/api';
import type { ConfirmFn } from '../../../utils/ConfirmContext';
import type { ShowToast } from '../../../utils/ToastContext';
import { messageOf } from '../../../utils/errorMessage';

interface Deps {
  confirm: ConfirmFn;
  genealogySearchQuery: string;
  loadData: () => void;
  setBatchCockpitData: Dispatch<SetStateAction<BatchLifecycleCockpit | null>>;
  setBatchCockpitLoading: Dispatch<SetStateAction<boolean>>;
  setBatchCockpitVisible: Dispatch<SetStateAction<boolean>>;
  setBmrModalVisible: Dispatch<SetStateAction<boolean>>;
  setBmrReport: Dispatch<SetStateAction<BMRReport | null>>;
  setCoaData: Dispatch<SetStateAction<CertificateOfAnalysis | null>>;
  setCoaModalVisible: Dispatch<SetStateAction<boolean>>;
  setGenealogyData: Dispatch<SetStateAction<BatchGenealogy | RawMaterialGenealogy | null>>;
  setGenealogyLoading: Dispatch<SetStateAction<boolean>>;
  setGenealogyModalVisible: Dispatch<SetStateAction<boolean>>;
  setGenealogySearchError: Dispatch<SetStateAction<string>>;
  setGenealogySearchQuery: Dispatch<SetStateAction<string>>;
  setGenealogyType: Dispatch<SetStateAction<'batch' | 'material'>>;
  setLoadingBmr: Dispatch<SetStateAction<boolean>>;
  setLoadingCoa: Dispatch<SetStateAction<boolean>>;
  setTraceLoading: Dispatch<SetStateAction<boolean>>;
  setTraceModalVisible: Dispatch<SetStateAction<boolean>>;
  setTraceResult: Dispatch<SetStateAction<TraceResult | null>>;
  showToast: ShowToast;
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
    } catch (err) {
      showToast(messageOf(err, 'Failed to load genealogy data'), 'error');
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
    } catch (err) {
      setGenealogySearchError(messageOf(err, 'No genealogy record found matching that search query'));
    } finally {
      setGenealogyLoading(false);
    }
  };

  const handleUploadBatchDoc = async (batchId: string) => {
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*,application/pdf';
      input.onchange = async (e: Event) => {
        const file = (e.target as HTMLInputElement).files?.[0];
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
            } catch (err) {
              showToast(messageOf(err, 'Failed to upload document'), 'error');
            }
          };
          reader.readAsDataURL(file);
        } catch {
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
              } catch (err) {
                showToast(messageOf(err, 'Failed to attach document'), 'error');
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
        } catch (err) {
          showToast(messageOf(err, 'Failed to delete document'), 'error');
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
    } catch (err) {
      showToast(messageOf(err, 'Trace lookup failed'), 'error');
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
    } catch (err) {
      showToast(messageOf(err, 'Failed to retrieve batch manufacturing record.'), 'error');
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
    } catch (err) {
      showToast(messageOf(err, 'Failed to load batch lifecycle evidence.'), 'error');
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
    } catch (err) {
      showToast(messageOf(err, 'Failed to retrieve Certificate of Analysis.'), 'error');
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
