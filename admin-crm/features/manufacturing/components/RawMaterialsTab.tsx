import { formatDate } from '../../../utils/format';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import React from 'react';
import { View, Platform } from 'react-native';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { Radius, Spacing } from '../../../constants/theme';

interface Props {
  expiryAlerts: any[];
  manufacturingUnits: any[];
  mfgUnitFilter: string;
  setMfgUnitFilter: (v: string) => void;
  materialSearch: string;
  setMaterialSearch: (v: string) => void;
  stockFilter: 'all' | 'low' | 'in_stock';
  setStockFilter: (v: 'all' | 'low' | 'in_stock') => void;
  filteredMaterials: any[];
  isDesktop: boolean;
  isIntegerQty: (unit: string, category: string) => boolean;
  onEditMaterial: (rm: any) => void;
  onTraceMaterial: (rm: any) => void;
  onDeleteMaterial: (rm: any) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  materialsPage?: number;
  materialsTotalPages?: number;
  onLoadMore?: () => void;
}

const RawMaterialsTab = React.memo(function RawMaterialsTab({
  expiryAlerts, manufacturingUnits, mfgUnitFilter, setMfgUnitFilter,
  materialSearch, setMaterialSearch, stockFilter, setStockFilter,
  filteredMaterials, isDesktop, isIntegerQty, onEditMaterial, onTraceMaterial, onDeleteMaterial,
  loadingMore
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
    <View style={styles.tabContent}>
      {/* Expiry Alerts Warning Card */}
      {expiryAlerts.length > 0 && (
        <View style={[styles.card, { borderColor: colors.danger, backgroundColor: colors.danger + '08', marginBottom: Spacing.md }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.sm }}>
            <Ionicons name="warning" size={18} color={colors.danger} />
            <Text style={{ ...Typography.bodySm, color: colors.danger, fontWeight: '600' }}>
              Near Expiry Warning ({expiryAlerts.length} Batches)
            </Text>
          </View>
          {expiryAlerts.map(alert => (
            <View key={alert._id} style={{ paddingVertical: Spacing.tight, borderBottomWidth: 0.5, borderBottomColor: colors.border }}>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                 {alert.rawMaterialId && typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId.name : 'Unknown Material'}
              </Text>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xxs }}>
                Batch: <Text style={{ fontWeight: '600' }}>{alert.batchNo}</Text> • Stock: {(() => {
                  const r = alert.rawMaterialId && typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId : null;
                  return r && isIntegerQty(r.unit, r.category) ? alert.qty.toFixed(0) : alert.qty.toFixed(2);
                })()} {alert.rawMaterialId && typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId.unit : ''} • Expires on: <Text style={{ color: colors.danger, fontWeight: '600' }}>{formatDate(alert.expiryDate!)}</Text>
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* At-a-glance stock health; values follow the active unit/search/status filters. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.snug, marginBottom: Spacing.compact }}>
        {[
          { label: 'Materials', value: filteredMaterials.length, icon: 'layers-outline', color: colors.primary },
          { label: 'Low stock', value: filteredMaterials.filter(rm => (rm.stockLevel || 0) < (rm.minReorder || 0)).length, icon: 'alert-circle-outline', color: colors.warning },
          { label: 'In stock', value: filteredMaterials.filter(rm => (rm.stockLevel || 0) > 0).length, icon: 'checkmark-circle-outline', color: colors.success },
          { label: 'Near expiry', value: expiryAlerts.length, icon: 'time-outline', color: expiryAlerts.length ? colors.danger : colors.text.muted },
        ].map(item => (
          <View key={item.label} style={{ flexGrow: 1, flexBasis: isDesktop ? 145 : '42%', minWidth: 125, padding: Spacing.compact, borderRadius: Radius.md, backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
              <Ionicons name={item.icon as any} size={15} color={item.color} />
              <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, fontWeight: '600' }}>{item.label}</Text>
            </View>
            <Text style={{ ...Typography.h2, color: item.color, fontWeight: '600', marginTop: 5 }}>{item.value}</Text>
          </View>
        ))}
      </View>

      {/* Unified raw-material stock and batch breakdown */}
      <View style={[styles.card, { padding: Spacing.compact }]}>
        <View style={{ flexDirection: isDesktop ? 'row' : 'column', justifyContent: 'flex-end', alignItems: isDesktop ? 'center' : 'stretch', gap: Spacing.sm, marginBottom: Spacing.compact }}>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' }}>
            {/* Manufacturing Unit Filter Dropdown */}
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.snug, minHeight: 44 }}>
              <Ionicons name="business" size={14} color={colors.text.muted} style={{ marginRight: Spacing.xs }} />
              {Platform.OS === 'web' ? (
                <select
                  value={mfgUnitFilter}
                  onChange={(e: any) => setMfgUnitFilter(e.target.value)}
                  style={{ ...Typography.caption, borderWidth: 0, backgroundColor: 'transparent', color: colors.text.primary, fontWeight: '600', outlineWidth: 0, cursor: 'pointer' }}
                >
                  <option value="all">All Units</option>
                  {manufacturingUnits.map(unit => (
                    <option key={unit._id} value={unit._id}>{unit.name}</option>
                  ))}
                </select>
              ) : (
                <TouchableOpacity
                  style={{ minHeight: 44, justifyContent: 'center' }}
                  onPress={() => {
                    const options = ['all', ...manufacturingUnits.map(u => u._id)];
                    const currentIdx = options.indexOf(mfgUnitFilter);
                    const nextIdx = (currentIdx + 1) % options.length;
                    setMfgUnitFilter(options[nextIdx]);
                  }}
                >
                  <Text style={{ ...Typography.caption, color: colors.text.primary }}>
                    {mfgUnitFilter === 'all' ? 'All Units' : (manufacturingUnits.find(u => u._id === mfgUnitFilter)?.name || 'Unit')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Search Stocks Box */}
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.snug, height: 38, width: isDesktop ? 220 : undefined }}>
              <Ionicons name="search-outline" size={14} color={colors.text.muted} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: Spacing.tight }} />
              <TextInput
                style={[{ ...Typography.bodySm, flex: 1, color: colors.text.primary, padding: 0, height: '100%' }, Platform.OS === 'web' ? { outlineStyle: 'none' } as any : {}]}
                placeholder="Search stocks..."
                placeholderTextColor={colors.text.muted}
                value={materialSearch}
                onChangeText={setMaterialSearch}
              />
              {materialSearch.length > 0 && (
                <TouchableOpacity onPress={() => setMaterialSearch('')} style={{ marginRight: Spacing.tight }}>
                  <Ionicons name="close-circle" size={14} color={colors.text.muted} />
                </TouchableOpacity>
              )}
            </View>

            {/* Stock Status Filter Dropdown */}
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.snug, height: 38 }}>
              <Ionicons name="funnel-outline" size={12} color={colors.text.muted} style={{ marginRight: Spacing.xs }} />
              {Platform.OS === 'web' ? (
                <select
                  value={stockFilter}
                  onChange={(e: any) => setStockFilter(e.target.value)}
                  style={{ ...Typography.caption, borderWidth: 0, backgroundColor: 'transparent', color: colors.text.primary, fontWeight: '600', outlineWidth: 0, cursor: 'pointer' }}
                >
                  <option value="all">All Stocks</option>
                  <option value="low">Low Stock</option>
                  <option value="in_stock">In Stock</option>
                </select>
              ) : (
                <TouchableOpacity
                  style={{ minHeight: 44, justifyContent: 'center' }}
                  onPress={() => {
                    const nextFilter = stockFilter === 'all' ? 'low' : (stockFilter === 'low' ? 'in_stock' : 'all');
                    setStockFilter(nextFilter);
                  }}
                >
                  <Text style={{ ...Typography.caption, color: colors.text.primary }}>
                    {stockFilter === 'all' ? 'All Stocks' : (stockFilter === 'low' ? 'Low Stock' : 'In Stock')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
          {/* Desktop table headings; mobile rows use a stacked layout */}
          {isDesktop && (
            <View style={{ flexDirection: 'row', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.sm, backgroundColor: colors.bg.secondary, borderTopLeftRadius: 6, borderTopRightRadius: 6, alignItems: 'center' }}>
              <Text style={{ ...Typography.eyebrow, flex: 2, minWidth: 0, fontWeight: '600', color: colors.text.secondary }}>Material (SKU)</Text>
              <Text style={{ ...Typography.eyebrow, flex: 1.2, minWidth: 0, fontWeight: '600', color: colors.text.secondary, textAlign: 'right' }}>Stock</Text>
              <Text style={{ ...Typography.eyebrow, flex: 1.2, minWidth: 0, fontWeight: '600', color: colors.text.secondary, textAlign: 'right' }}>Min</Text>
              <Text style={{ ...Typography.eyebrow, width: 224, flexShrink: 0, fontWeight: '600', color: colors.text.secondary, textAlign: 'center' }}>Actions</Text>
            </View>
          )}
          {/* Body */}
          {filteredMaterials.map((rm, idx) => {
            const lowStock = (rm.stockLevel || 0) < rm.minReorder;
            const hasStock = (rm.stockLevel || 0) > 0;

            return (
              <View key={rm._id} style={{ borderBottomWidth: idx === filteredMaterials.length - 1 ? 0 : 1, borderBottomColor: colors.border, paddingVertical: 3 }}>
                <View style={{ flexDirection: isDesktop ? 'row' : 'column', alignItems: isDesktop ? 'center' : 'stretch', gap: isDesktop ? 0 : 10, paddingVertical: Spacing.compact, paddingHorizontal: Spacing.snug, borderRadius: Radius.sm, backgroundColor: idx % 2 === 0 ? colors.bg.secondary + '55' : 'transparent' }}>
                  <View style={{ flex: 2, minWidth: 0, paddingLeft: Spacing.xs, paddingRight: Spacing.snug }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, flexWrap: 'wrap' }}>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={{ ...Typography.caption, color: colors.text.primary, flexShrink: 1, minWidth: 0 }}>{rm.name}</Text>
                      <View style={{ backgroundColor: colors.bg.secondary, paddingHorizontal: 5, paddingVertical: 1, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.border }}>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>
                          {(rm as any).materialType === 'packaging' || rm.category === 'Packaging' || rm.category === 'Packaging Material' ? ' Pkg' : (rm.category === 'Excipient' ? ' Base' : (rm.category === 'General' ? ' Gen' : ' ' + (rm.category || 'Herb')))}
                        </Text>
                      </View>
                      {rm.pharmacopoeialStandard ? (
                        <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: Spacing.xs, paddingVertical: 1, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.primary + '40' }}>
                          <Text style={{ ...Typography.eyebrow, color: colors.primary }}>{rm.pharmacopoeialStandard}</Text>
                        </View>
                      ) : null}
                      {rm.isScheduleE1 ? (
                        <View style={{ backgroundColor: colors.danger + '15', paddingHorizontal: Spacing.xs, paddingVertical: 1, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.danger }}>
                          <Text style={{ ...Typography.eyebrow, color: colors.danger }}> Schedule E1 Poison</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xxs, flexWrap: 'wrap' }}>
                      {rm.botanicalName ? (
                        <Text style={{ ...Typography.eyebrow, fontStyle: 'italic', color: colors.text.secondary }}>
                          {rm.botanicalName}
                        </Text>
                      ) : null}
                      {rm.partUsed ? (
                        <Text style={{ ...Typography.eyebrow, color: colors.primary }}>
                          Part: {rm.partUsed}
                        </Text>
                      ) : null}
                      {rm.sku ? <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>SKU: {rm.sku}</Text> : null}
                    </View>
                  </View>
                  <View style={{ flex: isDesktop ? 2.4 : undefined, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: isDesktop ? 'flex-end' : 'flex-start', gap: Spacing.md, paddingLeft: isDesktop ? 0 : 4 }}>
                    <View style={{ flex: isDesktop ? 1.2 : undefined, alignItems: isDesktop ? 'flex-end' : 'flex-start' }}>
                      {!isDesktop && <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>CURRENT STOCK</Text>}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, backgroundColor: lowStock ? colors.danger + '12' : colors.success + '12' }}>
                        <Ionicons name={lowStock ? 'alert-circle' : 'checkmark-circle'} size={13} color={lowStock ? colors.danger : colors.success} />
                        <Text style={{ ...Typography.caption, color: lowStock ? colors.danger : colors.success }}>
                          {rm.stockLevel !== undefined ? (isIntegerQty(rm.unit, rm.category) ? rm.stockLevel.toFixed(0) : rm.stockLevel.toFixed(1)) : (isIntegerQty(rm.unit, rm.category) ? '0' : '0.0')} {rm.unit}
                        </Text>
                      </View>
                    </View>
                    <View style={{ flex: isDesktop ? 1.2 : undefined, alignItems: isDesktop ? 'flex-end' : 'flex-start' }}>
                      {!isDesktop && <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>REORDER LEVEL</Text>}
                      <Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>{rm.minReorder} {rm.unit}</Text>
                    </View>
                  </View>
                  <View style={{ width: isDesktop ? 224 : '100%', flexShrink: 0, flexDirection: 'row', justifyContent: isDesktop ? 'center' : 'flex-end', flexWrap: 'nowrap', gap: 5, alignItems: 'center' }}>
                    <TouchableOpacity
                      onPress={() => onEditMaterial(rm)}
                      style={{ minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, paddingVertical: Spacing.tight, paddingHorizontal: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.primary + '10', borderWidth: 0.5, borderColor: colors.primary + '30' }}
                    >
                      <Ionicons name="pencil-outline" size={13} color={colors.primary} />
                      <Text style={{ ...Typography.caption, color: colors.primary }}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onTraceMaterial(rm)}
                      style={{ minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, paddingVertical: Spacing.tight, paddingHorizontal: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.success + '10', borderWidth: 0.5, borderColor: colors.success + '30' }}
                    >
                      <Ionicons name="list-outline" size={13} color={colors.success} />
                      <Text style={{ ...Typography.caption, color: colors.success }}>Ledger</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onDeleteMaterial(rm)}
                      style={{ minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, paddingVertical: Spacing.tight, paddingHorizontal: Spacing.snug, borderRadius: Radius.sm, backgroundColor: hasStock ? colors.border + '30' : colors.danger + '10', borderWidth: 0.5, borderColor: hasStock ? colors.border : colors.danger + '30' }}
                    >
                      <Ionicons name="trash-outline" size={13} color={hasStock ? colors.text.muted : colors.danger} />
                      <Text style={{ ...Typography.caption, color: hasStock ? colors.text.muted : colors.danger }}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
        {filteredMaterials.length === 0 && <Text style={styles.emptyText}>No matching materials found.</Text>}
        {loadingMore && (
          <View style={{ padding: Spacing.compact, alignItems: 'center', marginTop: Spacing.sm }}>
            <Text style={{ ...Typography.caption, color: colors.text.muted }}>Loading more materials…</Text>
          </View>
        )}
      </View>
    </View>
  );
});
export default RawMaterialsTab;
