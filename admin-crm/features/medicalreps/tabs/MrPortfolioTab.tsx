import { Dispatch, SetStateAction } from 'react';
import { View, ScrollView } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../medicalRepStyles';
import { AppModal } from '../../../components/AppModal';
import { WorkspaceLoading, WorkspaceError, EmptyState } from '../../../components/WorkspacePrimitives';
import { api, MedicalRepresentative, MrAssignment } from '../../../utils/api';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import type { ShowToast } from '../../../utils/ToastContext';
import type { PermissionApi } from '../../../utils/permissions';
import { messageOf } from '../../../utils/errorMessage';
interface Props {
  activityErrors: Partial<Record<'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>;
  activityLoadingMore: boolean;
  assignmentForm: Partial<MrAssignment>;
  assignmentModal: boolean;
  assignments: MrAssignment[];
  loadAssignments: (mrId: string) => Promise<void>;
  loadMoreMrActivity: () => Promise<void>;
  mrSelector: (onSelect: (id: string) => void, selectedId?: string) => React.ReactNode;
  mrs: MedicalRepresentative[];
  perm: PermissionApi;
  saveAssignment: () => Promise<void>;
  selectedMrId: string;
  setAssignmentForm: Dispatch<SetStateAction<Partial<MrAssignment>>>;
  setAssignmentModal: (value: boolean) => void;
  setSelectedMrId: (value: string) => void;
  showToast: ShowToast;
}

