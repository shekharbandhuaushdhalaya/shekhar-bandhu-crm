import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppText as Text } from './../components/AppText';
import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, useWindowDimensions, Pressable, FlatList, ActivityIndicator, DeviceEventEmitter } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Shadows, Typography } from '../constants/theme';
import { api, DashboardStats, Activity, Contact, Product, Invoice, Challan, ConsolidatedInventory, MrDashboardSummary, ExpiryAlert, Campaign } from '../utils/api';
import { useTheme, useStyles } from '../utils/themeContext';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { getDashboardDateBounds } from '../utils/dashboardDateRanges';
import type { DashboardDateRange } from '../utils/dashboardDateRanges';
import { getFinalizedSalesCostEstimate } from '../utils/dashboardCostEstimate';
import { getDashboardFinancialSummary } from '../utils/dashboardFinancialSummary';
import { sumPartyBalances, getMonthlySalesByFinancialYear } from '../utils/dashboardFinancials';
import Svg, { Path, Circle, Text as SvgText, Line, Defs, LinearGradient, Stop, Rect, G } from 'react-native-svg';
import { MetricTile, QuickActionGrid, Panel, EmptyState, WorkspaceTabs, WorkspaceLoading, WorkspaceTransition } from './../components/WorkspacePrimitives';
import { PageHeader as WorkspaceHeader } from './../components/PageHeader';

