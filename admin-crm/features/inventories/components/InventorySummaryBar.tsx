import { View } from 'react-native';
import { AppText as Text } from '../../../components/AppText';
import { formatNumber } from '../../../utils/format';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';

export function InventorySummaryBar({
  totalWarehouses,
  totalStockPieces,
  uniqueItemsCount,
}: {
  totalWarehouses: number;
  totalStockPieces: number;
  uniqueItemsCount: number;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <View style={styles.summaryBar}>
      <View style={styles.summaryItem}>
        <Text style={styles.summaryLabel}>Total warehouses</Text>
        <Text style={styles.summaryValue}>{totalWarehouses}</Text>
      </View>
      <View style={styles.summaryDivider} />
      <View style={styles.summaryItem}>
        <Text style={styles.summaryLabel}>Active stock</Text>
        <Text style={[styles.summaryValue, { color: totalStockPieces < 0 ? colors.danger : colors.success }]}>
          {formatNumber(totalStockPieces)} Pcs
        </Text>
      </View>
      <View style={styles.summaryDivider} />
      <View style={styles.summaryItem}>
        <Text style={styles.summaryLabel}>Unique items</Text>
        <Text style={styles.summaryValue}>{uniqueItemsCount}</Text>
      </View>
    </View>
  );
}
