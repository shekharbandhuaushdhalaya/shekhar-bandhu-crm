import { formatDate, formatMoneyAuto } from '../../utils/format';
import { AppText as Text } from '../../components/AppText';
import { useEffect, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { useLatestRef } from '../../utils/useLatestRef';
import type { FocusProductPerformance, MedicalRepresentative, MrAttribution, MrCoverage, MrMyDay } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { useTheme, useStyles } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography, Layout, Semibold } from '../../constants/theme';
import { EmptyState, MetricTile, Panel, StatusPill, WorkspaceLoading, WorkspaceError } from '../../components/WorkspacePrimitives';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';

const req = <T,>(path: string) => api.requestJson<T>(path);

const money = (v: unknown) => formatMoneyAuto(Number(v || 0));

/** The day view merges four record types into one chronological list. */
type FieldEvent = {
  id: string;
  date?: string;
  title: string;
  reference: string;
  detail: string;
  kind: 'Visit' | 'Commitment' | 'Collection' | 'Order';
  route?: Href;
};

export default function MrMyDay() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [mrs, setMrs] = useState<MedicalRepresentative[]>([]);
  const [id, setId] = useState('');
  const [day, setDay] = useState<MrMyDay | null>(null);
  const [coverage, setCoverage] = useState<MrCoverage | null>(null);
  const [focus, setFocus] = useState<FocusProductPerformance[]>([]);
  const [attr, setAttr] = useState<MrAttribution | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  const loadRepresentatives = async () => {
    const requestId = ++requestSequence.current;
    setLoading(true); setError('');
    try {
      const rows = await req<MedicalRepresentative[]>('/medical-reps?active=true');
      if (requestId !== requestSequence.current) return;
      setMrs(rows);
      if (rows[0]) await load(rows[0]._id, true);
      else setLoading(false);
    } catch (e: unknown) {
      if (requestId === requestSequence.current) {
        setError(messageOf(e, 'Unable to load representatives'));
        setLoading(false);
      }
    }
  };
  // Mount-only: the loader is redefined each render and must not re-fire here.
  const loadRepresentativesRef = useLatestRef(loadRepresentatives);
  useEffect(() => {
    void loadRepresentativesRef.current();
    return () => { requestSequence.current += 1; };
  }, [loadRepresentativesRef]);

  const load = async (mrId: string, keepLoading = false) => {
    const requestId = ++requestSequence.current;
    setId(mrId);
    setError('');
    if (!keepLoading) setLoading(true);
    try {
      const [d, c, f, a] = await Promise.all([
        req<MrMyDay>(`/mr-field/${mrId}/my-day`),
        req<MrCoverage>(`/mr-field/${mrId}/coverage`),
        req<FocusProductPerformance[]>(`/mr-field/${mrId}/focus-products`),
        req<MrAttribution>(`/mr-field/${mrId}/attribution`),
      ]);
      if (requestId !== requestSequence.current) return;
      setDay(d);
      setCoverage(c);
      setFocus(f);
      setAttr(a);
    } catch (e: unknown) {
      if (requestId === requestSequence.current) {
        setError(messageOf(e, 'Unable to load MR workboard'));
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  };

  const selectedMr = mrs.find((m) => m._id === id);
  const summary: Partial<MrMyDay['summary']> = day?.summary ?? {};
  const events: FieldEvent[] = [
    ...(day?.visits || []).map((item) => ({ id: `visit-${item._id}`, date: item.date, title: 'Doctor / account visit', reference: item.doctorName || item.clinicName || 'Visit', detail: item.status || item.outcome || 'Field visit recorded', kind: 'Visit' as const })),
    ...(day?.paymentPromises || []).map((item) => ({ id: `promise-${item._id}`, date: item.promisedDate || item.createdAt, title: 'Collection commitment', reference: item.customerName || 'Customer', detail: `${money(item.amount)} · ${item.status || 'Pending'}`, kind: 'Commitment' as const })),
    ...(day?.postedCollections || []).map((item) => ({ id: `collection-${item._id}`, date: item.date, title: 'Posted collection receipt', reference: item.partyName || 'Customer', detail: `${money(item.amount)} · ${item.paymentMethod || 'Payment'} · ${item.referenceNo || 'No reference'}`, kind: 'Collection' as const, route: `/payments?paymentId=${encodeURIComponent(item._id)}` as Href })),
    ...(day?.orders || []).map((item) => ({ id: `order-${item._id}`, date: item.createdAt, title: 'Sales order', reference: item.orderNo || String(item._id || '').slice(-8).toUpperCase(), detail: `${item.status || 'Status unavailable'} · ${money(item.totalAmount)}`, kind: 'Order' as const })),
  ];
  const recentActivity = events
    .filter((event) => Boolean(event.date && Number.isFinite(new Date(event.date).getTime())))
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
    .slice(0, 15);
  const representativeOptions = mrs.map((mr) => ({ value: mr._id, label: mr.name || mr.code || 'Unnamed representative', description: mr.territory || undefined }));

  return (
    <View style={styles.screen}>

      <View style={styles.selectorRow}>
        <View style={styles.selectorLabelWrap}>
          <Ionicons name="person-outline" size={16} color={colors.primary} />
          <Text style={styles.selectorLabel}>Medical Representative</Text>
        </View>
        <ResponsiveSelect
          options={representativeOptions}
          value={id || null}
          onChange={(nextId) => { void load(nextId); }}
          placeholder="Select medical representative"
          searchable
          searchPlaceholder="Search representatives or territory"
          disabled={loading || representativeOptions.length === 0}
          style={styles.minWidth220FillMaxWidth380}
        />
      </View>

      {loading ? <WorkspaceLoading title="Loading MR workboard…" message="Fetching today’s visits, coverage, focus products and attribution." /> : null}
      {!loading && error ? <WorkspaceError message={error} onRetry={() => id ? load(id) : loadRepresentatives()} /> : null}
      {!loading && !error ? <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.metrics}>
          <MetricTile label="Visits today" value={String(summary.plannedVisits || 0)} icon="medkit-outline" tone="info" />
          <MetricTile label="Follow-ups" value={String(summary.followUps || 0)} icon="repeat-outline" tone={Number(summary.followUps || 0) ? 'warning' : 'success'} />
          <MetricTile label="Posted collections" value={String(summary.postedCollections || 0)} icon="wallet-outline" tone="success" />
          <MetricTile label="Orders" value={String(summary.pendingOrders || 0)} icon="cart-outline" tone="primary" />
        </View>

        {day?.nextVisit ? (
          <Panel title="Next visit" subtitle="The most immediate field action.">
            <View style={styles.nextVisit}>
              <View style={styles.nextIcon}><Ionicons name="navigate-outline" size={22} color={colors.primary} /></View>
              <View style={styles.flexFill}>
                <Text style={styles.main}>{day.nextVisit.doctorName}</Text>
                <Text style={styles.muted}>{day.nextVisit.clinicName || day.nextVisit.city || 'Planned visit'}</Text>
              </View>
              <StatusPill label="Next" tone="info" />
            </View>
          </Panel>
        ) : null}

        <Panel title="Today's field activity" subtitle="Visits, collection commitments and sales orders from their source records. Commitments are not treated as posted payments.">
          {recentActivity.length ? recentActivity.map((event) => (
            <Pressable key={event.id} accessibilityRole={event.route ? 'button' : undefined} accessibilityLabel={event.route ? `Open ${event.title} for ${event.reference}` : undefined} onPress={event.route ? () => router.push(event.route!) : undefined} style={styles.line}>
              <View style={styles.lineIcon}><Ionicons name={event.kind === 'Visit' ? 'medkit-outline' : event.kind === 'Commitment' || event.kind === 'Collection' ? 'wallet-outline' : 'cart-outline'} size={15} color={colors.text.muted} /></View>
              <View style={styles.flexFill}>
                <Text style={styles.lineA}>{event.title} · {event.reference}</Text>
                <Text style={styles.muted}>{event.detail} · {formatDate(event.date, 'dateTimeShort')}</Text>
              </View>
              <StatusPill label={event.kind} tone={event.kind === 'Commitment' ? 'warning' : event.kind === 'Order' ? 'info' : 'success'} />
            </Pressable>
          )) : <EmptyState icon="time-outline" title="No field activity recorded today" message="Visits, collection commitments and active orders will appear here when available." />}
        </Panel>

        <View style={styles.twoColumn}>
          <Panel title="Follow-ups due" subtitle="Conversations that need a response today." style={styles.columnPanel}>
            {(day?.followups || []).length ? (day?.followups || []).map((x) => <Line key={x._id} a={x.doctorName} b={x.outcome || x.purpose || 'Follow-up due'} icon="repeat-outline" />) : <EmptyState icon="checkmark-circle-outline" title="No follow-ups due" />}
          </Panel>
          <Panel title="Collection commitments" subtitle="Promises and due follow-ups; these are not posted receipts." style={styles.columnPanel}>
            {(day?.paymentPromises || []).length ? (day?.paymentPromises || []).map((x) => <Line key={x._id} a={x.customerName} b={`${money(x.amount)} • ${x.status}`} icon="wallet-outline" />) : <EmptyState icon="checkmark-circle-outline" title="No collections due" />}
            <Text style={styles.muted}>Posted receipts today: {money(summary.totalPostedCollectionAmount || 0)} ({summary.postedCollections || 0} entries)</Text>
          </Panel>
        </View>

        <View style={styles.twoColumn}>
          <Panel title="Coverage" subtitle="Assigned accounts visited in the current cycle." style={styles.columnPanel}>
            <View style={styles.coverageHeader}><Text style={styles.coverageValue}>{coverage?.coveragePercent ?? 0}%</Text><Text style={styles.coverageLabel}>{coverage?.covered || 0} of {coverage?.totalAssigned || 0} accounts visited</Text></View>
            <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, Number(coverage?.coveragePercent || 0)))}%` }]} /></View>
            {(coverage?.missedPriorityA || []).slice(0, 8).map((x) => <Line key={x._id} a={x.entityName} b={x.area || x.territory || 'Not visited'} icon="alert-circle-outline" badge="Priority A" />)}
          </Panel>

          <Panel title="Focus products" subtitle="Promotion effort against configured focus targets." style={styles.columnPanel}>
            {focus.length ? focus.map((x) => <Line key={x._id} a={x.productName} b={`${x.calls}/${x.targetCalls || '-'} calls • ${x.orders}/${x.targetOrders || '-'} orders • ${money(x.sales)}`} icon="star-outline" />) : <EmptyState icon="star-outline" title="No focus products configured" />}
          </Panel>
        </View>

        <Panel title="Field effectiveness" subtitle="A concise outcome view — activity, business and field cost.">
          <View style={styles.metrics}>
            <MetricTile label="Attributed sales" value={money(attr?.sales)} icon="trending-up-outline" tone="success" />
            <MetricTile label="Calls" value={String(attr?.calls || 0)} icon="call-outline" tone="info" />
            <MetricTile label="Orders" value={String(attr?.orders || 0)} icon="cart-outline" />
            <MetricTile label="Visit → order" value={`${attr?.visitToOrderPercent || 0}%`} icon="git-compare-outline" tone="purple" />
            <MetricTile label="Field cost" value={money(attr?.fieldCost)} icon="cash-outline" tone="warning" />
          </View>
        </Panel>
      </ScrollView> : null}
    </View>
  );

  function Line({ a, b, icon, badge }: { a: string; b: string; icon: keyof typeof Ionicons.glyphMap; badge?: string }) {
    return (
      <View style={styles.line}>
        <View style={styles.lineIcon}><Ionicons name={icon} size={15} color={colors.text.muted} /></View>
        <View style={styles.flexFill}><Text style={styles.lineA}>{a}</Text><Text style={styles.muted}>{b}</Text></View>
        {badge ? <StatusPill label={badge} tone="warning" /> : null}
      </View>
    );
  }
}

const createStyles = (c: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg.primary },
  selectorRow: { minHeight: 44, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm, padding: Spacing.md, paddingLeft: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg.card, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  selectorLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  selectorLabel: { ...Typography.bodySm, ...Semibold, color: c.text.secondary },
  content: { padding: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.lg, paddingBottom: Spacing.huge, maxWidth: Layout.contentMaxWidth, width: '100%', alignSelf: 'center' },
  metrics: { flexDirection: 'row', gap: Spacing.md, flexWrap: 'wrap' },
  twoColumn: { flexDirection: 'row', gap: Spacing.lg, flexWrap: 'wrap', alignItems: 'flex-start' },
  columnPanel: { flexGrow: 1, flexShrink: 1, flexBasis: 430, minWidth: 290 },
  nextVisit: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  nextIcon: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primaryLight },
  main: { ...Typography.h3, ...Semibold, color: c.text.primary },
  muted: { ...Typography.caption, color: c.text.secondary, marginTop: Spacing.xs },
  line: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  lineIcon: { width: 30, height: 30, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg.secondary },
  lineA: { ...Typography.bodySm, ...Semibold, color: c.text.primary },
  coverageHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.md, flexWrap: 'wrap' },
  coverageValue: { ...Typography.display, ...Semibold, color: c.text.primary },
  coverageLabel: { ...Typography.caption, color: c.text.secondary },
  progressTrack: { height: 6, borderRadius: Radius.pill, backgroundColor: c.bg.secondary, overflow: 'hidden', marginTop: Spacing.sm, marginBottom: Spacing.sm },
  progressFill: { height: '100%', backgroundColor: c.primary, borderRadius: Radius.pill },
  minWidth220FillMaxWidth380: { minWidth: 220, flex: 1, maxWidth: 380 },
});
