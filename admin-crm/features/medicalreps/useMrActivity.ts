import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, Doctor, MrAssignment, MrDailyLog, MrExpense, MrVisit, Product } from '../../utils/api';
import { formatCoordinate } from '../../utils/format';
import type { ShowToast } from '../../utils/ToastContext';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import {
  appendPage, EMPTY_EXPENSE_FORM, EMPTY_VISIT_FORM, messageOf, toPage,
} from './mrRequests';
import type {
  GpsCoordinates, MrActivityKey, MrCheckInForm, MrCheckOutForm, MrExpenseForm, MrSampleDetail, MrTab, MrVisitForm,
} from './mrRequests';

const PAGE_SIZE = 25;

type Params = {
  selectedMrId: string;
  activeTab: MrTab;
  products: Product[];
  showToast: ShowToast;
  setActivityErrors: React.Dispatch<React.SetStateAction<Partial<Record<MrActivityKey, string>>>>;
};

export function useMrActivity({ selectedMrId, activeTab, products, showToast, setActivityErrors }: Params) {
  // Portfolio
  const [assignments, setAssignments] = useState<MrAssignment[]>([]);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [assignmentHasMore, setAssignmentHasMore] = useState(false);
  const [assignmentModal, setAssignmentModal] = useState(false);
  const [assignmentForm, setAssignmentForm] = useState<Partial<MrAssignment>>({
    entityType: 'doctor', entityName: '', area: '', territory: '', role: 'primary',
    priority: 'normal', preferredVisitDays: [], notes: '',
  });

  // Attendance
  const [attendanceLogs, setAttendanceLogs] = useState<MrDailyLog[]>([]);
  const [attendancePage, setAttendancePage] = useState(1);
  const [attendanceHasMore, setAttendanceHasMore] = useState(false);
  const [checkInModal, setCheckInModal] = useState(false);
  const [checkInForm, setCheckInForm] = useState<MrCheckInForm>({ location: '', startKmReading: 0 });
  const [checkOutModal, setCheckOutModal] = useState(false);
  const [checkOutForm, setCheckOutForm] = useState<MrCheckOutForm>({ location: '', endKmReading: 0 });

  // Visits
  const [visits, setVisits] = useState<MrVisit[]>([]);
  const [visitsPage, setVisitsPage] = useState(1);
  const [visitsHasMore, setVisitsHasMore] = useState(false);
  const [visitModal, setVisitModal] = useState(false);
  const [visitForm, setVisitForm] = useState<MrVisitForm>(EMPTY_VISIT_FORM);
  const [doctorSuggestions, setDoctorSuggestions] = useState<Doctor[]>([]);
  const [showDoctorSuggestions, setShowDoctorSuggestions] = useState(false);
  const [sampleProdId, setSampleProdId] = useState('');
  const [sampleQty, setSampleQty] = useState<string>('1');

  // Expenses
  const [expenses, setExpenses] = useState<MrExpense[]>([]);
  const [expensesPage, setExpensesPage] = useState(1);
  const [expensesHasMore, setExpensesHasMore] = useState(false);
  const [expenseFilter, setExpenseFilter] = useState('all');
  const [expenseModal, setExpenseModal] = useState(false);
  const [expenseForm, setExpenseForm] = useState<MrExpenseForm>(EMPTY_EXPENSE_FORM);
  const [expenseRejectionId, setExpenseRejectionId] = useState<string | null>(null);
  const [expenseRejectionReason, setExpenseRejectionReason] = useState('');
  const [expenseReversalId, setExpenseReversalId] = useState<string | null>(null);
  const [expenseReversalReason, setExpenseReversalReason] = useState('');
  const [expenseReversalReference, setExpenseReversalReference] = useState('');

  const [activityLoadingMore, setActivityLoadingMore] = useState(false);

  const mountedRef = useRef(true);
  // One counter for all four slices: switching MR or tab aborts whatever was in flight.
  const activityRequestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activityRequestRef.current += 1;
    };
  }, []);

  const loadAssignments = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;
    setAssignmentPage(1);
    setAssignmentHasMore(false);
    try {
      const result = toPage<MrAssignment>(await api.getMrAssignments(mrId, undefined, 'true', 1, PAGE_SIZE));
      if (requestId !== activityRequestRef.current) return;
      setAssignments(result.items);
      setAssignmentHasMore(result.page < result.totalPages);
      setActivityErrors(prev => ({ ...prev, portfolio: undefined }));
    } catch (error: unknown) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = messageOf(error, 'Unable to load portfolio assignments');
        setActivityErrors(prev => ({ ...prev, portfolio: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast, setActivityErrors]);

  const loadAttendance = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;
    setAttendancePage(1);
    setAttendanceHasMore(false);
    try {
      const result = toPage<MrDailyLog>(await api.getMrAttendance(mrId, undefined, undefined, 1, PAGE_SIZE));
      if (requestId !== activityRequestRef.current) return;
      setAttendanceLogs(result.items);
      setAttendanceHasMore(result.page < result.totalPages);
      setActivityErrors(prev => ({ ...prev, attendance: undefined }));
    } catch (error: unknown) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = messageOf(error, 'Unable to load attendance records');
        setActivityErrors(prev => ({ ...prev, attendance: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast, setActivityErrors]);

  const loadVisits = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;
    setVisitsPage(1);
    setVisitsHasMore(false);
    try {
      const result = toPage<MrVisit>(await api.getMrVisits(mrId, undefined, undefined, 1, PAGE_SIZE));
      if (requestId !== activityRequestRef.current) return;
      setVisits(result.items);
      setVisitsHasMore(result.page < result.totalPages);
      setActivityErrors(prev => ({ ...prev, visits: undefined }));
    } catch (error: unknown) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = messageOf(error, 'Unable to load visit records');
        setActivityErrors(prev => ({ ...prev, visits: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast, setActivityErrors]);

  const loadExpenses = useCallback(async (mrId: string) => {
    if (!mrId) return;
    const requestId = ++activityRequestRef.current;
    setExpensesPage(1);
    setExpensesHasMore(false);
    try {
      const result = toPage<MrExpense>(await api.getMrExpenses(mrId, undefined, undefined, undefined, 1, PAGE_SIZE));
      if (requestId !== activityRequestRef.current) return;
      setExpenses(result.items);
      setExpensesHasMore(result.page < result.totalPages);
      setActivityErrors(prev => ({ ...prev, expenses: undefined }));
    } catch (error: unknown) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        const message = messageOf(error, 'Unable to load expense claims');
        setActivityErrors(prev => ({ ...prev, expenses: message }));
        showToast(message, 'error');
      }
    }
  }, [showToast, setActivityErrors]);

  const activeActivityHasMore =
    activeTab === 'attendance' ? attendanceHasMore
      : activeTab === 'visits' ? visitsHasMore
        : activeTab === 'expenses' ? expensesHasMore
          : activeTab === 'portfolio' ? assignmentHasMore
            : false;

  const loadMoreMrActivity = useCallback(async () => {
    if (!selectedMrId || activityLoadingMore) return;
    const activity = activeTab;
    const hasMore =
      activity === 'attendance' ? attendanceHasMore
        : activity === 'visits' ? visitsHasMore
          : activity === 'expenses' ? expensesHasMore
            : activity === 'portfolio' ? assignmentHasMore
              : false;
    if (!hasMore || !['attendance', 'visits', 'expenses', 'portfolio'].includes(activity)) return;
    const requestId = activityRequestRef.current;
    const mrId = selectedMrId;
    const nextPage =
      (activity === 'attendance' ? attendancePage
        : activity === 'visits' ? visitsPage
          : activity === 'expenses' ? expensesPage
            : assignmentPage) + 1;
    setActivityLoadingMore(true);
    try {
      if (activity === 'attendance') {
        const result = toPage<MrDailyLog>(await api.getMrAttendance(mrId, undefined, undefined, nextPage, PAGE_SIZE));
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setAttendanceLogs(prev => appendPage(prev, result.items));
        setAttendancePage(nextPage);
        setAttendanceHasMore(nextPage < (result.totalPages || nextPage));
      } else if (activity === 'visits') {
        const result = toPage<MrVisit>(await api.getMrVisits(mrId, undefined, undefined, nextPage, PAGE_SIZE));
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setVisits(prev => appendPage(prev, result.items));
        setVisitsPage(nextPage);
        setVisitsHasMore(nextPage < (result.totalPages || nextPage));
      } else if (activity === 'expenses') {
        const result = toPage<MrExpense>(await api.getMrExpenses(mrId, undefined, undefined, undefined, nextPage, PAGE_SIZE));
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setExpenses(prev => appendPage(prev, result.items));
        setExpensesPage(nextPage);
        setExpensesHasMore(nextPage < (result.totalPages || nextPage));
      } else {
        const result = toPage<MrAssignment>(await api.getMrAssignments(mrId, undefined, 'true', nextPage, PAGE_SIZE));
        if (requestId !== activityRequestRef.current || mrId !== selectedMrId) return;
        setAssignments(prev => appendPage(prev, result.items));
        setAssignmentPage(nextPage);
        setAssignmentHasMore(nextPage < (result.totalPages || nextPage));
      }
    } catch (error: unknown) {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        showToast(messageOf(error, 'Unable to load more activity'), 'error');
      }
    } finally {
      if (mountedRef.current && requestId === activityRequestRef.current) {
        setActivityLoadingMore(false);
      }
    }
  }, [
    selectedMrId, activeTab, activityLoadingMore, attendanceHasMore, visitsHasMore, expensesHasMore,
    assignmentHasMore, attendancePage, visitsPage, expensesPage, assignmentPage, showToast,
  ]);

  const handleLoadMoreMrActivity = useInfiniteScrollTrigger(loadMoreMrActivity, activityLoadingMore, activeActivityHasMore);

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
    } catch (error: unknown) {
      showToast(messageOf(error, 'Could not add assignment'), 'error');
    }
  };

  const fetchGpsLocation = (): Promise<GpsCoordinates> => {
    return new Promise((resolve) => {
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
          },
          () => resolve({}),
          { timeout: 5000, enableHighAccuracy: true },
        );
      } else {
        resolve({});
      }
    });
  };

  const applyGpsToForm = async <T extends GpsCoordinates & { location: string }>(
    setForm: React.Dispatch<React.SetStateAction<T>>,
  ) => {
    const coords = await fetchGpsLocation();
    if (coords.latitude === undefined || coords.longitude === undefined) return;
    const { latitude, longitude } = coords;
    setForm(prev => ({
      ...prev,
      latitude,
      longitude,
      location: prev.location ? prev.location : `GPS: ${formatCoordinate(latitude)}, ${formatCoordinate(longitude)}`,
    }) as T);
    showToast(`GPS acquired: ${formatCoordinate(latitude)}, ${formatCoordinate(longitude)}`, 'success');
  };

  const handleOpenCheckInModal = async () => {
    setCheckInForm({ location: '', startKmReading: 0 });
    setCheckInModal(true);
    await applyGpsToForm(setCheckInForm);
  };

  const handleOpenCheckOutModal = async () => {
    setCheckOutForm({ location: '', endKmReading: 0 });
    setCheckOutModal(true);
    await applyGpsToForm(setCheckOutForm);
  };

  const handleCheckInSubmit = async () => {
    if (!selectedMrId) return;
    try {
      let coords: GpsCoordinates = { latitude: checkInForm.latitude, longitude: checkInForm.longitude };
      if (!coords.latitude || !coords.longitude) {
        showToast('Capturing GPS location...', 'info');
        coords = await fetchGpsLocation();
      }
      await api.mrCheckIn(selectedMrId, { ...checkInForm, latitude: coords.latitude, longitude: coords.longitude });
      showToast('Field check-in recorded with live GPS coordinates!', 'success');
      setCheckInModal(false);
      setCheckInForm({ location: '', startKmReading: 0 });
      loadAttendance(selectedMrId);
    } catch (error: unknown) {
      showToast(messageOf(error, 'Check-in failed'), 'error');
    }
  };

  const handleCheckOutSubmit = async () => {
    if (!selectedMrId) return;
    try {
      let coords: GpsCoordinates = { latitude: checkOutForm.latitude, longitude: checkOutForm.longitude };
      if (!coords.latitude || !coords.longitude) {
        showToast('Capturing GPS location...', 'info');
        coords = await fetchGpsLocation();
      }
      await api.mrCheckOut(selectedMrId, { ...checkOutForm, latitude: coords.latitude, longitude: coords.longitude });
      showToast('Field check-out recorded with live GPS coordinates!', 'success');
      setCheckOutModal(false);
      setCheckOutForm({ location: '', endKmReading: 0 });
      loadAttendance(selectedMrId);
    } catch (error: unknown) {
      showToast(messageOf(error, 'Check-out failed'), 'error');
    }
  };

  const handleAddSampleProduct = () => {
    if (!sampleProdId) return;
    const prod = products.find(p => p._id === sampleProdId);
    if (!prod) return;
    const parsedQty = Math.max(1, parseInt(sampleQty, 10) || 1);

    setVisitForm(prev => {
      const existingIndex = prev.sampleDetails.findIndex(s => s.productId === sampleProdId);
      if (existingIndex >= 0) {
        const updated = [...prev.sampleDetails];
        updated[existingIndex] = { ...updated[existingIndex], qty: updated[existingIndex].qty + parsedQty };
        return { ...prev, sampleDetails: updated };
      }
      return {
        ...prev,
        sampleDetails: [...prev.sampleDetails, { productId: prod._id, name: prod.name, qty: parsedQty }],
      };
    });
    setSampleProdId('');
    setSampleQty('1');
  };

  const handleUpdateSampleQty = (prodId: string, delta: number) => {
    setVisitForm(prev => {
      const updated: MrSampleDetail[] = [];
      prev.sampleDetails.forEach(s => {
        if (s.productId !== prodId) {
          updated.push(s);
          return;
        }
        if (s.qty + delta > 0) updated.push({ ...s, qty: s.qty + delta });
      });
      return { ...prev, sampleDetails: updated };
    });
  };

  const handleRemoveSampleProduct = (prodId?: string) => {
    setVisitForm(prev => ({
      ...prev,
      sampleDetails: prev.sampleDetails.filter(s => s.productId !== prodId),
    }));
  };

  const handleLogVisitLocation = async () => {
    try {
      showToast('Capturing current GPS coordinates...', 'info');
      const coords = await fetchGpsLocation();
      if (coords.latitude && coords.longitude) {
        setVisitForm(prev => ({ ...prev, latitude: coords.latitude, longitude: coords.longitude }));
      } else {
        showToast('Unable to capture location. Please grant location permissions.', 'error');
      }
    } catch {
      showToast('Failed to acquire GPS location', 'error');
    }
  };

  const handleDoctorNameChange = async (text: string) => {
    setVisitForm(prev => ({ ...prev, doctorName: text, doctorId: undefined }));
    if (text.trim().length >= 2) {
      try {
        const res = await api.getDoctors(text, undefined, undefined, 1, 5) as { doctors?: Doctor[] };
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
      setVisitForm(EMPTY_VISIT_FORM);
      loadVisits(selectedMrId);
    } catch (error: unknown) {
      showToast(messageOf(error, 'Failed to save visit'), 'error');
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
      setExpenseForm(EMPTY_EXPENSE_FORM);
      loadExpenses(selectedMrId);
    } catch (error: unknown) {
      showToast(messageOf(error, 'Failed to save expense'), 'error');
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
    } catch (error: unknown) {
      showToast(messageOf(error, 'Failed to approve expense'), 'error');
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
    } catch (error: unknown) {
      showToast(messageOf(error, 'Failed to reject expense'), 'error');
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
    } catch (error: unknown) {
      showToast(messageOf(error, 'Failed to reverse expense claim'), 'error');
    }
  };

  return {
    assignments,
    assignmentForm,
    assignmentModal,
    setAssignmentForm,
    setAssignmentModal,
    loadAssignments,
    saveAssignment,

    attendanceLogs,
    checkInForm,
    checkInModal,
    checkOutForm,
    checkOutModal,
    setCheckInForm,
    setCheckInModal,
    setCheckOutForm,
    setCheckOutModal,
    loadAttendance,
    fetchGpsLocation,
    handleOpenCheckInModal,
    handleOpenCheckOutModal,
    handleCheckInSubmit,
    handleCheckOutSubmit,

    visits,
    visitForm,
    visitModal,
    setVisitForm,
    setVisitModal,
    doctorSuggestions,
    showDoctorSuggestions,
    setShowDoctorSuggestions,
    sampleProdId,
    sampleQty,
    setSampleProdId,
    setSampleQty,
    loadVisits,
    handleAddSampleProduct,
    handleUpdateSampleQty,
    handleRemoveSampleProduct,
    handleLogVisitLocation,
    handleDoctorNameChange,
    handleSelectDoctorSuggestion,
    handleSaveVisit,

    expenses,
    expenseFilter,
    expenseModal,
    expenseForm,
    expenseRejectionId,
    expenseRejectionReason,
    expenseReversalId,
    expenseReversalReason,
    expenseReversalReference,
    setExpenseFilter,
    setExpenseForm,
    setExpenseModal,
    setExpenseRejectionId,
    setExpenseRejectionReason,
    setExpenseReversalId,
    setExpenseReversalReason,
    setExpenseReversalReference,
    loadExpenses,
    handleSaveExpense,
    handleApproveExpense,
    handleConfirmExpenseRejection,
    handleConfirmExpenseReversal,

    activityLoadingMore,
    loadMoreMrActivity,
    handleLoadMoreMrActivity,
  };
}
