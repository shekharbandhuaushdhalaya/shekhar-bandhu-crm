import React from 'react';
import { View, ScrollView, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import type { AuthUser, MedicalRepresentative, SalesHierarchyNode } from '../../../utils/api';
import { createStyles } from '../medicalRepStyles';
import { WorkspaceError, EmptyState } from '../../../components/WorkspacePrimitives';
import { FormField } from '../../../components/FormField';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { usePermission } from '../../../utils/permissions';

interface Props {
  activityErrors: Partial<Record<'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>;
  editHierarchyNode: (node: SalesHierarchyNode) => void;
  handleOpenNewMrModal: () => void;
  handleSaveHierarchy: () => Promise<void>;
  hierarchyLevelKey: string;
  hierarchyLevelOrder: string;
  hierarchyNodes: SalesHierarchyNode[];
  hierarchyParentUserId: string;
  hierarchyRegion: string;
  hierarchySaving: boolean;
  hierarchyTerritories: string;
  hierarchyTitle: string;
  hierarchyUserId: string;
  hierarchyZone: string;
  loadHierarchy: () => Promise<void>;
  mrs: MedicalRepresentative[];
  onRefresh: () => void;
  orgUsers: AuthUser[];
  refreshing: boolean;
  resetHierarchyForm: () => void;
  setHierarchyLevelKey: (value: string) => void;
  setHierarchyLevelOrder: (value: string) => void;
  setHierarchyParentUserId: (value: string) => void;
  setHierarchyRegion: (value: string) => void;
  setHierarchyTerritories: (value: string) => void;
  setHierarchyTitle: (value: string) => void;
  setHierarchyUserId: (value: string) => void;
  setHierarchyZone: (value: string) => void;
}

export default function MrHierarchyTab({
activityErrors, editHierarchyNode, handleSaveHierarchy, hierarchyLevelKey, hierarchyLevelOrder, hierarchyNodes, hierarchyParentUserId, hierarchyRegion, hierarchySaving, hierarchyTerritories, hierarchyTitle, hierarchyUserId, hierarchyZone, loadHierarchy, onRefresh, orgUsers, refreshing, resetHierarchyForm, setHierarchyLevelKey, setHierarchyLevelOrder, setHierarchyParentUserId, setHierarchyRegion, setHierarchyTerritories, setHierarchyTitle, setHierarchyUserId, setHierarchyZone
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();

  const userRefLabel = (ref: SalesHierarchyNode['userId'] | null, fallback: string) =>
    typeof ref === 'object' && ref ? (ref.name || ref.email || fallback) : fallback;


  const userGroups = [{ title: 'Firm users', options: orgUsers.map(item => ({ value: String(item._id), label: `${item.name || item.email} · ${item.role || 'user'}` })) }];
    const parentGroups = [{ title: 'Reporting superiors', options: [{ value: '', label: 'No parent / top of hierarchy' }, ...orgUsers.filter(item => String(item._id) !== hierarchyUserId).map(item => ({ value: String(item._id), label: `${item.name || item.email} · ${item.role || 'user'}` }))] }];
    return (
      <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        {perm.can('mr:manageHierarchy') && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Configure reporting hierarchy</Text>
          {activityErrors.hierarchy ? <WorkspaceError message={activityErrors.hierarchy} onRetry={loadHierarchy} /> : null}
          <Text style={styles.sectionSubtitle}>Create any organisation-specific ladder: Territory / Area Manager → Regional Manager → Zonal Manager → National Manager. Higher levelOrder values must sit above lower values.</Text>
          <ResponsiveSelect label="User / hierarchy seat" groups={userGroups} value={hierarchyUserId} onChange={setHierarchyUserId} placeholder="Select a firm user..." searchable />
          <FormField label="Designation / level title" required>
            <TextInput style={styles.fieldInput} value={hierarchyTitle} onChangeText={setHierarchyTitle} placeholder="e.g. Regional Manager" placeholderTextColor={colors.text.muted} />
          </FormField>
          <View style={styles.rowGapSnug}>
            <View style={styles.flexFill4}>
              <FormField label="Level key" required>
                <TextInput style={styles.fieldInput} value={hierarchyLevelKey} onChangeText={setHierarchyLevelKey} placeholder="e.g. regional" placeholderTextColor={colors.text.muted} autoCapitalize="none" />
              </FormField>
            </View>
            <View style={styles.flexFill4}>
              <FormField label="Level order (1–20)" required>
                <TextInput style={styles.fieldInput} value={hierarchyLevelOrder} onChangeText={setHierarchyLevelOrder} keyboardType="number-pad" placeholder="e.g. 3" placeholderTextColor={colors.text.muted} />
              </FormField>
            </View>
          </View>
          <ResponsiveSelect label="Reports to" groups={parentGroups} value={hierarchyParentUserId} onChange={setHierarchyParentUserId} placeholder="Select immediate superior..." searchable />
          <View style={styles.rowGapSnug}>
            <View style={styles.flexFill4}>
              <FormField label="Region">
                <TextInput style={styles.fieldInput} value={hierarchyRegion} onChangeText={setHierarchyRegion} placeholder="Region" placeholderTextColor={colors.text.muted} />
              </FormField>
            </View>
            <View style={styles.flexFill4}>
              <FormField label="Zone">
                <TextInput style={styles.fieldInput} value={hierarchyZone} onChangeText={setHierarchyZone} placeholder="Zone" placeholderTextColor={colors.text.muted} />
              </FormField>
            </View>
          </View>
          <FormField label="Managed territories (comma separated)">
            <TextInput style={styles.fieldInput} value={hierarchyTerritories} onChangeText={setHierarchyTerritories} placeholder="Varanasi north, Jaunpur, Ghazipur" placeholderTextColor={colors.text.muted} />
          </FormField>
          <View style={styles.hierarchyRow}>
            <WorkspaceButton label="Save hierarchy seat" icon="save-outline" onPress={handleSaveHierarchy} loading={hierarchySaving} />
            <WorkspaceButton label="Clear form" icon="refresh-outline" variant="secondary" onPress={resetHierarchyForm} />
          </View>
        </View>
        )}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Configured reporting seats</Text>
          {hierarchyNodes.length === 0 ? <EmptyState title="No hierarchy seats configured yet" message="Create the first reporting seat above. MRs cannot submit doctor nominations until an immediate superior is configured." /> : hierarchyNodes.map(node => (
            <View key={node._id} style={styles.tableRowHead}>
              <View style={styles.flexFill4}>
                <Text style={styles.mrDirectoryName}>{node.title} · Level {node.levelOrder}</Text>
                <Text style={styles.sectionSubtitle}>{userRefLabel(node.userId, 'User')} → {userRefLabel(node.parentUserId, 'Top level')} · {node.region || 'No region'} / {node.zone || 'No zone'}</Text>
                <Text style={styles.sectionSubtitle}>{(node.territories || []).join(', ') || 'No territory scope configured'}</Text>
              </View>
              <TouchableOpacity style={styles.circleActionBtn} onPress={() => editHierarchyNode(node)} accessibilityRole="button" accessibilityLabel={`Edit ${node.title}`}>
                <Ionicons name="pencil-outline" size={15} color={colors.primary} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </ScrollView>
    );
}
