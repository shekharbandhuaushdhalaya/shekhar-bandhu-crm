import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../components/PressableOpacity';
import { PageHeader } from '../components/PageHeader';
import { usePermission } from '../utils/permissions';
import { api } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../constants/theme';

type Queue = {
  title: string;
  description: string;
  route: string;
  permission: string;
  icon: keyof typeof Ionicons.glyphMap;
  group: string;
  countKey?: string;
};

const QUEUES: Queue[] = [
  { title: 'Doctor onboarding', description: 'Review doctor nominations, superior approvals, corrections and duplicate checks.', route: '/doctors', permission: 'mr:approveDoctors', countKey: 'doctorOnboarding', icon: 'medkit-outline', group: 'CRM & Field Operations' },
  { title: 'MR expenses and field governance', description: 'Review field expenses, manager decisions, hierarchy and assignment exceptions.', route: '/medicalreps?tab=expenses', permission: 'mr:approveExpenses', countKey: 'mrExpenses', icon: 'people-outline', group: 'CRM & Field Operations' },
  { title: 'Purchase requisitions', description: 'Review procurement requests and their approval or fulfilment status.', route: '/purchase-requisitions', permission: 'vendor:edit', countKey: 'purchaseRequisitions', icon: 'clipboard-outline', group: 'Procurement' },
  { title: 'Goods receipt and incoming QC', description: 'Review received quantities, rejected stock and material quality decisions.', route: '/grn', permission: 'manufacturing:qcApprove', countKey: 'goodsReceipts', icon: 'receipt-outline', group: 'Procurement' },
  { title: 'Supplier return approvals', description: 'Review returned batches, source GRNs, supplier handover and resolution evidence.', route: '/grn', permission: 'vendor:approve', countKey: 'supplierReturns', icon: 'return-down-back-outline', group: 'Procurement' },
  { title: 'Incoming material quality', description: 'Inspect raw-material and packaging-material quality records.', route: '/incoming-qc', permission: 'quality:approve', icon: 'flask-outline', group: 'Quality & Manufacturing' },
  { title: 'Manufacturing and BMR sign-offs', description: 'Open production plans, batch records, QC checkpoints and release controls.', route: '/manufacturing', permission: 'manufacturing:approveBmr', icon: 'hammer-outline', group: 'Quality & Manufacturing' },
  { title: 'Sales returns and disposition', description: 'Review return drafts, physical receipt, quality disposition and posting status.', route: '/sales-returns', permission: 'quality:approve', countKey: 'salesReturns', icon: 'return-up-back-outline', group: 'Sales & Finance' },
  { title: 'Bank statement verification', description: 'Verify each statement line against an existing posted ledger payment or record a reasoned exception.', route: '/payments', permission: 'payment:create', countKey: 'bankVerification', icon: 'wallet-outline', group: 'Sales & Finance' },
  { title: 'Quality, CAPA and compliance', description: 'Review controlled quality records, deviations, CAPA and compliance evidence.', route: '/compliance', permission: 'quality:approve', icon: 'shield-checkmark-outline', group: 'Quality & Manufacturing' },
];

export default function ApprovalCentreScreen() {
  const router = useRouter();
  const { can } = usePermission();
  const { colors } = useTheme();
  const [queueCounts, setQueueCounts] = useState<Record<string, number>>({});
  const [summaryUnavailable, setSummaryUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    api.getWorkspaceApprovalSummary()
      .then(summary => {
        if (!active) return;
        setQueueCounts(summary.counts || {});
        setSummaryUnavailable(false);
      })
      .catch(() => {
        if (active) setSummaryUnavailable(true);
      });
    return () => { active = false; };
  }, []);
  const styles = useStyles(createStyles);
  const visibleQueues = QUEUES.filter(queue => can(queue.permission));
  const groups = Array.from(new Set(visibleQueues.map(queue => queue.group)));

  return (
    <View style={styles.screen}>
      <PageHeader title="Approval Centre" showTitle subtitle="One starting point for controlled reviews across business workspaces." />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.notice}>
          <Ionicons name="information-circle-outline" size={19} color={colors.primary} />
          <Text style={styles.noticeText}>Open the relevant source queue to review and decide. Each module remains responsible for its own authority checks, maker-checker rules and audit trail; this page does not approve or post transactions.</Text>
        </View>
        {visibleQueues.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="lock-closed-outline" size={28} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No review queues available</Text>
            <Text style={styles.emptyText}>Your account does not currently have permission to access an approval workflow.</Text>
          </View>
        ) : groups.map(group => (
          <View key={group} style={styles.group}>
            <Text style={styles.groupTitle}>{group}</Text>
            {visibleQueues.filter(queue => queue.group === group).map(queue => (
              <TouchableOpacity key={queue.title} style={styles.queueCard} onPress={() => router.push(queue.route as any)} accessibilityRole="button" accessibilityLabel={`Open ${queue.title} review queue`}>
                <View style={styles.queueIcon}>
                  <Ionicons name={queue.icon} size={20} color={colors.primary} />
                </View>
                <View style={styles.queueCopy}>
                  <Text style={styles.queueTitle}>{queue.title}</Text>
                  <Text style={styles.queueDescription}>{queue.description}</Text>
                </View>
                {queue.countKey && queueCounts[queue.countKey] !== undefined ? (
                  <View style={styles.countBadge}><Text style={styles.countText}>{queueCounts[queue.countKey]}</Text></View>
                ) : null}
                <Ionicons name="chevron-forward" size={18} color={colors.text.muted} />
              </TouchableOpacity>
            ))}
          </View>
        ))}
        <Text style={styles.footer}>{summaryUnavailable ? 'Live queue counts are temporarily unavailable. Open a source workspace to view its current records.' : 'Counts are live, read-only summaries of pending source records. Each source workspace enforces its own authority checks, maker-checker rules and audit trail.'}</Text>
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.md, gap: Spacing.md },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: Radius.md, backgroundColor: colors.primary + '10', borderWidth: 1, borderColor: colors.primary + '30' },
  noticeText: { ...Typography.bodySm, color: colors.text.secondary, flex: 1, lineHeight: 20 },
  group: { gap: 9 },
  groupTitle: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '800', letterSpacing: 0.7 },
  queueCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, minHeight: 76 },
  queueIcon: { width: 40, height: 40, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '12' },
  queueCopy: { flex: 1, gap: 3 },
  countBadge: { minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary + '12' },
  countText: { ...Typography.bodySm, color: colors.primary, fontWeight: '800' },
  queueTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '800' },
  queueDescription: { ...Typography.caption, color: colors.text.secondary, lineHeight: 18 },
  empty: { alignItems: 'center', gap: 8, padding: 28, borderRadius: Radius.md, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },
  emptyTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '800' },
  emptyText: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' },
  footer: { ...Typography.caption, color: colors.text.muted, lineHeight: 18 },
});
