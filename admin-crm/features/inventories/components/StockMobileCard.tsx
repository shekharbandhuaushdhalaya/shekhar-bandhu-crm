import { AppText as Text } from '../../../components/AppText';
import { View } from 'react-native';
import StockDisplay from './StockDisplay';
import type { createStyles } from '../inventoryStyles';
import { WorkspaceButton } from '../../../components/WorkspaceButton';

type InventoryCardItem = {
  productId: string;
  totalBoxes: number;
  productType?: string;
  vendorName?: string;
  warehouses: { warehouseName?: string }[];
};

type Props = {
  item: InventoryCardItem;
  styles: ReturnType<typeof createStyles>;
  canEdit: boolean;
  canViewValue: boolean;
  onAddStock: (productId: string) => void;
  onShowLedger: (product: { id: string; name: string }) => void;
  getDisplayName: (item: InventoryCardItem) => string;
  formatVendorDisplay: (vendor?: string) => string;
};

export default function StockMobileCard({ item, styles, canEdit, canViewValue, onAddStock, onShowLedger, getDisplayName, formatVendorDisplay }: Props) {
  return (
    <View style={styles.mobileCard}>
      <View style={styles.mobileCardTop}>
        <Text style={styles.mobileCardTitle} numberOfLines={1}>
          {getDisplayName(item)}
        </Text>
        <StockDisplay qtyBoxes={item.totalBoxes} />
      </View>
      <View style={styles.mobileCardMetaRow}>
        <Text style={styles.mobileCardMeta}>
          {item.productType} • {formatVendorDisplay(item.vendorName)}
        </Text>
        <Text style={styles.mobileCardMeta}>
          {item.warehouses.length} Godown(s)
        </Text>
      </View>
      <View style={styles.mobileCardActions}>
        {canEdit && (
          <WorkspaceButton label="+ Add Stock" onPress={() => onAddStock(item.productId)} variant="secondary" />
        )}
        {canViewValue && (
          <WorkspaceButton label="Ledger" onPress={() => onShowLedger({ id: item.productId, name: getDisplayName(item) })} variant="secondary" />
        )}
      </View>
    </View>
  );
}
