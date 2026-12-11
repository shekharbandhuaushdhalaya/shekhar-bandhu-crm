import { formatDate, formatMoneyAuto, formatNumber } from '../../utils/format';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions, Platform, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { api, MedicalRepresentative, MrDailyLog, MrVisit, MrAssignment, Doctor, MrExpense, MrDashboardSummary, Product } from '../../utils/api';
import { LightColors, Spacing, Radius, Shadows, Typography, Layout } from '../../constants/theme';
import { WorkspaceTabs, WorkspaceLoading, WorkspaceError, StatusPill, EmptyState, WorkspaceTransition } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { FormField } from '../../components/FormField';
import { ListToolbar } from '../../components/ListToolbar';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { AppModal } from '../../components/AppModal';
import { categoryIcons, MrSelector } from '../../features/medicalreps/mrHelpers';
import { createStyles } from '../../features/medicalreps/medicalRepStyles';
import MrDashboardTab from '../../features/medicalreps/tabs/MrDashboardTab';
import MrListTab from '../../features/medicalreps/tabs/MrListTab';
import MrAttendanceTab from '../../features/medicalreps/tabs/MrAttendanceTab';
import MrVisitsTab from '../../features/medicalreps/tabs/MrVisitsTab';
import MrPortfolioTab from '../../features/medicalreps/tabs/MrPortfolioTab';
import MrExpensesTab from '../../features/medicalreps/tabs/MrExpensesTab';
import MrHierarchyTab from '../../features/medicalreps/tabs/MrHierarchyTab';

type Tab = 'dashboard' | 'mrs' | 'portfolio' | 'attendance' | 'visits' | 'expenses' | 'hierarchy';

