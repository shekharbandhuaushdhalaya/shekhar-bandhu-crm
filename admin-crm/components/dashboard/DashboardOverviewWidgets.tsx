import { useTheme, useStyles } from '../../utils/themeContext';
import { useWindowDimensions, View, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Circle, Text as SvgText, Line, Defs, LinearGradient, Stop } from 'react-native-svg';
import { AppText as Text } from '../AppText';
import { PressableOpacity as TouchableOpacity } from '../PressableOpacity';
import { EmptyState } from '../WorkspacePrimitives';
import { Spacing, Radius, Typography, LightColors } from '../../constants/theme';
import type { Activity, Contact, Product, ExpiryAlert } from '../../utils/api';

const createDashboardWidgetStyles = (colors: typeof LightColors) => StyleSheet.create({
  chartCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  sectionTitle: { ...Typography.h3, fontWeight: '700', color: colors.text.primary, marginBottom: Spacing.md },
  activityItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
  activityDot: { width: 9, height: 9, borderRadius: 5, marginTop: 4 },
  activityText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  activityTime: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
});

export function PipelineChart({ contacts }: { contacts: Contact[] }) {
  const { themeMode, colors } = useTheme();
  const { width: winWidth } = useWindowDimensions();
  const styles = useStyles(createDashboardWidgetStyles);

  // If desktop (side-by-side view), width is roughly 60% of container. If mobile, full width.
  const width = winWidth > 900 ? (Math.min(winWidth, 1200) * 0.6) - 48 : winWidth - 64;
  const height = 220;
  const padX = 36;
  const padY = 28;
  const stages = ['lead', 'contacted', 'proposal', 'negotiation', 'won'];

  const values = stages.map(stage =>
    contacts.filter(c => c.stage === stage).reduce((s, c) => s + c.dealValue, 0)
  );

  const maxVal = Math.max(...values, 10000);
  const gW = width - padX * 2;
  const gH = height - padY * 2;

  const points = values.map((val, idx) => ({
    x: padX + (idx / (stages.length - 1)) * gW,
    y: padY + gH - (val / maxVal) * gH,
    val,
    label: stages[idx].toUpperCase().slice(0, 4),
  }));

  let pathD = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const cpX = points[i - 1].x + (points[i].x - points[i - 1].x) / 2;
    pathD += ` C ${cpX} ${points[i - 1].y}, ${cpX} ${points[i].y}, ${points[i].x} ${points[i].y}`;
  }
  const fillD = `${pathD} L ${points[points.length - 1].x} ${padY + gH} L ${points[0].x} ${padY + gH} Z`;

  return (
    <View style={styles.chartCard}>
      <Text style={styles.sectionTitle}>Sales Pipeline Curve</Text>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={colors.primary} stopOpacity="0.4" />
            <Stop offset="100%" stopColor={colors.primary} stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="lineG" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={colors.primary} />
            <Stop offset="50%" stopColor={colors.purple} />
            <Stop offset="100%" stopColor={colors.success} />
          </LinearGradient>
        </Defs>
        <Line x1={padX} y1={padY + gH} x2={width - padX} y2={padY + gH} stroke={themeMode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'} />
        <Path d={fillD} fill="url(#glow)" />
        <Path d={pathD} fill="none" stroke="url(#lineG)" strokeWidth={3.5} strokeLinecap="round" />
        {points.map((pt, i) => (
          <Circle key={i} cx={pt.x} cy={pt.y} r={5} fill={colors.bg.primary} stroke={colors.purple} strokeWidth={2.5} />
        ))}
        {points.map((pt, i) => (
          <SvgText key={`l-${i}`} x={pt.x} y={padY + gH + 16} fill={colors.text.muted} fontSize={9} fontWeight="700" textAnchor="middle">{pt.label}</SvgText>
        ))}
        {points.map((pt, i) => (
          <SvgText key={`v-${i}`} x={pt.x} y={pt.y - 10} fill={colors.text.primary} fontSize={10} fontWeight="700" textAnchor="middle">₹{(pt.val / 1000).toFixed(0)}k</SvgText>
        ))}
      </Svg>
    </View>
  );
}

