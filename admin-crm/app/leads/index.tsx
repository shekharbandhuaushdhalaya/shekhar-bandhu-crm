import { EmptyState, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { AppText as Text } from '../../components/AppText';
import { useState } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions } from 'react-native';
import { Spacing, Radius, STAGES, LightColors, Typography, Semibold } from '../../constants/theme';
import { api, Contact } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { usePermission } from '../../utils/permissions';
import { AddContactModal, ContactDetailModal } from '../contacts';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { ListToolbar } from '../../components/ListToolbar';
import { LeadPipelineColumn } from '../../components/LeadPipelineColumn';
import { Money } from '../../components/Money';
import { messageOf } from '../../utils/errorMessage';
import { useContactPipeline } from '../../features/leads/useContactPipeline';

export default function LeadsScreen() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [movingLeadId, setMovingLeadId] = useState<string | null>(null);
  const [moveError, setMoveError] = useState('');
  const [addVisible, setAddVisible] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const { width: winWidth } = useWindowDimensions();

  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const { contacts, summary, loading, loadingMore, hasMore, error, refreshing, reload, refresh, loadMoreOnScroll } =
    useContactPipeline(debouncedSearch, 'Failed to load leads. Please retry.');

  // If winWidth is large (desktop), fit all columns side by side. Otherwise horizontal scroll.
  const columnWidth = winWidth > 1100 ? (winWidth - 32 - (Spacing.lg * 5)) / 6 : 280;

  const handleMove = async (id: string, newStage: string) => {
    if (movingLeadId) return;
    setMovingLeadId(id);
    setMoveError('');
    try { await api.updateContactStage(id, newStage); await reload(); }
    catch (err) { setMoveError(messageOf(err, 'Could not update the lead stage. Please retry.')); }
    finally { setMovingLeadId(null); }
  };

  const shownError = moveError || error;

  // Filter contacts by search query
  const filteredContacts = contacts.filter(c => {
    if (!debouncedSearch) return true;
    const q = debouncedSearch.toLowerCase();
    return c.name.toLowerCase().includes(q) || (c.company && c.company.toLowerCase().includes(q)) || (c.email && c.email.toLowerCase().includes(q));
  });

  // Pipeline summary bar
  const totalPipeline = summary.totalPipeline ?? filteredContacts.filter(c => c.stage !== 'won' && c.stage !== 'lost').reduce((s, c) => s + c.dealValue, 0);
  const wonTotal = summary.wonTotal ?? filteredContacts.filter(c => c.stage === 'won').reduce((s, c) => s + c.dealValue, 0);

  return (
    <View style={styles.screen}>

      {shownError && contacts.length > 0 ? <View style={styles.paddingHorizontalLgPaddingVerticalSmGapXs}><Text accessibilityRole="alert" style={styles.colorDanger}>{shownError}</Text><WorkspaceButton label="Retry" onPress={reload} variant="ghost" style={styles.alignSelfFlexstartPaddingHorizontal0} /></View> : null}
      {/* Summary Bar */}
      <View style={styles.summaryBar}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Active Pipeline</Text>
          <Money value={totalPipeline} abbreviate style={styles.summaryValue} />
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Won Revenue</Text>
          <Money value={wonTotal} abbreviate style={[styles.summaryValue, { color: colors.success }]} />
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Total Leads</Text>
          <Text style={styles.summaryValue}>{summary.totalLeads || filteredContacts.length}</Text>
        </View>
      </View>

      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        itemCount={filteredContacts ? filteredContacts.length : 0}
        totalCount={summary.totalLeads || contacts.length}
        searchPlaceholder="Search leads..."
        primaryAction={perm.can('contact:create') ? {
          label: 'Add Lead',
          icon: 'add',
          onPress: () => setAddVisible(true)
        } : undefined}
        containerStyle={{ paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.lg }}
      />

      {/* Horizontal scrollable columns */}
      {loading && contacts.length === 0 ? (
        <WorkspaceLoading title="Loading leads…" message="Fetching the current sales pipeline." />
      ) : shownError && contacts.length === 0 ? (
        <WorkspaceError message={shownError} onRetry={reload} />
      ) : contacts.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={debouncedSearch ? 'No leads match your search' : 'No leads yet'}
          message={debouncedSearch ? 'Try a different name, company or email.' : 'Add a lead to start building your sales pipeline.'}
          actionLabel={!debouncedSearch && perm.can('contact:create') ? 'Add first lead' : undefined}
          onAction={!debouncedSearch && perm.can('contact:create') ? () => setAddVisible(true) : undefined}
        />
      ) : (
        <ScrollView horizontal pagingEnabled={false} showsHorizontalScrollIndicator={winWidth <= 1100} style={styles.flexFill} contentContainerStyle={{ paddingHorizontal: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
          {STAGES.map(stage => (
            <LeadPipelineColumn key={stage} stage={stage} contacts={filteredContacts.filter(c => c.stage === stage)} onMoveContact={handleMove} onClickContact={(c) => { setSelectedContact(c); setDetailVisible(true); }} width={columnWidth} totalCount={summary.byStage?.[stage]?.count} totalValue={summary.byStage?.[stage]?.dealValue} hasMore={hasMore} loadingMore={loadingMore} onLoadMore={loadMoreOnScroll} />
          ))}
        </ScrollView>
      )}

      <AddContactModal visible={addVisible} onClose={() => setAddVisible(false)} onSaved={reload} />
      <ContactDetailModal contact={selectedContact} visible={detailVisible} onClose={() => { setDetailVisible(false); void reload(); }} onDeleted={reload} />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, marginBottom: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.xxl },
    summaryLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  summaryValue: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  summaryDivider: { width: 1, height: 30, backgroundColor: colors.border },
  column: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, borderTopWidth: 3, paddingBottom: Spacing.lg, marginTop: Spacing.sm },
  columnHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.xxl, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
                                    
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.xxl, marginBottom: Spacing.lg },
  searchBar: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.md, marginRight: Spacing.lg },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 40, color: colors.text.primary, marginLeft: Spacing.sm },
  addBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, paddingHorizontal: Spacing.lg, height: 40, borderRadius: Radius.md },
  addBtnText: { ...Typography.body, color: colors.onPrimary, ...Semibold, marginLeft: Spacing.sm },
  paddingHorizontalLgPaddingVerticalSmGapXs: { paddingHorizontal: Spacing.xxl, paddingVertical: Spacing.sm, gap: Spacing.xs },
    alignSelfFlexstartPaddingHorizontal0: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
