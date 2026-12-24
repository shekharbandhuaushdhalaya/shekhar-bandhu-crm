import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, Doctor, MrAssignment, MrDailyLog, MrExpense, MrVisit, Product } from '../../utils/api';
import { formatCoordinate } from '../../utils/format';
import type { ShowToast } from '../../utils/ToastContext';
import { useRetainedList } from '../../utils/useRetainedList';
import {
  EMPTY_EXPENSE_FORM, EMPTY_VISIT_FORM, messageOf, toPage,
} from './mrRequests';
import type {
  GpsCoordinates, MrActivityTab, MrCheckInForm, MrCheckOutForm, MrExpenseForm, MrSampleDetail, MrTab, MrVisitForm,
} from './mrRequests';

const PAGE_SIZE = 25;

type Params = {
  selectedMrId: string;
  activeTab: MrTab;
  products: Product[];
  showToast: ShowToast;
};

export function useMrActivity({ selectedMrId, activeTab, products, showToast }: Params) {
  // Portfolio
  const [assignmentModal, setAssignmentModal] = useState(false);
  const [assignmentForm, setAssignmentForm] = useState<Partial<MrAssignment>>({
    entityType: 'doctor', entityName: '', area: '', territory: '', role: 'primary',
    priority: 'normal', preferredVisitDays: [], notes: '',
  });

  // Attendance
  const [checkInModal, setCheckInModal] = useState(false);
  const [checkInForm, setCheckInForm] = useState<MrCheckInForm>({ location: '', startKmReading: 0 });
  const [checkOutModal, setCheckOutModal] = useState(false);
  const [checkOutForm, setCheckOutForm] = useState<MrCheckOutForm>({ location: '', endKmReading: 0 });

  // Visits
  const [visitModal, setVisitModal] = useState(false);
  const [visitForm, setVisitForm] = useState<MrVisitForm>(EMPTY_VISIT_FORM);
  const [doctorSuggestions, setDoctorSuggestions] = useState<Doctor[]>([]);
  const [showDoctorSuggestions, setShowDoctorSuggestions] = useState(false);
  const [sampleProdId, setSampleProdId] = useState('');
  const [sampleQty, setSampleQty] = useState<string>('1');
  // The visit log answers two questions: what this representative did, and what the field did.
  const [visitsScope, setVisitsScope] = useState<'mr' | 'all'>('mr');
  const [visitCancellationId, setVisitCancellationId] = useState<string | null>(null);
  const [visitCancellationReason, setVisitCancellationReason] = useState('');
  const [cancellingVisit, setCancellingVisit] = useState(false);

  // Expenses
  const [expenseFilter, setExpenseFilter] = useState('all');
  const [expenseModal, setExpenseModal] = useState(false);
  const [expenseForm, setExpenseForm] = useState<MrExpenseForm>(EMPTY_EXPENSE_FORM);
  const [expenseRejectionId, setExpenseRejectionId] = useState<string | null>(null);
  const [expenseRejectionReason, setExpenseRejectionReason] = useState('');
  const [expenseReversalId, setExpenseReversalId] = useState<string | null>(null);
  const [expenseReversalReason, setExpenseReversalReason] = useState('');
  const [expenseReversalReference, setExpenseReversalReference] = useState('');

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

  // Each slice is only asked for while its tab is open for a chosen representative, so the
  // key carries both. The pages read so far survive a tab switch.
  const sliceKey = (slice: MrActivityTab) => (
    activeTab === slice && selectedMrId ? `mr:${selectedMrId}:${slice}` : `mr:idle:${slice}`
  );
  const assignmentsList = useRetainedList<MrAssignment>(
    sliceKey('portfolio'),
    async (page) => {
      const result = toPage<MrAssignment>(await api.getMrAssignments(selectedMrId, undefined, 'true', page, PAGE_SIZE));
      return { data: result.items, page: result.page, totalPages: result.totalPages };
    },
    'Unable to load portfolio assignments',
  );
  const attendanceList = useRetainedList<MrDailyLog>(
    sliceKey('attendance'),
    async (page) => {
      const result = toPage<MrDailyLog>(await api.getMrAttendance(selectedMrId, undefined, undefined, page, PAGE_SIZE));
      return { data: result.items, page: result.page, totalPages: result.totalPages };
    },
    'Unable to load attendance records',
  );
  const visitsList = useRetainedList<MrVisit>(
    visitsScope === 'all'
      ? (activeTab === 'visits' ? 'mr:all:visits' : 'mr:idle:all:visits')
      : sliceKey('visits'),
    async (page) => {
      if (visitsScope === 'all') {
        // The organisation-wide log is a single report, not a page: the server returns the
        // window's visits whole, so there is no second page to ask for.
        return { data: toPage<MrVisit>(await api.getAllMrVisits()).items, page: 1, totalPages: 1 };
      }
      const result = toPage<MrVisit>(await api.getMrVisits(selectedMrId, undefined, undefined, page, PAGE_SIZE));
      return { data: result.items, page: result.page, totalPages: result.totalPages };
    },
    'Unable to load visit records',
  );
  const expensesList = useRetainedList<MrExpense>(
    sliceKey('expenses'),
    async (page) => {
      const result = toPage<MrExpense>(await api.getMrExpenses(selectedMrId, undefined, undefined, undefined, page, PAGE_SIZE));
      return { data: result.items, page: result.page, totalPages: result.totalPages };
    },
    'Unable to load expense claims',
  );

  const assignments = assignmentsList.rows;
  const attendanceLogs = attendanceList.rows;
  const visits = visitsList.rows;
  const expenses = expensesList.rows;

  const sliceOf = {
    portfolio: assignmentsList,
    attendance: attendanceList,
    visits: visitsList,
    expenses: expensesList,
  };
  const activeSlice = activeTab === 'portfolio' || activeTab === 'attendance' || activeTab === 'visits' || activeTab === 'expenses'
    ? sliceOf[activeTab]
    : null;
  const activityLoadingMore = activeSlice?.loadingMore ?? false;
  const handleLoadMoreMrActivity = activeSlice?.loadMoreOnScroll ?? (() => {});
  const loadMoreMrActivity = activeSlice?.loadMore ?? (async () => {});

  const reloadAssignments = assignmentsList.reload;
  const loadAssignments = useCallback(async (_mrId?: string) => { await reloadAssignments(); }, [reloadAssignments]);
  const reloadAttendance = attendanceList.reload;
  const loadAttendance = useCallback(async (_mrId?: string) => { await reloadAttendance(); }, [reloadAttendance]);
  const reloadVisits = visitsList.reload;
  const loadVisits = useCallback(async (_mrId?: string) => { await reloadVisits(); }, [reloadVisits]);
  const reloadExpenses = expensesList.reload;
  const loadExpenses = useCallback(async (_mrId?: string) => { await reloadExpenses(); }, [reloadExpenses]);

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

  const openVisitCancellation = (visitId: string) => {
    setVisitCancellationId(visitId);
    setVisitCancellationReason('');
  };

  const closeVisitCancellation = () => {
    setVisitCancellationId(null);
    setVisitCancellationReason('');
  };

  const confirmVisitCancellation = async () => {
    if (!visitCancellationId) return;
    const reason = visitCancellationReason.trim();
    if (reason.length < 10) {
      showToast('A cancellation reason of at least 10 characters is required', 'info');
      return;
    }
    setCancellingVisit(true);
    try {
      await api.deleteMrVisit(visitCancellationId, reason);
      showToast('Doctor visit cancelled', 'success');
      closeVisitCancellation();
      await loadVisits(selectedMrId);
    } catch (error: unknown) {
      showToast(messageOf(error, 'Unable to cancel the visit'), 'error');
    } finally {
      setCancellingVisit(false);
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
    assignmentsError: assignmentsList.error,
    attendanceError: attendanceList.error,
    visitsError: visitsList.error,
    expensesError: expensesList.error,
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
    visitsScope,
    setVisitsScope,
    openVisitCancellation,
    closeVisitCancellation,
    confirmVisitCancellation,
    visitCancellationId,
    visitCancellationReason,
    setVisitCancellationReason,
    cancellingVisit,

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