export function ActivityFeed({ activities }: { activities: Activity[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  
  const dotColor = (type: string) => type === 'call' ? colors.info : type === 'email' ? colors.warning : type === 'meeting' ? colors.success : colors.primary;
  const timeAgo = (d: string) => {
    const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  };

  return (
    <View style={[styles.chartCard, { marginBottom: 0 }]}>
      <Text style={styles.sectionTitle}>Audit Activities</Text>
      {activities.length === 0 ? (
        <EmptyState icon="time-outline" title="No recent activity" message="Updates from your team will appear here." />
      ) : activities.slice(0, 5).map((a, i) => (
        <View key={`${a.type}-${a.date}-${i}`} style={styles.activityItem}>
          <View style={[styles.activityDot, { backgroundColor: dotColor(a.type) }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.activityText}>{a.text}</Text>
            <Text style={styles.activityTime}>{timeAgo(a.date)}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function LowStockAlerts({ products }: { products: Product[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  
  return (
    <View style={styles.chartCard}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
        <Ionicons name="warning" size={18} color={colors.warning} style={{ marginRight: 8 }} />
        <Text style={styles.sectionTitle}>Reorder Level Alerts</Text>
      </View>
      {products.length === 0 ? (
        <EmptyState icon="checkmark-circle-outline" title="Stock levels look good" message="No products are currently below their reorder level." />
      ) : (
        <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled>
          {products.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: i === products.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>{p.name}</Text>
                <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>SKU: {p.sku}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ ...Typography.bodySm, color: colors.danger, fontWeight: '700' }}>{p.stockLevel} in stock</Text>
                <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>Min required: {p.minReorder || 0}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export function ExpiryAlerts({ alerts, loading, error, onRetry }: { alerts: ExpiryAlert[]; loading: boolean; error?: string | null; onRetry?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardWidgetStyles);
  const router = useRouter();

  if (loading) {
    return (
      <View style={styles.chartCard}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
          <Ionicons name="alarm-outline" size={18} color={colors.danger} style={{ marginRight: 8 }} />
          <Text style={styles.sectionTitle}>Finished Goods Expiry Alerts</Text>
        </View>
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.chartCard}>
      <TouchableOpacity onPress={() => router.push('/inventories')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Open finished goods inventory for expiry alerts" style={{ minHeight: 44, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
          <Ionicons name="alarm-outline" size={18} color={colors.danger} style={{ marginRight: 8 }} />
          <Text style={styles.sectionTitle}>Finished Goods Expiry Alerts</Text>
        </View>
      </TouchableOpacity>
      {error ? (
        <View style={{ gap: 8 }}>
          <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{error}</Text>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Retry loading finished goods expiry alerts" style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingVertical: 6 }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : alerts.length === 0 ? (
        <Text style={{ color: colors.text.muted }}>No near-expiry or expired finished goods.</Text>
      ) : (
        <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled>
          {alerts.map((a, i) => {
            const isExpired = a.status === 'expired';
            const expDate = new Date(a.expiryDate).toLocaleDateString('en-IN');
            return (
              <View key={a._id} style={{ paddingVertical: 8, borderBottomWidth: i === alerts.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }} numberOfLines={1}>{a.productType} {a.size ? `(${a.size})` : ''}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.muted }}>Batch: {a.batchNo} • {a.warehouseName}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.muted }}>Exp: {expDate} • {a.qtyBoxes} boxes</Text>
                  </View>
                  <View style={{ backgroundColor: isExpired ? colors.danger + '20' : colors.warning + '20', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}>
                    <Text style={{ ...Typography.caption, fontWeight: '800', color: isExpired ? colors.danger : colors.warning }}>
                      {isExpired ? `EXPIRED` : `${a.daysToExpiry}d left`}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

