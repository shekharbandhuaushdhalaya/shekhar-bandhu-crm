import { Dispatch, SetStateAction } from 'react';
import { View, ScrollView, RefreshControl, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, withAlpha } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../medicalRepStyles';
import { AppModal } from '../../../components/AppModal';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from '../../../components/WorkspacePrimitives';
import { FormField } from '../../../components/FormField';
import { ListToolbar } from '../../../components/ListToolbar';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { MedicalRepresentative, Doctor, SalesHierarchyNode } from '../../../utils/api';
import type { usePermission } from '../../../utils/permissions';
import type { MrMasterForm } from '../mrRequests';
import { Money } from '../../../components/Money';
/** The text inputs on the MR form; the numeric target has its own field. */
type MrTextField = Extract<keyof MrMasterForm, 'name' | 'phone' | 'email' | 'code' | 'territory'>;

const MR_TEXT_FIELDS: Array<{ key: MrTextField; label: string; placeholder: string; required: boolean }> = [
  { key: 'name', label: 'Full name', placeholder: 'Enter name...', required: true },
  { key: 'phone', label: 'Phone number', placeholder: 'Enter phone...', required: true },
  { key: 'email', label: 'Email address', placeholder: 'Enter email...', required: false },
  { key: 'code', label: 'MR code / badge ID', placeholder: 'e.g. MR-001', required: false },
  { key: 'territory', label: 'Territory / area headquarters', placeholder: 'e.g. Varanasi North', required: false },
];

interface Props {

  editMr: MedicalRepresentative | null;
  handleDeleteMr: (id: string) => void;
  handleLoadMoreMrs: () => void;
  handleOpenNewMrModal: () => void;
  handleSaveMr: () => Promise<unknown>;
  handleSaveTransfer: () => Promise<unknown>;
  hierarchyNodes: SalesHierarchyNode[];
  isOrgAdmin: boolean;
  loadMrs: () => Promise<unknown>;
  loading: boolean;
  mrForm: MrMasterForm;
  mrLoadError: string;
  mrLoadingMore: boolean;
  mrModal: boolean;
  mrSaving: boolean;
  mrSearch: string;
  mrs: MedicalRepresentative[];
  onRefresh: () => void;
  openTransferModal: (mr: MedicalRepresentative) => Promise<unknown>;
  perm: ReturnType<typeof usePermission>;
  refreshing: boolean;
  setEditMr: (value: MedicalRepresentative | null) => void;
  setMrForm: Dispatch<SetStateAction<MrMasterForm>>;
  setMrModal: (value: boolean) => void;
  setMrSearch: (value: string | ((previous: string) => string)) => void;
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

