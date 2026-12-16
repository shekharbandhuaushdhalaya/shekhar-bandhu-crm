import { api, Doctor, DoctorApprovalRequest, DoctorEvent, DoctorMatrixRow } from '../../utils/api';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { useRetainedList } from '../../utils/useRetainedList';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useState, useCallback, useRef } from 'react';
import { useWindowDimensions } from 'react-native';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { messageOf } from '../../utils/errorMessage';
import { useConfirm } from '../../utils/ConfirmContext';
import { withAlpha } from '../../constants/theme';

type ViewTab = 'directory' | 'matrix' | 'events' | 'approvals' | 'my-requests';

export function useDoctorsWorkspace() {
  const { colors } = useTheme();
  const perm = usePermission();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;


  const [activeTab, setActiveTab] = useState<ViewTab>('directory');
  const [refreshing, setRefreshing] = useState(false);

  // Doctors & Search / Filter
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const refreshRequestSequence = useRef(0);

  const [approvalComments, setApprovalComments] = useState<Record<string, string>>({});
  const [resubmittingRequestId, setResubmittingRequestId] = useState<string | null>(null);
  const userRole = String(user?.firmRole || user?.role || '').toLowerCase();
  const isOrgAdmin = ['admin', 'owner'].includes(userRole);
  const canNominateDoctor = perm.can('mr:create') && (isOrgAdmin || Boolean(user?.mrId) || ['mr', 'agent'].includes(userRole));

  // Doctor Add/Edit Modal
  const [doctorModal, setDoctorModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [doctorForm, setDoctorForm] = useState<{
    name: string;
    clinicName: string;
    specialization: string;
    category: 'A' | 'B' | 'C' | '';
    phone: string;
    email: string;
    address: string;
    city: string;
    pincode: string;
    preferredTime: string;
    preferredVisitDay: string;
    monthlySampleQuota: string;
    assignedMrId: string;
    birthday: string;
    anniversary: string;
    notes: string;
  }>({
    name: '', clinicName: '', specialization: '', category: '', phone: '', email: '',
    address: '', city: '', pincode: '', preferredTime: '', preferredVisitDay: '',
    monthlySampleQuota: '', assignedMrId: '', birthday: '', anniversary: '', notes: ''
  });

  const list = useRetainedList<Doctor, { total: number }>(
    `doctors:${selectedCategory}:${debouncedSearch}`,
    async (page) => {
      const catParam = selectedCategory !== 'all' ? selectedCategory : undefined;
      const res = await api.getDoctors(debouncedSearch, catParam, undefined, page, 25);
      if (Array.isArray(res)) return { data: res, page: 1, totalPages: 1, extras: { total: res.length } };
      const rawData = Array.isArray(res?.data) ? res.data : [];
      return { data: rawData, page: res?.page ?? page, totalPages: res?.totalPages ?? 1, extras: { total: res?.total ?? rawData.length } };
    },
    'Failed to load doctors. Please retry.',
  );
  const doctors = list.rows;
  const totalDoctors = list.extras.total ?? 0;
  const directoryError = list.error;
  const loading = list.loading;
  const loadingMore = list.loadingMore;

  const refreshList = list.refresh;
  const loadDoctors = useCallback(async () => { await refreshList(); }, [refreshList]);

  const asArray = <T,>(data: T[] | { items: T[] }): T[] => (Array.isArray(data) ? data : data.items);

  // The MR picker is only asked for by administrators, so the key itself carries that.
  const mrsQuery = useRetainedQuery(
    isOrgAdmin ? 'doctors:mrs' : 'doctors:mrs:none',
    useCallback(async () => (isOrgAdmin ? asArray(await api.getMRs('', 'true')) : []), [isOrgAdmin]),
    'Unable to load medical representatives. Please retry.',
  );

  // One question for the open tab: switching tabs asks the new question, and the previous
  // tab's answer is never painted in its place.
  type TabData = {
    matrix?: DoctorMatrixRow[];
    events?: DoctorEvent[];
    approvals?: DoctorApprovalRequest[];
    requests?: DoctorApprovalRequest[];
  };
  const tabData = useRetainedQuery<TabData>(
    `doctors:tab:${activeTab}`,
    useCallback(async () => {
      if (activeTab === 'matrix') return { matrix: asArray(await api.getDoctorMatrix()) };
      if (activeTab === 'events') return { events: asArray(await api.getDoctorEvents()) };
      if (activeTab === 'approvals') return { approvals: asArray(await api.getDoctorApprovalInbox()) };
      if (activeTab === 'my-requests') return { requests: asArray(await api.getMyDoctorRequests()) };
      return {};
    }, [activeTab]),
    'Unable to load this tab. Please retry.',
  );

  const mrs = mrsQuery.data ?? [];
  const matrixReport = tabData.data?.matrix ?? [];
  const eventsList = tabData.data?.events ?? [];
  const approvalInbox = tabData.data?.approvals ?? [];
  const myDoctorRequests = tabData.data?.requests ?? [];
  const tabErrors: Partial<Record<'matrix' | 'events' | 'approvals' | 'my-requests', string>> =
    tabData.error && activeTab !== 'directory' ? { [activeTab]: tabData.error } : {};

  const { reload: reloadTab } = tabData;
  const loadMatrix = reloadTab;
  const loadEvents = reloadTab;
  const loadApprovalInbox = reloadTab;
  const loadMyDoctorRequests = reloadTab;

  const handleApprovalDecision = async (requestId: string, decision: 'approve' | 'reject' | 'return') => {
    const comments = (approvalComments[requestId] || '').trim();
    if (decision !== 'approve' && !comments) {
      showToast('Add a reason before returning or rejecting a doctor nomination.', 'info');
      return;
    }
    try {
      await api.decideDoctorApproval(requestId, decision, comments);
      showToast(decision === 'approve' ? 'Doctor nomination approved.' : decision === 'reject' ? 'Doctor nomination rejected.' : 'Doctor nomination returned for correction.', 'success');
      await loadApprovalInbox();
    } catch (err) {
      showToast(messageOf(err, 'Unable to process doctor approval.'), 'error');
    }
  };

  const handleDuplicateReview = async (requestId: string, outcome: 'distinct' | 'duplicate') => {
    const comments = (approvalComments[requestId] || '').trim();
    if (!comments) {
      showToast('Add review comments before resolving a possible duplicate.', 'info');
      return;
    }
    try {
      await api.reviewDoctorDuplicate(requestId, outcome, comments);
      showToast(outcome === 'distinct' ? 'Duplicate check cleared.' : 'Duplicate nomination rejected.', 'success');
      await loadApprovalInbox();
    } catch (err) {
      showToast(messageOf(err, 'Unable to resolve duplicate review.'), 'error');
    }
  };

  const onRefresh = useCallback(async () => {
    const requestId = ++refreshRequestSequence.current;
    setRefreshing(true);
    try {
      api.clearCache('doctors');
      if (activeTab === 'directory') await loadDoctors();
      else await reloadTab();
    } finally {
      if (requestId === refreshRequestSequence.current) setRefreshing(false);
    }
  }, [activeTab, loadDoctors, reloadTab]);

  const handleLoadMore = list.loadMoreOnScroll;

  const handleOpenAddModal = () => {
    setEditingDoctor(null);
    setDoctorForm({
      name: '', clinicName: '', specialization: '', category: 'B', phone: '', email: '',
      address: '', city: '', pincode: '', preferredTime: '', preferredVisitDay: '',
      monthlySampleQuota: '', assignedMrId: '', birthday: '', anniversary: '', notes: ''
    });
    setDoctorModal(true);
  };

  const handleOpenEditModal = (doc: Doctor) => {
    setEditingDoctor(doc);
    setDoctorForm({
      name: doc.name || '',
      clinicName: doc.clinicName || '',
      specialization: doc.specialization || doc.specialty || '',
      category: doc.category || '',
      phone: doc.phone || '',
      email: doc.email || '',
      address: doc.address || '',
      city: doc.city || '',
      pincode: doc.pincode || '',
      preferredTime: doc.preferredTime || '',
      preferredVisitDay: doc.preferredVisitDay || '',
      monthlySampleQuota: doc.monthlySampleQuota ? doc.monthlySampleQuota.toString() : '',
      assignedMrId: typeof doc.assignedMrId === 'object' ? doc.assignedMrId?._id || '' : doc.assignedMrId || '',
      birthday: doc.birthday ? new Date(doc.birthday).toISOString().split('T')[0] : '',
      anniversary: doc.anniversary ? new Date(doc.anniversary).toISOString().split('T')[0] : '',
      notes: doc.notes || ''
    });
    setDoctorModal(true);
  };

  const handleOpenResubmitModal = (request: DoctorApprovalRequest) => {
    const snapshot = request.doctorSnapshot || request.doctorId || {};
    setEditingDoctor(null);
    setResubmittingRequestId(request._id);
    setDoctorForm({
      name: snapshot.name || '', clinicName: snapshot.clinicName || '',
      specialization: snapshot.specialization || '', category: snapshot.category || '',
      phone: snapshot.phone || '', email: snapshot.email || '', address: snapshot.address || '',
      city: snapshot.city || '', pincode: snapshot.pincode || '', preferredTime: snapshot.preferredTime || '',
      preferredVisitDay: snapshot.preferredVisitDay || '',
      monthlySampleQuota: snapshot.monthlySampleQuota == null ? '' : String(snapshot.monthlySampleQuota),
      assignedMrId: '', birthday: snapshot.birthday ? new Date(snapshot.birthday).toISOString().split('T')[0] : '',
      anniversary: snapshot.anniversary ? new Date(snapshot.anniversary).toISOString().split('T')[0] : '',
      notes: snapshot.notes || ''
    });
    setDoctorModal(true);
  };

  const handleSaveDoctor = async () => {
    if (!doctorForm.name.trim()) {
      showToast('Doctor name is required', 'info');
      return;
    }

    try {
      const payload: Partial<Doctor> = {
        name: doctorForm.name.trim(),
        clinicName: doctorForm.clinicName.trim(),
        specialization: doctorForm.specialization.trim(),
        category: doctorForm.category,
        phone: doctorForm.phone.trim(),
        email: doctorForm.email.trim(),
        address: doctorForm.address.trim(),
        city: doctorForm.city.trim(),
        pincode: doctorForm.pincode.trim(),
        preferredTime: doctorForm.preferredTime.trim(),
        preferredVisitDay: doctorForm.preferredVisitDay,
        monthlySampleQuota: doctorForm.monthlySampleQuota ? Number(doctorForm.monthlySampleQuota) : null,
        assignedMrId: doctorForm.assignedMrId || null,
        birthday: doctorForm.birthday ? new Date(doctorForm.birthday) : undefined,
        anniversary: doctorForm.anniversary ? new Date(doctorForm.anniversary) : undefined,
        notes: doctorForm.notes.trim()
      };
      // Monthly sample quota is an administrator-owned policy field.
      if (!isOrgAdmin) delete payload.monthlySampleQuota;

      if (editingDoctor) {
        await api.updateDoctor(editingDoctor._id, payload);
        showToast('Doctor record updated successfully', 'success');
      } else if (resubmittingRequestId) {
        delete payload.assignedMrId;
        await api.resubmitDoctorApproval(resubmittingRequestId, payload);
        showToast('Corrected doctor nomination resubmitted to your reporting superior.', 'success');
      } else if (isOrgAdmin) {
        await api.createDoctor(payload);
        showToast('Doctor record created and activated by administrator.', 'success');
      } else {
        delete payload.assignedMrId;
        await api.submitDoctorForApproval(payload);
        showToast('Doctor nomination submitted to your reporting superior for approval.', 'success');
      }

      setDoctorModal(false);
      setEditingDoctor(null);
      setResubmittingRequestId(null);
      loadDoctors();
      if (activeTab === 'my-requests') loadMyDoctorRequests();
    } catch (err) {
      showToast(messageOf(err, 'Failed to save doctor'), 'error');
    }
  };

  const handleDeleteDoctor = (id: string) => {
    confirm({
      title: 'Delete Doctor Record?',
      description: 'This will permanently remove this doctor from the directory and delete all associated assignments and events. This action cannot be undone.',
      destructive: true,
      confirmLabel: 'Delete Doctor',
      iconName: 'trash-outline',
      onConfirm: () => {
        api.deleteDoctor(id)
          .then(() => {
            showToast('Doctor deleted successfully', 'success');
            loadDoctors();
          })
          .catch(err => showToast(messageOf(err, 'Unable to load doctors.'), 'error'));
      }
    });
  };

  const categoryBadgeColors: Record<string, { bg: string; text: string }> = {
    A: { bg: withAlpha(colors.danger, 0.082), text: colors.danger },
    B: { bg: withAlpha(colors.info, 0.082), text: colors.info },
    C: { bg: withAlpha(colors.text.muted, 0.082), text: colors.text.secondary },
  };


  return {
    showToast,
    activeTab,
    setActiveTab,
    refreshing,
    loading,
    directoryError,
    tabErrors,
    doctors,
    search,
    setSearch,
    selectedCategory,
    setSelectedCategory,
    totalDoctors,
    loadingMore,
    matrixReport,
    eventsList,
    approvalInbox,
    myDoctorRequests,
    approvalComments,
    setApprovalComments,
    resubmittingRequestId,
    setResubmittingRequestId,
    isOrgAdmin,
    canNominateDoctor,
    mrs,
    doctorModal,
    setDoctorModal,
    editingDoctor,
    doctorForm,
    setDoctorForm,
    loadDoctors,
    loadMatrix,
    loadEvents,
    loadApprovalInbox,
    loadMyDoctorRequests,
    handleApprovalDecision,
    handleDuplicateReview,
    onRefresh,
    handleLoadMore,
    handleOpenAddModal,
    handleOpenEditModal,
    handleOpenResubmitModal,
    handleSaveDoctor,
    handleDeleteDoctor,
    categoryBadgeColors,
    perm,
    isDesktop,
    colors,
  };
}
