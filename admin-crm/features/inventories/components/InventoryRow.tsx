import { formatDate } from '../../../utils/format';
import { StatusPill } from '../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import React from 'react';
import { View, Pressable, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography, Semibold, Bold, Regular } from '../../../constants/theme';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import StockDisplay from './StockDisplay';
import { DetailCell, DetailText, useDetailTableStyles } from '../../../components/DetailTable';
import { rowKey } from '../../../utils/listKey';
import type { PermissionApi } from '../../../utils/permissions';
import type { LightColors } from '../../../constants/theme';
import type { Product } from '../../../utils/api';
import type { createStyles } from '../inventoryStyles';
import type { CommonStyles } from '../../../constants/commonStyles';
import type { GroupedInventoryItem, GroupedVendorDetail } from '../groupInventoryItems';

type Props = {
  item: GroupedInventoryItem;
  isExpanded: boolean;
  onToggleExpand: () => void;
  isConsolidated: boolean;
  products: Product[];
  colors: typeof LightColors;
  styles: ReturnType<typeof createStyles> & CommonStyles;
  perm: PermissionApi;
  onAddStock: (productId: string) => void;
  onAdjustStock: (entry: GroupedVendorDetail) => void;
  onEditCost: (entry: GroupedVendorDetail) => void;
  onShowLedger: (product: { id: string; name: string; packing?: number; vendorId?: string }) => void;
  formatVendorDisplay: (vendorName?: string) => string;
  getDisplayName: (item: GroupedInventoryItem) => string;
  currentWarehouseName?: string;
};

