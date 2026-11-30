import { EmptyState, StatusPill } from './../components/WorkspacePrimitives';
import { PageHeader } from './../components/PageHeader';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, STAGES, Stage, getStageColors, LightColors, Typography } from '../constants/theme';
import { api, Contact } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';

function PipelineColumn({ stage, contacts, onMoveContact, width }: { stage: Stage; contacts: Contact[]; onMoveContact: (id: string, newStage: string) => void; width: number }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const stageColors = getStageColors(colors);
  
  const stageColor = stageColors[stage];
  const totalValue = contacts.reduce((s, c) => s + c.dealValue, 0);
  const stageIdx = STAGES.indexOf(stage);

  return (
    <View style={[styles.column, { borderTopColor: stageColor, width }]}>
      <View style={styles.columnHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.columnTitle}>{stage.charAt(0).toUpperCase() + stage.slice(1)}</Text>
          <Text style={styles.columnSub}>{contacts.length} deals · ₹{(totalValue / 1000).toFixed(0)}k</Text>
        </View>
        <View style={[styles.columnCount, { backgroundColor: stageColor + '25' }]}>
          <Text style={[styles.columnCountText, { color: stageColor }]}>{contacts.length}</Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        {contacts.map(c => (
          <View key={c._id} style={styles.dealCard}>
            <View style={styles.dealTop}>
              <View style={[styles.dealAvatar, { borderColor: stageColor }]}>
                <Text style={styles.dealAvatarText}>{c.name.charAt(0)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.dealName} numberOfLines={1}>{c.name}</Text>
                <Text style={styles.dealCompany} numberOfLines={1}>{c.company}</Text>
              </View>
            </View>
            <View style={styles.dealMid}>
              <Ionicons name="cash-outline" size={12} color={colors.success} />
              <Text style={styles.dealValue}>₹{c.dealValue.toLocaleString()}</Text>
            </View>
            {/* Stage move buttons */}
            <View style={styles.moveRow}>
              {stageIdx > 0 && (
                <TouchableOpacity style={styles.moveBtn} onPress={() => onMoveContact(c._id, STAGES[stageIdx - 1])}>
                  <Ionicons name="arrow-back" size={14} color={colors.text.muted} />
                  <Text style={styles.moveBtnText}>{STAGES[stageIdx - 1].slice(0, 4).toUpperCase()}</Text>
                </TouchableOpacity>
              )}
              {stageIdx < STAGES.length - 1 && (
                <TouchableOpacity style={[styles.moveBtn, { marginLeft: 'auto' }]} onPress={() => onMoveContact(c._id, STAGES[stageIdx + 1])}>
                  <Text style={[styles.moveBtnText, { color: stageColors[STAGES[stageIdx + 1]] }]}>{STAGES[stageIdx + 1].slice(0, 4).toUpperCase()}</Text>
                  <Ionicons name="arrow-forward" size={14} color={stageColors[STAGES[stageIdx + 1]]} />
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}
        {contacts.length === 0 && (
          <EmptyState title={<>No deals</>}  />
        )}
      </ScrollView>
    </View>
  );
}

export default function PipelineScreen() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRequestRef = useRef(0);
  const { width: winWidth } = useWindowDimensions();
  
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  // If winWidth is large (desktop), fit all columns side by side. Otherwise horizontal scroll.
  const columnWidth = winWidth > 1100 ? (winWidth - 32 - (Spacing.md * 5)) / 6 : 280;

  const load = useCallback(async () => {
    const c = await api.getContacts();
    setContacts(c);
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    const refreshId = ++refreshRequestRef.current;
    setRefreshing(true);
    api.clearCache();
    try {
      await load();
    } finally {
      if (refreshId === refreshRequestRef.current) setRefreshing(false);
    }
  }, [load]);

  const handleMove = async (id: string, newStage: string) => {
    await api.updateContactStage(id, newStage);
    await load();
  };

  // Pipeline summary bar
  const totalPipeline = contacts.filter(c => c.stage !== 'won' && c.stage !== 'lost').reduce((s, c) => s + c.dealValue, 0);
  const wonTotal = contacts.filter(c => c.stage === 'won').reduce((s, c) => s + c.dealValue, 0);

  return (
    <View style={styles.screen}>
      <PageHeader 
        title="Sales Pipeline" 
        subtitle="Visual board for tracking deals across stages."
      />
      {/* Summary Bar */}
      <View style={styles.summaryBar}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Active Pipeline</Text>
          <Text style={styles.summaryValue}>₹{(totalPipeline / 1000).toFixed(0)}k</Text>
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Won Revenue</Text>
          <Text style={[styles.summaryValue, { color: colors.success }]}>₹{(wonTotal / 1000).toFixed(0)}k</Text>
        </View>
        <View style={[styles.summaryDivider]} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Total Deals</Text>
          <Text style={styles.summaryValue}>{contacts.length}</Text>
        </View>
      </View>

      {/* Horizontal scrollable columns */}
      <ScrollView horizontal pagingEnabled={false} showsHorizontalScrollIndicator={winWidth <= 1100} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        {STAGES.map(stage => (
          <PipelineColumn key={stage} stage={stage} contacts={contacts.filter(c => c.stage === stage)} onMoveContact={handleMove} width={columnWidth} />
        ))}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  summaryBar: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: colors.bg.card, marginHorizontal: Spacing.lg, marginTop: Spacing.lg, marginBottom: Spacing.md, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg },
  summaryItem: { alignItems: 'center' },
  summaryLabel: { ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted, marginBottom: 4 },
  summaryValue: { ...Typography.h1, fontWeight: '800', color: colors.text.primary },
  summaryDivider: { width: 1, height: 30, backgroundColor: colors.border },
  column: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, borderTopWidth: 3, paddingBottom: Spacing.md, marginTop: Spacing.sm },
  columnHeader: { flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  columnTitle: { ...Typography.h3, fontWeight: '800', color: colors.text.primary },
  columnSub: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
  columnCount: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  columnCountText: { ...Typography.bodySm, fontWeight: '800' },
  dealCard: { backgroundColor: colors.bg.primary, borderRadius: Radius.md, marginHorizontal: Spacing.md, marginTop: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderColor: colors.border },
  dealTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  dealAvatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.04)' },
  dealAvatarText: { ...Typography.body, fontWeight: '800', color: colors.text.primary },
  dealName: { ...Typography.bodySm, fontWeight: '700', color: colors.text.primary },
  dealCompany: { ...Typography.caption, color: colors.text.secondary },
  dealMid: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  dealValue: { ...Typography.bodySm, color: colors.success, fontWeight: '700' },
  moveRow: { flexDirection: 'row', justifyContent: 'space-between' },
  moveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(255,255,255,0.03)' },
  moveBtnText: { ...Typography.eyebrow, fontWeight: '800', color: colors.text.muted },
  emptyColumn: { alignItems: 'center', paddingTop: 30 },
  emptyColText: { ...Typography.bodySm, color: colors.text.muted, marginTop: 6 },
});
