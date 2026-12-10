import { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Text as SvgText, Line, Defs, LinearGradient, Stop, Rect, G } from 'react-native-svg';
import { AppText as Text } from '../AppText';
import { useTheme, useStyles } from '../../utils/themeContext';
import { Spacing, Radius, Shadows, Typography, LightColors } from '../../constants/theme';
import { getMonthlySalesByFinancialYear } from '../../utils/dashboardFinancials';
import type { Invoice } from '../../utils/api';

const createDashboardFinancialStyles = (colors: typeof LightColors) => StyleSheet.create({
  chartCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md },
  chartTitle: { ...Typography.h3, fontWeight: '700', color: colors.text.primary, marginBottom: Spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { ...Typography.caption, color: colors.text.secondary, fontWeight: '600' },
  legendVal: { ...Typography.bodySm, color: colors.text.primary, fontWeight: '700', marginTop: 2 },
});

export function MonthlySalesWidget({ width, sales }: { width: number; sales: Invoice[] }) {
  const { colors, themeMode } = useTheme();
  const styles = useStyles(createDashboardFinancialStyles);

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



export function RadialOverviewChart({ width, recInvoice, recCash, payInvoice, payCash }: { width: number; recInvoice: number; recCash: number; payInvoice: number; payCash: number }) {
  const { colors, themeMode } = useTheme();
  const styles = useStyles(createDashboardFinancialStyles);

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

