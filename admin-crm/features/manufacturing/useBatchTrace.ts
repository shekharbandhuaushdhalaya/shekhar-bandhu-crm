import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { api, RawMaterial } from '../../utils/api';
import type { TraceResult } from '../../utils/api';
import type { ShowToast } from '../../utils/ToastContext';

export interface BatchTraceSetters {
  setTraceBatchNo: (value: string) => void;
  setTraceModalVisible: (visible: boolean) => void;
  setTraceLoading: (loading: boolean) => void;
  setTraceResult: Dispatch<SetStateAction<TraceResult | null>>;
  showToast: ShowToast;
}

/** Trace lookups from the materials and batches lists. Both open the same trace modal. */
export function useBatchTrace({
  setTraceBatchNo,
  setTraceModalVisible,
  setTraceLoading,
  setTraceResult,
  showToast,
}: BatchTraceSetters) {
  const traceMaterial = useCallback(async (material: RawMaterial) => {
    const identifier = material.name ? material.name.trim() : material._id;
    setTraceBatchNo(identifier);
    setTraceModalVisible(true);
    setTraceLoading(true);
    setTraceResult(null);
    const stampSku = (data: TraceResult) => {
      if (data && !data.materialSku && material.sku) data.materialSku = material.sku;
      return data;
    };
    try {
      setTraceResult(stampSku(await api.traceBatch(identifier)));
    } catch {
      try {
        setTraceResult(stampSku(await api.traceBatch(material._id)));
      } catch {
        showToast('Unable to trace this batch. Try again.', 'error');
      }
    } finally {
      setTraceLoading(false);
    }
  }, [setTraceBatchNo, setTraceModalVisible, setTraceLoading, setTraceResult, showToast]);

  const traceBatch = useCallback(async (batchNo: string) => {
    setTraceBatchNo(batchNo);
    setTraceLoading(true);
    setTraceModalVisible(true);
    try {
      setTraceResult(await api.traceBatch(batchNo.trim().toUpperCase()));
    } catch (error) {
      showToast((error as Error).message || 'Trace lookup failed', 'error');
      setTraceModalVisible(false);
    } finally {
      setTraceLoading(false);
    }
  }, [setTraceBatchNo, setTraceModalVisible, setTraceLoading, setTraceResult, showToast]);

  return { traceMaterial, traceBatch };
}
