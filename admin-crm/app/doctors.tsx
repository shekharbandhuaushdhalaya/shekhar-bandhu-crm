import { formatDate, formatNumber } from '../utils/format';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from './../components/WorkspacePrimitives';
import { WorkspaceButton } from '../components/WorkspaceButton';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { AppText as Text } from './../components/AppText';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { useTheme, useStyles } from '../utils/themeContext';
import { useToast } from '../utils/ToastContext';
import { useConfirm } from '../utils/ConfirmContext';
import { api, Doctor, MedicalRepresentative } from '../utils/api';
import { useDebouncedValue } from '../utils/useDebouncedValue';
import { ListToolbar } from '../components/ListToolbar';
import { useInfiniteScrollTrigger } from '../utils/useInfiniteScrollTrigger';
import { LightColors, Spacing, Radius, Typography } from '../constants/theme';
import { AppModal } from '../components/AppModal';
import { FormField } from '../components/FormField';
import { WorkspaceTabs } from '../components/WorkspacePrimitives';

type ViewTab = 'directory' | 'matrix' | 'events' | 'approvals' | 'my-requests';

export default function DoctorsScreen() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [activeTab, setActiveTab] = useState<ViewTab>('directory');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState('');
  const [tabErrors, setTabErrors] = useState<Partial<Record<'matrix' | 'events' | 'approvals' | 'my-requests', string>>>({});

  // Doctors & Search / Filter
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalDoctors, setTotalDoctors] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestSequence = useRef(0);
  const refreshRequestSequence = useRef(0);

  // Classification Matrix & Events
  const [matrixReport, setMatrixReport] = useState<any[]>([]);
  const [eventsList, setEventsList] = useState<any[]>([]);
  const [approvalInbox, setApprovalInbox] = useState<any[]>([]);
  const [myDoctorRequests, setMyDoctorRequests] = useState<any[]>([]);
  const [approvalComments, setApprovalComments] = useState<Record<string, string>>({});
  const [resubmittingRequestId, setResubmittingRequestId] = useState<string | null>(null);
  const userRole = String(user?.firmRole || user?.role || '').toLowerCase();
  const isOrgAdmin = ['admin', 'owner'].includes(userRole);
  const canNominateDoctor = perm.can('mr:create') && (isOrgAdmin || Boolean(user?.mrId) || ['mr', 'agent'].includes(userRole));

  // MR List for Selector
  const [mrs, setMrs] = useState<MedicalRepresentative[]>([]);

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

  const loadMRs = useCallback(async () => {
    try {
      const data = await api.getMRs('', 'true');
      setMrs(Array.isArray(data) ? data : data.items);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load medical representatives. Please retry.', 'error');
    }
  }, [showToast]);

  const loadDoctors = useCallback(async (targetPage = 1, isAppend = false) => {
    const requestId = ++requestSequence.current;
    if (targetPage === 1) setLoading(true);
    else setLoadingMore(true);

    try {
      const catParam = selectedCategory !== 'all' ? selectedCategory : undefined;
      const res = await api.getDoctors(debouncedSearch, catParam, undefined, targetPage, 25);
      if (requestId !== requestSequence.current) return;
      setDirectoryError('');
      
      if (Array.isArray(res)) {
        setDoctors(res);
        setTotalDoctors(res.length);
        setTotalPages(1);
      } else {
        const rawData = Array.isArray(res?.data) ? res.data : [];
        if (isAppend) {
          setDoctors(prev => {
            const existingIds = new Set(prev.map(d => (d && d._id) ? String(d._id) : '').filter(Boolean));
            const newItems = rawData.filter((d: any) => d && d._id && !existingIds.has(String(d._id)));
            return [...prev, ...newItems];
          });
        } else {
          setDoctors(rawData);
        }
        setTotalDoctors(res?.total ?? rawData.length);
        setTotalPages(res?.totalPages ?? 1);
        setPage(res?.page ?? targetPage);
      }
    } catch (err: any) {
      if (requestId === requestSequence.current) setDirectoryError(err.message || 'Failed to load doctors. Please retry.');
    } finally {
      if (requestId === requestSequence.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [debouncedSearch, selectedCategory, showToast]);

  const loadMatrix = useCallback(async () => {
    try {
      const data = await api.getDoctorMatrix();
      setMatrixReport(Array.isArray(data) ? data : []);
      setTabErrors(prev => ({ ...prev, matrix: undefined }));
    } catch (err: any) {
      const message = err?.message || 'Unable to load doctor classification. Please retry.';
      setTabErrors(prev => ({ ...prev, matrix: message }));
      showToast(message, 'error');
    }
  }, [showToast]);

  const loadEvents = useCallback(async () => {
    try {
      const data = await api.getDoctorEvents();
      setEventsList(Array.isArray(data) ? data : []);
      setTabErrors(prev => ({ ...prev, events: undefined }));
    } catch (err: any) {
      const message = err?.message || 'Unable to load doctor events. Please retry.';
      setTabErrors(prev => ({ ...prev, events: message }));
      showToast(message, 'error');
    }
  }, [showToast]);

  const loadApprovalInbox = useCallback(async () => {
    try {
      const data = await api.getDoctorApprovalInbox();
      setApprovalInbox(Array.isArray(data) ? data : []);
      setTabErrors(prev => ({ ...prev, approvals: undefined }));
    } catch (err: any) {
      const message = err?.message || 'Unable to load doctor approval inbox.';
      setTabErrors(prev => ({ ...prev, approvals: message }));
      showToast(message, 'error');
    }
  }, [showToast]);

  const loadMyDoctorRequests = useCallback(async () => {
    try {
      const data = await api.getMyDoctorRequests();
      setMyDoctorRequests(Array.isArray(data) ? data : []);
      setTabErrors(prev => ({ ...prev, 'my-requests': undefined }));
    } catch (err: any) {
      const message = err?.message || 'Unable to load your doctor nominations.';
      setTabErrors(prev => ({ ...prev, 'my-requests': message }));
      showToast(message, 'error');
    }
  }, [showToast]);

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
      if (activeTab === 'directory') await loadDoctors(1, false);
    } catch (err: any) {
      showToast(err?.message || 'Unable to process doctor approval.', 'error');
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
    } catch (err: any) {
      showToast(err?.message || 'Unable to resolve duplicate review.', 'error');
    }
  };

  useEffect(() => {
    if (isOrgAdmin) loadMRs();
  }, [loadMRs, isOrgAdmin]);

  useEffect(() => {
    if (activeTab === 'directory') {
      loadDoctors(1, false);
    } else if (activeTab === 'matrix') {
      loadMatrix();
    } else if (activeTab === 'events') {
      loadEvents();
    } else if (activeTab === 'approvals') {
      loadApprovalInbox();
    } else if (activeTab === 'my-requests') {
      loadMyDoctorRequests();
    }
  }, [activeTab, debouncedSearch, selectedCategory, loadDoctors, loadMatrix, loadEvents, loadApprovalInbox, loadMyDoctorRequests]);

  const onRefresh = useCallback(async () => {
    const requestId = ++refreshRequestSequence.current;
    setRefreshing(true);
    try {
      api.clearCache('doctors');
      if (activeTab === 'directory') await loadDoctors(1, false);
      else if (activeTab === 'matrix') await loadMatrix();
      else if (activeTab === 'events') await loadEvents();
      else if (activeTab === 'approvals') await loadApprovalInbox();
      else if (activeTab === 'my-requests') await loadMyDoctorRequests();
    } finally {
      if (requestId === refreshRequestSequence.current) setRefreshing(false);
    }
  }, [activeTab, loadDoctors, loadMatrix, loadEvents, loadApprovalInbox, loadMyDoctorRequests]);

  const handleLoadMore = useInfiniteScrollTrigger(
    () => loadDoctors(page + 1, true),
    loading || loadingMore,
    page < totalPages,
  );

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

  const handleOpenResubmitModal = (request: any) => {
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
      loadDoctors(1, false);
      if (activeTab === 'my-requests') loadMyDoctorRequests();
    } catch (err: any) {
      showToast(err.message || 'Failed to save doctor', 'error');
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
            loadDoctors(1, false);
          })
          .catch(err => showToast(err.message, 'error'));
      }
    });
  };

  const categoryBadgeColors: Record<string, { bg: string; text: string }> = {
    A: { bg: colors.danger + '15', text: colors.danger },
    B: { bg: colors.info + '15', text: colors.info },
    C: { bg: colors.text.muted + '15', text: colors.text.secondary },
  };

  return (
    <View style={styles.container}>
      {canNominateDoctor ? (
        <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, alignItems: 'flex-end' }}>
          <WorkspaceButton label="New Doctor" icon="add-circle" onPress={handleOpenAddModal} />
        </View>
      ) : null}

      {/* Tabs */}
      <WorkspaceTabs
        tabs={[
          { id: 'directory', label: 'Doctor Directory List', icon: 'list-outline' },
          { id: 'matrix', label: 'Classification & Call Compliance', icon: 'grid-outline' },
          { id: 'events', label: 'Birthdays & Reminders', icon: 'gift-outline' },
          ...(perm.can('mr:approveDoctors') ? [{ id: 'approvals' as ViewTab, label: 'Approval Inbox', icon: 'shield-checkmark-outline' }] : []),
          ...(perm.can('mr:create') && !isOrgAdmin && !perm.can('mr:approveDoctors') ? [{ id: 'my-requests' as ViewTab, label: 'My Nominations', icon: 'time-outline' }] : [])
        ] as { id: ViewTab; label: string; icon: any }[]}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* ── 1. DIRECTORY LIST TAB ────────────────────────────────────────── */}
      {activeTab === 'directory' && (
        <View style={{ flex: 1 }}>
          {/* Controls Bar: Search & Category Filter */}
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={doctors.length}
            totalCount={totalDoctors}
            searchPlaceholder="Search Doctor by name, clinic, specialization or city..."
            renderFilters={() => (
              <View style={styles.filterChips}>
                {['all', 'A', 'B', 'C'].map(cat => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chip, selectedCategory === cat && styles.chipActive]}
                    onPress={() => setSelectedCategory(cat)}
                  >
                    <Text style={[styles.chipText, selectedCategory === cat && styles.chipTextActive]}>
                      {cat === 'all' ? 'All Tiers' : `Category ${cat}`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          />

          {loading && doctors.length === 0 ? (
            <View style={styles.centerLoading}>
              <WorkspaceLoading title="Loading doctor directory…" />
            </View>
          ) : (
            <>
              {directoryError ? <WorkspaceError message={directoryError} onRetry={() => loadDoctors(1, false)} /> : null}
              {!directoryError && doctors.length === 0 ? (
                search.trim() || selectedCategory !== 'all' ? (
                  <EmptyState title={<>No matching doctors found</>} message="Try a different search or category." actionLabel="Clear filters" onAction={() => { setSearch(''); setSelectedCategory('all'); }} />
                ) : (
                  <EmptyState title={<>No Doctor Records Found</>} message={<>Add doctors to your field force directory to manage MR promotions and sample quotas.</>} />
                )
              ) : (
            <ScrollView
              contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
              scrollEventThrottle={300}
              onScroll={({ nativeEvent }) => {
                const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
                if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 160) handleLoadMore();
              }}
            >
              <View style={styles.gridContainer}>
                {doctors.map(doc => {
                  const catStyle = categoryBadgeColors[doc.category || ''] || categoryBadgeColors['C'];
                  const assignedMrName = typeof doc.assignedMrId === 'object' ? doc.assignedMrId?.name : '';

                  return (
                    <View key={doc._id} style={styles.doctorCard}>
                      <View style={styles.cardHeader}>
                        <View style={styles.avatarCircle}>
                          <Text style={styles.avatarText}>{doc.name.charAt(0).toUpperCase()}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                            <Text style={styles.doctorName}>{doc.name}</Text>
                            {doc.category ? (
                              <StatusPill  label={<>Cat {doc.category}</>} textStyle={[styles.catBadgeText, { color: catStyle.text }]} />
                            ) : null}
                          </View>
                          {doc.specialization || doc.specialty ? (
                            <Text style={styles.specText}> {doc.specialization || doc.specialty}</Text>
                          ) : null}
                        </View>

                        <View style={{ flexDirection: 'row', gap: Spacing.xs }}>
                          {perm.can('mr:edit') && (
                            <TouchableOpacity style={styles.iconBtn} onPress={() => handleOpenEditModal(doc)}>
                              <Ionicons name="pencil-outline" size={15} color={colors.primary} />
                            </TouchableOpacity>
                          )}
                          {perm.can('mr:delete') && (
                            <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.danger + '10' }]} onPress={() => handleDeleteDoctor(doc._id)}>
                              <Ionicons name="trash-outline" size={15} color={colors.danger} />
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>

                      <View style={styles.cardDetails}>
                        {doc.clinicName ? (
                          <View style={styles.detailRow}>
                            <Ionicons name="business-outline" size={14} color={colors.text.muted} />
                            <Text style={styles.detailText}>{doc.clinicName}</Text>
                          </View>
                        ) : null}
                        {doc.city ? (
                          <View style={styles.detailRow}>
                            <Ionicons name="location-outline" size={14} color={colors.text.muted} />
                            <Text style={styles.detailText}>{doc.city}{doc.areaName ? ` (${doc.areaName})` : ''}</Text>
                          </View>
                        ) : null}
                        {doc.phone ? (
                          <View style={styles.detailRow}>
                            <Ionicons name="call-outline" size={14} color={colors.text.muted} />
                            <Text style={styles.detailText}>{doc.phone}</Text>
                          </View>
                        ) : null}
                        {assignedMrName ? (
                          <View style={styles.detailRow}>
                            <Ionicons name="person-outline" size={14} color={colors.primary} />
                            <Text style={[styles.detailText, { color: colors.primary, fontWeight: '600' }]}>MR: {assignedMrName}</Text>
                          </View>
                        ) : null}
                        {doc.preferredVisitDay || doc.preferredTime ? (
                          <View style={styles.detailRow}>
                            <Ionicons name="time-outline" size={14} color={colors.warning} />
                            <Text style={styles.detailText}>
                              Visit: {doc.preferredVisitDay || 'Anyday'} {doc.preferredTime ? `@ ${doc.preferredTime}` : ''}
                            </Text>
                          </View>
                        ) : null}
                        <View style={{ marginTop: Spacing.tight, flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                          <TouchableOpacity
                            style={{ backgroundColor: colors.primary + '15', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.xs, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}
                            onPress={async () => {
                              try {
                                const roi = await api.getDoctorSampleROI(doc._id);
                                showToast(`Dr. ${doc.name} ROI: ${roi.roiRatio}x (Revenue: ₹${formatNumber(roi.totalRxRevenue)} | Sample Cost: ₹${formatNumber(roi.totalSampleCost)})`, 'info');
                              } catch (err: any) {
                                showToast(err.message || 'Failed to fetch ROI metrics', 'error');
                              }
                            }}
                          >
                            <Ionicons name="trending-up-outline" size={13} color={colors.primary} />
                            <Text style={{ ...Typography.caption, color: colors.primary }}>Sample ROI</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>

              {loadingMore ? <View style={{ padding: Spacing.compact, alignItems: 'center' }}><ActivityIndicator size="small" color={colors.primary} /><Text style={styles.loadMoreText}>Loading more doctors…</Text></View> : null}
            </ScrollView>
              )}
            </>
          )}
        </View>
      )}

      {/* ── 2. CLASSIFICATION MATRIX TAB ──────────────────────────────────── */}
      {activeTab === 'matrix' && (
        <ScrollView contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Doctor Classification & Monthly Call Compliance</Text>
            <Text style={styles.sectionSub}>Required visits by tier: Category A = 4 calls/mo, B = 2 calls/mo, C = 1 call/mo</Text>
            {tabErrors.matrix ? <WorkspaceError message={tabErrors.matrix} onRetry={loadMatrix} /> : null}
            {!tabErrors.matrix && matrixReport.length === 0 ? <EmptyState title="No classification data available" message="Doctor call-compliance data will appear here when records are available." /> : null}

            {matrixReport.map(item => (
              <View key={item._id} style={styles.matrixRow}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                    <Text style={styles.doctorName}>{item.name}</Text>
                    <StatusPill  label={<>Cat {item.category}</>} textStyle={[styles.catBadgeText, { color: (categoryBadgeColors[item.category] || categoryBadgeColors['C']).text }]} />
                  </View>
                  <Text style={styles.specText}>{item.clinic ? `${item.clinic} • ` : ''}{item.specialization || item.specialty || 'General Practitioner'}</Text>
                </View>

                <View style={{ alignItems: 'flex-end', width: 140 }}>
                  <Text style={styles.complianceText}>
                    {item.actualVisits} / {item.requiredVisits} Calls ({item.compliancePct}%)
                  </Text>
                  <View style={styles.progressBarTrack}>
                    <View style={[styles.progressBarFill, { width: `${item.compliancePct}%`, backgroundColor: item.compliancePct >= 100 ? colors.success : colors.primary }]} />
                  </View>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      {/* ── 3. EVENTS & REMINDERS TAB ─────────────────────────────────────── */}
      {activeTab === 'events' && (
        <ScrollView contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Upcoming Birthdays & Anniversaries</Text>
            {tabErrors.events ? <WorkspaceError message={tabErrors.events} onRetry={loadEvents} /> : null}
            {!tabErrors.events && eventsList.length === 0 ? (
              <Text style={{ marginTop: Spacing.sm, color: colors.text.muted }}>No upcoming events recorded for doctors.</Text>
            ) : (
              eventsList.map((evt, idx) => (
                <View key={idx} style={styles.eventRow}>
                  <View style={[styles.eventBadge, { backgroundColor: evt.eventType === 'Birthday' ? colors.primary + '15' : colors.warning + '15' }]}>
                    <Ionicons name={evt.eventType === 'Birthday' ? 'gift-outline' : 'heart-outline'} size={18} color={evt.eventType === 'Birthday' ? colors.primary : colors.warning} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.doctorName}>{evt.doctorName}</Text>
                    <Text style={styles.specText}>{evt.clinic || 'Clinic'} | {evt.eventType}</Text>
                  </View>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>
                    {formatDate(evt.date, 'shortDay')}
                  </Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}

      {activeTab === 'approvals' && (
        <ScrollView contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Doctor Onboarding Approval Queue</Text>
            <Text style={styles.sectionSub}>Review only the requests assigned to your current hierarchy level. Approval advances to the next configured superior.</Text>
            {tabErrors.approvals ? <WorkspaceError message={tabErrors.approvals} onRetry={loadApprovalInbox} /> : null}
            {!tabErrors.approvals && approvalInbox.length === 0 ? <EmptyState title="No doctor nominations awaiting your approval" /> : null}
            {!tabErrors.approvals ? approvalInbox.map(request => {
              const step = request.approvalChain?.[request.currentApprovalIndex];
              const doctor = request.doctorId || {};
              return (
                <View key={request._id} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm }}>
                    <Text style={styles.doctorName}>{doctor.name || request.doctorSnapshot?.name || 'Doctor nomination'}</Text>
                    <StatusPill tone={request.isOverdue ? 'danger' : 'warning'} label={request.isOverdue ? 'SLA overdue' : 'Pending'} />
                  </View>
                  <Text style={styles.specText}>{doctor.clinicName || request.doctorSnapshot?.clinicName || 'Clinic not supplied'} · {doctor.specialization || request.doctorSnapshot?.specialization || 'Specialty not supplied'}</Text>
                  <Text style={styles.specText}>Request {request.requestNo} · MR {request.mrId?.name || 'Unknown'} · Current approver: {step?.roleTitle || 'Administrator'}</Text>
                  {request.duplicateCheckStatus === 'possible_match' ? (
                    <View style={{ padding: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.warning + '12' }}>
                      <Text style={{ ...Typography.bodySm, color: colors.warning, fontWeight: '600' }}>Possible duplicate: {request.duplicateCandidates?.length || 0} matching record(s). Resolve before approval.</Text>
                      {(request.duplicateCandidates || []).map((candidate: any) => <Text key={candidate._id} style={styles.specText}>{candidate.name} · {candidate.clinicName || 'Clinic unknown'} · {candidate.phone || 'No phone'}</Text>)}
                    </View>
                  ) : null}
                  <TextInput value={approvalComments[request._id] || ''} onChangeText={value => setApprovalComments(prev => ({ ...prev, [request._id]: value }))} placeholder="Approval / return / duplicate review comments" placeholderTextColor={colors.text.muted} />
                  {request.duplicateCheckStatus === 'possible_match' ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                      <WorkspaceButton label="Confirmed distinct" icon="checkmark-circle-outline" onPress={() => handleDuplicateReview(request._id, 'distinct')} />
                      <WorkspaceButton label="Confirmed duplicate" icon="alert-circle-outline" variant="secondary" onPress={() => handleDuplicateReview(request._id, 'duplicate')} />
                    </View>
                  ) : (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                      <WorkspaceButton label="Approve" icon="checkmark-circle-outline" onPress={() => handleApprovalDecision(request._id, 'approve')} />
                      <WorkspaceButton label="Return for correction" icon="return-up-back-outline" variant="secondary" onPress={() => handleApprovalDecision(request._id, 'return')} />
                      <WorkspaceButton label="Reject" icon="close-circle-outline" variant="secondary" onPress={() => handleApprovalDecision(request._id, 'reject')} />
                    </View>
                  )}
                </View>
              );
            }) : null}
          </View>
        </ScrollView>
      )}

      {activeTab === 'my-requests' && (
        <ScrollView contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>My Doctor Nominations</Text>
            {tabErrors['my-requests'] ? <WorkspaceError message={tabErrors['my-requests']} onRetry={loadMyDoctorRequests} /> : null}
            {!tabErrors['my-requests'] && myDoctorRequests.length === 0 ? <EmptyState title="No doctor nominations submitted yet" /> : null}
            {!tabErrors['my-requests'] ? myDoctorRequests.map(request => (
              <View key={request._id} style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: Spacing.compact, gap: 5 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.doctorName}>{request.doctorId?.name || request.doctorSnapshot?.name}</Text>
                  <StatusPill tone={request.status === 'approved' ? 'success' : request.status === 'rejected' ? 'danger' : 'warning'} label={String(request.status).replace(/_/g, ' ')} />
                </View>
                <Text style={styles.specText}>{request.requestNo} · {request.approvalChain?.[request.currentApprovalIndex]?.roleTitle || 'Approval chain complete'}</Text>
                {request.rejectionReason ? <Text style={styles.specText}>Reason: {request.rejectionReason}</Text> : null}
                {request.status === 'returned_for_correction' ? (
                  <WorkspaceButton label="Correct & resubmit" icon="create-outline" onPress={() => handleOpenResubmitModal(request)} />
                ) : null}
              </View>
            )) : null}
          </View>
        </ScrollView>
      )}

      {/* ── CREATE / EDIT DOCTOR MODAL ─────────────────────────────────────── */}
      <AppModal
        visible={doctorModal}
        onClose={() => { setDoctorModal(false); setResubmittingRequestId(null); }}
        title={editingDoctor ? 'Edit Doctor Record' : resubmittingRequestId ? 'Correct Doctor Nomination' : 'Add New Doctor'}
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => { setDoctorModal(false); setResubmittingRequestId(null); } },
          { label: editingDoctor ? 'Save Changes' : resubmittingRequestId ? 'Resubmit for Approval' : 'Create Doctor', variant: 'primary', onPress: handleSaveDoctor },
        ]}
      >
        <View style={{ padding: Spacing.lg }}>
              <View style={styles.formGroup}>
                <FormField label="Doctor Full Name" required>
                  <TextInput
                    placeholder="e.g. Dr. Rajesh Kumar"
                    placeholderTextColor={colors.text.muted}
                    value={doctorForm.name}
                    onChangeText={v => setDoctorForm({ ...doctorForm, name: v })}
                  />
                </FormField>
              </View>

              <View style={styles.rowForm}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Clinic / Hospital Name">
                    <TextInput
                      placeholder="e.g. Kumar Ayurvedic Clinic"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.clinicName}
                      onChangeText={v => setDoctorForm({ ...doctorForm, clinicName: v })}
                    />
                  </FormField>
                </View>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Specialization">
                    <TextInput
                      placeholder="e.g. Kayachikitsa / BAMS"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.specialization}
                      onChangeText={v => setDoctorForm({ ...doctorForm, specialization: v })}
                    />
                  </FormField>
                </View>
              </View>

              <View style={styles.rowForm}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.label}>Tier Category</Text>
                  <View style={{ flexDirection: 'row', gap: Spacing.tight, marginTop: Spacing.xs }}>
                    {(['A', 'B', 'C'] as const).map(cat => (
                      <TouchableOpacity
                        key={cat}
                        style={[styles.catSelectBtn, doctorForm.category === cat && styles.catSelectBtnActive]}
                        onPress={() => setDoctorForm({ ...doctorForm, category: cat })}
                      >
                        <Text style={[styles.catSelectText, doctorForm.category === cat && styles.catSelectTextActive]}>Tier {cat}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {isOrgAdmin && <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField
                    label="Monthly Sample Quota (Units)"
                    description="Required before sample handover. Set the approved whole-unit limit; no category-based default is applied."
                  >
                    <TextInput
                      placeholder="Enter approved monthly limit"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="numeric"
                      value={doctorForm.monthlySampleQuota}
                      onChangeText={v => setDoctorForm({ ...doctorForm, monthlySampleQuota: v })}
                    />
                  </FormField>
                </View>}
              </View>

              <View style={styles.rowForm}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Phone Number">
                    <TextInput
                      placeholder="Phone number"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="phone-pad"
                      value={doctorForm.phone}
                      onChangeText={v => setDoctorForm({ ...doctorForm, phone: v })}
                    />
                  </FormField>
                </View>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Email Address">
                    <TextInput
                      placeholder="Email"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="email-address"
                      value={doctorForm.email}
                      onChangeText={v => setDoctorForm({ ...doctorForm, email: v })}
                    />
                  </FormField>
                </View>
              </View>

              <View style={styles.rowForm}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="City">
                    <TextInput
                      placeholder="e.g. Varanasi"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.city}
                      onChangeText={v => setDoctorForm({ ...doctorForm, city: v })}
                    />
                  </FormField>
                </View>
                {isOrgAdmin && (
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <Text style={styles.label}>Assigned MR</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: Spacing.tight, marginTop: Spacing.xs }}>
                    <TouchableOpacity
                      style={[styles.mrChip, !doctorForm.assignedMrId && styles.mrChipActive]}
                      onPress={() => setDoctorForm({ ...doctorForm, assignedMrId: '' })}
                    >
                      <Text style={[styles.mrChipText, !doctorForm.assignedMrId && styles.mrChipTextActive]}>Unassigned</Text>
                    </TouchableOpacity>
                    {mrs.map(m => (
                      <TouchableOpacity
                        key={m._id}
                        style={[styles.mrChip, doctorForm.assignedMrId === m._id && styles.mrChipActive]}
                        onPress={() => setDoctorForm({ ...doctorForm, assignedMrId: m._id })}
                      >
                        <Text style={[styles.mrChipText, doctorForm.assignedMrId === m._id && styles.mrChipTextActive]}>{m.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
                )}
              </View>

              <View style={styles.rowForm}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Preferred Visit Day">
                    <TextInput
                      placeholder="e.g. Monday"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.preferredVisitDay}
                      onChangeText={v => setDoctorForm({ ...doctorForm, preferredVisitDay: v })}
                    />
                  </FormField>
                </View>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Preferred Visit Time">
                    <TextInput
                      placeholder="e.g. 05:00 PM - 07:00 PM"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.preferredTime}
                      onChangeText={v => setDoctorForm({ ...doctorForm, preferredTime: v })}
                    />
                  </FormField>
                </View>
              </View>

              <View style={styles.rowForm}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Birthday (YYYY-MM-DD)">
                    <TextInput
                      placeholder="1985-05-15"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.birthday}
                      onChangeText={v => setDoctorForm({ ...doctorForm, birthday: v })}
                    />
                  </FormField>
                </View>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Anniversary (YYYY-MM-DD)">
                    <TextInput
                      placeholder="2010-12-04"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.anniversary}
                      onChangeText={v => setDoctorForm({ ...doctorForm, anniversary: v })}
                    />
                  </FormField>
                </View>
              </View>

              <View style={styles.formGroup}>
                <FormField label="Notes & Special Instructions">
                  <TextInput
                    style={{ height: 60, textAlignVertical: 'top', paddingTop: Spacing.sm }}                  placeholder="Notes..."
                    placeholderTextColor={colors.text.muted}
                    multiline
                    value={doctorForm.notes}
                    onChangeText={v => setDoctorForm({ ...doctorForm, notes: v })}
                  />
                </FormField>
              </View>
        </View>
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.primary,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    backgroundColor: colors.bg.secondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  screenTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary },
  screenSubtitle: { ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xxs },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.tight,
    backgroundColor: colors.primary,
    paddingHorizontal: Spacing.airy,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
  },
  primaryBtnText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  controlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.sm,
    flexWrap: 'wrap',
  },
  searchBox: {
    flex: 1,
    minWidth: 240,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.snug,
    height: 38,
    gap: Spacing.tight,
  },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.bodySm, flex: 1, color: colors.text.primary },
  filterChips: {
    flexDirection: 'row',
    gap: Spacing.tight,
  },
  chip: {
    paddingHorizontal: Spacing.snug,
    paddingVertical: Spacing.tight,
    borderRadius: Radius.sm,
    backgroundColor: colors.bg.secondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primary + '15',
    borderColor: colors.primary,
  },
  chipText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.muted },
  chipTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  emptyTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.snug },
  emptySub: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.xs, maxWidth: 320 },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  doctorCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: Spacing.md,
    gap: Spacing.snug,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.snug,
  },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: Radius.xl,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...Typography.h3, fontWeight: '600', color: colors.primary },
  doctorName: { ...Typography.body, fontWeight: '600', color: colors.text.primary },
  catBadge: {
    paddingHorizontal: Spacing.tight,
    paddingVertical: 1,
    borderRadius: Radius.xs,
  },
  catBadgeText: { ...Typography.eyebrow },
  specText: { ...Typography.caption, color: colors.text.muted, marginTop: 1 },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  cardDetails: {
    gap: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: Spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.tight,
  },
  detailText: { ...Typography.bodySm, color: colors.text.secondary },
  loadMoreBtn: {
    paddingVertical: Spacing.compact,
    alignItems: 'center',
    backgroundColor: colors.bg.secondary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: Spacing.md,
  },
  loadMoreText: { ...Typography.bodySm, fontWeight: '600', color: colors.primary },
  sectionCard: {
    backgroundColor: 'transparent',
    borderRadius: Radius.md,
    borderWidth: 0,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
  },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary },
  sectionSub: { ...Typography.bodySm, color: colors.text.muted },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  complianceText: { ...Typography.caption, color: colors.text.primary, marginBottom: Spacing.xs },
  progressBarTrack: {
    width: '100%',
    height: 6,
    borderRadius: Radius.xs,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: Radius.xs,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.compact,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  eventBadge: {
    width: 34,
    height: 34,
    borderRadius: Radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formGroup: {
    marginBottom: Spacing.compact,
  },
  rowForm: {
    flexDirection: 'row',
    gap: Spacing.snug,
  },
  label: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs },
  catSelectBtn: {
    flex: 1,
    height: 34,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg.primary,
  },
  catSelectBtnActive: {
    backgroundColor: colors.primary + '15',
    borderColor: colors.primary,
  },
  catSelectText: { ...Typography.caption, color: colors.text.muted },
  catSelectTextActive: {
    color: colors.primary,
  },
  mrChip: {
    paddingHorizontal: Spacing.snug,
    paddingVertical: Spacing.tight,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg.primary,
  },
  mrChipActive: {
    backgroundColor: colors.primary + '15',
    borderColor: colors.primary,
  },
  mrChipText: { ...Typography.caption, color: colors.text.muted },
  mrChipTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
});