const InventoryRow = React.memo(({ item, isExpanded, onToggleExpand, isConsolidated, products, colors, styles, perm, onAddStock, onAdjustStock, onEditCost, onShowLedger, formatVendorDisplay, getDisplayName, currentWarehouseName }: Props) => {
  const { width } = useWindowDimensions();
  const detail = useDetailTableStyles();
  const uniqueVendors = Array.from(new Set(item.vendorDetails.map(v => v.vendorName))) as string[];
  const prodMatch = products.find(p => p._id === item.productId);
  const minReorderVal = prodMatch ? (prodMatch.minReorder || 0) : 0;
  const isLowStock = minReorderVal > 0 ? item.totalBoxes <= minReorderVal : item.totalBoxes <= 0;
  const stockQtyText = { ...Typography.bodySm, ...Semibold };
  const warehouseQtyText = { ...Typography.eyebrow, color: colors.text.primary };

  if (width < 768) {
    return (
      <View style={styles.rowCardMobile}>
        <Pressable
          style={({ pressed }) => [
            styles.rowPressable,
            isLowStock ? styles.rowLowStock : (pressed ? styles.rowPressed : null),
          ]}
          onPress={onToggleExpand}
        >
          <View style={styles.rowMobileTop}>
            <View style={styles.rowMobileName}>
              <Text style={styles.bodySmStrong}>{getDisplayName(item)}</Text>
              <Text style={styles.rowHsn}>HSN: {item.hsnCode}</Text>
            </View>
            <Ionicons
              name={isExpanded ? 'chevron-down-circle' : 'chevron-forward-circle'}
              size={20}
              color={colors.primary}
            />
          </View>

          <View style={styles.rowMobileStats}>
            <View>
              <Text style={styles.rowStatLabel}>Stock</Text>
              <StockDisplay qtyBoxes={item.totalBoxes} packing={item.vendorDetails[0]?.packing || 1} textStyle={stockQtyText} />
            </View>
            <View style={styles.rowStatRight}>
              <Text style={styles.rowStatLabel}>Vendors</Text>
              <Text style={styles.rowStatValue} numberOfLines={2}>
                {uniqueVendors.map(v => formatVendorDisplay(v)).join(', ')}
              </Text>
            </View>
          </View>

          {isLowStock && (
            <View style={styles.lowStockPill}>
              <Text style={styles.lowStockPillText}>
                LOW STOCK ({item.totalBoxes}/{minReorderVal})
              </Text>
            </View>
          )}
        </Pressable>

        {isExpanded && (
          <View style={styles.rowMobileExpanded}>
            {item.vendorDetails.map((vd, idx: number) => (
              <View key={rowKey(vd, idx)} style={idx === item.vendorDetails.length - 1 ? styles.vendorBlockLast : styles.vendorBlock}>
                <Text style={styles.breakdownVendorText}>{formatVendorDisplay(vd.vendorName)}</Text>
                <Text style={styles.vendorMeta}>
                  Batch: {vd.batchNo || 'N/A'} • Exp: {vd.expiryDate ? formatDate(vd.expiryDate, 'monthYear') : 'N/A'}
                </Text>
                <View style={styles.vendorMoneyRow}>
                  <Text style={styles.vendorQty}>Stock: {vd.qtyBoxes} Box</Text>
                </View>
                <View style={styles.vendorActions}>
                  {vd._id && (
                    <TouchableOpacity style={[styles.btnSmall, styles.flexFill, { backgroundColor: colors.primary }]} onPress={() => onAdjustStock(vd)}>
                      <Ionicons name="create-outline" size={14} color={colors.onPrimary} />
                      <Text style={styles.btnLabelOnPrimary}>Adjust</Text>
                    </TouchableOpacity>
                  )}
                  {perm.can('inventory:edit') && vd._id && (
                    <TouchableOpacity style={[styles.btnSmall, styles.flexFill, styles.btnSecondarySurface]} onPress={() => onEditCost(vd)}>
                      <Ionicons name="calculator-outline" size={14} color={colors.primary} />
                      <Text style={styles.btnLabelPrimary}>Cost basis</Text>
                    </TouchableOpacity>
                  )}
                  {isConsolidated && perm.can('inventory:edit') && idx === 0 && (
                    <WorkspaceButton label="Restock" icon="add-circle" onPress={() => onAddStock(item.productId)} variant="secondary" style={styles.flexFill} />
                  )}
                </View>
              </View>
            ))}
            <WorkspaceButton label="View ledger" onPress={() => onShowLedger({ id: item.productId, name: getDisplayName(item), packing: item.vendorDetails[0]?.packing, vendorId: item.vendorDetails[0]?.vendorId })} variant="secondary" size="sm" icon="list" />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.rowCard}>
      <Pressable
        style={({ pressed }) => [
          detail.row,
          isLowStock ? styles.rowLowStock : (pressed ? styles.rowPressed : null),
        ]}
        onPress={onToggleExpand}
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        accessibilityLabel={isExpanded ? 'Collapse batch stock' : 'Expand batch stock'}
      >
        <DetailCell style={styles.cellIcon}>
          <Ionicons
            name={isExpanded ? 'chevron-down-circle' : 'chevron-forward-circle'}
            size={18}
            color={colors.primary}
          />
        </DetailCell>

        <DetailCell style={styles.cellProduct}>
          <Text style={styles.bodySmStrong}>{getDisplayName(item)}</Text>
          <View style={styles.productMetaRow}>
            <Text style={styles.rowHsnInline}>HSN: {item.hsnCode}</Text>
            {isLowStock && (
              <View style={styles.lowStockPillInline}>
                <Text style={styles.lowStockPillText}>
                  LOW STOCK ({item.totalBoxes}/{minReorderVal})
                </Text>
              </View>
            )}
          </View>
        </DetailCell>

        <DetailCell style={styles.cellVendors}>
          <DetailText>
            {uniqueVendors.map(v => formatVendorDisplay(v)).join(', ')}
          </DetailText>
        </DetailCell>

        <DetailCell style={styles.cellWarehouses}>
          {isConsolidated ? (
            item.warehouses.map((w, idx: number) => (
              <View key={rowKey(w, idx)} style={[styles.warehouseBadge, styles.warehouseBadgeInline]}>
                <Text style={styles.warehouseBadgeText}>
                  {w.warehouseName}:
                </Text>
                <View style={styles.warehouseBadgeQty}>
                  <StockDisplay qtyBoxes={w.qtyBoxes} packing={item.vendorDetails[0]?.packing || 1} textStyle={warehouseQtyText} />
                </View>
              </View>
            ))
          ) : (
            <StatusPill label={currentWarehouseName} textStyle={styles.warehouseBadgeText} />
          )}
        </DetailCell>

        <DetailCell style={styles.cellTotal} last>
          <StockDisplay
            qtyBoxes={item.totalBoxes}
            packing={item.vendorDetails[0]?.packing || 1}
            textStyle={stockQtyText}
          />
          <Text style={styles.totalCaption}>
            across {item.vendorDetails.length} batch{item.vendorDetails.length !== 1 ? 'es' : ''}
          </Text>
        </DetailCell>
      </Pressable>

      {isExpanded && (
        <View style={styles.expandedBreakdownArea}>
          {item.vendorDetails.length === 0 ? (
            <View style={styles.expandedBreakdownRow}>
              <View style={styles.breakdownIconSpacer} />
              <Pressable
                style={styles.breakdownVendorPress}
                onPress={() => onShowLedger({ id: item.productId, name: getDisplayName(item), vendorId: '' })}
              >
                <Text style={styles.breakdownVendorText}>↳ No Stock History</Text>
              </Pressable>
              <View style={styles.breakdownEmptyCell} />
              <View style={styles.breakdownWarehouseSpacer} />
              <Pressable
                style={styles.breakdownActionPress}
                onPress={() => onShowLedger({ id: item.productId, name: getDisplayName(item), vendorId: '' })}
              >
                <Text style={styles.breakdownQtyText}>0 Boxes</Text>
                <View style={styles.breakdownActionBadge}>
                  <Ionicons name="clipboard-outline" size={10} color={colors.text.secondary} />
                  <Text style={styles.breakdownActionText}>Ledger</Text>
                </View>
              </Pressable>
            </View>
          ) : (
            item.vendorDetails.map((vd, idx: number) => (
              <View
                key={rowKey(vd, idx)}
                style={[
                  styles.expandedBreakdownRow,
                  idx !== item.vendorDetails.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }
                ]}
              >
                <View style={styles.breakdownIconSpacer} />

                <Pressable
                  style={styles.breakdownVendorPress}
                  onPress={() => onShowLedger({ id: item.productId, name: `${getDisplayName(item)} (${vd.vendorName})`, packing: vd.packing, vendorId: vd.vendorId })}
                >
                  <Text style={styles.breakdownVendorText}>↳ {formatVendorDisplay(vd.vendorName)}</Text>
                  <Text style={styles.breakdownPackingText}>Packing: {vd.packing} Pcs/Box</Text>
                  {vd.batchNo ? (
                    <View style={styles.breakdownBatchRow}>
                      <Text style={styles.breakdownBatchText}>
                        Batch: {vd.batchNo}
                      </Text>
                      {vd.manufacturingUnitName ? (
                        <View style={styles.breakdownUnitPill}>
                          <Text style={styles.breakdownUnitText}>
                            {vd.manufacturingUnitName}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  {(vd.mfgDate || vd.expiryDate) ? (() => {
                    const now = new Date();
                    const expDate = vd.expiryDate ? new Date(vd.expiryDate) : null;
                    const daysLeft = expDate ? Math.floor((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : null;
                    const expiryColor = daysLeft === null ? colors.text.muted
                      : daysLeft < 0 ? colors.danger
                      : daysLeft <= 30 ? colors.warning
                      : daysLeft <= 90 ? colors.info
                      : colors.text.muted;
                    const expiryLabel = daysLeft === null ? ''
                      : daysLeft < 0 ? '  EXPIRED'
                      : daysLeft <= 30 ? `  ${daysLeft}d left`
                      : daysLeft <= 90 ? ` (${daysLeft}d)`
                      : '';
                    return (
                      <Text style={[styles.breakdownExpiryText, { color: expiryColor, ...(daysLeft !== null && daysLeft <= 30 ? Bold : Regular) }]}>
                        {vd.mfgDate ? `Mfg: ${formatDate(vd.mfgDate)}` : ''}
                        {vd.mfgDate && vd.expiryDate ? ' | ' : ''}
                        {vd.expiryDate ? `Exp: ${formatDate(vd.expiryDate)}${expiryLabel}` : ''}
                      </Text>
                    );
                  })() : null}
                </Pressable>

                <View style={styles.breakdownEmptyCell} />

                <View style={styles.breakdownWarehousesCell}>
                  {isConsolidated ? (
                    vd.warehouses.map((w, wIdx: number) => (
                      <View key={wIdx} style={[styles.warehouseBadge, styles.warehouseBadgeAccent]}>
                        <Text style={styles.warehouseBadgeAccentText}>
                          {w.warehouseName}:
                        </Text>
                        <View style={styles.warehouseBadgeQty}>
                          <StockDisplay qtyBoxes={w.qtyBoxes} packing={vd.packing} textStyle={styles.warehouseBadgeAccentText} />
                        </View>
                      </View>
                    ))
                  ) : (
                    <>
                      {vd.warehouses.map((wh, wIdx: number) => (
                        <StatusPill key={wIdx} label={wh.warehouseName} textStyle={styles.warehouseBadgeText} />
                      ))}
                      {perm.can('inventory:edit') && (
                        <WorkspaceButton label="Adjust stock" onPress={() => onAdjustStock(vd)} variant="secondary" icon="options-outline" />
                      )}
                      {perm.can('inventory:edit') && vd._id && (
                        <WorkspaceButton label="Cost basis" onPress={() => onEditCost(vd)} variant="secondary" icon="calculator-outline" />
                      )}
                    </>
                  )}
                </View>

                <Pressable
                  style={styles.breakdownActionPress}
                  onPress={() => onShowLedger({ id: item.productId, name: `${getDisplayName(item)} (${vd.vendorName})`, packing: vd.packing, vendorId: vd.vendorId })}
                >
                  <View>
                    <StockDisplay
                      qtyBoxes={vd.qtyBoxes}
                      packing={vd.packing}
                      textStyle={stockQtyText}
                    />
                    <Text style={styles.totalCaption}>Subtotal</Text>
                  </View>
                  <View style={styles.breakdownActionBadge}>
                    <Ionicons name="clipboard-outline" size={10} color={colors.text.secondary} />
                    <Text style={styles.breakdownActionText}>Ledger</Text>
                  </View>
                </Pressable>
              </View>
            ))
          )}
        </View>
      )}
    </View>
  );
}, (prev, next) => {
  return prev.isExpanded === next.isExpanded && prev.item.totalBoxes === next.item.totalBoxes && prev.item.productId === next.item.productId && prev.isConsolidated === next.isConsolidated;
});

export default InventoryRow;
