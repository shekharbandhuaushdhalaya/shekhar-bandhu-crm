import { useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import Svg, { Text as SvgText, Line, Rect, G } from 'react-native-svg';
import { AppText as Text } from '../AppText';
import { useTheme, useStyles } from '../../utils/themeContext';
import { Spacing, Radius, Typography, LightColors, Semibold } from '../../constants/theme';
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
});

const fyLabel = (startYear: number) => `FY ${startYear}-${String(startYear + 1).slice(-2)}`;

const FY_MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

/**
 * The chart is presentational: `GET /dashboard/financials` answers the twelve monthly
 * totals and the years that have a finalized sale, so the widget no longer receives the
 * invoice book and no longer derives a financial year from a local `getMonth()`.
 */
export function MonthlySalesWidget({ width, values, fy, availableFys, onSelectFy }: {
  width: number;
  values: number[];
  fy: number;
  availableFys: number[];
  onSelectFy: (fy: number) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(createDashboardFinancialStyles);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const fyOptions = availableFys.length ? availableFys : [fy];
  const activeFY = fyLabel(fy);
  const invoiceSales = values;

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
          options={fyOptions.map(year => ({ id: String(year), label: fyLabel(year) }))}
          selectedId={String(fy)}
          onSelect={id => {
            onSelectFy(Number(id));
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
        {FY_MONTHS.map((monthName, idx) => {
          const centerX = padX + (idx / 12) * gW + (gW / 12) / 2;
          
          // Invoice Bar (Pakka)
          const invVal = invoiceSales[idx];
          const invH = (Math.max(invVal, 0) / maxVal) * gH;
          const invX = centerX - barWidth / 2;
          const invY = padY + gH - invH;

          return (
            <G key={rowKey(monthName, idx)}>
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
                {monthName}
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