    <View style={styles.flexFill5}>
      <View style={styles.mbMd}>
        <ListToolbar
          containerStyle={{ paddingHorizontal: 0, paddingBottom: 0 }}
          searchPlaceholder="Search name, phone or territory"
          itemCount={mrs ? mrs.length : 0}
          searchValue={mrSearch}
          onSearchChange={setMrSearch}
          primaryAction={perm.can('mr:create') ? {
            label: 'Add representative',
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
                <View style={[styles.avatarLarge, { backgroundColor: m.isActive ? withAlpha(colors.primary, 0.082) : withAlpha(colors.text.muted, 0.082), borderColor: m.isActive ? colors.primary : colors.text.muted }]}>
                  <Text style={[styles.avatarLargeText, { color: m.isActive ? colors.primary : colors.text.muted }]}>{m.name.charAt(0)}</Text>
                </View>
                <View style={styles.flexFill5}>
                  <View style={styles.mrCardChipRow}>
                    <Text style={styles.mrDirectoryName}>{m.name}</Text>
                    {m.code ? <StatusPill  label={<>{m.code}</>} textStyle={styles.codePillText} /> : null}
                  </View>
                  <View style={styles.mrCardMetaRow}>
                    <View style={[styles.statusDot, { backgroundColor: m.isActive ? colors.success : colors.danger }]} />
                    <Text style={[styles.statusCaption, m.isActive ? styles.statusActive : styles.statusInactive]}>
                      {m.isActive ? 'Active' : 'Inactive'}
                    </Text>
                  </View>
                </View>

                <View style={styles.rowGapTight2}>
                  {perm.can('mr:transferTerritory') && (
                    <TouchableOpacity style={styles.circleActionBtn} onPress={() => openTransferModal(m)} accessibilityRole="button" accessibilityLabel={`Transfer ${m.name}`}>
                      <Ionicons name="git-branch-outline" size={15} color={colors.warning} />
                    </TouchableOpacity>
                  )}
                  {perm.can('mr:edit') && (
                    <TouchableOpacity style={styles.circleActionBtn} accessibilityRole="button" accessibilityLabel={`Edit ${m.name}`} onPress={() => { setEditMr(m); setMrForm({ name: m.name, phone: m.phone, email: m.email || '', code: m.code || '', territory: m.territory || '', monthlyTarget: m.monthlyTarget || 0, address: m.address || '', notes: m.notes || '' }); setMrModal(true); }}>
                      <Ionicons name="pencil-outline" size={15} color={colors.primary} />
                    </TouchableOpacity>
                  )}
                  {perm.can('mr:delete') && (
                    <TouchableOpacity style={[styles.circleActionBtn, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.danger, 0.251) }]} onPress={() => handleDeleteMr(m._id)} accessibilityRole="button" accessibilityLabel={`Delete ${m.name}`}>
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
                    Target: <Money value={(m.monthlyTarget || 0)} compact style={styles.fontWeight600ColorPrimary2} />
                  </Text>
                </View>
              </View>

              {m.notes ? (
                <Text style={styles.directoryNotesText} numberOfLines={2}>{m.notes}</Text>
              ) : null}
            </View>
        )}
        ListHeaderComponent={mrLoadError && mrs.length > 0 ? (
          <View style={styles.mrCardFooterRow}>
            <Text style={styles.bodySmColorDangerFill}>{mrLoadError}</Text>
            <WorkspaceButton label="Retry" variant="secondary" onPress={loadMrs} />
          </View>
        ) : null}
        ListEmptyComponent={loading ? <WorkspaceLoading /> : <EmptyState title={mrSearch.trim() ? "No matching representatives" : "No medical representatives found"} message={mrSearch.trim() ? "Try another search or clear the current query." : "Add your first representative to start tracking visits, targets and field activity."} actionLabel={mrSearch.trim() ? "Clear search" : perm.can('mr:create') ? "Add representative" : undefined} onAction={mrSearch.trim() ? () => setMrSearch('') : perm.can('mr:create') ? handleOpenNewMrModal : undefined} />}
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
        <ScrollView style={styles.paddingLgMaxHeight620}>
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
              ...hierarchyNodes.map(node => {
                // userId is populated on the hierarchy list, but a bare id is still valid.
                const seat = typeof node.userId === 'object' ? node.userId : null;
                return { value: String(seat?._id ?? node.userId), label: `${node.title} · ${seat?.name || seat?.email || 'User'}` };
              })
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
              <View style={styles.chipWrapTight}>
                {mrs.filter(item => item.isActive && item._id !== transferMr?._id).map(item => (
                  <TouchableOpacity key={item._id} onPress={() => setTransferTargetMrId(item._id)} style={[styles.chipPill, transferTargetMrId === item._id && styles.chipPillActive]}>
                    <Text style={[styles.chipPillText, transferTargetMrId === item._id && styles.chipPillTextActive]}>{item.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {transferDoctors.map(doctor => {
                const action = transferAssignments[doctor._id] || 'retain';
                return (
                  <View key={doctor._id} style={styles.listRowHeader}>
                    <Text style={styles.mrDirectoryName}>{doctor.name}</Text>
                    <Text style={styles.sectionSubtitle}>{doctor.clinicName || 'Clinic not recorded'} · {doctor.specialization || 'Specialty not recorded'}</Text>
                    <View style={styles.mrCardTagRow}>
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
        <View style={styles.padLg2}>
          {MR_TEXT_FIELDS.filter(({ key }) => !editMr || key !== 'territory').map(({ key, label, placeholder, required }) => {
             let errorMsg;
             if (showErrors && required && !mrForm[key].trim()) errorMsg = `${label} is required`;
             if (showErrors && key === 'email' && mrForm.email.trim() && !/^\S+@\S+\.\S+$/.test(mrForm.email)) errorMsg = 'Invalid email address';
             
             return (
              <FormField key={key} label={label} required={required} error={errorMsg}>
                <TextInput
                  style={styles.fieldInput}
                  value={mrForm[key]}
                  onChangeText={v => setMrForm({ ...mrForm, [key]: v })}
                  placeholder={placeholder}
                  placeholderTextColor={colors.text.muted}
                />
              </FormField>
             );
          })}
          <FormField label="Monthly sales target (₹)" error={showErrors && (mrForm.monthlyTarget < 0 || !Number.isFinite(mrForm.monthlyTarget)) ? 'Monthly target must be 0 or more' : undefined}>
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