export default function MedicalRepsScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const isOrgAdmin = ['admin', 'owner'].includes(String(user?.firmRole || user?.role || '').toLowerCase());
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [activeTab, setActiveTab] = useListState<Tab>('mr_tab', 'mrs');
  const [refreshing, setRefreshing] = useState(false);
  const refreshRequestRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [mrLoadError, setMrLoadError] = useState('');
  const [activityErrors, setActivityErrors] = useState<Partial<Record<'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>>({});

  // MR Master
  const [mrs, setMrs] = useState<MedicalRepresentative[]>([]);
  const [mrSearch, setMrSearch] = useListState('mr_search', '');
  
  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== mrSearch) {
      setMrSearch(params.search);
    }
  }, [params.search]);

  const [mrModal, setMrModal] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [mrSaving, setMrSaving] = useState(false);
  const [editMr, setEditMr] = useState<MedicalRepresentative | null>(null);
  const [mrForm, setMrForm] = useState({ name: '', phone: '', email: '', code: '', territory: '', monthlyTarget: 0, address: '', notes: '' });
  const [transferModal, setTransferModal] = useState(false);
  const [transferMr, setTransferMr] = useState<MedicalRepresentative | null>(null);
  const [transferTerritory, setTransferTerritory] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferDoctors, setTransferDoctors] = useState<Doctor[]>([]);
  const [transferAssignments, setTransferAssignments] = useState<Record<string, 'retain' | 'assign' | 'unassign'>>({});
  const [transferTargetMrId, setTransferTargetMrId] = useState('');
  const [transferReportingTo, setTransferReportingTo] = useState('');
  const [transferOriginalReportingTo, setTransferOriginalReportingTo] = useState('');
  const [transferLoading, setTransferLoading] = useState(false);
  const [hierarchyNodes, setHierarchyNodes] = useState<any[]>([]);
  const [orgUsers, setOrgUsers] = useState<any[]>([]);
  const [hierarchyUserId, setHierarchyUserId] = useState('');
  const [hierarchyParentUserId, setHierarchyParentUserId] = useState('');
  const [hierarchyTitle, setHierarchyTitle] = useState('');
  const [hierarchyLevelKey, setHierarchyLevelKey] = useState('');
  const [hierarchyLevelOrder, setHierarchyLevelOrder] = useState('');
  const [hierarchyRegion, setHierarchyRegion] = useState('');
  const [hierarchyZone, setHierarchyZone] = useState('');
  const [hierarchyTerritories, setHierarchyTerritories] = useState('');
  const [hierarchySaving, setHierarchySaving] = useState(false);

  // Flexible MR portfolio assignments
  const [assignments, setAssignments] = useState<MrAssignment[]>([]);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentHasMore, setAssignmentHasMore] = useState(false);
  const [assignmentModal, setAssignmentModal] = useState(false);
  const [assignmentForm, setAssignmentForm] = useState<Partial<MrAssignment>>({ entityType: 'doctor', entityName: '', area: '', territory: '', role: 'primary', priority: 'normal', preferredVisitDays: [], notes: '' });

  // Selected MR ID (consolidated from attendance/visits)
  const [selectedMrId, setSelectedMrId] = useState<string>('');
  const selectedMr = React.useMemo(() => mrs.find(m => m._id === selectedMrId), [mrs, selectedMrId]);

  // Attendance
  const [attendanceLogs, setAttendanceLogs] = useState<MrDailyLog[]>([]);
  const [checkInModal, setCheckInModal] = useState(false);
  const [checkInForm, setCheckInForm] = useState<{
    location: string;
    startKmReading: number;
    latitude?: number;
    longitude?: number;
  }>({ location: '', startKmReading: 0 });
  const [checkOutModal, setCheckOutModal] = useState(false);
  const [checkOutForm, setCheckOutForm] = useState<{
    location: string;
    endKmReading: number;
    latitude?: number;
    longitude?: number;
  }>({ location: '', endKmReading: 0 });

  // Visits & Products
  const [products, setProducts] = useState<Product[]>([]);
  const [visits, setVisits] = useState<MrVisit[]>([]);
  const [visitModal, setVisitModal] = useState(false);
  const [visitForm, setVisitForm] = useState<{
    doctorId?: string;
    doctorName: string;
    clinicName: string;
    specialization: string;
    city: string;
    purpose: string;
    orderTaken: boolean;
    orderAmount: number;
    sampleDetails: any[];
    feedback: string;
    notes: string;
    latitude?: number;
    longitude?: number;
  }>({
    doctorId: undefined,
    doctorName: '',
    clinicName: '',
    specialization: '',
    city: '',
    purpose: 'promotion',
    orderTaken: false,
    orderAmount: 0,
    sampleDetails: [],
    feedback: '',
    notes: '',
    latitude: undefined,
    longitude: undefined,
  });
  const [doctorSuggestions, setDoctorSuggestions] = useState<Doctor[]>([]);
  const [showDoctorSuggestions, setShowDoctorSuggestions] = useState(false);
  const [sampleProdId, setSampleProdId] = useState('');
  const [sampleQty, setSampleQty] = useState<string>('1');

  // Expenses
  const [expenses, setExpenses] = useState<MrExpense[]>([]);
  const [expenseFilter, setExpenseFilter] = useState('all');
  const [expenseModal, setExpenseModal] = useState(false);
  const [expenseForm, setExpenseForm] = useState({ category: 'travel', amount: 0, description: '' });
  const [expenseRejectionId, setExpenseRejectionId] = useState<string | null>(null);
  const [expenseRejectionReason, setExpenseRejectionReason] = useState('');
  const [expenseReversalId, setExpenseReversalId] = useState<string | null>(null);
  const [expenseReversalReason, setExpenseReversalReason] = useState('');
  const [expenseReversalReference, setExpenseReversalReference] = useState('');

  // Dashboard
  const [dashboard, setDashboard] = useState<MrDashboardSummary | null>(null);
  const [mrPage, setMrPage] = useState(1);
  const [mrHasMore, setMrHasMore] = useState(true);
  const [mrLoadingMore, setMrLoadingMore] = useState(false);
  const mrRequestRef = useRef(0);
  const mrPageSize = 25;
  const [attendancePage, setAttendancePage] = useState(1);
  const [attendanceHasMore, setAttendanceHasMore] = useState(false);
  const [visitsPage, setVisitsPage] = useState(1);
  const [visitsHasMore, setVisitsHasMore] = useState(false);
  const [expensesPage, setExpensesPage] = useState(1);
  const [expensesHasMore, setExpensesHasMore] = useState(false);
  const [activityLoadingMore, setActivityLoadingMore] = useState(false);
  const activityRequestRef = useRef(0);
  const mountedRef = useRef(true);
  const productsRequestRef = useRef(0);
  const dashboardRequestRef = useRef(0);
  const [dateRange, setDateRange] = useState('thisMonth');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshRequestRef.current += 1;
      mrRequestRef.current += 1;
      activityRequestRef.current += 1;
      productsRequestRef.current += 1;
      dashboardRequestRef.current += 1;
    };
  }, []);

  const loadProducts = useCallback(async () => {
    const requestId = ++productsRequestRef.current;
    try {
      const result = await api.getProducts();
      if (mountedRef.current && requestId === productsRequestRef.current) setProducts(result);
    } catch (err: any) {
      if (mountedRef.current && requestId === productsRequestRef.current) showToast(err?.message || 'Unable to load products', 'error');
    }
  }, [showToast]);

  const loadHierarchy = useCallback(async () => {
    if (!isOrgAdmin) return;
    try {
      const [nodes, users] = await Promise.all([api.getSalesHierarchy(), api.getUsers()]);
      setHierarchyNodes(Array.isArray(nodes) ? nodes : []);
      setOrgUsers(Array.isArray(users) ? users.filter((item: any) => item && item._id) : []);
      setActivityErrors(prev => ({ ...prev, hierarchy: undefined }));
    } catch (err: any) {
      const message = err?.message || 'Unable to load sales reporting hierarchy.';
      setActivityErrors(prev => ({ ...prev, hierarchy: message }));
      showToast(message, 'error');
    }
  }, [isOrgAdmin, showToast]);

  const resetHierarchyForm = () => {
    setHierarchyUserId(''); setHierarchyParentUserId(''); setHierarchyTitle('');
    setHierarchyLevelKey(''); setHierarchyLevelOrder(''); setHierarchyRegion('');
    setHierarchyZone(''); setHierarchyTerritories('');
  };

  const editHierarchyNode = (node: any) => {
    setHierarchyUserId(typeof node.userId === 'object' ? node.userId?._id : node.userId || '');
    setHierarchyParentUserId(typeof node.parentUserId === 'object' ? node.parentUserId?._id : node.parentUserId || '');
    setHierarchyTitle(node.title || ''); setHierarchyLevelKey(node.levelKey || '');
    setHierarchyLevelOrder(String(node.levelOrder || '')); setHierarchyRegion(node.region || '');
    setHierarchyZone(node.zone || ''); setHierarchyTerritories((node.territories || []).join(', '));
  };

  const handleSaveHierarchy = async () => {
    const order = Number(hierarchyLevelOrder);
    if (!hierarchyUserId || !hierarchyTitle.trim() || !hierarchyLevelKey.trim() || !Number.isInteger(order) || order < 1 || order > 20) {
      showToast('Choose a user and enter a title, level key and valid level order (1–20).', 'info');
      return;
    }
    setHierarchySaving(true);
    try {
      await api.updateSalesHierarchy(hierarchyUserId, {
        title: hierarchyTitle.trim(), levelKey: hierarchyLevelKey.trim().toLowerCase(),
        levelOrder: order, parentUserId: hierarchyParentUserId || null,
        region: hierarchyRegion.trim(), zone: hierarchyZone.trim(),
        territories: hierarchyTerritories.split(',').map(value => value.trim()).filter(Boolean)
      });
      showToast('Sales hierarchy seat saved.', 'success');
      resetHierarchyForm();
      await loadHierarchy();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save hierarchy seat.', 'error');
    } finally {
      setHierarchySaving(false);
    }
  };

  const loadMrs = useCallback(async () => {
    const requestId = ++mrRequestRef.current;
    setMrPage(1);
    setMrHasMore(true);
    setMrLoadError('');
    try {
      const response = await api.getMRs(mrSearch, undefined, 1, mrPageSize) as {
        items: MedicalRepresentative[]; page: number; totalPages: number;
      };
      if (requestId !== mrRequestRef.current) return;
      const items = response.items || [];
      setMrs(items);
      setMrHasMore((response.page || 1) < (response.totalPages || 1));
      const active = items.filter(m => m.isActive);
      if (active.length > 0) {
        const loggedInMr = user?.email ? active.find(m => m.email?.toLowerCase() === user.email.toLowerCase()) : null;
        const defaultMrId = loggedInMr ? loggedInMr._id : active[0]._id;
        setSelectedMrId(prev => prev || defaultMrId);
      }
    } catch (err: any) {
      if (mountedRef.current && requestId === mrRequestRef.current) setMrLoadError(err?.message || 'Unable to load medical representatives');
    } finally {
      if (mountedRef.current && requestId === mrRequestRef.current) setLoading(false);
    }
  }, [mrSearch, user]);

  const loadMoreMrs = useCallback(async () => {
    if (!mrHasMore || loading || mrLoadingMore) return;
    const requestId = mrRequestRef.current;
    const nextPage = mrPage + 1;
    setMrLoadingMore(true);
    try {
      const response = await api.getMRs(mrSearch, undefined, nextPage, mrPageSize) as {
        items: MedicalRepresentative[]; page: number; totalPages: number;
      };
      if (requestId !== mrRequestRef.current) return;
      setMrs(previous => {
        const ids = new Set(previous.map(item => item._id));
        return [...previous, ...(response.items || []).filter(item => !ids.has(item._id))];
      });
      setMrPage(nextPage);
      setMrHasMore(nextPage < (response.totalPages || nextPage));
    } catch (err: any) {
      showToast(err?.message || 'Unable to load more medical representatives', 'error');
    } finally {
      if (requestId === mrRequestRef.current) {
        setMrLoadingMore(false);
      }
    }
  }, [mrHasMore, loading, mrLoadingMore, mrPage, mrSearch, showToast]);

  const handleLoadMoreMrs = useInfiniteScrollTrigger(loadMoreMrs, loading || mrLoadingMore, mrHasMore);

  const loadAssignments = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;
    setAssignmentPage(1);
    setAssignmentHasMore(false);
    try {
      const result = await api.getMrAssignments(mrId, undefined, 'true', 1, mrPageSize) as { items: MrAssignment[]; page: number; totalPages: number };
      if (requestId !== activityRequestRef.current) return;
      setAssignments(result.items || []);
      setAssignmentHasMore((result.page || 1) < (result.totalPages || 1));
      setActivityErrors(prev => ({ ...prev, portfolio: undefined }));
    } catch (err: any) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = err?.message || 'Unable to load portfolio assignments';
        setActivityErrors(prev => ({ ...prev, portfolio: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast]);

  const saveAssignment = async () => {
    if (!selectedMrId || !assignmentForm.entityName?.trim()) {
      showToast('Enter an account name', 'error');
      return;
    }
    try {
      await api.createMrAssignment(selectedMrId, assignmentForm);
      showToast('Assignment added', 'success');
      setAssignmentModal(false);
      loadAssignments(selectedMrId);
    } catch (e: any) {
      showToast(e?.message || 'Could not add assignment', 'error');
    }
  };

  const loadAttendance = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;

    setAttendancePage(1);
    setAttendanceHasMore(false);
    try {
      const result = await api.getMrAttendance(mrId, undefined, undefined, 1, mrPageSize) as { items: MrDailyLog[]; page: number; totalPages: number };
      if (requestId !== activityRequestRef.current) return;
      setAttendanceLogs(result.items || []);
      setAttendanceHasMore((result.page || 1) < (result.totalPages || 1));
      setActivityErrors(prev => ({ ...prev, attendance: undefined }));
    } catch (err: any) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = err?.message || 'Unable to load attendance records';
        setActivityErrors(prev => ({ ...prev, attendance: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast]);

  const loadVisits = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;

    setVisitsPage(1);
    setVisitsHasMore(false);
    try {
      const result = await api.getMrVisits(mrId, undefined, undefined, 1, mrPageSize) as { items: MrVisit[]; page: number; totalPages: number };
      if (requestId !== activityRequestRef.current) return;
      setVisits(result.items || []);
      setVisitsHasMore((result.page || 1) < (result.totalPages || 1));
      setActivityErrors(prev => ({ ...prev, visits: undefined }));
    } catch (err: any) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = err?.message || 'Unable to load visit records';
        setActivityErrors(prev => ({ ...prev, visits: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast]);

  const loadExpenses = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;

    setExpensesPage(1);
    setExpensesHasMore(false);
    try {
      const result = await api.getMrExpenses(mrId, undefined, undefined, undefined, 1, mrPageSize) as { items: MrExpense[]; page: number; totalPages: number };
      if (requestId !== activityRequestRef.current) return;
      setExpenses(result.items || []);
      setExpensesHasMore((result.page || 1) < (result.totalPages || 1));
      setActivityErrors(prev => ({ ...prev, expenses: undefined }));
    } catch (err: any) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = err?.message || 'Unable to load expense claims';
        setActivityErrors(prev => ({ ...prev, expenses: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast]);

  const loadMoreMrActivity = useCallback(async () => {
    if (!selectedMrId || activityLoadingMore) return;
    const activity = activeTab;
    const hasMore = activity === 'attendance' ? attendanceHasMore : activity === 'visits' ? visitsHasMore : activity === 'expenses' ? expensesHasMore : activity === 'portfolio' ? assignmentHasMore : false;
    if (!hasMore || !['attendance', 'visits', 'expenses', 'portfolio'].includes(activity)) return;
    const requestId = activityRequestRef.current;
    const mrId = selectedMrId;
    const nextPage = (activity === 'attendance' ? attendancePage : activity === 'visits' ? visitsPage : activity === 'expenses' ? expensesPage : assignmentPage) + 1;
    setActivityLoadingMore(true);
    try {
      if (activity === 'attendance') {
        const result = await api.getMrAttendance(mrId, undefined, undefined, nextPage, mrPageSize) as { items: MrDailyLog[]; totalPages: number };
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setAttendanceLogs(prev => { const ids = new Set(prev.map(x => x._id)); return [...prev, ...(result.items || []).filter(x => !ids.has(x._id))]; });
        setAttendancePage(nextPage);
        setAttendanceHasMore(nextPage < (result.totalPages || nextPage));
      } else if (activity === 'visits') {
        const result = await api.getMrVisits(mrId, undefined, undefined, nextPage, mrPageSize) as { items: MrVisit[]; totalPages: number };
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setVisits(prev => { const ids = new Set(prev.map(x => x._id)); return [...prev, ...(result.items || []).filter(x => !ids.has(x._id))]; });
        setVisitsPage(nextPage);
        setVisitsHasMore(nextPage < (result.totalPages || nextPage));
      } else if (activity === 'expenses') {
        const result = await api.getMrExpenses(mrId, undefined, undefined, undefined, nextPage, mrPageSize) as { items: MrExpense[]; totalPages: number };
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setExpenses(prev => { const ids = new Set(prev.map(x => x._id)); return [...prev, ...(result.items || []).filter(x => !ids.has(x._id))]; });
        setExpensesPage(nextPage);
        setExpensesHasMore(nextPage < (result.totalPages || nextPage));
      } else {
        const result = await api.getMrAssignments(mrId, undefined, 'true', nextPage, mrPageSize) as { items: MrAssignment[]; totalPages: number };
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setAssignments(prev => { const ids = new Set(prev.map(x => x._id)); return [...prev, ...(result.items || []).filter(x => !ids.has(x._id))]; });
        setAssignmentPage(nextPage);
        setAssignmentHasMore(nextPage < (result.totalPages || nextPage));
      }
    } catch (err: any) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        showToast(err?.message || 'Unable to load more activity', 'error');
      }
    } finally {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        setActivityLoadingMore(false);
      }
    }
  }, [selectedMrId, activeTab, activityLoadingMore, attendanceHasMore, visitsHasMore, expensesHasMore, assignmentHasMore, attendancePage, visitsPage, expensesPage, assignmentPage, showToast]);

  const activeActivityHasMore = activeTab === 'attendance' ? attendanceHasMore : activeTab === 'visits' ? visitsHasMore : activeTab === 'expenses' ? expensesHasMore : activeTab === 'portfolio' ? assignmentHasMore : false;
  const handleLoadMoreMrActivity = useInfiniteScrollTrigger(loadMoreMrActivity, activityLoadingMore, activeActivityHasMore);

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
    } catch (err: any) {
      if (mountedRef.current && requestId === dashboardRequestRef.current) {
        const message = err?.message || 'Unable to load medical representative dashboard';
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
    else if (activeTab === 'hierarchy') loadHierarchy();
  }, [activeTab, selectedMrId, loadMrs, loadAssignments, loadAttendance, loadVisits, loadExpenses, loadDashboard, loadHierarchy]);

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

  const fetchGpsLocation = (): Promise<{ latitude?: number; longitude?: number }> => {
    return new Promise((resolve) => {
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude
            });
          },
          (_) => resolve({}),
          { timeout: 5000, enableHighAccuracy: true }
        );
      } else {
        resolve({});
      }
    });
  };

  const handleOpenCheckInModal = async () => {
    setCheckInForm({ location: '', startKmReading: 0 });
    setCheckInModal(true);
    const coords = await fetchGpsLocation();
    if (coords.latitude !== undefined && coords.longitude !== undefined) {
      const lat = coords.latitude;
      const lng = coords.longitude;
      setCheckInForm(prev => ({
        ...prev,
        latitude: lat,
        longitude: lng,
        location: prev.location ? prev.location : `GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)}`
      }));
      showToast(`GPS acquired: ${lat.toFixed(4)}, ${lng.toFixed(4)}`, 'success');
    }
  };

  const handleOpenCheckOutModal = async () => {
    setCheckOutForm({ location: '', endKmReading: 0 });
    setCheckOutModal(true);
    const coords = await fetchGpsLocation();
    if (coords.latitude !== undefined && coords.longitude !== undefined) {
      const lat = coords.latitude;
      const lng = coords.longitude;
      setCheckOutForm(prev => ({
        ...prev,
        latitude: lat,
        longitude: lng,
        location: prev.location ? prev.location : `GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)}`
      }));
      showToast(`GPS acquired: ${lat.toFixed(4)}, ${lng.toFixed(4)}`, 'success');
    }
  };

  const handleCheckInSubmit = async () => {
    if (!selectedMrId) return;
    try {
      let coords: { latitude?: number; longitude?: number } = { latitude: checkInForm.latitude, longitude: checkInForm.longitude };
      if (!coords.latitude || !coords.longitude) {
        showToast('Capturing GPS location...', 'info');
        coords = await fetchGpsLocation();
      }
      const payload = {
        ...checkInForm,
        latitude: coords.latitude,
        longitude: coords.longitude
      };
      await api.mrCheckIn(selectedMrId, payload);
      showToast('Field check-in recorded with live GPS coordinates!', 'success');
      setCheckInModal(false);
      setCheckInForm({ location: '', startKmReading: 0 });
      loadAttendance(selectedMrId);
    } catch (err: any) {
      showToast(err.message || 'Check-in failed', 'error');
    }
  };

  const handleCheckOutSubmit = async () => {
    if (!selectedMrId) return;
    try {
      let coords: { latitude?: number; longitude?: number } = { latitude: checkOutForm.latitude, longitude: checkOutForm.longitude };
      if (!coords.latitude || !coords.longitude) {
        showToast('Capturing GPS location...', 'info');
        coords = await fetchGpsLocation();
      }
      const payload = {
        ...checkOutForm,
        latitude: coords.latitude,
        longitude: coords.longitude
      };
      await api.mrCheckOut(selectedMrId, payload);
      showToast('Field check-out recorded with live GPS coordinates!', 'success');
      setCheckOutModal(false);
      setCheckOutForm({ location: '', endKmReading: 0 });
      loadAttendance(selectedMrId);
    } catch (err: any) {
      showToast(err.message || 'Check-out failed', 'error');
    }
  };

  const handleAddSampleProduct = () => {
    if (!sampleProdId) return;
    const prod = products.find(p => p._id === sampleProdId);
    if (!prod) return;
    const parsedQty = Math.max(1, parseInt(sampleQty) || 1);

    setVisitForm(prev => {
      const existingIndex = prev.sampleDetails.findIndex(s => s.productId === sampleProdId);
      if (existingIndex >= 0) {
        const updated = [...prev.sampleDetails];
        updated[existingIndex] = {
          ...updated[existingIndex],
          qty: updated[existingIndex].qty + parsedQty
        };
        return { ...prev, sampleDetails: updated };
      }
      return {
        ...prev,
        sampleDetails: [
          ...prev.sampleDetails,
          { productId: prod._id, name: prod.name, qty: parsedQty }
        ]
      };
    });
    setSampleProdId('');
    setSampleQty('1');
  };

  const handleUpdateSampleQty = (prodId: string, delta: number) => {
    setVisitForm(prev => {
      const updated = prev.sampleDetails.map(s => {
        if (s.productId === prodId) {
          const newQty = s.qty + delta;
          return newQty > 0 ? { ...s, qty: newQty } : null;
        }
        return s;
      }).filter(Boolean) as any[];
      return { ...prev, sampleDetails: updated };
    });
  };

  const handleRemoveSampleProduct = (prodId?: string) => {
    setVisitForm(prev => ({
      ...prev,
      sampleDetails: prev.sampleDetails.filter(s => s.productId !== prodId)
    }));
  };

  const handleSaveMr = async () => {
    const name = mrForm.name.trim();
    const phone = mrForm.phone.trim();
    const email = mrForm.email.trim();
    let hasError = false;
    if (!name) { showToast('Please enter the Medical Representative name', 'info'); hasError = true; }
    else if (!phone) { showToast('Please enter a phone number', 'info'); hasError = true; }
    else if (email && !/^\S+@\S+\.\S+$/.test(email)) { showToast('Please enter a valid email address', 'info'); hasError = true; }
    else if (mrForm.monthlyTarget < 0 || !Number.isFinite(mrForm.monthlyTarget)) { showToast('Monthly target must be 0 or more', 'info'); hasError = true; }
    
    if (hasError) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);

    setMrSaving(true);
    try {
      const payload: any = { ...mrForm, name, phone, email, monthlyTarget: Number(mrForm.monthlyTarget) || 0 };
      if (editMr) delete payload.territory;
      const saved = editMr
        ? await api.updateMR(editMr._id, payload)
        : await api.createMR(payload);
      showToast(editMr ? 'Medical Representative updated successfully' : 'Medical Representative created successfully', 'success');
      setMrModal(false);
      setEditMr(null);
      setMrForm({ name: '', phone: '', email: '', code: '', territory: '', monthlyTarget: 0, address: '', notes: '' });
      await loadMrs();
      if (!editMr && saved?._id) {
        setSelectedMrId(saved._id);
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to save Medical Representative. Please check the highlighted data and try again.', 'error');
    } finally {
      setMrSaving(false);
    }
  };

  const openTransferModal = async (mr: MedicalRepresentative) => {
    setTransferMr(mr);
    setTransferTerritory(mr.territory || '');
    setTransferReason('');
    setTransferAssignments({});
    const otherActiveMrs = mrs.filter(item => item.isActive && item._id !== mr._id);
    setTransferTargetMrId(otherActiveMrs[0]?._id || '');
    const currentReportingTo = typeof mr.reportingTo === 'object' ? mr.reportingTo?._id || '' : mr.reportingTo || '';
    setTransferReportingTo(currentReportingTo);
    setTransferOriginalReportingTo(currentReportingTo);
    setTransferModal(true);
    try { setHierarchyNodes(await api.getSalesHierarchy()); } catch { /* hierarchy selection remains optional until configured */ }
    try {
      const result = await api.getDoctors('', undefined, mr._id, 1, 100);
      setTransferDoctors(Array.isArray(result) ? result : (result?.data || []));
    } catch (err: any) {
      showToast(err?.message || 'Unable to load the MR doctor book.', 'error');
      setTransferDoctors([]);
    }
  };

  const handleSaveTransfer = async () => {
    if (!transferMr) return;
    if (!transferReason.trim()) { showToast('A reason is required for an auditable territory or doctor-book transfer.', 'info'); return; }
    const assignments = Object.entries(transferAssignments)
      .filter(([, action]) => action !== 'retain')
      .map(([doctorId, action]) => ({ doctorId, action, ...(action === 'assign' ? { targetMrId: transferTargetMrId } : {}) }));
    if (assignments.some(item => item.action === 'assign') && !transferTargetMrId) {
      showToast('Select an active target MR before moving doctors.', 'info');
      return;
    }
    setTransferLoading(true);
    try {
      await api.transferMedicalRep(transferMr._id, {
        territory: transferTerritory.trim(),
        reason: transferReason.trim(),
        ...(transferReportingTo !== transferOriginalReportingTo ? { reportingTo: transferReportingTo === '__none__' ? null : transferReportingTo || null } : {}),
        doctorAssignments: assignments
      });
      showToast('MR territory and doctor-book transfer saved with audit history.', 'success');
      setTransferModal(false);
      setTransferMr(null);
      await loadMrs();
    } catch (err: any) {
      showToast(err?.message || 'Unable to transfer territory or doctor assignments.', 'error');
    } finally {
      setTransferLoading(false);
    }
  };

  const handleDeleteMr = (id: string) => {
    confirm({
      title: 'Deactivate Medical Representative?',
      description: 'This revokes the representative’s access and ends active assignments while retaining visit, attendance, expense, tour-plan and sample history for audit and reconciliation.',
      destructive: true,
      confirmLabel: 'Deactivate Representative',
      iconName: 'trash-outline',
      onConfirm: () => {
        api.deleteMR(id).then(() => {
          showToast('MR deactivated; operational history retained', 'success');
          loadMrs();
        }).catch(err => showToast(err.message, 'error'));
      }
    });
  };

  const handleLogVisitLocation = async () => {
    try {
      showToast('Capturing current GPS coordinates...', 'info');
      const coords = await fetchGpsLocation();
      if (coords.latitude && coords.longitude) {
        setVisitForm(prev => ({
          ...prev,
          latitude: coords.latitude,
          longitude: coords.longitude
        }));
      } else {
        showToast('Unable to capture location. Please grant location permissions.', 'error');
      }
    } catch (err) {
      showToast('Failed to acquire GPS location', 'error');
    }
  };

  const handleDoctorNameChange = async (text: string) => {
    setVisitForm(prev => ({ ...prev, doctorName: text, doctorId: undefined }));
    if (text.trim().length >= 2) {
      try {
        const res = await api.getDoctors(text, undefined, undefined, 1, 5);
        const docs = res.doctors || [];
        setDoctorSuggestions(docs);
        setShowDoctorSuggestions(docs.length > 0);
      } catch {
        setDoctorSuggestions([]);
        setShowDoctorSuggestions(false);
      }
    } else {
      setDoctorSuggestions([]);
      setShowDoctorSuggestions(false);
    }
  };

  const handleSelectDoctorSuggestion = (doc: Doctor) => {
    setVisitForm(prev => ({
      ...prev,
      doctorId: doc._id,
      doctorName: doc.name,
      clinicName: doc.clinicName || prev.clinicName,
      specialization: doc.specialization || prev.specialization,
      city: doc.city || prev.city,
    }));
    setShowDoctorSuggestions(false);
    setDoctorSuggestions([]);
  };

  const handleSaveVisit = async () => {
    if (!visitForm.doctorName.trim()) {
      showToast('Doctor name is required', 'info');
      return;
    }
    if (!visitForm.latitude || !visitForm.longitude) {
      showToast('GPS location is required before saving this visit.', 'warning');
      return;
    }
    try {
      await api.createMrVisit(selectedMrId, visitForm);
      showToast('Doctor visit recorded with verified GPS location', 'success');
      setVisitModal(false);
      setShowDoctorSuggestions(false);
      setDoctorSuggestions([]);
      setVisitForm({
        doctorId: undefined, doctorName: '', clinicName: '', specialization: '', city: '',
        purpose: 'promotion', orderTaken: false, orderAmount: 0, sampleDetails: [],
        feedback: '', notes: '', latitude: undefined, longitude: undefined
      });
      loadVisits(selectedMrId);
    } catch (err: any) {
      showToast(err.message || 'Failed to save visit', 'error');
    }
  };

  const handleSaveExpense = async () => {
    if (expenseForm.amount <= 0) {
      showToast('Valid expense amount is required', 'info');
      return;
    }
    try {
      await api.createMrExpense(selectedMrId, expenseForm);
      showToast('Expense claim submitted', 'success');
      setExpenseModal(false);
      setExpenseForm({ category: 'travel', amount: 0, description: '' });
      loadExpenses(selectedMrId);
    } catch (err: any) {
      showToast(err.message || 'Failed to save expense', 'error');
    }
  };

  const handleApproveExpense = async (id: string, status: 'approved' | 'rejected') => {
    if (status === 'rejected') {
      setExpenseRejectionId(id);
      setExpenseRejectionReason('');
      return;
    }
    try {
      await api.approveMrExpense(id, status);
      showToast(`Expense ${status}`, 'success');
      loadExpenses(selectedMrId);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleConfirmExpenseRejection = async () => {
    const reason = expenseRejectionReason.trim();
    if (reason.length < 10) {
      showToast('Enter a rejection reason of at least 10 characters', 'info');
      return;
    }
    if (!expenseRejectionId) return;
    try {
      await api.approveMrExpense(expenseRejectionId, 'rejected', reason);
      showToast('Expense rejected with reason recorded', 'success');
      setExpenseRejectionId(null);
      setExpenseRejectionReason('');
      if (selectedMrId) loadExpenses(selectedMrId);
    } catch (err: any) {
      showToast(err.message || 'Failed to reject expense', 'error');
    }
  };

  const handleConfirmExpenseReversal = async () => {
    const reason = expenseReversalReason.trim();
    const reference = expenseReversalReference.trim();
    if (reason.length < 10) {
      showToast('Enter a reversal reason of at least 10 characters', 'info');
      return;
    }
    if (reference.length < 4) {
      showToast('Enter the posted finance journal or settlement reference', 'info');
      return;
    }
    if (!expenseReversalId) return;
    try {
      await api.reverseMrExpense(expenseReversalId, reason, reference);
      showToast('Approved expense claim reversed; finance reference recorded', 'success');
      setExpenseReversalId(null);
      setExpenseReversalReason('');
      setExpenseReversalReference('');
      if (selectedMrId) loadExpenses(selectedMrId);
    } catch (err: any) {
      showToast(err.message || 'Failed to reverse expense claim', 'error');
    }
  };

  const handleOpenNewMrModal = () => {
    setEditMr(null);
    const nextNum = (mrs.length + 1).toString().padStart(3, '0');
    setMrForm({
      name: '',
      phone: '',
      email: '',
      code: `MR-${nextNum}`,
      territory: '',
      monthlyTarget: 0,
      address: '',
      notes: ''
    });
    setMrModal(true);
  };

  const TABS: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap; desc: string }[] = [
    { id: 'dashboard', label: 'Overview', icon: 'stats-chart', desc: 'Performance & ROI' },
    { id: 'mrs', label: 'Team', icon: 'people', desc: 'Field Team Directory' },
    { id: 'portfolio', label: 'Portfolio', icon: 'briefcase-outline', desc: 'Doctors, Chemists & Territories' },
    { id: 'attendance', label: 'Attendance', icon: 'location', desc: 'Check-ins & Distance' },
    { id: 'visits', label: 'Visits', icon: 'medkit', desc: 'Clinic Calls & Orders' },
    { id: 'expenses', label: 'Expenses', icon: 'wallet', desc: 'T&E & Approvals' },
    ...(isOrgAdmin ? [{ id: 'hierarchy' as Tab, label: 'Organisation Hierarchy', icon: 'git-network-outline' as keyof typeof Ionicons.glyphMap, desc: 'Reporting levels & territories' }] : []),
  ];

  const renderHierarchy = () => <MrHierarchyTab
        activityErrors={activityErrors}
        editHierarchyNode={editHierarchyNode}
        handleOpenNewMrModal={handleOpenNewMrModal}
        handleSaveHierarchy={handleSaveHierarchy}
        hierarchyLevelKey={hierarchyLevelKey}
        hierarchyLevelOrder={hierarchyLevelOrder}
        hierarchyNodes={hierarchyNodes}
        hierarchyParentUserId={hierarchyParentUserId}
        hierarchyRegion={hierarchyRegion}
        hierarchySaving={hierarchySaving}
        hierarchyTerritories={hierarchyTerritories}
        hierarchyTitle={hierarchyTitle}
        hierarchyUserId={hierarchyUserId}
        hierarchyZone={hierarchyZone}
        loadHierarchy={loadHierarchy}
        mrs={mrs}
        onRefresh={onRefresh}
        orgUsers={orgUsers}
        refreshing={refreshing}
        resetHierarchyForm={resetHierarchyForm}
        setHierarchyLevelKey={setHierarchyLevelKey}
        setHierarchyLevelOrder={setHierarchyLevelOrder}
        setHierarchyParentUserId={setHierarchyParentUserId}
        setHierarchyRegion={setHierarchyRegion}
        setHierarchyTerritories={setHierarchyTerritories}
        setHierarchyTitle={setHierarchyTitle}
        setHierarchyUserId={setHierarchyUserId}
        setHierarchyZone={setHierarchyZone}
      />;

  const mrSelector = (onSelect: (id: string) => void, selectedId?: string) => (
    <MrSelector mrs={mrs} selectedId={selectedId} onSelect={onSelect} onAdd={handleOpenNewMrModal} />
  );

  const renderDashboard = () => <MrDashboardTab
        activityErrors={activityErrors}
        dashboard={dashboard}
        dateRange={dateRange}
        loadDashboard={loadDashboard}
        onRefresh={onRefresh}
        refreshing={refreshing}
        setDateRange={setDateRange}
      />;

  const renderMrList = () => <MrListTab
        editMr={editMr}
        handleDeleteMr={handleDeleteMr}
        handleLoadMoreMrs={handleLoadMoreMrs}
        handleOpenNewMrModal={handleOpenNewMrModal}
        handleSaveMr={handleSaveMr}
        handleSaveTransfer={handleSaveTransfer}
        hierarchyNodes={hierarchyNodes}
        isOrgAdmin={isOrgAdmin}
        loadMrs={loadMrs}
        loading={loading}
        mrForm={mrForm}
        mrLoadError={mrLoadError}
        mrLoadingMore={mrLoadingMore}
        mrModal={mrModal}
        mrSaving={mrSaving}
        mrSearch={mrSearch}
        mrs={mrs}
        onRefresh={onRefresh}
        openTransferModal={openTransferModal}
        perm={perm}
        refreshing={refreshing}
        setEditMr={setEditMr}
        setMrForm={setMrForm}
        setMrModal={setMrModal}
        setMrSearch={setMrSearch}
        setTransferAssignments={setTransferAssignments}
        setTransferModal={setTransferModal}
        setTransferReason={setTransferReason}
        setTransferReportingTo={setTransferReportingTo}
        setTransferTargetMrId={setTransferTargetMrId}
        setTransferTerritory={setTransferTerritory}
        showErrors={showErrors}
        transferAssignments={transferAssignments}
        transferDoctors={transferDoctors}
        transferLoading={transferLoading}
        transferModal={transferModal}
        transferMr={transferMr}
        transferReason={transferReason}
        transferReportingTo={transferReportingTo}
        transferTargetMrId={transferTargetMrId}
        transferTerritory={transferTerritory}
      />;

  const renderAttendance = () => <MrAttendanceTab
        activityErrors={activityErrors}
        activityLoadingMore={activityLoadingMore}
        attendanceLogs={attendanceLogs}
        checkInForm={checkInForm}
        checkInModal={checkInModal}
        checkOutForm={checkOutForm}
        checkOutModal={checkOutModal}
        fetchGpsLocation={fetchGpsLocation}
        handleCheckInSubmit={handleCheckInSubmit}
        handleCheckOutSubmit={handleCheckOutSubmit}
        handleLoadMoreMrActivity={handleLoadMoreMrActivity}
        handleOpenCheckInModal={handleOpenCheckInModal}
        handleOpenCheckOutModal={handleOpenCheckOutModal}
        loadAttendance={loadAttendance}
        mrSelector={mrSelector}
        onRefresh={onRefresh}
        perm={perm}
        refreshing={refreshing}
        selectedMrId={selectedMrId}
        setCheckInForm={setCheckInForm}
        setCheckInModal={setCheckInModal}
        setCheckOutForm={setCheckOutForm}
        setCheckOutModal={setCheckOutModal}
        setSelectedMrId={setSelectedMrId}
        showToast={showToast}
      />;

  const renderVisits = () => <MrVisitsTab
        activityErrors={activityErrors}
        activityLoadingMore={activityLoadingMore}
        doctorSuggestions={doctorSuggestions}
        handleAddSampleProduct={handleAddSampleProduct}
        handleDoctorNameChange={handleDoctorNameChange}
        handleLogVisitLocation={handleLogVisitLocation}
        handleRemoveSampleProduct={handleRemoveSampleProduct}
        handleSaveVisit={handleSaveVisit}
        handleSelectDoctorSuggestion={handleSelectDoctorSuggestion}
        handleUpdateSampleQty={handleUpdateSampleQty}
        loadMoreMrActivity={loadMoreMrActivity}
        loadVisits={loadVisits}
        mrSelector={mrSelector}
        onRefresh={onRefresh}
        products={products}
        refreshing={refreshing}
        sampleProdId={sampleProdId}
        sampleQty={sampleQty}
        selectedMrId={selectedMrId}
        setSampleProdId={setSampleProdId}
        setSampleQty={setSampleQty}
        setSelectedMrId={setSelectedMrId}
        setShowDoctorSuggestions={setShowDoctorSuggestions}
        setVisitForm={setVisitForm}
        setVisitModal={setVisitModal}
        showDoctorSuggestions={showDoctorSuggestions}
        visitForm={visitForm}
        visitModal={visitModal}
        visits={visits}
      />;

  const renderPortfolio = () => <MrPortfolioTab
        activityErrors={activityErrors}
        activityLoadingMore={activityLoadingMore}
        assignmentForm={assignmentForm}
        assignmentModal={assignmentModal}
        assignments={assignments}
        loadAssignments={loadAssignments}
        loadMoreMrActivity={loadMoreMrActivity}
        mrSelector={mrSelector}
        mrs={mrs}
        perm={perm}
        saveAssignment={saveAssignment}
        selectedMrId={selectedMrId}
        setAssignmentForm={setAssignmentForm}
        setAssignmentModal={setAssignmentModal}
        setSelectedMrId={setSelectedMrId}
        showToast={showToast}
      />;

  const renderExpenses = () => <MrExpensesTab
        activityErrors={activityErrors}
        activityLoadingMore={activityLoadingMore}
        categoryIcons={categoryIcons}
        expenseFilter={expenseFilter}
        expenseForm={expenseForm}
        expenseModal={expenseModal}
        expenseRejectionId={expenseRejectionId}
        expenseRejectionReason={expenseRejectionReason}
        expenseReversalId={expenseReversalId}
        expenseReversalReason={expenseReversalReason}
        expenseReversalReference={expenseReversalReference}
        expenses={expenses}
        handleApproveExpense={handleApproveExpense}
        handleConfirmExpenseRejection={handleConfirmExpenseRejection}
        handleConfirmExpenseReversal={handleConfirmExpenseReversal}
        handleSaveExpense={handleSaveExpense}
        loadExpenses={loadExpenses}
        loadMoreMrActivity={loadMoreMrActivity}
        mrSelector={mrSelector}
        mrs={mrs}
        onRefresh={onRefresh}
        perm={perm}
        refreshing={refreshing}
        selectedMrId={selectedMrId}
        setExpenseFilter={setExpenseFilter}
        setExpenseForm={setExpenseForm}
        setExpenseModal={setExpenseModal}
        setExpenseRejectionId={setExpenseRejectionId}
        setExpenseRejectionReason={setExpenseRejectionReason}
        setExpenseReversalId={setExpenseReversalId}
        setExpenseReversalReason={setExpenseReversalReason}
        setExpenseReversalReference={setExpenseReversalReference}
        setSelectedMrId={setSelectedMrId}
      />;


  return (
    <View style={styles.screen}>
      {(activeTab === 'mrs' && perm.can('mr:create')) || (activeTab === 'visits' && selectedMrId && perm.can('mr:visits')) || (activeTab === 'expenses' && selectedMrId && perm.can('mr:expenses')) ? (
        <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' }}>
          {activeTab === 'mrs' && perm.can('mr:create') ? <WorkspaceButton label="New MR" icon="add" onPress={handleOpenNewMrModal} /> : null}
          {activeTab === 'visits' && selectedMrId && perm.can('mr:visits') ? <WorkspaceButton label="Record visit" icon="add" onPress={() => setVisitModal(true)} /> : null}
          {activeTab === 'expenses' && selectedMrId && perm.can('mr:expenses') ? <WorkspaceButton label="Claim expense" icon="add" onPress={() => setExpenseModal(true)} /> : null}
        </View>
      ) : null}
      <WorkspaceTabs
        tabs={TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      <WorkspaceTransition value={activeTab} style={styles.mainScreenContainer}>
        {activeTab === 'dashboard' && renderDashboard()}
        {activeTab === 'mrs' && renderMrList()}
        {activeTab === 'portfolio' && renderPortfolio()}
        {activeTab === 'attendance' && renderAttendance()}
        {activeTab === 'visits' && renderVisits()}
        {activeTab === 'expenses' && renderExpenses()}
        {activeTab === 'hierarchy' && isOrgAdmin && renderHierarchy()}
      </WorkspaceTransition>
    </View>
  );
}
