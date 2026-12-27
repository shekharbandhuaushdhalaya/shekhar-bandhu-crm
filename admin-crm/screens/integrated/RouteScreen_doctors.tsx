import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { ListToolbar } from '../../components/ListToolbar';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, withAlpha, Typography } from '../../constants/theme';
import { View, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState, Panel } from '../../components/WorkspacePrimitives';
import { ListRow } from '../../components/ListRow';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { useMemo } from 'react';
import { FilterChipGroup, type FilterChipOption } from '../../components/FilterChip';
import { api } from '../../utils/api';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { useStyles } from '../../utils/themeContext';
import { createStyles } from '../../features/doctors/doctorStyles';
import { useDoctorsWorkspace } from '../../features/doctors/useDoctorsWorkspace';
import { rowKey } from '../../utils/listKey';
import { messageOf } from '../../utils/errorMessage';

type ViewTab = 'directory' | 'matrix' | 'events' | 'approvals' | 'my-requests';

const TIER_OPTIONS: FilterChipOption[] = [
  { id: 'all', label: 'All tiers' },
  { id: 'A', label: 'Category A' },
  { id: 'B', label: 'Category B' },
  { id: 'C', label: 'Category C' },
];

export default function DoctorsScreen() {
  const styles = useStyles(createStyles);
  const {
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
    showToast,
    
    colors,
  } = useDoctorsWorkspace();

  const mrOptions = useMemo<FilterChipOption[]>(
    () => [{ id: '', label: 'Unassigned' }, ...mrs.map(m => ({ id: m._id, label: m.name }))],
    [mrs],
  );

  return (
    <View style={styles.container}>
      {canNominateDoctor ? (
        <View style={styles.headerActions}>
          <WorkspaceButton label="New doctor" icon="add-circle" onPress={handleOpenAddModal} />
        </View>
      ) : null}

      {/* Tabs */}
      <WorkspaceTabs
        tabs={[
          { id: 'directory', label: 'Doctor directory list', icon: 'list-outline' },
          { id: 'matrix', label: 'Classification & call compliance', icon: 'grid-outline' },
          { id: 'events', label: 'Birthdays & reminders', icon: 'gift-outline' },
          ...(perm.can('mr:approveDoctors') ? [{ id: 'approvals' as ViewTab, label: 'Approval inbox', icon: 'shield-checkmark-outline' }] : []),
          ...(perm.can('mr:create') && !isOrgAdmin && !perm.can('mr:approveDoctors') ? [{ id: 'my-requests' as ViewTab, label: 'My nominations', icon: 'time-outline' }] : [])
        ] as { id: ViewTab; label: string; icon: keyof typeof Ionicons.glyphMap }[]}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* ── 1. DIRECTORY LIST TAB ────────────────────────────────────────── */}
      {activeTab === 'directory' && (
        <View style={styles.flexFill}>
          {/* Controls Bar: Search & Category Filter */}
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={doctors.length}
            totalCount={totalDoctors}
            searchPlaceholder="Search Doctor by name, clinic, specialization or city..."
            renderFilters={() => (
              <FilterChipGroup
                options={TIER_OPTIONS}
                selectedIds={[selectedCategory]}
                onSelect={setSelectedCategory}
                size="sm"
                accessibilityLabel="Doctor category"
              />
            )}
          />

          {loading && doctors.length === 0 ? (
            <View style={styles.centerLoading}>
              <WorkspaceLoading title="Loading doctor directory…" />
            </View>
          ) : (
            <>
              {directoryError ? <WorkspaceError message={directoryError} onRetry={() => loadDoctors()} /> : null}
              {!directoryError && doctors.length === 0 ? (
                search.trim() || selectedCategory !== 'all' ? (
                  <EmptyState title={<>No matching doctors found</>} message="Try a different search or category." actionLabel="Clear filters" onAction={() => { setSearch(''); setSelectedCategory('all'); }} />
                ) : (
                  <EmptyState title={<>No doctor records found</>} message={<>Add doctors to your field force directory to manage MR promotions and sample quotas.</>} />
                )
              ) : (
            <ScrollView
              contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}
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
                        <View style={styles.flexFill}>
                          <View style={styles.inlineRow}>
                            <Text style={styles.bodyStrong}>{doc.name}</Text>
                            {doc.category ? (
                              <StatusPill  label={<>Cat {doc.category}</>} textStyle={[styles.actionPillText, { color: catStyle.text }]} />
                            ) : null}
                          </View>
                          {doc.specialization || doc.specialty ? (
                            <Text style={styles.specText}> {doc.specialization || doc.specialty}</Text>
                          ) : null}
                        </View>

                        <View style={styles.actionGroup}>
                          {perm.can('mr:edit') && (
                            <TouchableOpacity style={styles.iconBtn} onPress={() => handleOpenEditModal(doc)} accessibilityRole="button" accessibilityLabel="Edit doctor">
                              <Ionicons name="pencil-outline" size={15} color={colors.primary} />
                            </TouchableOpacity>
                          )}
                          {perm.can('mr:delete') && (
                            <TouchableOpacity style={[styles.iconBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251) }]} onPress={() => handleDeleteDoctor(doc._id)} accessibilityRole="button" accessibilityLabel="Delete doctor">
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
                            <Text style={[styles.detailText, { color: colors.primary, ...Typography.bodyStrong }]}>MR: {assignedMrName}</Text>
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
                        <View style={styles.tagsRow}>
                          <TouchableOpacity
                            style={styles.tagChip}
                            onPress={async () => {
                              try {
                                const roi = await api.getDoctorSampleROI(doc._id);
                                showToast(`Dr. ${doc.name} ROI: ${roi.roiRatio}x (Revenue: ${formatMoneyAuto(roi.totalRxRevenue)} | Sample Cost: ${formatMoneyAuto(roi.totalSampleCost)})`, 'info');
                              } catch (err) {
                                showToast(messageOf(err, 'Failed to fetch ROI metrics'), 'error');
                              }
                            }}
                          >
                            <Ionicons name="trending-up-outline" size={13} color={colors.primary} />
                            <Text style={styles.captionPrimary}>Sample ROI</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>

              {loadingMore ? <View style={styles.centeredBox}><ActivityIndicator size="small" color={colors.primary} /><Text style={styles.loadMoreText}>Loading more doctors…</Text></View> : null}
            </ScrollView>
              )}
            </>
          )}
        </View>
      )}

      {/* ── 2. CLASSIFICATION MATRIX TAB ──────────────────────────────────── */}
      {activeTab === 'matrix' && (
        <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Doctor Classification & Monthly Call Compliance</Text>
            <Text style={styles.sectionSub}>Required visits by tier: Category A = 4 calls/mo, B = 2 calls/mo, C = 1 call/mo</Text>
            {tabErrors.matrix ? <WorkspaceError message={tabErrors.matrix} onRetry={loadMatrix} /> : null}
            {!tabErrors.matrix && matrixReport.length === 0 ? <EmptyState title="No classification data available" message="Doctor call-compliance data will appear here when records are available." /> : null}

            {matrixReport.map(item => (
              <View key={item._id} style={styles.matrixRow}>
                <View style={styles.flexFill}>
                  <View style={styles.inlineRow}>
                    <Text style={styles.bodyStrong}>{item.name}</Text>
                    <StatusPill  label={<>Cat {item.category}</>} textStyle={[styles.actionPillText, { color: (categoryBadgeColors[item.category] || categoryBadgeColors['C']).text }]} />
                  </View>
                  <Text style={styles.specText}>{item.clinic ? `${item.clinic} • ` : ''}{item.specialization || item.specialty || 'General Practitioner'}</Text>
                </View>

                <View style={styles.amountColumn}>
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
        <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Upcoming Birthdays & Anniversaries</Text>
            {tabErrors.events ? <WorkspaceError message={tabErrors.events} onRetry={loadEvents} /> : null}
            {!tabErrors.events && eventsList.length === 0 ? (
              <Text style={styles.mutedNote}>No upcoming events recorded for doctors.</Text>
            ) : (
              eventsList.map((evt, idx) => (
                <View key={rowKey(evt, idx)} style={styles.compactEventRow}>
                  <View style={[styles.eventBadge, { backgroundColor: evt.eventType === 'Birthday' ? withAlpha(colors.primary, 0.082) : withAlpha(colors.warning, 0.082) }]}>
                    <Ionicons name={evt.eventType === 'Birthday' ? 'gift-outline' : 'heart-outline'} size={18} color={evt.eventType === 'Birthday' ? colors.primary : colors.warning} />
                  </View>
                  <View style={styles.flexFill}>
                    <Text style={styles.bodyStrong}>{evt.doctorName}</Text>
                    <Text style={styles.specText}>{evt.clinic || 'Clinic'} | {evt.eventType}</Text>
                  </View>
                  <Text style={styles.primaryStrong}>
                    {formatDate(evt.date, 'shortDay')}
                  </Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}

      {activeTab === 'approvals' && (
        <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Doctor onboarding approval queue</Text>
            <Text style={styles.sectionSub}>Review only the requests assigned to your current hierarchy level. Approval advances to the next configured superior.</Text>
            {tabErrors.approvals ? <WorkspaceError message={tabErrors.approvals} onRetry={loadApprovalInbox} /> : null}
            {!tabErrors.approvals && approvalInbox.length === 0 ? <EmptyState title="No doctor nominations awaiting your approval" /> : null}
            {!tabErrors.approvals ? approvalInbox.map(request => {
              const step = request.approvalChain?.[request.currentApprovalIndex];
              const doctor = request.doctorId || {};
              return (
                <View key={request._id} style={styles.doctorSummaryCard}>
                  <View style={styles.doctorCardHeader}>
                    <Text style={styles.bodyStrong}>{doctor.name || request.doctorSnapshot?.name || 'Doctor nomination'}</Text>
                    <StatusPill tone={request.isOverdue ? 'danger' : 'warning'} label={request.isOverdue ? 'SLA overdue' : 'Pending'} />
                  </View>
                  <Text style={styles.specText}>{doctor.clinicName || request.doctorSnapshot?.clinicName || 'Clinic not supplied'} · {doctor.specialization || request.doctorSnapshot?.specialization || 'Specialty not supplied'}</Text>
                  <Text style={styles.specText}>Request {request.requestNo} · MR {typeof request.mrId === 'object' ? request.mrId?.name || 'Unknown' : 'Unknown'} · Current approver: {step?.roleTitle || 'Administrator'}</Text>
                  {request.duplicateCheckStatus === 'possible_match' ? (
                    <View style={styles.warningNote}>
                      <Text style={styles.warningStrong}>Possible duplicate: {request.duplicateCandidates?.length || 0} matching record(s). Resolve before approval.</Text>
                      {(request.duplicateCandidates || []).map(candidate => typeof candidate === 'string' ? null : <Text key={candidate._id} style={styles.specText}>{candidate.name} · {candidate.clinicName || 'Clinic unknown'} · {candidate.phone || 'No phone'}</Text>)}
                    </View>
                  ) : null}
                  <TextInput value={approvalComments[request._id] || ''} onChangeText={value => setApprovalComments(prev => ({ ...prev, [request._id]: value }))} placeholder="Approval / return / duplicate review comments" placeholderTextColor={colors.text.muted} />
                  {request.duplicateCheckStatus === 'possible_match' ? (
                    <View style={styles.chipRow}>
                      <WorkspaceButton label="Confirmed distinct" icon="checkmark-circle-outline" onPress={() => handleDuplicateReview(request._id, 'distinct')} />
                      <WorkspaceButton label="Confirmed duplicate" icon="alert-circle-outline" variant="secondary" onPress={() => handleDuplicateReview(request._id, 'duplicate')} />
                    </View>
                  ) : (
                    <View style={styles.chipRow}>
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
        <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          <Panel title="My doctor nominations" subtitle="A nomination waits with one approver at a time; a returned one can be corrected and resubmitted.">
            {tabErrors['my-requests'] ? <WorkspaceError message={tabErrors['my-requests']} onRetry={loadMyDoctorRequests} /> : null}
            {!tabErrors['my-requests'] && myDoctorRequests.length === 0 ? <EmptyState title="No doctor nominations submitted yet" /> : null}
            {!tabErrors['my-requests'] ? myDoctorRequests.map((request, index) => {
              const returned = request.status === 'returned_for_correction';
              return (
                <ListRow
                  key={request._id}
                  last={index === myDoctorRequests.length - 1}
                  title={request.doctorId?.name || request.doctorSnapshot?.name || 'Doctor nomination'}
                  meta={`${request.requestNo} · ${request.approvalChain?.[request.currentApprovalIndex]?.roleTitle || 'Approval chain complete'}`}
                  detail={request.rejectionReason ? `Reason: ${request.rejectionReason}` : undefined}
                  onPress={returned ? () => handleOpenResubmitModal(request) : undefined}
                  accessibilityLabel={`Nomination ${request.requestNo}, ${String(request.status).replace(/_/g, ' ')}`}
                  accessibilityHint={returned ? 'Opens the form to correct and resubmit this nomination' : undefined}
                  trailing={(
                    <>
                      <StatusPill tone={request.status === 'approved' ? 'success' : request.status === 'rejected' ? 'danger' : 'warning'} label={String(request.status).replace(/_/g, ' ')} />
                      {returned ? <Ionicons name="chevron-forward" size={16} color={colors.text.muted} /> : null}
                    </>
                  )}
                />
              );
            }) : null}
          </Panel>
        </ScrollView>
      )}

      {/* ── CREATE / EDIT DOCTOR MODAL ─────────────────────────────────────── */}
      <AppModal
        visible={doctorModal}
        onClose={() => { setDoctorModal(false); setResubmittingRequestId(null); }}
        title={editingDoctor ? 'Edit doctor record' : resubmittingRequestId ? 'Correct doctor nomination' : 'Add new doctor'}
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => { setDoctorModal(false); setResubmittingRequestId(null); } },
          { label: editingDoctor ? 'Save changes' : resubmittingRequestId ? 'Resubmit for Approval' : 'Create doctor', variant: 'primary', onPress: handleSaveDoctor },
        ]}
      >
        <View style={styles.listBody}>
              <View style={styles.formGroup}>
                <FormField label="Doctor full name" required>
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
                  <FormField label="Clinic / hospital name">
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
                  <Text style={styles.label}>Tier category</Text>
                  <View style={styles.footerActions}>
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
                    label="Monthly sample quota (units)"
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
                  <FormField label="Phone number">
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
                  <FormField label="Email address">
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
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noShrink} contentContainerStyle={{ gap: Spacing.sm, marginTop: Spacing.xs }}>
                    <FilterChipGroup
                      options={mrOptions}
                      selectedIds={[doctorForm.assignedMrId]}
                      onSelect={id => setDoctorForm({ ...doctorForm, assignedMrId: id })}
                      size="sm"
                      wrap={false}
                      accessibilityLabel="Assigned MR"
                    />
                  </ScrollView>
                </View>
                )}
              </View>

              <View style={styles.rowForm}>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Preferred visit day">
                    <TextInput
                      placeholder="e.g. Monday"
                      placeholderTextColor={colors.text.muted}
                      value={doctorForm.preferredVisitDay}
                      onChangeText={v => setDoctorForm({ ...doctorForm, preferredVisitDay: v })}
                    />
                  </FormField>
                </View>
                <View style={[styles.formGroup, { flex: 1 }]}>
                  <FormField label="Preferred visit time">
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
                <FormField label="Notes & special instructions">
                  <TextInput
                    style={styles.notesInput}                  placeholder="Notes..."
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