export default function MrPortfolioTab({
activityErrors, activityLoadingMore, assignmentForm, assignmentModal, assignments, loadAssignments, loadMoreMrActivity, mrSelector, mrs, perm, saveAssignment, selectedMrId, setAssignmentForm, setAssignmentModal, setSelectedMrId, showToast
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);


    const selectedMr = mrs.find(m => m._id === selectedMrId);
    if (!selectedMrId || !selectedMr) return <EmptyState title="No MR selected" />;
    const grouped = assignments.reduce<Record<string, MrAssignment[]>>((acc, a) => { (acc[a.entityType] ||= []).push(a); return acc; }, {});
    return (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Spacing.xxl }}
        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
          if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 280) loadMoreMrActivity();
        }}
        scrollEventThrottle={300}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.flexFill6}>
            <Text style={styles.pageSectionTitle}>MR Portfolio & Assignments</Text>
            <Text style={styles.pageSectionSubtitle}>Assign people, accounts and territories with primary, backup or temporary ownership.</Text>
          </View>
          {perm.can('mr:edit') && selectedMrId ? <WorkspaceButton label="Add assignment" icon="add" onPress={() => { setAssignmentForm({ entityType: 'doctor', entityName: '', area: '', territory: selectedMr?.territory || '', role: 'primary', priority: 'normal', preferredVisitDays: [], notes: '' }); setAssignmentModal(true); }} /> : null}
        </View>
        {mrSelector(setSelectedMrId, selectedMrId)}
        {selectedMrId ? <>
          <View style={styles.infoBanner}>
            <Ionicons name="options-outline" size={20} color={colors.primary} />
            <Text style={styles.infoBannerText}>One MR can have multiple doctors, chemists, stockists, institutions and distributors. Assignments can be primary, secondary or temporary and can carry their own area, priority and visit-day rules.</Text>
          </View>
          {activityErrors.portfolio ? <WorkspaceError message={activityErrors.portfolio} onRetry={() => loadAssignments(selectedMrId)} /> : null}
          {!activityErrors.portfolio && Object.keys(grouped).length === 0 ? <EmptyState title={<>No portfolio assignments</>} message={<>Start by assigning a doctor, chemist, stockist or another field account.</>} /> : !activityErrors.portfolio ? Object.entries(grouped).map(([type, list]) => (
            <View key={type} style={styles.sectionCard}>
              <Text style={styles.cardTitle}>{type.charAt(0).toUpperCase()+type.slice(1)}s ({list.length})</Text>
              {list.map(a => <View key={a._id} style={styles.assignmentRow}>
                <View style={styles.assignmentIcon}><Ionicons name={type === 'doctor' ? 'medkit-outline' : 'business-outline'} size={18} color={colors.primary} /></View>
                <View style={styles.flexFill6}><Text style={styles.assignmentName}>{a.entityName}</Text><Text style={styles.assignmentMeta}>{[a.area, a.territory, a.role, `Priority ${a.priority}`].filter(Boolean).join(' • ')}</Text>{a.preferredVisitDays?.length ? <Text style={styles.assignmentMeta}>Visits: {a.preferredVisitDays.join(', ')}</Text> : null}</View>
                {perm.can('mr:edit') ? <TouchableOpacity style={styles.circleActionBtn} accessibilityRole="button" accessibilityLabel={`End assignment for ${a.entityName}`} onPress={async () => { try { await api.endMrAssignment(a._id); showToast('Assignment ended', 'success'); loadAssignments(selectedMrId); } catch (e) { showToast(messageOf(e, 'Could not end assignment'), 'error'); } }}><Ionicons name="close-circle-outline" size={18} color={colors.danger} /></TouchableOpacity> : null}
              </View>)}
            </View>
          )) : null}
        </> : null}
        <AppModal
          visible={assignmentModal}
          onClose={() => setAssignmentModal(false)}
          title="Add portfolio assignment"
          size="md"
          keyboardAvoiding
          bodyPadding="normal"
          footer={[
            { label: 'Cancel', variant: 'secondary', onPress: () => setAssignmentModal(false) },
            { label: 'Save assignment', primary: true, onPress: saveAssignment },
          ]}
        >
          <Text style={styles.fieldLabelText}>Type</Text><View style={styles.choiceRow}>{(['doctor','chemist','stockist','institution','distributor','other'] as const).map(t => <TouchableOpacity key={t} style={[styles.choicePill, assignmentForm.entityType===t && styles.choicePillActive]} onPress={()=>setAssignmentForm({...assignmentForm, entityType:t})}><Text style={[styles.choicePillText, assignmentForm.entityType===t && styles.choicePillTextActive]}>{t}</Text></TouchableOpacity>)}</View>
          {([['entityName','Name *','Doctor / chemist / institution name'],['entityId','Linked ID','Optional record ID'],['area','Area','e.g. Civil Lines'],['territory','Territory','e.g. Prayagraj North'],['preferredVisitTime','Preferred time','e.g. 11:00 AM'],['notes','Notes','Optional notes']] as const).map(([k,label,ph]) => <View key={k} style={styles.formField}><Text style={styles.fieldLabelText}>{label}</Text><TextInput style={styles.fieldInput} value={assignmentForm[k] || ''} onChangeText={v=>setAssignmentForm({...assignmentForm,[k]:v})} placeholder={ph} placeholderTextColor={colors.text.muted}/></View>)}
          <Text style={styles.fieldLabelText}>Assignment role</Text><View style={styles.choiceRow}>{(['primary','secondary','temporary'] as const).map(t=><TouchableOpacity key={t} style={[styles.choicePill,assignmentForm.role===t&&styles.choicePillActive]} onPress={()=>setAssignmentForm({...assignmentForm,role:t})}><Text style={[styles.choicePillText,assignmentForm.role===t&&styles.choicePillTextActive]}>{t}</Text></TouchableOpacity>)}</View>
          <Text style={styles.fieldLabelText}>Priority</Text><View style={styles.choiceRow}>{(['A','B','C','normal'] as const).map(t=><TouchableOpacity key={t} style={[styles.choicePill,assignmentForm.priority===t&&styles.choicePillActive]} onPress={()=>setAssignmentForm({...assignmentForm,priority:t})}><Text style={[styles.choicePillText,assignmentForm.priority===t&&styles.choicePillTextActive]}>{t}</Text></TouchableOpacity>)}</View>
        </AppModal>
        {activityLoadingMore ? <WorkspaceLoading title="Loading more assignments…" /> : null}
      </ScrollView>
    );
  
}
