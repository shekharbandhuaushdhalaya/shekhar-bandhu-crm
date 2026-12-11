import type, { Dispatch, SetStateAction } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions, Platform, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../medicalRepStyles';
import { AppModal } from '../../../components/AppModal';
import { WorkspaceTabs, WorkspaceLoading, WorkspaceError, StatusPill, EmptyState, WorkspaceTransition } from '../../../components/WorkspacePrimitives';
import { FormField } from '../../../components/FormField';
import { ListToolbar } from '../../../components/ListToolbar';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { formatDate, formatMoneyAuto, formatNumber } from '../../../utils/format';
import { api, MedicalRepresentative, MrDailyLog, MrVisit, MrAssignment, Doctor, MrExpense, MrDashboardSummary, Product } from '../../../utils/api';
interface Props {

  editMr: MedicalRepresentative | null;
  handleDeleteMr: (id: string) => void;
  handleLoadMoreMrs: any;
  handleOpenNewMrModal: () => void;
  handleSaveMr: () => Promise<any>;
  handleSaveTransfer: () => Promise<any>;
  hierarchyNodes: any[];
  isOrgAdmin: any;
  loadMrs: any;
  loading: boolean;
  mrForm: Record<string, any>;
  mrLoadError: string;
  mrLoadingMore: boolean;
  mrModal: boolean;
  mrSaving: boolean;
  mrSearch: any;
  mrs: MedicalRepresentative[];
  onRefresh: any;
  openTransferModal: (mr: MedicalRepresentative) => Promise<any>;
  perm: any;
  refreshing: boolean;
  setEditMr: (value: MedicalRepresentative | null) => void;
  setMrForm: Dispatch<SetStateAction<any>>;
  setMrModal: (value: boolean) => void;
  setMrSearch: any;
  setTransferAssignments: Dispatch<SetStateAction<Record<string, 'retain' | 'assign' | 'unassign'>>>;
  setTransferModal: (value: boolean) => void;
  setTransferReason: (value: string) => void;
  setTransferReportingTo: (value: string) => void;
  setTransferTargetMrId: (value: string) => void;
  setTransferTerritory: (value: string) => void;
  showErrors: boolean;
  transferAssignments: Record<string, 'retain' | 'assign' | 'unassign'>;
  transferDoctors: Doctor[];
  transferLoading: boolean;
  transferModal: boolean;
  transferMr: MedicalRepresentative | null;
  transferReason: string;
  transferReportingTo: string;
  transferTargetMrId: string;
  transferTerritory: string;
}

