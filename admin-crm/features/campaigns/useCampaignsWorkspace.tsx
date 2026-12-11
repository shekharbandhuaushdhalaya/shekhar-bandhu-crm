import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { ListToolbar } from '../../components/ListToolbar';
import { PLATFORM_LABELS, toSocialPosts } from '../../features/campaigns/campaignHelpers';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, Radius, Shadows, Typography } from '../../constants/theme';
import { View, ScrollView, ActivityIndicator, RefreshControl, Pressable, Platform, Switch, Image } from 'react-native';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { api, Campaign } from '../../utils/api';
import { formatDate as formatDateShared, formatMoneyAuto } from '../../utils/format';
import { useConfirm } from '../../utils/ConfirmContext';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useInfiniteScrollTrigger } from '../../utils/useInfiniteScrollTrigger';
import { useListState } from '../../utils/useListState';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { createStyles } from './campaignStyles';

export function useCampaignsWorkspace() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { confirm } = useConfirm();


  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalCampaigns, setTotalCampaigns] = useState(0);
  const [loadError, setLoadError] = useState('');
  const requestSequence = useRef(0);
  const socialAccountsRequestRef = useRef(0);
  const [search, setSearch] = useListState('campSearch', '');
  const [statusFilter, setStatusFilter] = useState('');
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Create/Edit modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '', platform: 'social_media', startDate: '', endDate: '',
    budget: '', targetAudience: '', content: '', notes: '',
  });
  const [modalError, setModalError] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);

  // Detail modal
  const [detailCampaign, setDetailCampaign] = useState<Campaign | null>(null);

  // Social Promotions States
  const [socialPosts, setSocialPosts] = useState<any[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<any[]>([]);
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
        if (requestId === socialAccountsRequestRef.current) console.error('Failed to load accounts:', err);
      });
    return () => { socialAccountsRequestRef.current += 1; };
  }, []);

  const fetchCampaigns = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true); setLoadingMore(false); setHasMore(true); setPage(1);
    try {
      setLoadError('');
      const result = await api.getCampaigns(search || undefined, statusFilter || undefined, undefined, 1, 50);
      if (requestId !== requestSequence.current) return;
      setCampaigns(result.items || []);
      setTotalCampaigns(result.total || 0);
      setPage(result.page || 1);
      setHasMore((result.page || 1) < (result.totalPages || 1));
      setSocialPosts(toSocialPosts(result.items || []));
    } catch (err) {
      if (requestId === requestSequence.current) {
        console.error('Failed to fetch campaigns:', err);
        setLoadError(err instanceof Error ? err.message : 'Failed to load campaigns. Please retry.');
      }
    } finally {
      if (requestId === requestSequence.current) { setLoading(false); setRefreshing(false); }
    }
  }, [search, statusFilter]);

  useEffect(() => {
    fetchCampaigns();
    return () => { requestSequence.current += 1; };
  }, [fetchCampaigns]);
  const loadMoreCampaigns = useCallback(async () => {
    if (!hasMore || loadingMore || loading) return;
    const requestId = requestSequence.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const result = await api.getCampaigns(search || undefined, statusFilter || undefined, undefined, nextPage, 50);
      if (requestId !== requestSequence.current) return;
      setCampaigns(previous => {
        const ids = new Set(previous.map(campaign => campaign._id));
        return [...previous, ...(result.items || []).filter((campaign: Campaign) => !ids.has(campaign._id))];
      });
      setSocialPosts(previous => {
        const ids = new Set(previous.map(post => post.id));
        return [...previous, ...toSocialPosts(result.items || []).filter(post => !ids.has(post.id))];
      });
      setPage(nextPage);
      setHasMore(nextPage < (result.totalPages || nextPage));
      setTotalCampaigns(result.total || totalCampaigns);
    } catch (err) {
      if (requestId === requestSequence.current) setLoadError(err instanceof Error ? err.message : 'Failed to load more campaigns.');
    } finally {
      if (requestId === requestSequence.current) setLoadingMore(false);
    }
  }, [hasMore, loadingMore, loading, page, search, statusFilter, totalCampaigns]);

  const handleLoadMore = useInfiniteScrollTrigger(loadMoreCampaigns, loading || loadingMore, hasMore);

  const onRefresh = useCallback(() => {
    api.clearCache();
    setRefreshing(true);
    fetchCampaigns();
  }, [fetchCampaigns]);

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
      const payload: any = {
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
          setSocialPosts(prev => [newPost, ...prev]);

          if (response.errors && response.errors.length > 0) {
            const errDetails = response.errors.map((e: any) => `${e.platform}: ${e.error}`).join('\n');
            showToast(`Campaign created/updated, but social media publishing completed with some errors:\n\n${errDetails}`, 'error');
          } else {
            showToast('Campaign created and promotion successfully posted to your social pages!', 'success');
          }
        } catch (errSoc: any) {
          showToast(`Campaign created successfully, but social media publishing failed: ${errSoc.message}`, 'error');
        }
      }

      setIsModalOpen(false);
    } catch (err: any) {
      setModalError(err.message || 'Failed to save campaign');
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleLaunch = async (id: string) => {
    setActionLoading(id);
    try {
      const updated = await api.launchCampaign(id);
      setCampaigns(prev => prev.map(c => c._id === id ? updated : c));
    } catch (err: any) {
      showToast(err.message || 'Failed to launch campaign', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handlePause = async (id: string) => {
    setActionLoading(id);
    try {
      const updated = await api.pauseCampaign(id);
      setCampaigns(prev => prev.map(c => c._id === id ? updated : c));
    } catch (err: any) {
      showToast(err.message || 'Failed to pause campaign', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleComplete = async (id: string) => {
    setActionLoading(id);
    try {
      const updated = await api.completeCampaign(id);
      setCampaigns(prev => prev.map(c => c._id === id ? updated : c));
    } catch (err: any) {
      showToast(err.message || 'Failed to complete campaign', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = (id: string, name: string) => {
    confirm({
      title: 'Delete Campaign',
      description: `Delete campaign "${name}"?`,
      destructive: true,
      iconName: 'trash',
      onConfirm: async () => {
        try {
          await api.deleteCampaign(id);
          setCampaigns(prev => prev.filter(c => c._id !== id));
        } catch (err: any) {
          showToast(err.message || 'Failed to delete campaign', 'error');
        }
      }
    });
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
