import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { ListToolbar } from '../../components/ListToolbar';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { View, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { api } from '../../utils/api';
import { formatDate, formatNumber } from '../../utils/format';
import { useStyles } from '../../utils/themeContext';
import { createStyles } from '../../features/doctors/doctorStyles';
import { useDoctorsWorkspace } from '../../features/doctors/useDoctorsWorkspace';

type ViewTab = 'directory' | 'matrix' | 'events' | 'approvals' | 'my-requests';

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
    isDesktop,
    colors,
  } = useDoctorsWorkspace();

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
