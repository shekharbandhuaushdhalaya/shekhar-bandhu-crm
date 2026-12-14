import { useCallback, useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { api, MrDashboardSummary, Product } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useMrHierarchy } from './useMrHierarchy';
import { useMrTransfer } from './useMrTransfer';
import { useListState } from '../../utils/useListState';
import { unwrapList } from '../../utils/api/core';
import { useMrMaster } from './useMrMaster';
import { useMrActivity } from './useMrActivity';
import { messageOf } from './mrRequests';
import type { MrActivityKey, MrTab } from './mrRequests';

export function useMrWorkspace() {
  const perm = usePermission();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const isOrgAdmin = ['admin', 'owner'].includes(String(user?.firmRole || user?.role || '').toLowerCase());

  const [activeTab, setActiveTab] = useListState<MrTab>('mr_tab', 'mrs');
  const [refreshing, setRefreshing] = useState(false);
  const [activityErrors, setActivityErrors] = useState<Partial<Record<MrActivityKey, string>>>({});
  const [selectedMrId, setSelectedMrId] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [dashboard, setDashboard] = useState<MrDashboardSummary | null>(null);
  const [dateRange, setDateRange] = useState('thisMonth');

  const mountedRef = useRef(true);
  const refreshRequestRef = useRef(0);
  const productsRequestRef = useRef(0);
  const dashboardRequestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshRequestRef.current += 1;
      productsRequestRef.current += 1;
      dashboardRequestRef.current += 1;
    };
  }, []);

  const master = useMrMaster({ showToast, confirm, userEmail: user?.email, setSelectedMrId });
  const activity = useMrActivity({ selectedMrId, activeTab, products, showToast, setActivityErrors });

  const { mrSearch, setMrSearch, loadMrs } = master;
  const { loadAssignments, loadAttendance, loadVisits, loadExpenses } = activity;

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== mrSearch) setMrSearch(params.search);
  }, [params.search, mrSearch, setMrSearch]);

  const loadProducts = useCallback(async () => {
    const requestId = ++productsRequestRef.current;
    try {
      const result = unwrapList(await api.getProducts());
      if (mountedRef.current && requestId === productsRequestRef.current) setProducts(result);
    } catch (error: unknown) {
      if (mountedRef.current && requestId === productsRequestRef.current) {
        showToast(messageOf(error, 'Unable to load products'), 'error');
      }
    }
  }, [showToast]);

  const hierarchy = useMrHierarchy({ isOrgAdmin, showToast, setActivityErrors });
  const transfer = useMrTransfer({ mrs: master.mrs, loadMrs, setHierarchyNodes: hierarchy.setHierarchyNodes, showToast });

  const loadDashboard = useCallback(async () => {
    const requestId = ++dashboardRequestRef.current;
    try {
      const now = new Date();
      let from: string | undefined;
      let to: string | undefined;
      if (dateRange === 'thisMonth') {
        from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
        to = now.toISOString();
      } else if (dateRange === 'lastMonth') {
        from = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
        to = new Date(now.getFullYear(), now.getMonth(), 0).toISOString();
      } else if (dateRange === 'thisQuarter') {
        const q = Math.floor(now.getMonth() / 3);
        from = new Date(now.getFullYear(), q * 3, 1).toISOString();
        to = now.toISOString();
      }
      const result = await api.getMrDashboard(from, to);
      if (mountedRef.current && requestId === dashboardRequestRef.current) {
        setDashboard(result);
        setActivityErrors(prev => ({ ...prev, dashboard: undefined }));
      }
    } catch (error: unknown) {
      if (mountedRef.current && requestId === dashboardRequestRef.current) {
        const message = messageOf(error, 'Unable to load medical representative dashboard');
        setActivityErrors(prev => ({ ...prev, dashboard: message }));
        showToast(message, 'error');
      }
    }
  }, [dateRange, showToast]);

  useEffect(() => {
    loadMrs();
    loadProducts();
  }, [loadMrs, loadProducts]);

  useEffect(() => {
    if (activeTab === 'mrs') loadMrs();
    else if (activeTab === 'portfolio' && selectedMrId) loadAssignments(selectedMrId);
    else if (activeTab === 'attendance' && selectedMrId) loadAttendance(selectedMrId);
    else if (activeTab === 'visits' && selectedMrId) loadVisits(selectedMrId);
    else if (activeTab === 'expenses' && selectedMrId) loadExpenses(selectedMrId);
    else if (activeTab === 'dashboard') loadDashboard();
    else if (activeTab === 'hierarchy') hierarchy.loadHierarchy();
  }, [activeTab, selectedMrId, loadMrs, loadAssignments, loadAttendance, loadVisits, loadExpenses, loadDashboard, hierarchy.loadHierarchy]);

  const onRefresh = useCallback(async () => {
    const refreshId = ++refreshRequestRef.current;
    setRefreshing(true);
    api.clearCache();
    try {
      if (activeTab === 'mrs') await loadMrs();
      else if (activeTab === 'dashboard') await loadDashboard();
      else if (activeTab === 'portfolio' && selectedMrId) await loadAssignments(selectedMrId);
      else if (activeTab === 'attendance' && selectedMrId) await loadAttendance(selectedMrId);
      else if (activeTab === 'visits' && selectedMrId) await loadVisits(selectedMrId);
      else if (activeTab === 'expenses' && selectedMrId) await loadExpenses(selectedMrId);
      else if (activeTab === 'hierarchy') await hierarchy.loadHierarchy();
    } finally {
      if (mountedRef.current && refreshId === refreshRequestRef.current) setRefreshing(false);
    }
  }, [activeTab, selectedMrId, loadMrs, loadDashboard, loadAssignments, loadAttendance, loadVisits, loadExpenses, hierarchy.loadHierarchy]);

  const TABS: { id: MrTab; label: string; icon: keyof typeof Ionicons.glyphMap; desc: string }[] = [
    { id: 'dashboard', label: 'Overview', icon: 'stats-chart', desc: 'Performance & ROI' },
    { id: 'mrs', label: 'Team', icon: 'people', desc: 'Field Team Directory' },
    { id: 'portfolio', label: 'Portfolio', icon: 'briefcase-outline', desc: 'Doctors, Chemists & Territories' },
    { id: 'attendance', label: 'Attendance', icon: 'location', desc: 'Check-ins & Distance' },
    { id: 'visits', label: 'Visits', icon: 'medkit', desc: 'Clinic Calls & Orders' },
    { id: 'expenses', label: 'Expenses', icon: 'wallet', desc: 'T&E & Approvals' },
    ...(isOrgAdmin ? [{ id: 'hierarchy' as MrTab, label: 'Organisation Hierarchy', icon: 'git-network-outline' as keyof typeof Ionicons.glyphMap, desc: 'Reporting levels & territories' }] : []),
  ];

  return {
    ...hierarchy,
    ...transfer,
    ...master,
    ...activity,
    TABS,
    activeTab,
    setActiveTab,
    isOrgAdmin,
    selectedMrId,
    setSelectedMrId,
    perm,
    activityErrors,
    dashboard,
    dateRange,
    loadDashboard,
    onRefresh,
    refreshing,
    setDateRange,
    showToast,
    products,
  };
}
