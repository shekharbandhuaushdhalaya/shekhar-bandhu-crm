import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { EmptyState, MetricTile, Panel, WorkspaceError, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { api } from '../../utils/api';
import type { Payment } from '../../utils/api/types';
import { formatDate, formatMoneyAuto } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { Money } from '../../components/Money';

const TOUCH_TARGET = 48;

type AgeingSummary = { notDue?: number; b0_30?: number; b31_60?: number; b61_90?: number; b90_plus?: number; totalOutstanding?: number };
type AgeingCustomer = { customerName?: string; totalOutstanding?: number; oldestDays?: number; b90_plus?: number };

type Cockpit = {
  ageing: AgeingSummary;
  overdue: AgeingCustomer[];
  receipts: Payment[];
  gstFiled: boolean;
};

const monthPeriod = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export default function AccountsHome() {
  const { can } = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const [data, setData] = useState<Cockpit | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError('');
    const [ageing, payments, filing] = await Promise.allSettled([
      api.getReceivableAgeing(1, 5),
      api.getPayments(undefined, undefined, undefined, 'receive', undefined, 1, 5),
      api.getGstFilingStatus(monthPeriod(), 'gstr3b'),
    ]);

    const ageingValue = ageing.status === 'fulfilled' ? ageing.value : null;
    const paymentValue = payments.status === 'fulfilled' ? payments.value : null;
    const filingValue = filing.status === 'fulfilled' ? filing.value : null;

    if (!ageingValue && !paymentValue) {
      setError(ageing.status === 'rejected' ? String((ageing.reason as Error)?.message || 'Could not load receivables.') : 'Could not load the finance cockpit.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const overdue = [...((ageingValue?.customers || []) as AgeingCustomer[])]
      .filter(customer => Number(customer.totalOutstanding || 0) > 0)
      .sort((a, b) => Number(b.b90_plus || 0) - Number(a.b90_plus || 0))
      .slice(0, 5);

    setData({
      ageing: ageingValue?.summary || {},
      overdue,
      receipts: Array.isArray(paymentValue) ? paymentValue : (paymentValue?.items || []),
      gstFiled: Boolean(filingValue?.evidenceRecorded ?? filingValue?.filed),
    });
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (loading) return <WorkspaceLoading title="Loading finance cockpit…" message="Fetching receivables, receipts and filing status." />;
  if (error) return <WorkspaceError message={error} onRetry={() => load()} />;
  if (!data) return null;

  const summary = data.ageing;
  const overdueTotal = Number(summary.b31_60 || 0) + Number(summary.b61_90 || 0) + Number(summary.b90_plus || 0);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
    >
      <View style={styles.metrics}>
        <MetricTile label="Outstanding" value={formatMoneyAuto(Number(summary.totalOutstanding || 0))} icon="wallet-outline" tone="primary" />
        <MetricTile label="0–30 days" value={formatMoneyAuto(Number(summary.b0_30 || 0))} icon="time-outline" tone="success" />
        <MetricTile label="Overdue 31+" value={formatMoneyAuto(overdueTotal)} icon="alert-circle-outline" tone={overdueTotal ? 'warning' : 'success'} />
        <MetricTile label="90+ days" value={formatMoneyAuto(Number(summary.b90_plus || 0))} icon="warning-outline" tone={Number(summary.b90_plus || 0) ? 'danger' : 'success'} />
      </View>

      <Panel
        title="Oldest balances"
        subtitle="Where to chase first, heaviest 90+ balance on top."
        action={can('payment:view') ? (
          <TouchableOpacity onPress={() => router.push('/ageing')} accessibilityRole="button" accessibilityLabel="Open receivable ageing">
            <Text style={styles.link}>Full ageing</Text>
          </TouchableOpacity>
        ) : undefined}
      >
        {data.overdue.length ? data.overdue.map(customer => (
          <TouchableOpacity
            key={customer.customerName}
            style={styles.row}
            onPress={() => router.push('/ageing')}
            accessibilityRole="button"
            accessibilityLabel={`Open ageing for ${customer.customerName}`}
          >
            <View style={styles.rowIcon}><Ionicons name="business-outline" size={16} color={colors.text.muted} /></View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle} numberOfLines={1}>{customer.customerName || 'Customer'}</Text>
              <Text style={styles.rowMeta}>
                {customer.oldestDays ? `Oldest ${customer.oldestDays} days` : 'Balance outstanding'}
                {Number(customer.b90_plus || 0) > 0 ? ` · ${formatMoneyAuto(Number(customer.b90_plus))} over 90` : ''}
              </Text>
            </View>
            <Money value={Number(customer.totalOutstanding || 0)} compact style={styles.rowValue} />
          </TouchableOpacity>
        )) : (
          <EmptyState icon="checkmark-done-outline" title="Nothing overdue" message="Every customer balance is inside its credit window." />
        )}
      </Panel>

      <Panel
        title="Recent receipts"
        subtitle="Money received, newest first."
        action={can('payment:view') ? (
          <TouchableOpacity onPress={() => router.push('/payments')} accessibilityRole="button" accessibilityLabel="Open payments">
            <Text style={styles.link}>All payments</Text>
          </TouchableOpacity>
        ) : undefined}
      >
        {data.receipts.length ? data.receipts.map(receipt => (
          <View key={receipt._id} style={styles.row}>
            <View style={styles.rowIcon}><Ionicons name="cash-outline" size={16} color={colors.text.muted} /></View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle} numberOfLines={1}>{receipt.partyName || 'Customer'}</Text>
              <Text style={styles.rowMeta}>{receipt.paymentMethod} · {formatDate(receipt.date)}</Text>
            </View>
            <Money value={Number(receipt.amount || 0)} compact style={styles.rowValue} />
          </View>
        )) : (
          <EmptyState icon="cash-outline" title="No receipts recorded" message="Payments appear here as soon as they are recorded." />
        )}
      </Panel>

      <Panel title="Next actions" subtitle="The work that closes the period.">
        <TouchableOpacity
          style={styles.action}
          onPress={() => router.push('/gst-returns')}
          accessibilityRole="button"
          accessibilityLabel="Open GST returns"
        >
          <View style={[styles.actionDot, { backgroundColor: data.gstFiled ? colors.success : colors.warning }]} />
          <View style={styles.rowBody}>
            <Text style={styles.rowTitle}>GST return for {monthPeriod()}</Text>
            <Text style={styles.rowMeta}>{data.gstFiled ? 'Evidence recorded — verify the ARN on the portal.' : 'Not filed yet — file before the 20th.'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.action}
          onPress={() => router.push('/approval-centre')}
          accessibilityRole="button"
          accessibilityLabel="Open approval centre"
        >
          <View style={[styles.actionDot, { backgroundColor: colors.primary }]} />
          <View style={styles.rowBody}>
            <Text style={styles.rowTitle}>Approvals waiting</Text>
            <Text style={styles.rowMeta}>Payments and documents that block the books.</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.text.muted} />
        </TouchableOpacity>
      </Panel>
    </ScrollView>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.xxl, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, minHeight: TOUCH_TARGET },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    backgroundColor: colors.bg.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 1 },
  rowTitle: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  rowMeta: { ...Typography.caption, color: colors.text.secondary },
  rowValue: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, fontVariant: ['tabular-nums'] },
  link: { ...Typography.caption, fontWeight: '600', color: colors.primary },
  action: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.lg, minHeight: TOUCH_TARGET },
  actionDot: { width: 8, height: 8, borderRadius: Radius.xs },
});
