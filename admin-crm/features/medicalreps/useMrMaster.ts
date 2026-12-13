import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, MedicalRepresentative } from '../../utils/api';
import type { ConfirmFn } from '../../utils/ConfirmContext';
import type { ShowToast } from '../../utils/ToastContext';
import { useListState } from '../../utils/useListState';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { EMPTY_MR_FORM, messageOf, toPage } from './mrRequests';
import type { MrMasterForm } from './mrRequests';

const PAGE_SIZE = 25;

type Params = {
  showToast: ShowToast;
  confirm: ConfirmFn;
  userEmail?: string;
  setSelectedMrId: React.Dispatch<React.SetStateAction<string>>;
};

export function useMrMaster({ showToast, confirm, userEmail, setSelectedMrId }: Params) {
  const [mrs, setMrs] = useState<MedicalRepresentative[]>([]);
  const [mrSearch, setMrSearch] = useListState('mr_search', '');
  const [loading, setLoading] = useState(true);
  const [mrLoadError, setMrLoadError] = useState('');
  const [mrPage, setMrPage] = useState(1);
  const [mrHasMore, setMrHasMore] = useState(true);
  const [mrLoadingMore, setMrLoadingMore] = useState(false);
  const [mrModal, setMrModal] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [mrSaving, setMrSaving] = useState(false);
  const [editMr, setEditMr] = useState<MedicalRepresentative | null>(null);
  const [mrForm, setMrForm] = useState<MrMasterForm>(EMPTY_MR_FORM);

  const mountedRef = useRef(true);
  const requestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestRef.current += 1;
    };
  }, []);

  const loadMrs = useCallback(async () => {
    const requestId = ++requestRef.current;
    setMrPage(1);
    setMrHasMore(true);
    setMrLoadError('');
    try {
      const response = toPage<MedicalRepresentative>(await api.getMRs(mrSearch, undefined, 1, PAGE_SIZE));
      if (requestId !== requestRef.current) return;
      setMrs(response.items);
      setMrHasMore(response.page < response.totalPages);
      const active = response.items.filter(m => m.isActive);
      if (active.length > 0) {
        const loggedInMr = userEmail ? active.find(m => m.email?.toLowerCase() === userEmail.toLowerCase()) : null;
        const defaultMrId = loggedInMr ? loggedInMr._id : active[0]._id;
        setSelectedMrId(prev => prev || defaultMrId);
      }
    } catch (error: unknown) {
      if (mountedRef.current && requestId === requestRef.current) {
        setMrLoadError(messageOf(error, 'Unable to load medical representatives'));
      }
    } finally {
      if (mountedRef.current && requestId === requestRef.current) setLoading(false);
    }
  }, [mrSearch, userEmail, setSelectedMrId]);

  const loadMoreMrs = useCallback(async () => {
    if (!mrHasMore || loading || mrLoadingMore) return;
    const requestId = requestRef.current;
    const nextPage = mrPage + 1;
    setMrLoadingMore(true);
    try {
      const response = toPage<MedicalRepresentative>(await api.getMRs(mrSearch, undefined, nextPage, PAGE_SIZE));
      if (requestId !== requestRef.current) return;
      setMrs(previous => {
        const ids = new Set(previous.map(item => item._id));
        return [...previous, ...response.items.filter(item => !ids.has(item._id))];
      });
      setMrPage(nextPage);
      setMrHasMore(nextPage < (response.totalPages || nextPage));
    } catch (error: unknown) {
      showToast(messageOf(error, 'Unable to load more medical representatives'), 'error');
    } finally {
      if (requestId === requestRef.current) setMrLoadingMore(false);
    }
  }, [mrHasMore, loading, mrLoadingMore, mrPage, mrSearch, showToast]);

  const handleLoadMoreMrs = useInfiniteScrollTrigger(loadMoreMrs, loading || mrLoadingMore, mrHasMore);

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