export default function MrListTab({
editMr, handleDeleteMr, handleLoadMoreMrs, handleOpenNewMrModal, handleSaveMr, handleSaveTransfer, hierarchyNodes, isOrgAdmin, loadMrs, loading, mrForm, mrLoadError, mrLoadingMore, mrModal, mrSaving, mrSearch, mrs, onRefresh, openTransferModal, perm, refreshing, setEditMr, setMrForm, setMrModal, setMrSearch, setTransferAssignments, setTransferModal, setTransferReason, setTransferReportingTo, setTransferTargetMrId, setTransferTerritory, showErrors, transferAssignments, transferDoctors, transferLoading, transferModal, transferMr, transferReason, transferReportingTo, transferTargetMrId, transferTerritory
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (

    <View style={{ flex: 1 }}>
      <View style={{ marginBottom: Spacing.md }}>
        <ListToolbar
          containerStyle={{ paddingHorizontal: 0, paddingBottom: 0 }}
          searchPlaceholder="Search name, phone or territory"
          itemCount={mrs ? mrs.length : 0}
          searchValue={mrSearch}
          onSearchChange={setMrSearch}
          primaryAction={perm.can('mr:create') ? {
            label: 'Add Representative',
            icon: 'add',
            onPress: handleOpenNewMrModal,
          } : undefined}
        />
      </View>
      {mrLoadError && mrs.length === 0 && !loading ? (
        <WorkspaceError message={mrLoadError} onRetry={loadMrs} />
      ) : (
      <FlatList
        data={mrs}
        keyExtractor={(m) => m._id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.cardsGrid}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        onEndReached={handleLoadMoreMrs}
        onEndReachedThreshold={0.45}
        ListFooterComponent={mrLoadingMore ? <WorkspaceLoading /> : null}
        renderItem={({ item: m }) => (
            <View key={m._id} style={[styles.mrDirectoryCard, !m.isActive && { opacity: 0.7 }]}> 
              <View style={styles.directoryCardHeader}>
                <View style={[styles.avatarLarge, { backgroundColor: m.isActive ? colors.primary + '15' : colors.text.muted + '15', borderColor: m.isActive ? colors.primary : colors.text.muted }]}>
                  <Text style={[styles.avatarLargeText, { color: m.isActive ? colors.primary : colors.text.muted }]}>{m.name.charAt(0)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, flexWrap: 'wrap' }}>
                    <Text style={styles.mrDirectoryName}>{m.name}</Text>
                    {m.code ? <StatusPill  label={<>{m.code}</>} textStyle={styles.codePillText} /> : null}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginTop: Spacing.xxs }}>
                    <View style={[styles.statusDot, { backgroundColor: m.isActive ? colors.success : colors.danger }]} />
                    <Text style={{ ...Typography.caption, color: m.isActive ? colors.success : colors.danger }}>
                      {m.isActive ? 'Active' : 'Inactive'}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', gap: Spacing.tight }}>
                  {perm.can('mr:transferTerritory') && (
                    <TouchableOpacity style={styles.circleActionBtn} onPress={() => openTransferModal(m)}>
                      <Ionicons name="git-branch-outline" size={15} color={colors.warning} />
                    </TouchableOpacity>
                  )}
                  {perm.can('mr:edit') && (
                    <TouchableOpacity style={styles.circleActionBtn} onPress={() => { setEditMr(m); setMrForm({ name: m.name, phone: m.phone, email: m.email || '', code: m.code || '', territory: m.territory || '', monthlyTarget: m.monthlyTarget || 0, address: m.address || '', notes: m.notes || '' }); setMrModal(true); }}>
                      <Ionicons name="pencil-outline" size={15} color={colors.primary} />
                    </TouchableOpacity>
                  )}
                  {perm.can('mr:delete') && (
                    <TouchableOpacity style={[styles.circleActionBtn, { backgroundColor: colors.danger + '10' }]} onPress={() => handleDeleteMr(m._id)}>
                      <Ionicons name="trash-outline" size={15} color={colors.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={styles.directoryInfoBox}>
                <View style={styles.directoryInfoRow}>
                  <Ionicons name="call-outline" size={14} color={colors.text.muted} />
                  <Text style={styles.directoryInfoText}>{m.phone}</Text>
                </View>
                {m.email ? (
                  <View style={styles.directoryInfoRow}>
                    <Ionicons name="mail-outline" size={14} color={colors.text.muted} />
                    <Text style={styles.directoryInfoText}>{m.email}</Text>
                  </View>
                ) : null}
                <View style={styles.directoryInfoRow}>
                  <Ionicons name="location-outline" size={14} color={colors.text.muted} />
                  <Text style={styles.directoryInfoText}>{m.territory || 'No territory assigned'}</Text>
                </View>
                <View style={styles.directoryInfoRow}>
                  <Ionicons name="trophy-outline" size={14} color={colors.warning} />
                  <Text style={styles.directoryInfoText}>
                    Target: <Text style={{ fontWeight: '600', color: colors.text.primary }}>₹{formatNumber((m.monthlyTarget || 0))}</Text>
                  </Text>
                </View>
              </View>

              {m.notes ? (
                <Text style={styles.directoryNotesText} numberOfLines={2}>{m.notes}</Text>
              ) : null}
            </View>
        )}
        ListHeaderComponent={mrLoadError && mrs.length > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs }}>
            <Text style={{ ...Typography.bodySm, color: colors.danger, flex: 1 }}>{mrLoadError}</Text>
            <WorkspaceButton label="Retry" variant="secondary" onPress={loadMrs} />
          </View>
        ) : null}
        ListEmptyComponent={loading ? <WorkspaceLoading /> : <EmptyState title={mrSearch.trim() ? "No matching representatives" : "No Medical Representatives Found"} message={mrSearch.trim() ? "Try another search or clear the current query." : "Add your first representative to start tracking visits, targets and field activity."} actionLabel={mrSearch.trim() ? "Clear Search" : perm.can('mr:create') ? "Add Representative" : undefined} onAction={mrSearch.trim() ? () => setMrSearch('') : perm.can('mr:create') ? handleOpenNewMrModal : undefined} />}
      />
      )}

      <AppModal
        visible={transferModal}
        onClose={() => { if (!transferLoading) setTransferModal(false); }}
        title={transferMr ? `Territory & Doctor Book · ${transferMr.name}` : 'Territory transfer'}
        size="lg"
        loading={transferLoading}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setTransferModal(false), disabled: transferLoading },
          { label: 'Save transfer', variant: 'primary', onPress: handleSaveTransfer, loading: transferLoading },
        ]}
      >
        <ScrollView style={{ padding: Spacing.lg, maxHeight: 620 }}>
          <FormField label="New territory / area">
            <TextInput style={styles.fieldInput} value={transferTerritory} onChangeText={setTransferTerritory} placeholder="Territory / area headquarters" placeholderTextColor={colors.text.muted} />
          </FormField>
          <FormField label="Reason for change" required>
            <TextInput style={[styles.fieldInput, { minHeight: 72, textAlignVertical: 'top' }]} value={transferReason} onChangeText={setTransferReason} multiline placeholder="Promotion, territory realignment, leave cover, account redistribution..." placeholderTextColor={colors.text.muted} />
          </FormField>
          <ResponsiveSelect
            label="New reporting superior (optional)"
            groups={[{ title: 'Configured reporting hierarchy', options: [
              ...(isOrgAdmin ? [{ value: '__none__', label: 'No reporting superior' }] : []),
              ...hierarchyNodes.map(node => ({ value: String(typeof node.userId === 'object' ? node.userId?._id : node.userId), label: `${node.title} · ${node.userId?.name || node.userId?.email || 'User'}` }))
            ] }]}
            value={transferReportingTo}
            onChange={setTransferReportingTo}
            placeholder="Keep current reporting line or select a manager..."
            searchable
          />
          <Text style={styles.sectionTitle}>Doctor book assignment</Text>
          <Text style={styles.sectionSubtitle}>Each doctor remains with this MR unless you explicitly move or unassign them. Historical visits and samples remain attributed to their original MR.</Text>
          {transferDoctors.length === 0 ? <EmptyState title="No approved doctors currently assigned to this MR" /> : (
            <>
              <Text style={styles.sectionSubtitle}>Move selected doctors to:</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.tight, marginVertical: Spacing.sm }}>
                {mrs.filter(item => item.isActive && item._id !== transferMr?._id).map(item => (
                  <TouchableOpacity key={item._id} onPress={() => setTransferTargetMrId(item._id)} style={[styles.chipPill, transferTargetMrId === item._id && styles.chipPillActive]}>
                    <Text style={[styles.chipPillText, transferTargetMrId === item._id && styles.chipPillTextActive]}>{item.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {transferDoctors.map(doctor => {
                const action = transferAssignments[doctor._id] || 'retain';
                return (
                  <View key={doctor._id} style={{ paddingVertical: Spacing.snug, borderBottomWidth: 1, borderBottomColor: colors.border, gap: Spacing.tight }}>
                    <Text style={styles.mrDirectoryName}>{doctor.name}</Text>
                    <Text style={styles.sectionSubtitle}>{doctor.clinicName || 'Clinic not recorded'} · {doctor.specialization || 'Specialty not recorded'}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.tight }}>
                      {([
                        ['retain', 'Keep here'], ['assign', 'Move to selected MR'], ['unassign', 'Unassign']
                      ] as const).map(([value, label]) => (
                        <TouchableOpacity key={value} onPress={() => setTransferAssignments(prev => ({ ...prev, [doctor._id]: value }))} style={[styles.chipPill, action === value && styles.chipPillActive]}>
                          <Text style={[styles.chipPillText, action === value && styles.chipPillTextActive]}>{label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </ScrollView>
      </AppModal>

      {/* Modal: Add/Edit MR */}
      <AppModal
        visible={mrModal}
        onClose={() => setMrModal(false)}
        title={editMr ? 'Edit representative' : 'Add representative'}
        size="md"
        loading={mrSaving}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setMrModal(false) },
          { label: editMr ? 'Save changes' : 'Create representative', variant: 'primary', onPress: handleSaveMr, loading: mrSaving },
        ]}
      >
        <View style={{ padding: Spacing.lg }}>
          {[
            ['name', 'Full Name', 'Enter name...', true],
            ['phone', 'Phone Number', 'Enter phone...', true],
            ['email', 'Email Address', 'Enter email...', false],
            ['code', 'MR Code / Badge ID', 'e.g. MR-001', false],
            ['territory', 'Territory / Area Headquarters', 'e.g. Varanasi North', false],
          ].filter(([k]) => !editMr || k !== 'territory').map(([k, label, ph, required]) => {
             let errorMsg;
             if (showErrors && required && !(mrForm as any)[k as string].trim()) errorMsg = `${label} is required`;
             if (showErrors && k === 'email' && (mrForm as any)[k].trim() && !/^\S+@\S+\.\S+$/.test((mrForm as any)[k])) errorMsg = 'Invalid email address';
             
             return (
              <FormField key={k as string} label={label as string} required={required as boolean} error={errorMsg}>
                <TextInput
                  style={styles.fieldInput}
                  value={(mrForm as any)[k as string]}
                  onChangeText={v => setMrForm({ ...mrForm, [k as string]: v })}
                  placeholder={ph as string}
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
             );
          })}
          <FormField label="Monthly Sales Target (₹)" error={showErrors && (mrForm.monthlyTarget < 0 || !Number.isFinite(mrForm.monthlyTarget)) ? 'Monthly target must be 0 or more' : undefined}>
            <TextInput
              style={styles.fieldInput}
              value={mrForm.monthlyTarget.toString()}
              onChangeText={v => setMrForm({ ...mrForm, monthlyTarget: Number(v) || 0 })}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={colors.text.muted}
            />
          </FormField>
          <FormField label="Address">
            <TextInput
              style={[styles.fieldInput, { height: 60, textAlignVertical: 'top', paddingTop: Spacing.sm }]}
              value={mrForm.address}
              onChangeText={v => setMrForm({ ...mrForm, address: v })}
              placeholder="Residential address..."
              placeholderTextColor={colors.text.muted}
              multiline
            />
          </FormField>
          <FormField label="Notes">
            <TextInput
              style={[styles.fieldInput, { height: 60, textAlignVertical: 'top', paddingTop: Spacing.sm }]}
              value={mrForm.notes}
              onChangeText={v => setMrForm({ ...mrForm, notes: v })}
              placeholder="Additional notes..."
              placeholderTextColor={colors.text.muted}
              multiline
            />
          </FormField>
        </View>
      </AppModal>
    </View>
  
  );
}
