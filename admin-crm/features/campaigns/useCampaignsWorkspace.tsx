import { toSocialPosts, type SocialPost } from '../../features/campaigns/campaignHelpers';
import { api, Campaign, CampaignSpendLine, SocialAccount } from '../../utils/api';
import { formatDate as formatDateShared, formatMoneyAuto } from '../../utils/format';
import { useConfirm } from '../../utils/ConfirmContext';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useListState } from '../../utils/useListState';
import { useRetainedList } from '../../utils/useRetainedList';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { createStyles } from './campaignStyles';
import { messageOf } from '../../utils/errorMessage';
import { logger } from '../../utils/logger';

type CampaignForm = {
  name: string;
  platform: Campaign['platform'];
  startDate: string;
  endDate: string;
  budget: string;
  targetAudience: string;
  content: string;
  notes: string;
};

export function useCampaignsWorkspace() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { confirm } = useConfirm();


  const [refreshing, setRefreshing] = useState(false);
  const socialAccountsRequestRef = useRef(0);
  const [search, setSearch] = useListState('campSearch', '');
  const [statusFilter, setStatusFilter] = useState('');
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Create/Edit modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CampaignForm>({
    name: '', platform: 'social_media', startDate: '', endDate: '',
    budget: '', targetAudience: '', content: '', notes: '',
  });
  const [modalError, setModalError] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // Detail modal
  const [detailCampaign, setDetailCampaign] = useState<Campaign | null>(null);
  const [campaignSpend, setCampaignSpend] = useState<{ lines: CampaignSpendLine[]; totalSpent: number }>({ lines: [], totalSpent: 0 });
  const [spendModalOpen, setSpendModalOpen] = useState(false);
  const [spendForm, setSpendForm] = useState({ amount: '', vendorName: '', date: '', paymentMode: 'bank_transfer' as CampaignSpendLine['paymentMode'], reference: '', notes: '' });
  const [spendError, setSpendError] = useState('');
  const [spendSubmitting, setSpendSubmitting] = useState(false);

  // Social Promotions States
  const [extraPosts, setExtraPosts] = useState<SocialPost[]>([]);
  const [, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [previewPlatform, setPreviewPlatform] = useState<'facebook' | 'instagram' | 'google' | 'email' | 'sms'>('facebook');
  const [imageLoadError, setImageLoadError] = useState(false);
  const [publishSocialNow, setPublishSocialNow] = useState(false);
  const [campaignSelectedPlatforms, setCampaignSelectedPlatforms] = useState<Record<string, boolean>>({
    facebook: true,
    instagram: true,
    linkedin: false,
    whatsapp: false,
  });
  const [campaignSocialImage, setCampaignSocialImage] = useState('');

  // Fetch social accounts connected status
  useEffect(() => {
    const requestId = ++socialAccountsRequestRef.current;
    api.getSocialAccounts()
      .then(accounts => {
        if (requestId === socialAccountsRequestRef.current) setSocialAccounts(accounts);
      })
      .catch(err => {
        if (requestId === socialAccountsRequestRef.current) logger.error('Failed to load accounts:', err);
      });
    return () => { socialAccountsRequestRef.current += 1; };
  }, []);

  const list = useRetainedList<Campaign, { total: number }>(
    `campaigns:${statusFilter}:${search}`,
    async (page) => {
      const result = await api.getCampaigns(search || undefined, statusFilter || undefined, undefined, page, 50);
      return {
        data: result.items || [],
        page: result.page || page,
        totalPages: result.totalPages || 1,
        extras: { total: result.total || 0 },
      };
    },
    'Failed to load campaigns. Please retry.',
  );
  const campaigns = list.rows;
  const loading = list.loading;
  const loadingMore = list.loadingMore;
  const totalCampaigns = list.extras.total ?? 0;
  const loadError = list.error;
  const handleLoadMore = list.loadMoreOnScroll;

  const socialPosts = useMemo(() => {
    const fromRows = toSocialPosts(list.rows);
    const seen = new Set(fromRows.map(post => post.id));
    return [...extraPosts.filter(post => !seen.has(post.id)), ...fromRows];
  }, [extraPosts, list.rows]);

  const refreshCampaigns = list.refresh;
  const fetchCampaigns = useCallback(async () => { await refreshCampaigns(); }, [refreshCampaigns]);

  const replaceRows = list.replaceRows;
  const currentRows = list.rows;
  const setCampaigns = useCallback((update: (previous: Campaign[]) => Campaign[]) => {
    replaceRows(update(currentRows));
  }, [currentRows, replaceRows]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchCampaigns().finally(() => setRefreshing(false));
  }, [fetchCampaigns]);

  const loadCampaignSpend = async (id: string) => {
    try {
      setCampaignSpend(await api.getCampaignSpend(id));
    } catch {
      setCampaignSpend({ lines: [], totalSpent: 0 });
    }
  };

  const openDetail = (c: Campaign) => {
    setDetailCampaign(c);
    void loadCampaignSpend(c._id);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setForm({ name: '', platform: 'social_media', startDate: '', endDate: '', budget: '', targetAudience: '', content: '', notes: '' });
    setModalError('');
    setIsModalOpen(true);
  };

  const openEditModal = (c: Campaign) => {
    setEditingId(c._id);
    setForm({
      name: c.name, platform: c.platform,
      startDate: c.startDate ? c.startDate.slice(0, 10) : '',
      endDate: c.endDate ? c.endDate.slice(0, 10) : '',
      budget: String(c.budget), targetAudience: c.targetAudience,
      content: c.content, notes: c.notes,
    });
    setModalError('');
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (!modalSubmitting) setIsModalOpen(false);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { setModalError('Campaign name is required'); return; }
    setModalSubmitting(true);
    setModalError('');
    try {
      const payload: Partial<Campaign> = {
        name: form.name.trim(), platform: form.platform,
        startDate: form.startDate || null, endDate: form.endDate || null,
        budget: parseFloat(form.budget) || 0, targetAudience: form.targetAudience.trim(),
        content: form.content.trim(), notes: form.notes.trim(),
      };

      let activePlatforms: string[] = [];
      if (form.platform === 'social_media' && publishSocialNow) {
        activePlatforms = Object.keys(campaignSelectedPlatforms).filter(k => campaignSelectedPlatforms[k]);
        if (activePlatforms.length === 0) {
          throw new Error('Please select at least one social media platform to publish.');
        }
        payload.status = 'running'; // Auto launch if publishing
      }

      let savedCampaign: Campaign;
      if (editingId) {
        savedCampaign = await api.updateCampaign(editingId, payload);
        setCampaigns(prev => prev.map(c => c._id === editingId ? savedCampaign : c));
      } else {
        savedCampaign = await api.createCampaign(payload);
        setCampaigns(prev => [savedCampaign, ...prev]);
      }

      // Publish to social media if checked
      if (form.platform === 'social_media' && publishSocialNow) {
        try {
          const response = await api.publishSocialPost(activePlatforms, form.content, campaignSocialImage || undefined);
          
          // Also append to our mock feed list for visual consistency
          const newPost = {
            id: 'sp_' + Date.now(),
            text: form.content,
            image: campaignSocialImage || 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=600&q=80',
            platforms: activePlatforms,
            status: response.errors && response.errors.length > 0 ? 'Partial Error' : 'Published',
            publishedAt: new Date().toISOString(),
            metrics: { 
              reach: response.errors && response.errors.length > 0 ? '-' : '1', 
              clicks: '0', 
              likes: response.errors && response.errors.length > 0 ? 0 : 1, 
              comments: 0 
            }
          };
          setExtraPosts(prev => [newPost, ...prev]);

          if (response.errors && response.errors.length > 0) {
            const errDetails = response.errors.map(e => `${e.platform}: ${e.error}`).join('\n');
            showToast(`Campaign created/updated, but social media publishing completed with some errors:\n\n${errDetails}`, 'error');
          } else {
            showToast('Campaign created and promotion successfully posted to your social pages!', 'success');
          }
        } catch (errSoc) {
          showToast(`Campaign created successfully, but social media publishing failed: ${messageOf(errSoc, 'unknown error')}`, 'error');
        }
      }

      setIsModalOpen(false);
    } catch (err) {
      setModalError(messageOf(err, 'Failed to save campaign'));
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleLaunch = async (id: string) => {
    setActionLoading(id);
    try {
      const updated = await api.launchCampaign(id);
      setCampaigns(prev => prev.map(c => c._id === id ? updated : c));
    } catch (err) {
      showToast(messageOf(err, 'Failed to launch campaign'), 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handlePause = async (id: string) => {
    setActionLoading(id);
    try {
      const updated = await api.pauseCampaign(id);
      setCampaigns(prev => prev.map(c => c._id === id ? updated : c));
    } catch (err) {
      showToast(messageOf(err, 'Failed to pause campaign'), 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleComplete = async (id: string) => {
    setActionLoading(id);
    try {
      const updated = await api.completeCampaign(id);
      setCampaigns(prev => prev.map(c => c._id === id ? updated : c));
    } catch (err) {
      showToast(messageOf(err, 'Failed to complete campaign'), 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = (id: string, name: string) => {
    confirm({
      title: 'Delete campaign',
      description: `Delete campaign "${name}"?`,
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteCampaign(id);
          setCampaigns(prev => prev.filter(c => c._id !== id));
        } catch (err) {
          showToast(messageOf(err, 'Failed to delete campaign'), 'error');
        }
      }
    });
  };

  const openSpendModal = () => {
    setSpendForm({ amount: '', vendorName: '', date: new Date().toISOString().slice(0, 10), paymentMode: 'bank_transfer', reference: '', notes: '' });
    setSpendError('');
    setSpendModalOpen(true);
  };

  const closeSpendModal = () => {
    if (!spendSubmitting) setSpendModalOpen(false);
  };

  const handleRecordSpend = async () => {
    const campaign = detailCampaign;
    const amount = Number(spendForm.amount);
    if (!campaign) return;
    if (!Number.isFinite(amount) || amount <= 0) {
      setSpendError('Enter an amount greater than zero.');
      return;
    }
    setSpendSubmitting(true);
    setSpendError('');
    try {
      const result = await api.recordCampaignSpend(campaign._id, {
        amount,
        date: spendForm.date || undefined,
        vendorName: spendForm.vendorName || undefined,
        paymentMode: spendForm.paymentMode,
        reference: spendForm.reference || undefined,
        notes: spendForm.notes || undefined,
      });
      setCampaignSpend({ lines: [result.spend, ...campaignSpend.lines], totalSpent: result.totalSpent });
      setCampaigns(prev => prev.map(c => (c._id === campaign._id ? { ...c, spent: result.totalSpent } : c)));
      setDetailCampaign(prev => (prev && prev._id === campaign._id ? { ...prev, spent: result.totalSpent } : prev));
      setSpendModalOpen(false);
      showToast(
        result.spend.posted
          ? 'Spend recorded and posted to marketing expense'
          : 'Recorded. Not posted to the ledger yet.',
        'success',
      );
    } catch (err) {
      setSpendError(messageOf(err, 'Unable to record the spend'));
    } finally {
      setSpendSubmitting(false);
    }
  };

  const formatCurrency = (v: number) => formatMoneyAuto(v);
  const formatDate = (d: string | null) => d ? formatDateShared(d, 'day') : '-';

  const stats = {
    total: campaigns.length,
    running: campaigns.filter(c => c.status === 'running').length,
    draft: campaigns.filter(c => c.status === 'draft').length,
    completed: campaigns.filter(c => c.status === 'completed').length,
  };


  return {
    colors,
    styles,
    perm,
    campaigns,
    loading,
    refreshing,
    loadingMore,
    totalCampaigns,
    loadError,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    isStatusDropdownOpen,
    setIsStatusDropdownOpen,
    actionLoading,
    isModalOpen,
    editingId,
    form,
    setForm,
    modalError,
    modalSubmitting,
    detailCampaign,
    setDetailCampaign,
    openDetail,
    campaignSpend,
    spendModalOpen,
    spendForm,
    setSpendForm,
    spendError,
    spendSubmitting,
    openSpendModal,
    closeSpendModal,
    handleRecordSpend,
    socialPosts,
    previewPlatform,
    setPreviewPlatform,
    imageLoadError,
    setImageLoadError,
    publishSocialNow,
    setPublishSocialNow,
    campaignSelectedPlatforms,
    setCampaignSelectedPlatforms,
    campaignSocialImage,
    setCampaignSocialImage,
    fetchCampaigns,
    handleLoadMore,
    onRefresh,
    openCreateModal,
    openEditModal,
    handleCloseModal,
    handleSave,
    handleLaunch,
    handlePause,
    handleComplete,
    handleDelete,
    formatCurrency,
    formatDate,
    stats,
  };
}
