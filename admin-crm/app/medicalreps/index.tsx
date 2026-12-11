import { useStyles } from '../../utils/themeContext';
import { Spacing } from '../../constants/theme';
import { View } from 'react-native';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { WorkspaceTabs, WorkspaceTransition } from '../../components/WorkspacePrimitives';
import { createStyles } from '../../features/medicalreps/medicalRepStyles';
import { useMrWorkspace } from '../../features/medicalreps/useMrWorkspace';
import { MrTabViews } from '../../features/medicalreps/MrTabViews';

export default function MedicalRepsScreen() {
  const styles = useStyles(createStyles);
  const ws = useMrWorkspace();
  const { TABS, activeTab, setActiveTab, isOrgAdmin, selectedMrId, handleOpenNewMrModal, setVisitModal, setExpenseModal, perm } = ws;

  return (
    <View style={styles.screen}>
      {(activeTab === 'mrs' && perm.can('mr:create')) || (activeTab === 'visits' && selectedMrId && perm.can('mr:visits')) || (activeTab === 'expenses' && selectedMrId && perm.can('mr:expenses')) ? (
        <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm, flexWrap: 'wrap' }}>
          {activeTab === 'mrs' && perm.can('mr:create') ? <WorkspaceButton label="New MR" icon="add" onPress={handleOpenNewMrModal} /> : null}
          {activeTab === 'visits' && selectedMrId && perm.can('mr:visits') ? <WorkspaceButton label="Record visit" icon="add" onPress={() => setVisitModal(true)} /> : null}
          {activeTab === 'expenses' && selectedMrId && perm.can('mr:expenses') ? <WorkspaceButton label="Claim expense" icon="add" onPress={() => setExpenseModal(true)} /> : null}
        </View>
      ) : null}
      <WorkspaceTabs
        tabs={TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon }))}
        value={activeTab}
        onChange={setActiveTab}
      />

      <WorkspaceTransition value={activeTab} style={styles.mainScreenContainer}>
        <MrTabViews ws={ws} />
      </WorkspaceTransition>
    </View>
  );
}
