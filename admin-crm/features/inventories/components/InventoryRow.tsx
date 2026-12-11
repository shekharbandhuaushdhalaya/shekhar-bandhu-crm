import { formatDate } from '../../../utils/format';
import { StatusPill } from '../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppText as Text } from '../../../components/AppText';
import React from 'react';
import { View, Pressable, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { createStyles } from '../inventoryStyles';
import StockDisplay from './StockDisplay';

const InventoryRow = React.memo(({ item, isExpanded, onToggleExpand, isConsolidated, products, colors, styles, perm, onAddStock, onAdjustStock, onEditCost, onShowLedger, formatVendorDisplay, getDisplayName, currentWarehouseName }: any) => {
  const { width } = useWindowDimensions();
  const uniqueVendors = Array.from(new Set(item.vendorDetails.map((v: any) => v.vendorName))) as string[];
  const prodMatch = products.find((p: any) => p._id === item.productId);
  const minReorderVal = prodMatch ? (prodMatch.minReorder || 0) : 0;
  const isLowStock = minReorderVal > 0 ? item.totalBoxes <= minReorderVal : item.totalBoxes <= 0;

  if (width < 768) {
    return (
      <View style={[styles.expandableGroupContainer, { marginHorizontal: Spacing.md, marginTop: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }]}>
        <Pressable
          style={({ pressed }) => [
            { padding: Spacing.md, backgroundColor: isLowStock ? colors.warning + '12' : (pressed ? colors.bg.secondary : colors.bg.card) }
          ]}
          onPress={onToggleExpand}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, paddingRight: Spacing.sm }}>
              <Text style={styles.primaryText}>{getDisplayName(item)}</Text>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xs }}>HSN: {item.hsnCode}</Text>
            </View>
            <Ionicons 
              name={isExpanded ? 'chevron-down-circle' : 'chevron-forward-circle'} 
              size={20} 
              color={colors.primary} 
            />
          </View>
          
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.sm, flexWrap: 'wrap', gap: Spacing.sm }}>
            <View>
              <Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>STOCK</Text>
              <StockDisplay qtyBoxes={item.totalBoxes} packing={item.vendorDetails[0]?.packing || 1} textStyle={{ ...Typography.bodySm, fontWeight: '600' }} />
            </View>
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Vendors</Text>
              <Text style={{ ...Typography.bodySm, textAlign: 'right' }} numberOfLines={2}>
                {uniqueVendors.map(v => formatVendorDisplay(v)).join(', ')}
              </Text>
            </View>
          </View>

          {isLowStock && (
            <View style={{ backgroundColor: colors.warning + '20', borderColor: colors.warning + '60', borderWidth: 1, paddingHorizontal: Spacing.tight, paddingVertical: Spacing.xs, borderRadius: Radius.xs, marginTop: Spacing.sm, alignSelf: 'flex-start' }}>
              <Text style={{ ...Typography.eyebrow, color: colors.warning }}>
                 LOW STOCK ({item.totalBoxes}/{minReorderVal})
              </Text>
            </View>
          )}
        </Pressable>
        {isExpanded && (
          <View style={[styles.expandedContent, { borderTopWidth: 1, borderTopColor: colors.border, padding: Spacing.md }]}>
            {/* Same expanded content but customized for mobile */}
            {item.vendorDetails.map((vd: any, idx: number) => (
              <View key={idx} style={{ marginBottom: Spacing.md, paddingBottom: Spacing.md, borderBottomWidth: idx === item.vendorDetails.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600' }}>{formatVendorDisplay(vd.vendorName)}</Text>
                <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginTop: Spacing.xxs }}>
                  Batch: {vd.batchNo || 'N/A'} • Exp: {vd.expiryDate ? formatDate(vd.expiryDate, 'monthYear') : 'N/A'}
                </Text>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.xs }}>
                  <Text style={{ ...Typography.caption, color: colors.success }}>MRP: ₹{vd.mrp}</Text>
                  <Text style={{ ...Typography.caption }}>Stock: {vd.qtyBoxes} Box</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: Spacing.tight, marginTop: Spacing.sm }}>
                  <TouchableOpacity style={[styles.btnSmall, { backgroundColor: colors.primary, flex: 1 }]} onPress={() => onAdjustStock(vd)}>
                    <Ionicons name="create-outline" size={14} color={colors.onPrimary} />
                    <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600', textAlign: 'center' }}>Adjust</Text>
                  </TouchableOpacity>
                  {perm.can('inventory:edit') && vd._id && (
                    <TouchableOpacity style={[styles.btnSmall, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, flex: 1 }]} onPress={() => onEditCost(vd)}>
                      <Ionicons name="calculator-outline" size={14} color={colors.primary} />
                      <Text style={{ ...Typography.eyebrow, color: colors.primary, fontWeight: '600', textAlign: 'center' }}>Cost basis</Text>
                    </TouchableOpacity>
                  )}
                  {isConsolidated && perm.can('inventory:edit') && idx === 0 && (
                    <WorkspaceButton label="Restock" icon="add-circle" onPress={() => onAddStock(item.productId)} variant="secondary" style={{ flex: 1 }} />
                  )}
                </View>
              </View>
            ))}
            <TouchableOpacity style={[styles.btnSmall, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' }]} onPress={() => onShowLedger({ id: item.productId, name: getDisplayName(item), packing: item.vendorDetails[0]?.packing, vendorId: item.vendorDetails[0]?.vendorId })}>
              <Ionicons name="list" size={14} color={colors.text.primary} />
              <Text style={{ ...Typography.eyebrow, color: colors.text.primary, fontWeight: '600' }}>View Ledger</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.expandableGroupContainer, { borderLeftWidth: 4, borderLeftColor: isLowStock ? colors.warning : 'transparent' }]}>
      <Pressable
        style={({ pressed }) => [
          styles.tableBodyRow,
          isLowStock ? { backgroundColor: colors.warning + '12' } : (pressed ? { backgroundColor: colors.bg.secondary } : {})
        ]}
        onPress={onToggleExpand}
      >
        <View style={[styles.tableCellContainer, { width: 40, alignItems: 'center', justifyContent: 'center' }]}>
          <Ionicons 
            name={isExpanded ? 'chevron-down-circle' : 'chevron-forward-circle'} 
            size={18} 
            color={colors.primary} 
          />
        </View>

        <View style={[styles.tableCellContainer, { flex: 2.5 }]}>
          <Text style={styles.primaryText}>{getDisplayName(item)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, flexWrap: 'wrap', marginTop: Spacing.xxs }}>
            <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>HSN: {item.hsnCode}</Text>
            {isLowStock && (
              <View style={{ backgroundColor: colors.warning + '20', borderColor: colors.warning + '60', borderWidth: 1, paddingHorizontal: Spacing.tight, paddingVertical: 1, borderRadius: Radius.xs }}>
                <Text style={{ ...Typography.eyebrow, color: colors.warning }}>
                   LOW STOCK ({item.totalBoxes}/{minReorderVal})
                </Text>
              </View>
            )}
          </View>
        </View>

        <View style={[styles.tableCellContainer, { flex: 1.8 }]}>
          <Text style={styles.tableCell} numberOfLines={1}>
            {uniqueVendors.map(v => formatVendorDisplay(v)).join(', ')}
          </Text>
        </View>

        <View style={[styles.tableCellContainer, { flex: 2.2, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.tight }]}>
          {isConsolidated ? (
            item.warehouses.map((w: any, idx: number) => (
              <View key={idx} style={[styles.warehouseBadge, { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.xxs }]}>
                <Text style={styles.warehouseBadgeText}>
                  {w.warehouseName}: 
                </Text>
                <View style={{ marginLeft: Spacing.xs }}>
                  <StockDisplay qtyBoxes={w.qtyBoxes} packing={item.vendorDetails[0]?.packing || 1} textStyle={{ ...Typography.eyebrow, color: colors.text.primary }} />
                </View>
              </View>
            ))
          ) : (
            <StatusPill  label={<>
                {currentWarehouseName}
              </>} textStyle={styles.warehouseBadgeText} />
          )}
        </View>

        <View style={[styles.tableCellContainer, { flex: 1.2, borderRightWidth: 0 }]}>
          <StockDisplay 
            qtyBoxes={item.totalBoxes} 
            packing={item.vendorDetails[0]?.packing || 1} 
            textStyle={{ ...Typography.bodySm, fontWeight: '600' }} 
          />
          <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs }}>
            across {item.vendorDetails.length} batch{item.vendorDetails.length !== 1 ? 'es' : ''}
          </Text>
        </View>
      </Pressable>

      {isExpanded && (
        <View style={styles.expandedBreakdownArea}>
          {item.vendorDetails.length === 0 ? (
            <View style={styles.expandedBreakdownRow}>
              <View style={{ width: 40 }} />
              <Pressable
                style={{ flex: 2.5, paddingLeft: Spacing.snug }}
                onPress={() => onShowLedger({ id: item.productId, name: getDisplayName(item), vendorId: '' })}
              >
                <Text style={styles.breakdownVendorText}>↳ No Stock History</Text>
              </Pressable>
              <View style={{ flex: 1.8 }} />
              <View style={{ flex: 2.2 }} />
              <Pressable
                style={{ flex: 1.2, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: Spacing.sm }}
                onPress={() => onShowLedger({ id: item.productId, name: getDisplayName(item), vendorId: '' })}
              >
                <View>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>0 Boxes</Text>
                </View>
                <View style={styles.breakdownActionBadge}>
                  <Ionicons name="clipboard-outline" size={10} color={colors.text.secondary} />
                  <Text style={styles.breakdownActionText}>Ledger</Text>
                </View>
              </Pressable>
            </View>
          ) : (
            item.vendorDetails.map((vd: any, idx: number) => (
              <View
                key={idx}
                style={[
                  styles.expandedBreakdownRow,
                  idx !== item.vendorDetails.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border + '30' }
                ]}
              >
                <View style={{ width: 40 }} />

                <Pressable
                  style={{ flex: 2.5, paddingLeft: Spacing.snug }}
                  onPress={() => onShowLedger({ id: item.productId, name: `${getDisplayName(item)} (${vd.vendorName})`, packing: vd.packing, vendorId: vd.vendorId })}
                >
                  <Text style={styles.breakdownVendorText}>↳ {formatVendorDisplay(vd.vendorName)}</Text>
                  <Text style={styles.breakdownPackingText}>Packing: {vd.packing} Pcs/Box</Text>
                  {vd.batchNo ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, flexWrap: 'wrap', marginTop: Spacing.xxs }}>
                      <Text style={[styles.breakdownPackingText, { color: colors.warning, fontWeight: '600' }]}>
                        Batch: {vd.batchNo}
                      </Text>
                      {vd.manufacturingUnitName ? (
                        <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: Spacing.tight, paddingVertical: 1, borderRadius: Radius.xs }}>
                          <Text style={{ ...Typography.eyebrow, color: colors.primary }}>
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
                      <Text style={{ ...Typography.eyebrow, color: expiryColor, marginTop: Spacing.xxs, fontWeight: daysLeft !== null && daysLeft <= 30 ? '700' : '400' }}>
                        {vd.mfgDate ? `Mfg: ${formatDate(vd.mfgDate)}` : ''}
                        {vd.mfgDate && vd.expiryDate ? ' | ' : ''}
                        {vd.expiryDate ? `Exp: ${formatDate(vd.expiryDate)}${expiryLabel}` : ''}
                      </Text>
                    );
                  })() : null}
                </Pressable>

                <View style={{ flex: 1.8 }} />

                <View style={{ flex: 2.2, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.tight, justifyContent: 'flex-start', alignItems: 'center' }}>
                  {isConsolidated ? (
                    vd.warehouses.map((w: any, wIdx: number) => (
                      <View key={wIdx} style={[styles.warehouseBadge, { backgroundColor: colors.primary + '08', borderColor: colors.primary + '20', flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.xxs }]}>
                        <Text style={[styles.warehouseBadgeText, { color: colors.primary }]}>
                          {w.warehouseName}: 
                        </Text>
                        <View style={{ marginLeft: Spacing.xs }}>
                          <StockDisplay qtyBoxes={w.qtyBoxes} packing={vd.packing} textStyle={{ ...Typography.eyebrow, color: colors.primary }} />
                        </View>
                      </View>
                    ))
                  ) : (
                    <>
                      {vd.warehouses.map((wh: any, wIdx: number) => (
                        <StatusPill key={wIdx} label={<>
                            {wh.warehouseName}
                          </>} textStyle={styles.warehouseBadgeText} />
                      ))}
                      {perm.can('inventory:edit') && (
                        <TouchableOpacity
                          style={styles.actionBtnSecondary}
                          onPress={() => onAdjustStock(vd)}
                        >
                          <Ionicons name="options-outline" size={14} color={colors.primary} />
                          <Text style={styles.actionBtnSecondaryText}>Adjust Stock</Text>
                        </TouchableOpacity>
                      )}
                      {perm.can('inventory:edit') && vd._id && (
                        <TouchableOpacity
                          style={styles.actionBtnSecondary}
                          onPress={() => onEditCost(vd)}
                        >
                          <Ionicons name="calculator-outline" size={14} color={colors.primary} />
                          <Text style={styles.actionBtnSecondaryText}>Cost Basis</Text>
                        </TouchableOpacity>
                      )}
                    </>
                  )}
                </View>

                <Pressable
                  style={{ flex: 1.2, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: Spacing.sm }}
                  onPress={() => onShowLedger({ id: item.productId, name: `${getDisplayName(item)} (${vd.vendorName})`, packing: vd.packing, vendorId: vd.vendorId })}
                >
                  <View>
                    <StockDisplay 
                      qtyBoxes={vd.qtyBoxes} 
                      packing={vd.packing} 
                      textStyle={{ ...Typography.bodySm, fontWeight: '600' }} 
                    />
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Subtotal</Text>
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
