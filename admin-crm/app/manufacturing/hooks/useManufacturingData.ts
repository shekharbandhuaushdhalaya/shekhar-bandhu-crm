import type { MutableRefObject } from 'react';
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
  batchSearchParam: any;
  batches: BatchProduction[];
  batchesPage: number;
  batchesTotalPages: number;
  boms: BillOfMaterials[];
  entries: RawMaterialEntry[];
  hasMoreMaterials: boolean;
  loadedRef: MutableRefObject<Set<string>>;
  loading: boolean;
  loadingBatchesRef: MutableRefObject<any>;
  loadingMoreMaterials: boolean;
  loadingMoreMaterialsRef: MutableRefObject<any>;
  materialSearch: string;
  materials: RawMaterial[];
  materialsPage: number;
  materialsRequestRef: MutableRefObject<any>;
  mfgUnitFilter: string;
  products: Product[];
  setBatchPageError: Dispatch<SetStateAction<string>>;
  setBatches: Dispatch<SetStateAction<BatchProduction[]>>;
  setBatchesPage: Dispatch<SetStateAction<number>>;
  setBatchesTotalPages: Dispatch<SetStateAction<number>>;
  setBoms: Dispatch<SetStateAction<BillOfMaterials[]>>;
  setDatasetErrors: Dispatch<SetStateAction<Record<string, string>>>;
  setEntries: Dispatch<SetStateAction<RawMaterialEntry[]>>;
  setExpiryAlerts: Dispatch<SetStateAction<RawMaterialEntry[]>>;
  setHasMoreMaterials: Dispatch<SetStateAction<boolean>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setLoadingMoreMaterials: Dispatch<SetStateAction<boolean>>;
  setManufacturingUnits: Dispatch<SetStateAction<ManufacturingUnit[]>>;
  setMaterialPageError: Dispatch<SetStateAction<string>>;
  setMaterials: Dispatch<SetStateAction<RawMaterial[]>>;
  setMaterialsPage: Dispatch<SetStateAction<number>>;
  setMaterialsTotalPages: Dispatch<SetStateAction<number>>;
  setMfgAnalytics: Dispatch<SetStateAction<any>>;
  setMrpData: Dispatch<SetStateAction<MrpResponse | null>>;
  setMrpLoading: Dispatch<SetStateAction<boolean>>;
  setProdManufacturingUnitId: Dispatch<SetStateAction<string>>;
  setProducts: Dispatch<SetStateAction<Product[]>>;
  setRefreshing: Dispatch<SetStateAction<boolean>>;
  setVendors: Dispatch<SetStateAction<Vendor[]>>;
  setWarehouses: Dispatch<SetStateAction<Warehouse[]>>;
  showToast: any;
  tabDataRequirements: Record<string, string[]>;
  vendors: Vendor[];
  warehouses: Warehouse[];
}

export function useManufacturingData({ batchSearchParam, batches, batchesPage, batchesTotalPages, boms, entries, hasMoreMaterials, loadedRef, loading, loadingBatchesRef, loadingMoreMaterials, loadingMoreMaterialsRef, materialSearch, materials, materialsPage, materialsRequestRef, mfgUnitFilter, products, setBatchPageError, setBatches, setBatchesPage, setBatchesTotalPages, setBoms, setDatasetErrors, setEntries, setExpiryAlerts, setHasMoreMaterials, setLoading, setLoadingMoreMaterials, setManufacturingUnits, setMaterialPageError, setMaterials, setMaterialsPage, setMaterialsTotalPages, setMfgAnalytics, setMrpData, setMrpLoading, setProdManufacturingUnitId, setProducts, setRefreshing, setVendors, setWarehouses, showToast, tabDataRequirements, vendors, warehouses }: Deps) {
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
  return { fetchDataset, fetchTabData, loadMoreBatches, handleLoadMoreMaterials, handleLoadMoreBatches, triggerLoadMoreMaterials, fetchTabDataBackground };
}
