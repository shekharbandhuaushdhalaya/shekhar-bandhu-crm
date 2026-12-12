import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { PageHeader } from '../../components/PageHeader';
import { usePermission } from '../../utils/permissions';
import type { Permission } from '../../utils/permissionKeys';
import { api } from '../../utils/api';
import { AppModal } from '../../components/AppModal';
import { AppTextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { reasonProblem } from '../../utils/approvalDecision';
import type { ApprovalAction, ApprovalQueue, ApprovalQueueItem } from '../../utils/approvalDecision';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, withAlpha } from '../../constants/theme';

type Queue = {
  title: string;
  description: string;
  route: string;
  permission: Permission;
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
  const [queue, setQueue] = useState<ApprovalQueue | null>(null);
  const [queueError, setQueueError] = useState('');
  const [pending, setPending] = useState<{ item: ApprovalQueueItem; action: ApprovalAction } | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [decisionError, setDecisionError] = useState('');
  const [notice, setNotice] = useState('');

  const loadQueue = useCallback(async () => {
    try {
      setQueue(await api.getWorkspaceApprovals({ limit: 10 }));
      setQueueError('');
    } catch (error: any) {
      setQueueError(error?.message || 'Pending records could not be loaded.');
    }
  }, []);
  useEffect(() => { loadQueue(); }, [loadQueue]);

  const startDecision = (item: ApprovalQueueItem, action: ApprovalAction) => {
    setPending({ item, action });
    setReason('');
    setDecisionError('');
  };
  const submitDecision = async () => {
    if (!pending || submitting) return;
    const problem = reasonProblem(pending.action, reason);
    if (problem) { setDecisionError(problem); return; }
    setSubmitting(true);
    setDecisionError('');
    try {
      await api.decideApproval(pending.item, pending.action, reason);
      setNotice(`${pending.item.reference || pending.item.title}: ${pending.action.label.toLowerCase()} recorded.`);
      setPending(null);
    } catch (error: any) {
      // A conflict means another reviewer or the maker changed the record; the list is re-read below.
      setDecisionError(error?.message || 'The decision could not be recorded.');
    } finally {
      setSubmitting(false);
      loadQueue();
    }
  };
  const visibleQueues = QUEUES.filter(queue => can(queue.permission));
  const groups = Array.from(new Set(visibleQueues.map(queue => queue.group)));

  return (
    <View style={styles.screen}>
      <PageHeader title="Approval Centre" showTitle subtitle="One starting point for controlled reviews across business workspaces." />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.notice}>
          <Ionicons name="information-circle-outline" size={19} color={colors.primary} />
          <Text style={styles.noticeText}>Pending records can be approved or rejected here or opened in their source workspace. Every decision is sent to the owning module, which enforces its own authority checks, maker-checker rules and audit trail; this page never posts transactions itself.</Text>
        </View>
        {queue && queue.items.length > 0 ? (
          <View style={styles.group}>
            <Text style={styles.groupTitle}>Pending records</Text>
            {queue.items.map(item => (
              <View key={`${item.sourceType}-${item.id}`} style={styles.recordCard}>
                <View style={styles.queueCopy}>
                  <Text style={styles.queueTitle}>{item.reference ? `${item.reference} · ` : ''}{item.title}</Text>
                  <Text style={styles.queueDescription}>
                    {[item.sourceLabel, item.subtitle, item.requestedBy ? `Requested by ${item.requestedBy}` : '', item.amount != null ? `Amount ${item.amount}` : ''].filter(Boolean).join(' · ')}
                  </Text>
                  {!item.canDecide ? <Text style={styles.blocked}>You requested this record, so another approver must decide it.</Text> : null}
                </View>
                <View style={styles.recordActions}>
                  <TouchableOpacity style={styles.linkButton} onPress={() => router.push(item.route as any)} accessibilityRole="button" accessibilityLabel={`Open ${item.title}`}>
                    <Text style={styles.linkText}>Open</Text>
                  </TouchableOpacity>
                  {item.actions.map(action => (
                    <TouchableOpacity key={action.key} style={[styles.actionButton, action.key === 'reject' && styles.rejectButton]} onPress={() => startDecision(item, action)} accessibilityRole="button" accessibilityLabel={`${action.label} ${item.title}`}>
                      <Text style={[styles.actionText, action.key === 'reject' && styles.rejectText]}>{action.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
            {queue.sources.some(source => source.truncated) ? <Text style={styles.footer}>Showing the most recent records. Open a source workspace to see the full queue.</Text> : null}
            {queue.partial ? <Text style={styles.footer}>Some sources could not be loaded. Counts and records shown may be incomplete.</Text> : null}
          </View>
        ) : null}
        {queueError ? <Text style={styles.footer}>{queueError}</Text> : null}
        {notice ? <Text style={styles.footer}>{notice}</Text> : null}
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
      <AppModal
        visible={!!pending}
        onClose={() => { if (!submitting) setPending(null); }}
        title={pending ? `${pending.action.label}: ${pending.item.reference || pending.item.title}` : ''}
        size="sm"
        dismissOnBackdrop={!submitting}
        loading={submitting}
        footer={[
          { label: 'Cancel', onPress: () => setPending(null), variant: 'secondary', disabled: submitting },
          { label: pending?.action.label || 'Confirm', onPress: submitDecision, primary: true, variant: pending?.action.key === 'reject' ? 'danger' : 'primary', loading: submitting, disabled: submitting },
        ]}
      >
        {pending?.action.reasonField ? (
          <FormField label={pending.action.key === 'reject' ? 'Reason for rejection' : 'Review notes'} required error={decisionError || undefined}>
            <AppTextInput value={reason} onChangeText={setReason} multiline numberOfLines={3} placeholder="Explain the decision" editable={!submitting} accessibilityLabel="Decision reason" />
          </FormField>
        ) : (
          <Text style={styles.queueDescription}>This is recorded in the audit trail under your name. {decisionError}</Text>
        )}
      </AppModal>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, padding: Spacing.lg, borderRadius: Radius.md, backgroundColor: withAlpha(colors.primary, 0.063), borderWidth: 1, borderColor: withAlpha(colors.primary, 0.188) },
  noticeText: { ...Typography.bodySm, color: colors.text.secondary, flex: 1, lineHeight: 20 },
  group: { gap: Spacing.sm },
  groupTitle: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600', letterSpacing: 0.7 },
  queueCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.lg, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card, minHeight: 76 },
  queueIcon: { width: 40, height: 40, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.primary, 0.071) },
  queueCopy: { flex: 1, gap: 3 },
  countBadge: { minWidth: 30, height: 30, borderRadius: Radius.lg, paddingHorizontal: Spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.primary, 0.071) },
  countText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  queueTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  queueDescription: { ...Typography.caption, color: colors.text.secondary, lineHeight: 18 },
  recordCard: { gap: Spacing.md, padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  recordActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  actionButton: { minHeight: 36, paddingHorizontal: Spacing.lg, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  actionText: { ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' },
  rejectButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  rejectText: { color: colors.text.primary },
  linkButton: { minHeight: 36, paddingHorizontal: Spacing.md, alignItems: 'center', justifyContent: 'center' },
  linkText: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  blocked: { ...Typography.caption, color: colors.text.muted, lineHeight: 18 },
  empty: { alignItems: 'center', gap: Spacing.sm, padding: Spacing.xxl, borderRadius: Radius.md, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border },
  emptyTitle: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' },
  emptyText: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' },
  footer: { ...Typography.caption, color: colors.text.muted, lineHeight: 18 },
});
