import { View } from 'react-native';
import { AppText as Text } from '../../../components/AppText';
import { DataTable } from '../../../components/DataTable';
import { EmptyState, WorkspaceError } from '../../../components/WorkspacePrimitives';
import { Money } from '../../../components/Money';
import { DetailCell, DetailRow, DetailText, useDetailTableStyles } from '../../../components/DetailTable';
import { Semibold } from '../../../constants/theme';
import { formatMoneyAuto } from '../../../utils/format';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import type { DeadStockItem } from '../../../utils/api';

type DeadStockTableProps = {
  items: DeadStockItem[];
  error: string | null;
  loading: boolean;
  refreshing: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onRefresh: () => void;
  onLoadMore: () => void;
  onRetry: () => void;
};

/** Products with no stock movement, with the totals row the report needs. */
export function DeadStockTable({ items, error, loading, refreshing, hasMore, loadingMore, onRefresh, onLoadMore, onRetry }: DeadStockTableProps) {
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();
  const { colors } = useTheme();

  return (
    <View style={styles.tableSection}>
      {error ? <WorkspaceError message={error} onRetry={onRetry} /> : null}
      <DataTable 
        data={items} 
        keyExtractor={(item: DeadStockItem) => `${item.productId}:${item.warehouseId}`} 
        minWidth={900} 
        isRefreshing={refreshing}
        isLoading={loading}
        onRefresh={onRefresh}
        onLoadMore={onLoadMore}
        hasMore={hasMore}
        isLoadingMore={loadingMore}
        ListEmptyComponent={error ? null : (
          <EmptyState
            icon="checkmark-circle-outline"
            title="No dead stock"
            message="All products have active stock movement."
          />
        )}
        columns={[
          {
            key: 'product',
            title: 'Product',
            flex: 2.5,
            render: (item: DeadStockItem) => (
              <View>
                <DetailText strong>{item.productName}</DetailText>
                <Text style={styles.deadStockSku}>SKU: {item.productSku} · Size: {item.size}</Text>
              </View>
            )
          },
          {
            key: 'warehouse',
            title: 'Warehouse',
            flex: 1.8,
            render: (item: DeadStockItem) => (
              <DetailText>{item.warehouseName}</DetailText>
            )
          },
          {
            key: 'qty',
            title: 'Qty (Boxes)',
            flex: 1.2,
            align: 'right',
            render: (item: DeadStockItem) => (
              <DetailText strong>{item.qtyBoxes}</DetailText>
            )
          },
          {
            key: 'stockValue',
            title: 'Stock Value (₹)',
            flex: 1.5,
            align: 'right',
            render: (item: DeadStockItem) => (
              <Money value={item.stockValue} compact style={[detail.cellText, { color: colors.success, ...Semibold }]} />
            )
          },
          {
            key: 'inactiveDays',
            title: 'Inactive Days',
            flex: 1.2,
            align: 'right',
            render: (item: DeadStockItem) => (
              <DetailText tone="danger" strong>{item.daysSinceMovement} Days</DetailText>
            )
          }
        ]}
      />

          {items.length > 0 ? (
            <DetailRow style={styles.deadStockSummaryRow}>
              <DetailCell style={styles.cellProduct}>
                <Text style={styles.deadStockSummaryText}>Total dead stock</Text>
              </DetailCell>
              <DetailCell style={styles.cellVendors} />
              <DetailCell style={styles.cellTotal}>
                <Text style={styles.deadStockSummaryValue}>
                  {items.reduce((s, a) => s + a.qtyBoxes, 0)}
                </Text>
              </DetailCell>
              <DetailCell style={styles.deadStockValueCell}>
                <Text style={styles.deadStockSummaryValue}>
                  {formatMoneyAuto(items.reduce((s, a) => s + a.stockValue, 0))}
                </Text>
              </DetailCell>
              <DetailCell style={styles.deadStockTailCell} last />
            </DetailRow>
          ) : null}
    </View>
  );
}