function PipelineChart({ contacts }: { contacts: Contact[] }) {
  const { themeMode, colors } = useTheme();
  const { width: winWidth } = useWindowDimensions();
  const styles = useStyles(createStyles);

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

function ActivityFeed({ activities }: { activities: Activity[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  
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

function LowStockAlerts({ products }: { products: Product[] }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  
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

function ExpiryAlerts({ alerts, loading, error, onRetry }: { alerts: ExpiryAlert[]; loading: boolean; error?: string | null; onRetry?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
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

function MonthlySalesWidget({ width, sales }: { width: number; sales: Invoice[] }) {
  const { colors, themeMode } = useTheme();
  const styles = useStyles(createStyles);

  const [selectedFY, setSelectedFY] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // Helper to get Financial Year
  const getFinancialYear = (dateStr: string): string => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-11
    const startYear = month >= 3 ? year : year - 1;
    return `FY ${startYear}-${(startYear + 1).toString().slice(2)}`;
  };

  // Default current financial year
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const currentFYStart = currentMonth >= 3 ? currentYear : currentYear - 1;
  const currentFY = `FY ${currentFYStart}-${(currentFYStart + 1).toString().slice(2)}`;

  const availableYears = (() => {
    const yearsSet = new Set<string>();
    
    // Always include the current year and the past 2 years as standard options
    yearsSet.add(`FY ${currentFYStart - 2}-${(currentFYStart - 1).toString().slice(2)}`);
    yearsSet.add(`FY ${currentFYStart - 1}-${currentFYStart.toString().slice(2)}`);
    yearsSet.add(currentFY);

    sales.forEach(s => {
      if (s.isFinalized && s.date) {
        const fy = getFinancialYear(s.date);
        if (fy) yearsSet.add(fy);
      }
    });
    const arr = Array.from(yearsSet).sort((a, b) => b.localeCompare(a));
    return arr;
  })();

  useEffect(() => {
    if (!selectedFY && availableYears.length > 0) {
      setSelectedFY(availableYears[0]);
    }
  }, [availableYears, selectedFY]);

  const activeFY = selectedFY || currentFY;

  const FY_MONTHS = [
    { name: 'Apr', index: 3 },
    { name: 'May', index: 4 },
    { name: 'Jun', index: 5 },
    { name: 'Jul', index: 6 },
    { name: 'Aug', index: 7 },
    { name: 'Sep', index: 8 },
    { name: 'Oct', index: 9 },
    { name: 'Nov', index: 10 },
    { name: 'Dec', index: 11 },
    { name: 'Jan', index: 0 },
    { name: 'Feb', index: 1 },
    { name: 'Mar', index: 2 },
  ];

  const match = activeFY.match(/FY (\d{4})/);
  const startYear = match ? parseInt(match[1]) : currentFYStart;
  const invoiceSales = getMonthlySalesByFinancialYear(sales, startYear);

  const height = 250;
  const padX = 45;
  const padY = 30;
  const chartWidth = Math.max(width, 500);
  const gW = chartWidth - padX - 20;
  const gH = height - padY * 2 - 10;

  const maxVal = Math.max(...invoiceSales, 10000);
  const barWidth = Math.max(4, (gW / 12) * 0.4);

  return (
    <View style={[styles.chartCard, { zIndex: 10 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md, flexWrap: 'wrap', gap: 8, zIndex: 100 }}>
        <Text style={styles.chartTitle}>Monthly Sales Breakdown</Text>
        
        {/* Dropdown Selector for Financial Year */}
        <View style={{ position: 'relative', zIndex: 200 }}>
          <Pressable
            onPress={() => setIsDropdownOpen(!isDropdownOpen)}
            accessibilityRole="button"
            accessibilityLabel={`Financial year: ${activeFY}`}
            accessibilityHint="Choose the financial year shown in the monthly sales chart"
            accessibilityState={{ expanded: isDropdownOpen }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 6,
              backgroundColor: themeMode === 'dark' ? '#161b22' : '#f4f5f7',
              borderWidth: 1,
              borderColor: colors.border,
              gap: 6,
            }}
          >
            <Text style={{ ...Typography.caption, fontWeight: '700', color: colors.text.secondary }}>
              {activeFY}
            </Text>
            <Ionicons name={isDropdownOpen ? "chevron-up" : "chevron-down"} size={14} color={colors.text.secondary} />
          </Pressable>

          {isDropdownOpen && (
            <View style={{
              position: 'absolute',
              top: 36,
              right: 0,
              backgroundColor: colors.bg.card,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 6,
              width: 110,
              zIndex: 9999,
              ...Shadows.floating,
              overflow: 'hidden',
            }}>
              {availableYears.map(fy => (
                <Pressable
                  key={fy}
                  onPress={() => {
                    setSelectedFY(fy);
                    setIsDropdownOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${fy}`}
                  accessibilityState={{ selected: activeFY === fy }}
                  style={({ pressed }) => ({
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    backgroundColor: activeFY === fy 
                      ? colors.primaryLight 
                      : (pressed ? (themeMode === 'dark' ? '#21262d' : '#ebecf0') : colors.bg.card),
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  })}
                >
                  <Text style={{ ...Typography.caption, fontWeight: activeFY === fy ? '700' : '600', color: activeFY === fy ? colors.primary : colors.text.secondary }}>
                    {fy}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ width: '100%' }}>
        <Svg width={chartWidth} height={height}>
        <Defs>
          <LinearGradient id="invoiceGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={colors.primary} />
            <Stop offset="100%" stopColor={colors.primary + '40'} />
          </LinearGradient>
        </Defs>

        {/* Y Axis Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = padY + gH - (ratio * gH);
          return (
            <G key={i}>
              <SvgText x={padX - 8} y={y + 4} fill={colors.text.muted} fontSize={9} textAnchor="end">
                {`₹${((ratio * maxVal) / 1000).toFixed(0)}k`}
              </SvgText>
              <Line x1={padX} y1={y} x2={chartWidth - 20} y2={y} stroke={colors.border} strokeWidth={1} strokeDasharray="4 4" />
            </G>
          );
        })}

        {/* Draw Bars */}
        {FY_MONTHS.map((m, idx) => {
          const centerX = padX + (idx / 12) * gW + (gW / 12) / 2;
          
          // Invoice Bar (Pakka)
          const invVal = invoiceSales[idx];
          const invH = (Math.max(invVal, 0) / maxVal) * gH;
          const invX = centerX - barWidth / 2;
          const invY = padY + gH - invH;

          return (
            <G key={idx}>
              {/* Invoice Rect */}
              {invVal > 0 && (
                <Rect
                  x={invX}
                  y={invY}
                  width={barWidth}
                  height={invH}
                  fill="url(#invoiceGrad)"
                  rx={2}
                />
              )}

              {/* Month label at bottom */}
              <SvgText x={centerX} y={padY + gH + 16} fill={colors.text.secondary} fontSize={9} fontWeight="700" textAnchor="middle">
                {m.name}
              </SvgText>
            </G>
          );
        })}
      </Svg>
      </ScrollView>

      {/* Legend */}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20, marginTop: Spacing.xs }}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
          <Text style={styles.legendText}>Sales Revenue</Text>
        </View>
      </View>
    </View>
  );
}



function RadialOverviewChart({ width, recInvoice, recCash, payInvoice, payCash }: { width: number; recInvoice: number; recCash: number; payInvoice: number; payCash: number }) {
  const { colors, themeMode } = useTheme();
  const styles = useStyles(createStyles);

  const size = 180;
  const radius = 60;
  const strokeWidth = 14;
  const circ = 2 * Math.PI * radius;

  const totalInvoice = recInvoice + payInvoice;
  const totalCash = recCash + payCash;
  const grandTotal = totalInvoice + totalCash || 1;

  const invRatio = totalInvoice / grandTotal;
  const cashRatio = totalCash / grandTotal;

  const invOffset = circ * (1 - invRatio);
  const cashOffset = circ * (1 - cashRatio);

  return (
    <View style={styles.chartCard}>
      <Text style={styles.chartTitle}>Outstanding Ledger Division (Invoice vs Cash)</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.lg, justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ alignSelf: 'center' }}>
          <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
            {/* Background ring */}
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={themeMode === 'dark' ? '#161b22' : '#dfe1e6'}
              strokeWidth={strokeWidth}
              fill="none"
            />
            {/* Invoice ring */}
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={colors.primary}
              strokeWidth={strokeWidth}
              strokeDasharray={circ}
              strokeDashoffset={invOffset}
              strokeLinecap="round"
              fill="none"
            />
            {/* Inner cash ring */}
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius - strokeWidth - 4}
              stroke={themeMode === 'dark' ? '#161b22' : '#dfe1e6'}
              strokeWidth={strokeWidth}
              fill="none"
            />
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius - strokeWidth - 4}
              stroke={colors.warning}
              strokeWidth={strokeWidth}
              strokeDasharray={circ}
              strokeDashoffset={cashOffset}
              strokeLinecap="round"
              fill="none"
            />
          </G>
          {/* Inner labels */}
          <SvgText x={size / 2} y={size / 2 - 4} fill={colors.text.primary} fontSize={11} fontWeight="800" textAnchor="middle">
            {(invRatio * 100).toFixed(0)}% Invoice
          </SvgText>
          <SvgText x={size / 2} y={size / 2 + 12} fill={colors.text.secondary} fontSize={10} fontWeight="700" textAnchor="middle">
            {(cashRatio * 100).toFixed(0)}% Cash
          </SvgText>
        </Svg>

        <View style={{ gap: Spacing.sm }}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
            <View>
              <Text style={styles.legendText}>Invoice Ledger</Text>
              <Text style={styles.legendVal}>₹{totalInvoice.toLocaleString()}</Text>
            </View>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.warning }]} />
            <View>
              <Text style={styles.legendText}>Cash Ledger</Text>
              <Text style={styles.legendVal}>₹{totalCash.toLocaleString()}</Text>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

function getItemTotalPieces(item: any): number {
  const qty = item.qty || 0;
  const boxes = item.boxes || 0;
  const packing = item.packing || 1;
  return qty === boxes * packing ? qty : qty * packing;
}

function FullMrAnalyticsTab() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [mrDashboard, setMrDashboard] = useState<MrDashboardSummary | null>(null);
  const [dateRange, setDateRange] = useState<'thisMonth' | 'lastMonth' | 'thisQuarter'>('thisMonth');
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadRequestSequence = useRef(0);

  const loadData = useCallback(async () => {
    const requestId = ++loadRequestSequence.current;
    try {
      const { from, to } = getDashboardDateBounds(dateRange);
      const data = await api.getMrDashboard(from, to);
      if (requestId !== loadRequestSequence.current) return;
      setMrDashboard(data);
      setLoadError(null);
    } catch (error) {
      if (requestId !== loadRequestSequence.current) return;
      console.error('Error loading MR field analytics:', error);
      setLoadError('MR field analytics could not be loaded. Check your connection and try again.');
    }
  }, [dateRange]);

  useEffect(() => {
    void loadData();
    return () => {
      loadRequestSequence.current += 1;
    };
  }, [loadData]);

  if (!mrDashboard) {
    return (
      <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
        {loadError ? (
          <>
            <Text style={{ ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' }}>{loadError}</Text>
            <TouchableOpacity onPress={() => { void loadData(); }} activeOpacity={0.7} style={{ padding: 8 }}>
              <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>Loading MR Field Analytics...</Text>
          </>
        )}
      </View>
    );
  }

  const { mrs: mrData, totals } = mrDashboard;

  return (
    <View style={{ gap: 16 }}>
      {loadError ? (
        <Panel title="MR field analytics may be out of date" subtitle={loadError}>
          <TouchableOpacity onPress={() => { void loadData(); }} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12 }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}
      {/* Quick Navigation Banner to MR Attendance & Field Logs */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.primary + '10', padding: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.primary + '30', flexWrap: 'wrap', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 240 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="location" size={20} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.text.primary }}>MR Daily Attendance & GPS Logs</Text>
            <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Inspect live check-ins, check-outs, odometer distance & map coordinates</Text>
          </View>
        </View>

        <TouchableOpacity
          style={{
            backgroundColor: colors.primary,
            paddingHorizontal: 14,
            paddingVertical: 9,
            borderRadius: Radius.md,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6
          }}
          onPress={() => router.push('/medicalreps')}
          activeOpacity={0.8}
        >
          <Ionicons name="footsteps-outline" size={16} color="#fff" />
          <Text style={{ ...Typography.bodySm, color: '#fff', fontWeight: '800' }}>View GPS Attendance</Text>
        </TouchableOpacity>
      </View>

      {/* Date Window Controls */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bg.card, padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="calendar-outline" size={16} color={colors.primary} />
          <Text style={{ ...Typography.bodySm, fontWeight: '700', color: colors.text.primary }}>Performance Window:</Text>
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: colors.bg.primary, padding: 2, borderRadius: Radius.sm, gap: 4 }}>
          {[
            { id: 'thisMonth', label: 'This Month' },
            { id: 'lastMonth', label: 'Last Month' },
            { id: 'thisQuarter', label: 'This Quarter' }
          ].map(d => (
            <Pressable
              key={d.id}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: Radius.sm,
                backgroundColor: dateRange === d.id ? colors.primary : 'transparent'
              }}
              onPress={() => setDateRange(d.id as typeof dateRange)}
              accessibilityRole="button"
              accessibilityLabel={`${d.label} performance window`}
              accessibilityState={{ selected: dateRange === d.id }}
            >
              <Text style={{ ...Typography.bodySm, fontWeight: '700', color: dateRange === d.id ? '#fff' : colors.text.secondary }}>
                {d.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* KPI Cards */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.primary + '30' }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Doctor visits</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.primary, marginTop: 4 }}>{totals.visits}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.success + '30' }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Booked orders</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.success, marginTop: 4 }}>{totals.orders}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.warning + '30' }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Total order value</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.warning, marginTop: 4 }}>₹{(totals.orderValue || 0).toLocaleString('en-IN')}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.danger + '30' }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Expenses submitted</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.danger, marginTop: 4 }}>₹{(totals.expenses || 0).toLocaleString('en-IN')}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.info + '30' }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Distance covered</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.info, marginTop: 4 }}>{(totals.distance || 0).toFixed(0)} <Text style={{ ...Typography.body }}>km</Text></Text>
        </View>
      </View>

      {/* Individual MR Performance Cards */}
      <View style={{ gap: 12 }}>
        <Text style={{ ...Typography.body, fontWeight: '800', color: colors.text.primary }}>
          MR INDIVIDUAL PERFORMANCE & ROI ({mrData.length} ACTIVE REPS)
        </Text>

        {mrData.map(m => {
          const roi = m.expenses > 0 ? (((m.orderValue - m.expenses) / m.expenses) * 100).toFixed(0) : '100+';
          const targetAchievement = m.monthlyTarget > 0 ? Math.min(100, Math.round((m.orderValue / m.monthlyTarget) * 100)) : 0;

          return (
            <View key={m._id} style={{ backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: 16, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary + '18', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ ...Typography.body, fontWeight: '800', color: colors.primary }}>{m.name.charAt(0)}</Text>
                  </View>
                  <View>
                    <Text style={{ ...Typography.body, fontWeight: '800', color: colors.text.primary }}>{m.name}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary }}>{m.territory || 'Headquarters'} • Target: ₹{(m.monthlyTarget || 0).toLocaleString('en-IN')}</Text>
                  </View>
                </View>
                <View style={{ backgroundColor: Number(roi) > 0 ? colors.success + '18' : colors.warning + '18', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                  <Text style={{ ...Typography.caption, fontWeight: '800', color: Number(roi) > 0 ? colors.success : colors.warning }}>
                    ROI: {roi}%
                  </Text>
                </View>
              </View>

              {/* Progress Bar */}
              <View style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Monthly target progress</Text>
                  <Text style={{ ...Typography.eyebrow, fontWeight: '800', color: colors.primary }}>{targetAchievement}% Achieved</Text>
                </View>
                <View style={{ height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' }}>
                  <View style={{ width: `${targetAchievement}%`, height: '100%', backgroundColor: targetAchievement >= 100 ? colors.success : colors.primary }} />
                </View>
              </View>

              {/* Metrics Grid */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.bg.primary, padding: 10, borderRadius: Radius.md }}>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.text.primary }}>{m.visits}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Visits</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.text.primary }}>{m.orders}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Orders</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.success }}>₹{(m.orderValue || 0).toLocaleString('en-IN')}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Sales</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.danger }}>₹{(m.expenses || 0).toLocaleString('en-IN')}</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Expenses</Text>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.info }}>{m.totalDistance.toFixed(0)} km</Text>
                  <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Distance</Text>
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function FullManufacturingAnalyticsTab({ mfgAnalytics, error, onRetry, dateRange, onDateRangeChange, snapshotDate, onSnapshotDateChange }: { mfgAnalytics: any; error?: string | null; onRetry?: () => void; dateRange: DashboardDateRange; onDateRangeChange: (range: DashboardDateRange) => void; snapshotDate: string | null; onSnapshotDateChange: (date: string | null) => void }) {
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const router = useRouter();
  const manufacturingPeriodLabel = dateRange === 'thisMonth' ? 'This Month' : dateRange === 'lastMonth' ? 'Last Month' : 'This Quarter';

  if (!mfgAnalytics) {
    return (
      <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
        {error ? (
          <>
            <Text style={{ ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' }}>{error}</Text>
            <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={{ padding: 8 }}>
              <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <WorkspaceLoading />
            <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: 12 }}>Loading Manufacturing Analytics...</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      {error ? (
        <Panel title="Manufacturing analytics may be out of date" subtitle={error}>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12 }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}
      <Text style={{ ...Typography.h3, fontWeight: '800', color: colors.primary }}>
         Manufacturing Facility Financial & Asset Valuation
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm }}>
        <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '700' }}>Batch start window:</Text>
        {([
          { id: 'thisMonth', label: 'This Month' },
          { id: 'lastMonth', label: 'Last Month' },
          { id: 'thisQuarter', label: 'This Quarter' },
        ] as { id: DashboardDateRange; label: string }[]).map((option) => (
          <Pressable
            key={option.id}
            onPress={() => onDateRangeChange(option.id)}
            accessibilityRole="button"
            accessibilityLabel={`${option.label} manufacturing batch start window`}
            accessibilityState={{ selected: dateRange === option.id }}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, backgroundColor: dateRange === option.id ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: dateRange === option.id ? colors.primary : colors.border }}
          >
            <Text style={{ ...Typography.caption, color: dateRange === option.id ? '#fff' : colors.text.secondary, fontWeight: '700' }}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
      <Panel title="Stock valuation history" subtitle="Choose a recorded daily snapshot. Historical values exist only for days when manufacturing analytics captured a snapshot; no historical stock is backfilled.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Show current stock valuation" accessibilityState={{ selected: snapshotDate === null }} onPress={() => onSnapshotDateChange(null)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, backgroundColor: snapshotDate === null ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: snapshotDate === null ? colors.primary : colors.border }}>
            <Text style={{ ...Typography.caption, color: snapshotDate === null ? '#fff' : colors.text.secondary, fontWeight: '700' }}>Current</Text>
          </Pressable>
          {(mfgAnalytics?.stockSnapshots || []).map((snapshot: any) => (
            <Pressable key={snapshot.dateString} accessibilityRole="button" accessibilityLabel={"Show stock valuation snapshot for " + snapshot.dateString} accessibilityState={{ selected: snapshotDate === snapshot.dateString }} onPress={() => onSnapshotDateChange(snapshot.dateString)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, backgroundColor: snapshotDate === snapshot.dateString ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: snapshotDate === snapshot.dateString ? colors.primary : colors.border }}>
              <Text style={{ ...Typography.caption, color: snapshotDate === snapshot.dateString ? '#fff' : colors.text.secondary, fontWeight: '700' }}>{snapshot.dateString}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 8 }}>Valuation date: {mfgAnalytics?.stockSnapshotDate || 'Current live stock'}. Batch counts, yield and waste continue to use the selected batch-start window above.</Text>
      </Panel>

      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: 16 }}>
        {/* Raw Materials Valuation */}
        <View style={[styles.chartCard, { flex: 1, padding: 16, marginBottom: 0 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.success + '15', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="leaf-outline" size={20} color={colors.success} />
            </View>
            <View>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '700' }}>Raw Stock Valuation</Text>
              <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.text.primary, marginTop: 4 }}>
                ₹{(mfgAnalytics?.netRawMaterialValue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Text>
            </View>
          </View>
        </View>

        {/* Finished Goods Valuation */}
        <View style={[styles.chartCard, { flex: 1, padding: 16, marginBottom: 0 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary + '15', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="cube-outline" size={20} color={colors.primary} />
            </View>
            <View>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '700' }}>Finished Goods Value</Text>
              <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.text.primary, marginTop: 4 }}>
                ₹{(mfgAnalytics?.netFinishedGoodsValue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Text>
            </View>
          </View>
        </View>

        {/* Facility Total Value */}
        <View style={[styles.chartCard, { flex: 1, padding: 16, backgroundColor: colors.primary + '05', marginBottom: 0 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary + '25', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="wallet-outline" size={20} color={colors.primary} />
            </View>
            <View>
              <Text style={{ ...Typography.caption, color: colors.primary, fontWeight: '700' }}>Total Facility Assets</Text>
              <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.primary, marginTop: 4 }}>
                ₹{((mfgAnalytics?.netRawMaterialValue || 0) + (mfgAnalytics?.netFinishedGoodsValue || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </Text>
            </View>
          </View>
        </View>
      </View>

      <Panel title="Batch activity" subtitle={`Batches started during ${manufacturingPeriodLabel}; status and yield metrics use this same cohort.`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
          <MetricTile label="Total batches" value={String(mfgAnalytics?.batchesCount?.total || 0)} helper="Started in selected window" icon="layers-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Completed" value={String(mfgAnalytics?.batchesCount?.completed || 0)} helper="Completed batches" icon="checkmark-circle-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="In progress" value={String(mfgAnalytics?.batchesCount?.inProgress || 0)} helper="Currently in progress" icon="time-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="QC hold" value={String(mfgAnalytics?.batchesCount?.qcHold || 0)} helper="Awaiting QC clearance" icon="alert-circle-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Rejected" value={String(mfgAnalytics?.batchesCount?.rejected || 0)} helper="Rejected batches" icon="close-circle-outline" tone="danger" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Total yield" value={String(mfgAnalytics?.yieldStats?.totalYield || 0)} helper="Completed cohort output" icon="trending-up-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Recorded waste" value={String(mfgAnalytics?.yieldStats?.totalWaste || 0)} helper="Waste recorded in cohort" icon="trash-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
        </View>
      </Panel>


      <Panel title="Production material reconciliation" subtitle="Compares the pinned batch formula with independently verified dispensing, recorded consumption and wastage evidence for the selected batch-start window.">
        {mfgAnalytics?.materialConsumptionReconciliation?.error ? (
          <Text accessibilityRole="alert" style={{ ...Typography.bodySm, color: colors.danger }}>{mfgAnalytics.materialConsumptionReconciliation.error}</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
              <MetricTile label="Batches checked" value={String(mfgAnalytics?.materialConsumptionReconciliation?.checkedBatches || 0)} icon="clipboard-outline" tone="info" />
              <MetricTile label="Reconciled" value={String(mfgAnalytics?.materialConsumptionReconciliation?.reconciledBatches || 0)} icon="checkmark-circle-outline" tone="success" />
              <MetricTile label="Discrepant batches" value={String(mfgAnalytics?.materialConsumptionReconciliation?.discrepancyBatches || 0)} icon="alert-circle-outline" tone={mfgAnalytics?.materialConsumptionReconciliation?.discrepancyBatches ? 'warning' : 'success'} />
            </View>
            {mfgAnalytics?.materialConsumptionReconciliation?.truncated ? (
              <Text style={{ ...Typography.caption, color: colors.warning, marginTop: 8 }}>The report reached its 500-batch limit. Narrow the selected period to verify the full cohort.</Text>
            ) : null}
            {mfgAnalytics?.materialConsumptionReconciliation?.discrepancies?.length ? (
              <View style={{ marginTop: 10, gap: 6 }}>
                {mfgAnalytics.materialConsumptionReconciliation.discrepancies.slice(0, 10).map((item: any) => (
                  <TouchableOpacity key={item.batchNo} onPress={() => router.push('/manufacturing')} accessibilityRole="button" accessibilityLabel={"Open batch " + item.batchNo + " to review " + item.issueCount + " material reconciliation issues"} style={{ minHeight: 44, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 6 }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' }}>{item.batchNo}</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.muted }}>{item.issueCodes.join(' · ')}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 8 }}>No material genealogy discrepancies were detected in the checked batch cohort.</Text>
            )}
          </>
        )}
      </Panel>

      <Panel title="Quality control status" subtitle={`Current QC status of batches started in ${manufacturingPeriodLabel.toLowerCase()}.`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
          <MetricTile label="Pending" value={String(mfgAnalytics?.qcSummary?.pending || 0)} helper="Awaiting QC testing" icon="time-outline" tone="warning" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="QA review" value={String(mfgAnalytics?.qcSummary?.pendingQaReview || 0)} helper="Awaiting QA review" icon="eye-outline" tone="info" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Approved" value={String(mfgAnalytics?.qcSummary?.approved || 0)} helper="QC approved" icon="checkmark-circle-outline" tone="success" onPress={() => router.push('/manufacturing')} />
          <MetricTile label="Rejected" value={String(mfgAnalytics?.qcSummary?.rejected || 0)} helper="QC rejected" icon="close-circle-outline" tone="danger" onPress={() => router.push('/manufacturing')} />
        </View>
      </Panel>

      <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: 16 }}>
        <View style={{ flex: 1 }}>
          <Panel title="Product production summary" subtitle="Top products by batch count in the selected batch-start window.">
            {Array.isArray(mfgAnalytics?.productSummary) && mfgAnalytics.productSummary.length ? (
              <View style={{ gap: 10 }}>
                {mfgAnalytics.productSummary.map((item: any) => (
                  <TouchableOpacity
                    key={String(item.productId)}
                    onPress={() => router.push('/products')}
                    accessibilityRole="button"
                    accessibilityLabel={`Open products for ${item.productName}, ${item.batchCount} batches in selected period`}
                    style={{ minHeight: 48, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' }}>{item.productName}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>{item.sku || 'SKU unavailable'} · {item.completedCount} completed · Yield {item.totalYield}</Text>
                    </View>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' }}>{item.batchCount} batches</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <EmptyState icon="cube-outline" title="No product activity" message="No batches started in this period." />
            )}
          </Panel>
        </View>
        <View style={{ flex: 1 }}>
          <Panel title="Facility / team summary" subtitle="Batch workload by manufacturing unit for the selected batch-start window.">
            {Array.isArray(mfgAnalytics?.teamSummary) && mfgAnalytics.teamSummary.length ? (
              <View style={{ gap: 10 }}>
                {mfgAnalytics.teamSummary.map((item: any, index: number) => (
                  <TouchableOpacity
                    key={String(item.manufacturingUnitId || item.manufacturingUnitName || index)}
                    onPress={() => router.push('/manufacturing')}
                    accessibilityRole="button"
                    accessibilityLabel={`Open manufacturing for ${item.manufacturingUnitName}, ${item.batchCount} batches in selected period`}
                    style={{ minHeight: 48, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' }}>{item.manufacturingUnitName}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>{item.completedCount} completed · Yield {item.totalYield}</Text>
                    </View>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' }}>{item.batchCount} batches</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <EmptyState icon="people-outline" title="No facility activity" message="No manufacturing unit activity in this period." />
            )}
          </Panel>
        </View>
      </View>

      <Panel title="Recent batches" subtitle={`Latest batch starts in ${manufacturingPeriodLabel.toLowerCase()}.`}>
        {Array.isArray(mfgAnalytics?.timeline) && mfgAnalytics.timeline.length > 0 ? (
          <View style={{ gap: 8 }}>
            {mfgAnalytics.timeline.map((run: any) => (
              <TouchableOpacity
                key={String(run.id || run.batchNo)}
                onPress={() => router.push('/manufacturing')}
                accessibilityRole="button"
                accessibilityLabel={`Open manufacturing workspace for batch ${run.batchNo}, ${run.productName}, status ${run.status}`}
                style={{ minHeight: 48, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '700' }}>{run.batchNo} · {run.productName}</Text>
                  <Text style={{ ...Typography.caption, color: colors.text.muted }}>{run.startDate ? new Date(run.startDate).toLocaleDateString('en-IN') : 'Start date unavailable'} · {run.status}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text.muted} />
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <EmptyState icon="layers-outline" title="No batches in this window" message="Try another manufacturing period to review batch activity." />
        )}
      </Panel>

      {/* Yield Efficiencies */}
      <View style={[styles.chartCard, { padding: 16 }]}>
        <Text style={{ ...Typography.h3, fontWeight: '700', color: colors.text.primary, marginBottom: 16 }}>Yield Performance & Recipe Efficiency</Text>
        
        {mfgAnalytics?.yieldPerformance && mfgAnalytics.yieldPerformance.length > 0 ? (
          <View style={{ gap: 16 }}>
            {mfgAnalytics.yieldPerformance.map((item: any, idx: number) => {
              const isLow = item.efficiency < 95;
              const barColor = isLow ? colors.warning : colors.success;
              return (
                <View key={idx}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6, alignItems: 'center' }}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Batch: {item.batchNo} · {item.productName}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 2 }}>Yielded {item.actualYieldQty} / {item.plannedQty} planned units</Text>
                    </View>
                    <Text style={{ ...Typography.bodySm, fontWeight: '700', color: barColor }}>{item.efficiency}%</Text>
                  </View>
                  {/* Progress bar */}
                  <View style={{ height: 8, width: '100%', backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' }}>
                    <View style={{ height: '100%', width: `${Math.min(100, item.efficiency)}%`, backgroundColor: barColor }} />
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={{ alignItems: 'center', padding: 24 }}>
            <Ionicons name="bar-chart-outline" size={32} color={colors.text.secondary} />
            <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: 8 }}>No completed yield batches to analyze.</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const PLATFORM_LABELS: Record<string, string> = {
  social_media: 'Social Media',
  google: 'Google Ads',
  email: 'Email Blast',
  sms: 'Bulk SMS',
  whatsapp: 'WhatsApp',
  other: 'Other Channel',
};

function DashboardMarketingAnalyticsTab({ campaigns, error, onRetry }: { campaigns: Campaign[]; error?: string | null; onRetry?: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  
  const formatCurrency = (v: number) => `₹${(v || 0).toLocaleString('en-IN')}`;

  const totalBudget = campaigns.reduce((acc, c) => acc + c.budget, 0);
  const totalSpent = campaigns.reduce((acc, c) => acc + c.spent, 0);
  const totalRevenue = campaigns.reduce((acc, c) => acc + c.analytics.revenue, 0);
  const netProfit = totalRevenue - totalSpent;
  const overallRoi = totalSpent > 0 ? (netProfit / totalSpent) * 100 : 0;
  const totalLeads = campaigns.reduce((acc, c) => acc + c.analytics.leads, 0);
  const averageCac = totalLeads > 0 ? totalSpent / totalLeads : 0;

  return (
    <View style={{ gap: 16 }}>
      {error ? (
        <Panel title="Marketing analytics may be out of date" subtitle={error}>
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12 }}>
            <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
        </Panel>
      ) : null}
      {/* Marketing ROI Summary Header */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.primary + '10', padding: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.primary + '30' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="pie-chart" size={20} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.text.primary }}>Marketing Financial ROI Analysis</Text>
            <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Compare campaign spends, yields, and net profits across channels</Text>
          </View>
        </View>
      </View>

      {/* ROI Cards */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 140, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primary }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Total Budget</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.text.primary, marginTop: 4 }}>{formatCurrency(totalBudget)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 140, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.warning }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Total Spent</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.warning, marginTop: 4 }}>{formatCurrency(totalSpent)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 140, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.success }}>
          <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: colors.text.muted }}>Revenue Yield</Text>
          <Text style={{ ...Typography.h1, fontWeight: '800', color: colors.success, marginTop: 4 }}>{formatCurrency(totalRevenue)}</Text>
        </View>
      </View>

      {/* ROI Metric Blocks */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: 14 }}>
          <Ionicons name="trending-up" size={24} color={netProfit >= 0 ? colors.success : colors.danger} />
          <View style={{ marginLeft: 10 }}>
            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '700' }}>Net Yield Profit</Text>
            <Text style={{ ...Typography.h3, fontWeight: '800', color: netProfit >= 0 ? colors.success : colors.danger, marginTop: 2 }}>{formatCurrency(netProfit)}</Text>
          </View>
        </View>

        <View style={{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: 14 }}>
          <Ionicons name="speedometer-outline" size={24} color={colors.primary} />
          <View style={{ marginLeft: 10 }}>
            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '700' }}>Return on Spend (ROI)</Text>
            <Text style={{ ...Typography.h3, fontWeight: '800', color: colors.primary, marginTop: 2 }}>{overallRoi.toFixed(1)}%</Text>
          </View>
        </View>

        <View style={{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: 14 }}>
          <Ionicons name="people" size={24} color="#6366f1" />
          <View style={{ marginLeft: 10 }}>
            <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '700' }}>Cost Per Lead (CAC)</Text>
            <Text style={{ ...Typography.h3, fontWeight: '800', color: '#6366f1', marginTop: 2 }}>{formatCurrency(averageCac)}</Text>
          </View>
        </View>
      </View>

      {/* Yield Analysis by Channel */}
      <View style={{ backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.md }}>
        <Text style={{ ...Typography.body, fontWeight: '800', color: colors.text.primary, marginBottom: 12 }}>Yield Analysis by Channel</Text>
        <View style={{ flexDirection: 'row', paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border + '50', marginBottom: 8 }}>
          <Text style={{ ...Typography.caption, flex: 1.5, fontWeight: '700', color: colors.text.secondary }}>Channel</Text>
          <Text style={{ ...Typography.caption, flex: 1, fontWeight: '700', color: colors.text.secondary, textAlign: 'right' }}>Spent</Text>
          <Text style={{ ...Typography.caption, flex: 1, fontWeight: '700', color: colors.text.secondary, textAlign: 'right' }}>Revenue</Text>
          <Text style={{ ...Typography.caption, flex: 1, fontWeight: '700', color: colors.text.secondary, textAlign: 'right' }}>ROI %</Text>
        </View>

        {['social_media', 'google', 'email', 'sms', 'whatsapp', 'other'].map(platform => {
          const platformCampaigns = campaigns.filter(c => c.platform === platform);
          if (platformCampaigns.length === 0) return null;

          const spent = platformCampaigns.reduce((acc, c) => acc + c.spent, 0);
          const revenue = platformCampaigns.reduce((acc, c) => acc + c.analytics.revenue, 0);
          const profit = revenue - spent;
          const roi = spent > 0 ? (profit / spent) * 100 : 0;
          const platformColor = platform === 'social_media' ? '#1877f2' :
                                platform === 'google' ? '#ea4335' :
                                platform === 'email' ? '#8a2be2' :
                                platform === 'whatsapp' ? '#25d366' : colors.primary;

          return (
            <View key={platform} style={{ flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border + '30', alignItems: 'center' }}>
              <View style={{ flex: 1.5, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: platformColor }} />
                <Text style={{ ...Typography.bodySm, fontWeight: '700', color: colors.text.primary }}>
                  {PLATFORM_LABELS[platform] || platform}
                </Text>
              </View>
              <Text style={{ ...Typography.caption, flex: 1, textAlign: 'right', color: colors.text.secondary }}>{formatCurrency(spent)}</Text>
              <Text style={{ ...Typography.caption, flex: 1, textAlign: 'right', color: colors.success, fontWeight: '700' }}>{formatCurrency(revenue)}</Text>
              <Text style={{ ...Typography.caption, flex: 1, textAlign: 'right', fontWeight: '700', color: profit >= 0 ? colors.success : colors.danger }}>
                {roi.toFixed(0)}%
              </Text>
            </View>
          );
        })}
      </View>

      {/* Campaign Financial Efficiency Table */}
      <View style={{ gap: 10 }}>
        <Text style={{ ...Typography.body, fontWeight: '800', color: colors.text.primary }}>Campaign Financial Efficiency</Text>
        {campaigns.map(c => {
          const profit = c.analytics.revenue - c.spent;
          const roi = c.spent > 0 ? (profit / c.spent) * 100 : 0;
          const platformColor = c.platform === 'social_media' ? '#1877f2' :
                                c.platform === 'google' ? '#ea4335' :
                                c.platform === 'email' ? '#8a2be2' :
                                c.platform === 'whatsapp' ? '#25d366' : colors.primary;

          return (
            <View key={c._id} style={{ flexDirection: 'row', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: platformColor, padding: 12, justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.text.primary }} numberOfLines={1}>{c.name}</Text>
                <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 2 }}>Spent: {formatCurrency(c.spent)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '800', color: colors.success }}>+{formatCurrency(c.analytics.revenue)}</Text>
                <Text style={{ ...Typography.eyebrow, fontWeight: '700', color: profit >= 0 ? colors.success : colors.danger, marginTop: 2 }}>
                  ROI: {roi.toFixed(0)}%
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function DashboardPulseMetric({ value, label, onPress, accessibilityLabel, helper }: { value: string; label: string; onPress?: () => void; accessibilityLabel: string; helper?: string }) {
  const { colors } = useTheme();
  const content = (
    <>
      <Text style={{ ...Typography.h3, fontWeight: '700', color: colors.text.primary }}>{value}</Text>
      <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: 3 }}>{label}</Text>
      {helper ? <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 4 }}>{helper}</Text> : null}
    </>
  );
  const style = { minWidth: 135, flexGrow: 1, flexShrink: 1, paddingVertical: 8, paddingHorizontal: 12, borderRadius: Radius.sm };
  return onPress ? (
    <TouchableOpacity
      style={style}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={`Opens the related ${label.toLowerCase()} workspace`}
    >
      {content}
    </TouchableOpacity>
  ) : (
    <View style={style} accessibilityRole="text" accessibilityLabel={accessibilityLabel}>
      {content}
    </View>
  );
}

export default function DashboardScreen() {
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const chartWidth = isDesktop ? (Math.min(winWidth, 1200) - 240 - 64) * 0.5 - 20 : winWidth - 64;
  const [activeTab, setActiveTab] = useState<'overview' | 'mr_analytics' | 'manufacturing_analytics' | 'marketing_analytics'>('overview');
  const [mfgAnalytics, setMfgAnalytics] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [stats, setStats] = useState<DashboardStats>({ totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 });
  const [activities, setActivities] = useState<Activity[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [recInvoice, setRecInvoice] = useState(0);
  const [payInvoice, setPayInvoice] = useState(0);
  const [assetValue, setAssetValue] = useState(0);
  const [salesVolume, setSalesVolume] = useState(0);
  const [allPurchases, setAllPurchases] = useState<any[]>([]);
  const [allCreditNotes, setAllCreditNotes] = useState<any[]>([]);
  const [salesDateRange, setSalesDateRange] = useState<DashboardDateRange>('thisMonth');
  const [paymentSummary, setPaymentSummary] = useState<{ received: number; made: number } | null>(null);
  const [paymentSummaryError, setPaymentSummaryError] = useState<string | null>(null);
  const [lowStockProds, setLowStockProds] = useState<Product[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [consolidatedInv, setConsolidatedInv] = useState<ConsolidatedInventory[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoadedInitialData, setHasLoadedInitialData] = useState(false);
  const [dashboardLoadError, setDashboardLoadError] = useState<string | null>(null);
  const [workspaceSetupError, setWorkspaceSetupError] = useState<string | null>(null);
  const [hasLoadedWorkspaceSetupData, setHasLoadedWorkspaceSetupData] = useState(false);
  const [allSales, setAllSales] = useState<Invoice[]>([]);
  const [allChallans, setAllChallans] = useState<Challan[]>([]);
  const [expiryAlerts, setExpiryAlerts] = useState<ExpiryAlert[]>([]);
  const [expiryAlertDays, setExpiryAlertDays] = useState<30 | 60 | 90>(60);
  const [mfgDateRange, setMfgDateRange] = useState<DashboardDateRange>('thisMonth');
  const [mfgStockSnapshotDate, setMfgStockSnapshotDate] = useState<string | null>(null);
  const [expiryAlertsLoading, setExpiryAlertsLoading] = useState(true);
  const [deferredLoaded, setDeferredLoaded] = useState({ mfg: false, marketing: false, expiry: false });
  const [deferredErrors, setDeferredErrors] = useState<{ mfg: string | null; marketing: string | null; expiry: string | null }>({ mfg: null, marketing: null, expiry: null });
  const deferredLoadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dashboardLoadSequence = useRef(0);
  const isMountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);
  
  const { user } = useAuth();
  const perm = usePermission();
  const canQueryAnalytics = perm.can('analytics:query');
  const canViewReports = perm.can('report:view');
  const canViewContacts = perm.can('contact:view');
  const canViewProducts = perm.can('product:view');
  const canViewCustomers = perm.can('customer:view');
  const canViewVendors = perm.can('vendor:view');
  const canViewInvoices = perm.can('invoice:view');
  const canViewOrders = perm.can('order:view');
  const canViewPayments = perm.can('payment:view');
  const canViewChallans = perm.can('challan:view');
  const canViewInventory = perm.can('inventory:view');
  const canViewMrAnalytics = perm.can('mr:view');
  const canViewManufacturingAnalytics = perm.can('manufacturing:view');
  const canViewMarketingAnalytics = perm.can('campaign:view');
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const router = useRouter();

  const load = useCallback(async () => {
    const requestId = ++dashboardLoadSequence.current;
    // 1. Phase 1: Fast Loading (Critical Path)
    try {
      const [s, a, c, prods] = await Promise.all([
        canQueryAnalytics ? api.getStats() : Promise.resolve({ totalPipeline: 0, closedWon: 0, activeLeadsCount: 0, pendingTasksCount: 0 }),
        canQueryAnalytics ? api.getActivities() : Promise.resolve([]),
        canViewContacts ? api.getContacts() : Promise.resolve([]),
        canViewProducts ? api.getProducts() : Promise.resolve([]),
      ]);

      if (requestId !== dashboardLoadSequence.current) return;
      setStats(s);
      setActivities(a);
      setContacts(c);
      setProducts(prods);
      setHasLoadedInitialData(true);
      setDashboardLoadError(null);
      setLowStockProds(canViewProducts ? prods.filter((p: any) => typeof p.minReorder === 'number' && p.stockLevel <= p.minReorder) : []);
    } catch (error) {
      if (requestId === dashboardLoadSequence.current) {
        console.error('Error loading dashboard overview:', error);
        setDashboardLoadError('Dashboard data could not be loaded. Check your connection and try again.');
      }
      return;
    }

    // 2. Phase 2: Deferred Heavy Background Loading
    // Coalesce rapid refresh/event-triggered loads and avoid scheduling work after unmount.
    if (deferredLoadTimer.current) clearTimeout(deferredLoadTimer.current);
    deferredLoadTimer.current = setTimeout(async () => {
      deferredLoadTimer.current = null;
      try {
        const [custs, vends, invs, purchs, sales, challans, creditNotes] = await Promise.all([
          canViewCustomers ? api.getCustomers() : Promise.resolve([] as any[]),
          canViewVendors ? api.getVendors() : Promise.resolve([] as any[]),
          canViewInventory ? api.getConsolidatedInventory() : Promise.resolve([] as ConsolidatedInventory[]),
          canViewInvoices ? api.getPurchaseInvoices('', 'all') : Promise.resolve([] as any[]),
          canViewInvoices ? api.getSaleInvoices('', 'all') : Promise.resolve([] as any[]),
          canViewChallans ? api.getChallans('', 'all') : Promise.resolve([] as any[]),
          canViewInvoices && api.getCreditNotes ? api.getCreditNotes() : Promise.resolve([] as any[]),
        ]);

        if (requestId !== dashboardLoadSequence.current) return;
        const recInvoiceSum = sumPartyBalances(custs);
        const payInvoiceSum = sumPartyBalances(vends);
        
        // Calculate the asset value: purchases minus sales at purchase price
        let purchaseInvoiceSum = 0;

        
        purchs.forEach((p: any) => {
          if (p.isFinalized) {
            (p.items || []).forEach((item: any) => {
              const pcs = getItemTotalPieces(item);
              const rate = item.rate || 0;
              const val = pcs * rate;
              purchaseInvoiceSum += val;
              
            });
          }
        });

        const saleInvoiceSub = getFinalizedSalesCostEstimate(sales, purchs);

        const assetInvoiceSum = Math.max(0, purchaseInvoiceSum - saleInvoiceSub);
        const volSum = custs.reduce((sum: number, cust: any) => sum + (cust.salesVolume || 0), 0);
        
        setRecInvoice(recInvoiceSum);
        setPayInvoice(payInvoiceSum);
        setAssetValue(assetInvoiceSum);
        setSalesVolume(volSum);
        setConsolidatedInv(invs);
        setAllSales(sales);
        setAllPurchases(purchs);
        setAllCreditNotes(creditNotes);
        setAllChallans(challans);
        setHasLoadedWorkspaceSetupData(true);
        setWorkspaceSetupError(null);
      } catch (err) {
        if (requestId === dashboardLoadSequence.current) {
          console.error('Error in deferred dashboard load:', err);
          setWorkspaceSetupError('Some dashboard summaries could not be loaded. Check your connection and retry.');
        }
      }
    }, 150);
  }, [canQueryAnalytics, canViewContacts, canViewProducts, canViewCustomers, canViewVendors, canViewInvoices, canViewChallans, canViewInventory]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      dashboardLoadSequence.current += 1;
      if (deferredLoadTimer.current) {
        clearTimeout(deferredLoadTimer.current);
        deferredLoadTimer.current = null;
      }
    };
  }, []);

  // Load expensive dashboard sections only when their tab is opened. This
  // keeps the first paint focused on the operational overview.
  const retryDeferredLoad = useCallback((section: 'mfg' | 'marketing' | 'expiry') => {
    setDeferredErrors((value) => ({ ...value, [section]: null }));
    if (section === 'expiry') setExpiryAlertsLoading(true);
    setDeferredLoaded((value) => ({ ...value, [section]: false }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadDeferred = async () => {
      if (activeTab === 'manufacturing_analytics' && !deferredLoaded.mfg) {
        try {
          const { from, to } = getDashboardDateBounds(mfgDateRange);
          setMfgAnalytics(null);
          const [data, reconciliation] = await Promise.all([
            api.getManufacturingAnalytics(from, to, mfgStockSnapshotDate || undefined),
            api.getProductionMaterialConsumptionReconciliation(from, to).catch((error: any) => ({
              error: error?.message || 'Production material reconciliation could not be loaded.'
            }))
          ]);
          if (!cancelled) {
            setMfgAnalytics({ ...data, materialConsumptionReconciliation: reconciliation });
            setDeferredErrors((value) => ({ ...value, mfg: null }));
          }
        } catch (error) {
          console.error('Error loading manufacturing analytics:', error);
          if (!cancelled) setDeferredErrors((value) => ({ ...value, mfg: 'Manufacturing analytics could not be loaded. Check your connection and try again.' }));
        } finally {
          if (!cancelled) setDeferredLoaded((value) => ({ ...value, mfg: true }));
        }
      } else if (activeTab === 'marketing_analytics' && !deferredLoaded.marketing) {
        try {
          const data = await api.getCampaigns();
          if (!cancelled) {
            setCampaigns(data);
            setDeferredErrors((value) => ({ ...value, marketing: null }));
          }
        } catch (error) {
          console.error('Error loading marketing analytics:', error);
          if (!cancelled) setDeferredErrors((value) => ({ ...value, marketing: 'Marketing analytics could not be loaded. Check your connection and try again.' }));
        } finally {
          if (!cancelled) setDeferredLoaded((value) => ({ ...value, marketing: true }));
        }
      }
      if (!canViewInventory && !cancelled && !deferredLoaded.expiry && activeTab === 'overview') {
        setExpiryAlertsLoading(false);
        setDeferredLoaded((value) => ({ ...value, expiry: true }));
      }
      if (canViewInventory && !cancelled && !deferredLoaded.expiry && activeTab === 'overview') {
        try {
          const result = await api.getFinishedGoodsExpiryAlerts(expiryAlertDays);
          if (!cancelled) {
            setExpiryAlerts(result.alerts || []);
            setDeferredErrors((value) => ({ ...value, expiry: null }));
          }
        } catch (error) {
          console.error('Error loading finished goods expiry alerts:', error);
          if (!cancelled) setDeferredErrors((value) => ({ ...value, expiry: 'Expiry alerts could not be loaded. Check your connection and try again.' }));
        } finally {
          if (!cancelled) {
            setExpiryAlertsLoading(false);
            setDeferredLoaded((value) => ({ ...value, expiry: true }));
          }
        }
      }
    };
    loadDeferred();
    return () => { cancelled = true; };
  }, [activeTab, deferredLoaded, canViewInventory, expiryAlertDays, mfgDateRange, mfgStockSnapshotDate]);

  useEffect(() => {
    if (!canViewReports || !canViewPayments) {
      setPaymentSummary(null);
      setPaymentSummaryError(null);
      return;
    }

    let cancelled = false;
    setPaymentSummary(null);
    setPaymentSummaryError(null);
    const { from, to } = getDashboardDateBounds(salesDateRange);
    api.getPaymentSummary(from!, to!)
      .then((summary) => {
        if (!cancelled) {
          setPaymentSummary(summary);
          setPaymentSummaryError(null);
        }
      })
      .catch((error) => {
        console.error('Error loading dashboard payment summary:', error);
        if (!cancelled) setPaymentSummaryError('Payment totals could not be loaded for this period.');
      });

    return () => { cancelled = true; };
  }, [salesDateRange, canViewReports, canViewPayments]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const sub1 = DeviceEventEmitter.addListener('inventory_updated_event', () => load());
    const sub2 = DeviceEventEmitter.addListener('mfg_stage_updated_event', () => load());
    const sub3 = DeviceEventEmitter.addListener('mfg_batch_created_event', () => load());
    const sub4 = DeviceEventEmitter.addListener('new_web_order_event', () => load());

    return () => {
      sub1.remove();
      sub2.remove();
      sub3.remove();
      sub4.remove();
    };
  }, [load]);

  const onRefresh = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    setRefreshing(true);
    try {
      api.clearCache();
      await api.checkConnection();
      if (!isMountedRef.current) return;
      await load();
    } catch (error) {
      console.error('Error refreshing dashboard:', error);
      if (isMountedRef.current) {
        setDashboardLoadError('Dashboard refresh failed. Check your connection and try again.');
      }
    } finally {
      refreshInFlightRef.current = false;
      if (isMountedRef.current) setRefreshing(false);
    }
  }, [load]);

  const overviewTabs = [
    { id: 'overview' as const, label: 'Overview', icon: 'grid-outline' as const },
    ...(canViewMrAnalytics ? [{ id: 'mr_analytics' as const, label: 'MR & Field', icon: 'people-outline' as const }] : []),
    ...(canViewManufacturingAnalytics ? [{ id: 'manufacturing_analytics' as const, label: 'Manufacturing', icon: 'construct-outline' as const }] : []),
    ...(canViewMarketingAnalytics ? [{ id: 'marketing_analytics' as const, label: 'Marketing ROI', icon: 'megaphone-outline' as const }] : []),
  ];

  const financialSummary = useMemo(
    () => getDashboardFinancialSummary(allSales, allPurchases, allCreditNotes, salesDateRange),
    [allSales, allPurchases, allCreditNotes, salesDateRange]
  );
  const grossProfit = financialSummary.grossProfit;
  const salesPeriodLabel = salesDateRange === 'thisMonth' ? 'This Month' : salesDateRange === 'lastMonth' ? 'Last Month' : 'This Quarter';
  const greetingName = user?.name?.split(' ')[0] || 'Team';
  const todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={styles.container}>
      <WorkspaceHeader
        eyebrow={todayLabel}
        title={`Welcome back, ${greetingName}`}
        subtitle="A focused view of sales, collections and inventory attention — without the clutter."
        actions={[
          ...(perm.can('invoice:create') || perm.can('order:create') ? [{ label: 'New sale', icon: 'add' as const, onPress: () => router.push('/sales-workspace') }] : []),
          ...(perm.can('payment:create') ? [{ label: 'Record payment', icon: 'wallet-outline' as const, onPress: () => router.push('/payments'), variant: 'secondary' as const }] : []),
        ]}
      />
      <WorkspaceTabs tabs={overviewTabs} value={activeTab} onChange={setActiveTab} accessibilityLabel="Dashboard sections" />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      ><WorkspaceTransition value={activeTab}>
        {activeTab === 'overview' ? (
          <View style={{ gap: 28, paddingBottom: 40 }}>
            {!hasLoadedInitialData && !dashboardLoadError ? (
              <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>Loading dashboard data...</Text>
              </View>
            ) : null}
            {dashboardLoadError ? (
              <Panel title="Dashboard data unavailable" subtitle={dashboardLoadError}>
                <TouchableOpacity onPress={() => { void load(); }} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12 }}>
                  <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry loading dashboard</Text>
                </TouchableOpacity>
              </Panel>
            ) : null}
            {workspaceSetupError ? (
              <Panel title="Some dashboard summaries are unavailable" subtitle={workspaceSetupError}>
                <TouchableOpacity onPress={() => { void load(); }} activeOpacity={0.7} style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12 }}>
                  <Text style={{ ...Typography.bodySm, color: colors.primary, fontWeight: '700' }}>Retry summaries</Text>
                </TouchableOpacity>
              </Panel>
            ) : null}
            {hasLoadedInitialData && hasLoadedWorkspaceSetupData && products.length === 0 && contacts.length === 0 && allSales.length === 0 && allChallans.length === 0 ? (
              <Panel
                title="Get your workspace ready"
                subtitle="Start with the essentials. You can add more details and invite your team as your business grows."
              >
                <QuickActionGrid
                  accessibilityLabel="First steps"
                  items={[
                    ...(perm.can('customer:create') ? [{ label: 'Add customers', icon: 'people-outline' as const, onPress: () => router.push('/parties/customers') }] : []),
                    ...(perm.can('product:create') ? [{ label: 'Add products', icon: 'cube-outline' as const, onPress: () => router.push('/products') }] : []),
                    ...(perm.can('invoice:create') || perm.can('order:create') ? [{ label: 'Create a sale', icon: 'cart-outline' as const, onPress: () => router.push('/sales-workspace') }] : []),
                    ...(perm.can('rbac:manage') ? [{ label: 'Manage users', icon: 'people-circle-outline' as const, onPress: () => router.push('/rbac') }] : []),
                  ]}
                />
              </Panel>
            ) : null}
            {canViewReports && canViewInvoices ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm }}>
                <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '700' }}>Financial period (sales & payments):</Text>
                {([
                  { id: 'thisMonth', label: 'This Month' },
                  { id: 'lastMonth', label: 'Last Month' },
                  { id: 'thisQuarter', label: 'This Quarter' },
                ] as { id: DashboardDateRange; label: string }[]).map((option) => (
                  <Pressable
                    key={option.id}
                    onPress={() => setSalesDateRange(option.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${option.label} sales performance window`}
                    accessibilityState={{ selected: salesDateRange === option.id }}
                    style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, backgroundColor: salesDateRange === option.id ? colors.primary : colors.bg.card, borderWidth: 1, borderColor: salesDateRange === option.id ? colors.primary : colors.border }}
                  >
                    <Text style={{ ...Typography.caption, color: salesDateRange === option.id ? '#fff' : colors.text.secondary, fontWeight: '700' }}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md }}>
              {canViewReports && canViewInvoices ? <MetricTile label="Sales revenue" value={`₹${financialSummary.revenue.toLocaleString('en-IN')}`} helper={`Finalized sales invoices · ${salesPeriodLabel}`} icon="trending-up-outline" tone="success" onPress={() => router.push('/invoices/sale')} /> : null}
              {canViewReports && canViewPayments ? <MetricTile label="Collections" value={paymentSummary ? `₹${paymentSummary.received.toLocaleString('en-IN')}` : '—'} helper={paymentSummaryError || `Active customer receipts · ${salesPeriodLabel}`} icon="wallet-outline" tone="success" onPress={() => router.push('/payments')} /> : null}
              {canViewReports && canViewPayments ? <MetricTile label="Vendor payments" value={paymentSummary ? `₹${paymentSummary.made.toLocaleString('en-IN')}` : '—'} helper={paymentSummaryError || `Active vendor payments · ${salesPeriodLabel}`} icon="cash-outline" tone="info" onPress={() => router.push('/payments')} /> : null}
              {canViewReports && canViewCustomers && canViewPayments ? <MetricTile label="Receivables" value={`₹${recInvoice.toLocaleString('en-IN')}`} helper="Current outstanding customer balances" icon="wallet-outline" tone={recInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/ageing')} /> : null}
              {canViewReports && canViewVendors && canViewPayments ? <MetricTile label="Payables" value={`₹${payInvoice.toLocaleString('en-IN')}`} helper="Current outstanding vendor balances" icon="wallet-outline" tone={payInvoice > 0 ? 'warning' : 'success'} onPress={() => router.push('/parties/vendors')} /> : null}
              {canQueryAnalytics && canViewOrders ? <MetricTile label="Active web orders" value={String(stats.activeWebOrdersCount || 0)} helper="Awaiting sales processing" icon="cart-outline" tone={stats.activeWebOrdersCount ? 'info' : 'success'} onPress={() => router.push('/orders')} /> : null}
              {canViewProducts ? <MetricTile label="Stock alerts" value={String(lowStockProds.length)} helper="At or below reorder level" icon="alert-circle-outline" tone={lowStockProds.length ? 'danger' : 'success'} onPress={() => router.push('/products')} /> : null}
            </View>

            {canQueryAnalytics ? <Panel title="Business pulse" subtitle="Secondary signals kept compact so the dashboard stays easy to scan.">
              <View style={styles.pulseRow}>
                <DashboardPulseMetric
                  value={`₹${Number(stats.totalWebSales || 0).toLocaleString('en-IN')}`}
                  label="Website sales"
                  accessibilityLabel={`Website sales ₹${Number(stats.totalWebSales || 0).toLocaleString('en-IN')}`}
                  onPress={canViewOrders ? () => router.push('/orders') : undefined}
                />
                <View style={styles.pulseDivider} />
                <DashboardPulseMetric
                  value={String(stats.completedWebOrdersCount || 0)}
                  label="Completed deliveries"
                  accessibilityLabel={`Completed website deliveries ${stats.completedWebOrdersCount || 0}`}
                  onPress={canViewOrders ? () => router.push('/orders') : undefined}
                />
                <View style={styles.pulseDivider} />
                <DashboardPulseMetric
                  value={String(stats.webQueriesCount || 0)}
                  label="Website enquiries"
                  accessibilityLabel={`Website enquiries ${stats.webQueriesCount || 0}`}
                  onPress={canViewContacts ? () => router.push('/salescrm') : undefined}
                />
                {perm.can('report:view') && canViewInvoices ? <>
                  <View style={styles.pulseDivider} />
                  <DashboardPulseMetric value={`₹${grossProfit.toLocaleString('en-IN')}`} label="Estimated invoice margin" accessibilityLabel={`Estimated invoice margin ₹${grossProfit.toLocaleString('en-IN')} for ${salesPeriodLabel}. Taxable sales less date-effective invoice-derived purchase-rate cost; not reconciled to stock ledger.`} helper={`Taxable sales less date-effective invoice-derived purchase-rate cost · ${salesPeriodLabel} · not reconciled to stock ledger`} onPress={() => router.push('/reports')} />
                </> : null}
                {perm.can('report:view') && canViewInvoices ? <>
                  <View style={styles.pulseDivider} />
                  <DashboardPulseMetric value={`₹${assetValue.toLocaleString('en-IN')}`} label="Net purchase-cost estimate" accessibilityLabel={`Net purchase-cost estimate ₹${assetValue.toLocaleString('en-IN')}. All-time purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption.`} helper="Purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption" onPress={canViewInventory ? () => router.push('/inventories') : undefined} />
                </> : null}
              </View>
            </Panel> : null}

            <View style={styles.quickActionsBar}>
              <Text style={styles.quickActionsLabel}>Quick actions</Text>
              <QuickActionGrid
                items={[
                  ...(perm.can('order:view') || perm.can('invoice:view') || perm.can('quotation:view') ? [{ label: 'Sales', icon: 'cart-outline' as const, onPress: () => router.push('/sales-workspace') }] : []),
                  ...(perm.can('customer:view') ? [{ label: 'Customers', icon: 'people-outline' as const, onPress: () => router.push('/parties/customers') }] : []),
                  ...(perm.can('inventory:view') ? [{ label: 'Products & stock', icon: 'cube-outline' as const, onPress: () => router.push('/inventories') }] : []),
                  ...(perm.can('manufacturing:view') ? [{ label: 'Manufacturing', icon: 'construct-outline' as const, onPress: () => router.push('/manufacturing') }] : []),
                  ...(perm.can('mr:view') ? [{ label: 'My field work', icon: 'today-outline' as const, onPress: () => router.push('/mr-my-day') }] : []),
                  ...(perm.can('report:view') ? [{ label: 'Reports', icon: 'bar-chart-outline' as const, onPress: () => router.push('/reports') }] : []),
                ]}
              />
            </View>

            <View style={styles.chartsFeedRow}>
              {canViewReports && canViewInvoices ? (
                <View style={styles.chartWrapper}>
                  <MonthlySalesWidget width={chartWidth} sales={allSales} />
                </View>
              ) : null}
              {(canViewProducts || canViewInventory) ? (
                <View style={styles.feedWrapper}>
                  <Panel title="Needs Attention" subtitle="Critical operational alerts requiring action." style={{ padding: 0 }}>
                    {canViewProducts ? <LowStockAlerts products={lowStockProds} /> : null}
                    {canViewInventory ? (
                      <>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm }}>
                          <Text style={{ ...Typography.caption, color: colors.text.secondary, fontWeight: '700' }}>Expiry window</Text>
                          {([30, 60, 90] as const).map((days) => (
                            <TouchableOpacity
                              key={days}
                              onPress={() => {
                                if (days === expiryAlertDays) return;
                                setExpiryAlertDays(days);
                                retryDeferredLoad('expiry');
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`Show expiry alerts for the next ${days} days`}
                              accessibilityState={{ selected: expiryAlertDays === days }}
                              style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, borderWidth: 1, borderColor: expiryAlertDays === days ? colors.primary : colors.border, backgroundColor: expiryAlertDays === days ? colors.primary : colors.bg.card }}
                            >
                              <Text style={{ ...Typography.caption, fontWeight: '700', color: expiryAlertDays === days ? '#fff' : colors.text.secondary }}>{days} days</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <ExpiryAlerts alerts={expiryAlerts} loading={expiryAlertsLoading} error={deferredErrors.expiry} onRetry={() => retryDeferredLoad('expiry')} />
                      </>
                    ) : null}
                  </Panel>
                </View>
              ) : null}
            </View>
          </View>
        ) : activeTab === 'mr_analytics' ? (
          <FullMrAnalyticsTab />
        ) : activeTab === 'manufacturing_analytics' ? (
          <FullManufacturingAnalyticsTab
            mfgAnalytics={mfgAnalytics}
            error={deferredErrors.mfg}
            onRetry={() => retryDeferredLoad('mfg')}
            dateRange={mfgDateRange}
            snapshotDate={mfgStockSnapshotDate}
            onSnapshotDateChange={(date) => {
              if (date === mfgStockSnapshotDate) return;
              setMfgStockSnapshotDate(date);
              setMfgAnalytics(null);
              setDeferredErrors((value) => ({ ...value, mfg: null }));
              setDeferredLoaded((value) => ({ ...value, mfg: false }));
            }}
            onDateRangeChange={(range) => {
              if (range === mfgDateRange) return;
              setMfgDateRange(range);
              setMfgAnalytics(null);
              setDeferredErrors((value) => ({ ...value, mfg: null }));
              setDeferredLoaded((value) => ({ ...value, mfg: false }));
            }}
          />
        ) : (
          <DashboardMarketingAnalyticsTab campaigns={campaigns} error={deferredErrors.marketing} onRetry={() => retryDeferredLoad('marketing')} />
        )}
      </WorkspaceTransition></ScrollView>
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg.primary },
  content: { padding: Spacing.lg, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  heading: { ...Typography.display, fontWeight: '700', color: colors.text.primary, marginBottom: 4 },
  subheading: { ...Typography.body, color: colors.text.secondary, marginBottom: Spacing.lg },
  chartLegend: { flexDirection: 'row', justifyContent: 'center', gap: 20, marginTop: Spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },
  legendVal: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '700', marginTop: 2 },
  chartCard: { backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.lg, borderWidth: 0, marginBottom: Spacing.lg },
  chartTitle: { ...Typography.h3, fontWeight: '700', color: colors.text.primary, marginBottom: Spacing.lg },
  sectionTitle: { ...Typography.h3, fontWeight: '700', color: colors.text.primary, marginBottom: Spacing.md },
  activityItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
  activityDot: { width: 9, height: 9, borderRadius: 5, marginTop: 4 },
  activityText: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' },
  activityTime: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
  pulseRow: { flexDirection: 'row', alignItems: 'stretch', flexWrap: 'wrap', gap: 0 },
  pulseItem: { minWidth: 135, flexGrow: 1, flexShrink: 1, paddingVertical: 4, paddingHorizontal: 12 },
  pulseValue: { ...Typography.h3, fontWeight: '700', color: colors.text.primary },
  pulseLabel: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 3 },
  pulseDivider: { width: 1, minHeight: 38, backgroundColor: colors.border, alignSelf: 'center' },
  quickActionsBar: { gap: 8 },
  quickActionsLabel: { ...Typography.caption, fontWeight: '600', color: colors.text.muted },
  chartsFeedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, width: '100%' },
  chartWrapper: { flexGrow: 2, flexShrink: 1, flexBasis: 500 },
  feedWrapper: { flexGrow: 1, flexShrink: 1, flexBasis: 350 },
  iconCircle: { width: 24, height: 24, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
});
