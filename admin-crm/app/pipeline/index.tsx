import { WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { AppText as Text } from '../../components/AppText';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions } from 'react-native';
import { Spacing, Radius, STAGES, LightColors, Typography, Semibold } from '../../constants/theme';
import { api } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LeadPipelineColumn } from '../../components/LeadPipelineColumn';
import { InlineAlert } from '../../components/InlineAlert';
import { Money } from '../../components/Money';
import { useContactPipeline } from '../../features/leads/useContactPipeline';
import { Screen } from '../../components/Screen';

export default function PipelineScreen() {
  const { width: winWidth } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { contacts, summary, loading, loadingMore, hasMore, error, refreshing, reload, refresh, loadMoreOnScroll } =
    useContactPipeline('', 'Unable to load pipeline deals.');

  // If winWidth is large (desktop), fit all columns side by side. Otherwise horizontal scroll.
  const columnWidth = winWidth > 1100 ? (winWidth - 32 - (Spacing.lg * 5)) / 6 : 280;

  const handleMove = async (id: string, newStage: string) => {
    await api.updateContactStage(id, newStage);
    await reload();
  };

  // Pipeline summary bar
  const totalPipeline = summary.totalPipeline ?? contacts.filter(c => c.stage !== 'won' && c.stage !== 'lost').reduce((s, c) => s + c.dealValue, 0);
  const wonTotal = summary.wonTotal ?? contacts.filter(c => c.stage === 'won').reduce((s, c) => s + c.dealValue, 0);

  return (
    <Screen>

      {/* Summary Bar */}
      <View style={styles.summaryBar}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Active pipeline</Text>
          <Money value={totalPipeline} abbreviate style={styles.summaryValue} />
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Won revenue</Text>
          <Money value={wonTotal} abbreviate style={[styles.summaryValue, { color: colors.success }]} />
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Total deals</Text>
          <Text style={styles.summaryValue}>{summary.totalLeads || contacts.length}</Text>
        </View>
      </View>

      {error ? <InlineAlert message={error} style={styles.marginHorizontalLg} /> : null}
      {/* Horizontal scrollable columns */}
      {loading && contacts.length === 0 ? <WorkspaceLoading /> : null}
      <ScrollView horizontal pagingEnabled={false} showsHorizontalScrollIndicator={winWidth <= 1100} style={styles.flexFill} contentContainerStyle={{ paddingHorizontal: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
        {STAGES.map(stage => (
          <LeadPipelineColumn key={stage} stage={stage} contacts={contacts.filter(c => c.stage === stage)} onMoveContact={handleMove} width={columnWidth} totalCount={summary.byStage?.[stage]?.count} totalValue={summary.byStage?.[stage]?.dealValue} hasMore={hasMore} loadingMore={loadingMore} onLoadMore={loadMoreOnScroll} />
        ))}
      </ScrollView>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.xxl, marginTop: Spacing.lg, marginBottom: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg },
    summaryLabel: { ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs },
  summaryValue: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  summaryDivider: { width: 1, height: 30, backgroundColor: colors.border },
  column: { backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, borderTopWidth: 3, paddingBottom: Spacing.lg, marginTop: Spacing.sm },
  columnHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.xxl, paddingBottom: Spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
                                    marginHorizontalLg: { marginHorizontal: Spacing.xxl },
});
