import React, { useCallback, useState } from 'react';
import { api, MedicalRepresentative } from '../../utils/api';
import type { ConfirmFn } from '../../utils/ConfirmContext';
import type { ShowToast } from '../../utils/ToastContext';
import { useListState } from '../../utils/useListState';
import { useRetainedList } from '../../utils/useRetainedList';
import { EMPTY_MR_FORM, messageOf, toPage } from './mrRequests';
import type { MrMasterForm } from './mrRequests';

const PAGE_SIZE = 25;

type Params = {
  showToast: ShowToast;
  confirm: ConfirmFn;
  userEmail?: string;
  selectedMrId: string;
  setSelectedMrId: React.Dispatch<React.SetStateAction<string>>;
};

export function useMrMaster({ showToast, confirm, userEmail, selectedMrId, setSelectedMrId }: Params) {
  const [mrSearch, setMrSearch] = useListState('mr_search', '');
  const [mrModal, setMrModal] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [mrSaving, setMrSaving] = useState(false);
  const [editMr, setEditMr] = useState<MedicalRepresentative | null>(null);
  const [mrForm, setMrForm] = useState<MrMasterForm>(EMPTY_MR_FORM);

  const list = useRetainedList<MedicalRepresentative>(
    `mr:master:${mrSearch}`,
    async (page) => {
      const response = toPage<MedicalRepresentative>(await api.getMRs(mrSearch, undefined, page, PAGE_SIZE));
      return { data: response.items, page: response.page, totalPages: response.totalPages };
    },
    'Unable to load medical representatives',
  );
  const mrs = list.rows;
  const loading = list.loading;
  const mrLoadError = list.error;
  const mrHasMore = list.hasMore;
  const mrLoadingMore = list.loadingMore;
  const handleLoadMoreMrs = list.loadMoreOnScroll;
  const { reload: reloadMrs } = list;
  const loadMrs = useCallback(async () => { await reloadMrs(); }, [reloadMrs]);

  // The first active representative becomes the working selection, until the operator picks one.
  const defaultMrId = (() => {
    const active = mrs.filter(m => m.isActive);
    if (active.length === 0) return '';
    const loggedIn = userEmail ? active.find(m => m.email?.toLowerCase() === userEmail.toLowerCase()) : undefined;
    return (loggedIn ?? active[0])._id;
  })();
  const [appliedDefaultMrId, setAppliedDefaultMrId] = useState('');
  if (!selectedMrId && defaultMrId && appliedDefaultMrId !== defaultMrId) {
    setAppliedDefaultMrId(defaultMrId);
    setSelectedMrId(defaultMrId);
  }

  const handleOpenNewMrModal = () => {
    setEditMr(null);
    const nextNum = (mrs.length + 1).toString().padStart(3, '0');
    setMrForm({ ...EMPTY_MR_FORM, code: `MR-${nextNum}` });
    setMrModal(true);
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
      const payload: Partial<MedicalRepresentative> = {
        ...mrForm, name, phone, email, monthlyTarget: Number(mrForm.monthlyTarget) || 0,
      };
      if (editMr) delete payload.territory;
      const saved = editMr
        ? await api.updateMR(editMr._id, payload)
        : await api.createMR(payload);
      showToast(editMr ? 'Medical Representative updated successfully' : 'Medical Representative created successfully', 'success');
      setMrModal(false);
      setEditMr(null);
      setMrForm(EMPTY_MR_FORM);
      await loadMrs();
      if (!editMr && saved?._id) setSelectedMrId(saved._id);
    } catch (error: unknown) {
      showToast(messageOf(error, 'Unable to save Medical Representative. Please check the highlighted data and try again.'), 'error');
    } finally {
      setMrSaving(false);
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
        }).catch((error: unknown) => showToast(messageOf(error, 'Unable to deactivate representative'), 'error'));
      },
    });
  };

  return {
    mrs,
    mrSearch,
    setMrSearch,
    loading,
    mrLoadError,
    mrHasMore,
    mrLoadingMore,
    mrModal,
    setMrModal,
    showErrors,
    mrSaving,
    editMr,
    setEditMr,
    mrForm,
    setMrForm,
    loadMrs,
    handleLoadMoreMrs,
    handleOpenNewMrModal,
    handleSaveMr,
    handleDeleteMr,
  };
}
