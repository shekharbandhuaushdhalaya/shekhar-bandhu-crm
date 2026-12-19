import { useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import Svg, { Text as SvgText, Line, Rect, G } from 'react-native-svg';
import { AppText as Text } from '../AppText';
import { useTheme, useStyles } from '../../utils/themeContext';
import { Spacing, Radius, Typography, LightColors, Semibold } from '../../constants/theme';
import { getMonthlySalesByFinancialYear } from '../../utils/dashboardFinancials';
import type { Invoice } from '../../utils/api';
import { rowKey } from '../../utils/listKey';
import { Money } from '../Money';
import { FilterDropdown } from '../FilterDropdown';

const createDashboardFinancialStyles = (colors: typeof LightColors) => StyleSheet.create({
  chartCard: { padding: Spacing.lg, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.card },
  chartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg },
  chartTitle: { ...Typography.h3, ...Semibold, color: colors.text.primary },
  chartScroll: { width: '100%' },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.lg, marginTop: Spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  legendDot: { width: 10, height: 10, borderRadius: Radius.sm },
  legendVal: { ...Typography.bodySm, color: colors.text.primary, ...Semibold, marginTop: Spacing.xs },
});

export function MonthlySalesWidget({ width, sales }: { width: number; sales: Invoice[] }) {
  const { colors } = useTheme();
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

  // The newest year in the list is the default; picking another only overwrites the choice.
  const activeFY = selectedFY || availableYears[0] || currentFY;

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
  const startYear = match ? parseInt(match[1], 10) : currentFYStart;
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
      <View style={styles.chartHeader}>
        <Text style={styles.chartTitle}>Monthly sales breakdown</Text>
        <FilterDropdown
          label={activeFY}
          open={isDropdownOpen}
          onToggle={() => setIsDropdownOpen(!isDropdownOpen)}
          options={availableYears.map(fy => ({ id: fy, label: fy }))}
          selectedId={activeFY}
          onSelect={fy => {
            setSelectedFY(fy);
            setIsDropdownOpen(false);
          }}
          accessibilityLabel={`Financial year: ${activeFY}`}
          variant="bordered"
          width={110}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chartScroll}>
        <Svg width={chartWidth} height={height}>
        {/* Y Axis Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = padY + gH - (ratio * gH);
          return (
            <G key={rowKey(ratio, i)}>
              <SvgText x={padX - 8} y={y + 4} fill={colors.text.muted} fontSize={9} textAnchor="end">
                <Money value={ratio * maxVal} abbreviate />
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
            <G key={rowKey(m, idx)}>
              {/* Invoice Rect */}
              {invVal > 0 && (
                <Rect
                  x={invX}
                  y={invY}
                  width={barWidth}
                  height={invH}
                  fill={colors.primary}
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
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
          <Text style={styles.captionSecondary}>Sales revenue</Text>
        </View>
      </View>
    </View>
  );
}
