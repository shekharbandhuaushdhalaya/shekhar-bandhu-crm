import { useCallback, useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useMrHierarchy } from './useMrHierarchy';
import { useMrTransfer } from './useMrTransfer';
import { useListState } from '../../utils/useListState';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { unwrapList } from '../../utils/api/core';
import { useMrMaster } from './useMrMaster';
import { useMrActivity } from './useMrActivity';
import type { MrActivityKey, MrTab } from './mrRequests';

export function useMrWorkspace() {
  const perm = usePermission();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const isOrgAdmin = ['admin', 'owner'].includes(String(user?.firmRole || user?.role || '').toLowerCase());

  const [activeTab, setActiveTab] = useListState<MrTab>('mr_tab', 'mrs');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMrId, setSelectedMrId] = useState('');
  const [dateRange, setDateRange] = useState('thisMonth');

  const mountedRef = useRef(true);
  const refreshRequestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshRequestRef.current += 1;
    };
  }, []);

  const productsQuery = useRetainedQuery(
    'mr:products',
    useCallback(async () => unwrapList(await api.getProducts()), []),
    'Unable to load products',
  );
  const products = productsQuery.data ?? [];

  const dashboardQuery = useRetainedQuery(
    `mr:dashboard:${dateRange}`,
    useCallback(async () => {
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
      return api.getMrDashboard(from, to);
    }, [dateRange]),
    'Unable to load medical representative dashboard',
  );
  const dashboard = dashboardQuery.data;

  const master = useMrMaster({ showToast, confirm, userEmail: user?.email, selectedMrId, setSelectedMrId });
  const activity = useMrActivity({ selectedMrId, activeTab, products, showToast });

  const hierarchy = useMrHierarchy({ isOrgAdmin, showToast });
  const { loadHierarchy } = hierarchy;

  const { mrSearch, setMrSearch, loadMrs } = master;
  const { loadAssignments, loadAttendance, loadVisits, loadExpenses } = activity;
  const transfer = useMrTransfer({ mrs: master.mrs, loadMrs, setHierarchyNodes: hierarchy.setHierarchyNodes, showToast });

  const params = useLocalSearchParams<{ search?: string }>();

  const loadProducts = productsQuery.reload;
  const loadDashboard = dashboardQuery.reload;

  // Every tab's banner is the failure of the question that tab asked.
  const activityErrors: Partial<Record<MrActivityKey, string>> = {
    portfolio: activity.assignmentsError,
    attendance: activity.attendanceError,
    visits: activity.visitsError,
    expenses: activity.expensesError,
    dashboard: dashboardQuery.error,
    hierarchy: hierarchy.hierarchyError,
  };

  // A deep link seeds the MR search box once; typing afterwards is not overwritten.
  const [appliedSearchParam, setAppliedSearchParam] = useState(params.search);
  if (params.search && params.search !== appliedSearchParam) {
    setAppliedSearchParam(params.search);
    if (params.search && params.search !== mrSearch) setMrSearch(params.search);
  }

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
      else if (activeTab === 'hierarchy') await loadHierarchy();
    } finally {
      if (mountedRef.current && refreshId === refreshRequestRef.current) setRefreshing(false);
    }
  }, [activeTab, selectedMrId, loadMrs, loadDashboard, loadAssignments, loadAttendance, loadVisits, loadExpenses, loadHierarchy]);

  const TABS: { id: MrTab; label: string; icon: keyof typeof Ionicons.glyphMap; desc: string }[] = [
    { id: 'dashboard', label: 'Overview', icon: 'stats-chart', desc: 'Performance & ROI' },
    { id: 'mrs', label: 'Team', icon: 'people', desc: 'Field team directory' },
    { id: 'portfolio', label: 'Portfolio', icon: 'briefcase-outline', desc: 'Doctors, Chemists & Territories' },
    { id: 'attendance', label: 'Attendance', icon: 'location', desc: 'Check-ins & Distance' },
    { id: 'visits', label: 'Visits', icon: 'medkit', desc: 'Clinic Calls & Orders' },
    { id: 'expenses', label: 'Expenses', icon: 'wallet', desc: 'T&E & Approvals' },
    ...(isOrgAdmin ? [{ id: 'hierarchy' as MrTab, label: 'Organisation hierarchy', icon: 'git-network-outline' as keyof typeof Ionicons.glyphMap, desc: 'Reporting levels & territories' }] : []),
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
    loadProducts,
    onRefresh,
    refreshing,
    setDateRange,
    showToast,
    products,
  };
}
