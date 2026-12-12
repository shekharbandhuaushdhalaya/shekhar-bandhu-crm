import { formatDate, formatNumber } from '../../../utils/format';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View, Platform } from 'react-native';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState } from '../../../components/WorkspacePrimitives';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles, webSelectStyle, webNoOutlineStyle } from '../manufacturingStyles';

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

const stockFilterLabels: Record<Props['stockFilter'], string> = {
  all: 'All Stocks',
  low: 'Low Stock',
  in_stock: 'In Stock',
};

const RawMaterialsTab = React.memo(function RawMaterialsTab({
  expiryAlerts, manufacturingUnits, mfgUnitFilter, setMfgUnitFilter,
  materialSearch, setMaterialSearch, stockFilter, setStockFilter,
  filteredMaterials, isDesktop, isIntegerQty, onEditMaterial, onTraceMaterial, onDeleteMaterial,
  loadingMore
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const rowInnerStyle = [styles.rmRowInner, isDesktop ? styles.rmRowInnerDesktop : styles.rmRowInnerMobile];

  return (
    <View style={styles.tabContent}>
      {expiryAlerts.length > 0 && (
        <View style={[styles.card, styles.rmExpiryCard]}>
          <View style={styles.rmExpiryHeader}>
            <Ionicons name="warning" size={18} color={colors.danger} />
            <Text style={styles.rmExpiryHeaderText}>
              Near Expiry Warning ({expiryAlerts.length} Batches)
            </Text>
          </View>
          {expiryAlerts.map(alert => (
            <View key={alert._id} style={styles.rmExpiryRow}>
              <Text style={styles.rmExpiryName}>
                {alert.rawMaterialId && typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId.name : 'Unknown Material'}
              </Text>
              <Text style={styles.rmExpiryMeta}>
                Batch: <Text style={styles.rmExpiryMetaStrong}>{alert.batchNo}</Text> • Stock: {(() => {
                  const r = alert.rawMaterialId && typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId : null;
                  return r && isIntegerQty(r.unit, r.category) ? formatNumber(alert.qty, { maxDecimals: 0 }) : formatNumber(alert.qty, { minDecimals: 2, maxDecimals: 2 });
                })()} {alert.rawMaterialId && typeof alert.rawMaterialId === 'object' ? alert.rawMaterialId.unit : ''} • Expires on: <Text style={styles.rmExpiryMetaDanger}>{formatDate(alert.expiryDate!)}</Text>
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* Values follow the active unit, search and status filters. */}
      <View style={styles.rmStatsRow}>
        {[
          { label: 'Materials', value: filteredMaterials.length, icon: 'layers-outline', color: colors.primary },
          { label: 'Low stock', value: filteredMaterials.filter(rm => (rm.stockLevel || 0) < (rm.minReorder || 0)).length, icon: 'alert-circle-outline', color: colors.warning },
          { label: 'In stock', value: filteredMaterials.filter(rm => (rm.stockLevel || 0) > 0).length, icon: 'checkmark-circle-outline', color: colors.success },
          { label: 'Near expiry', value: expiryAlerts.length, icon: 'time-outline', color: expiryAlerts.length ? colors.danger : colors.text.muted },
        ].map(item => (
          <View
            key={item.label}
            style={[styles.rmStatTile, isDesktop ? styles.rmStatTileWide : styles.rmStatTileNarrow]}
          >
            <View style={styles.rmStatTop}>
              <Ionicons name={item.icon as any} size={15} color={item.color} />
              <Text style={styles.rmStatLabel}>{item.label}</Text>
            </View>
            <Text style={[styles.rmStatValue, { color: item.color }]}>{item.value}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.card, styles.rmCard]}>
        <View style={[styles.rmToolbar, isDesktop ? styles.rmToolbarDesktop : styles.rmToolbarMobile]}>
          <View style={styles.rmFilters}>
            <View style={styles.rmSelectShell}>
              <Ionicons name="business" size={14} color={colors.text.muted} style={styles.rmSelectIcon} />
              {Platform.OS === 'web' ? (
                <select
                  value={mfgUnitFilter}
                  onChange={(e: any) => setMfgUnitFilter(e.target.value)}
                  style={webSelectStyle(colors)}
                >
                  <option value="all">All Units</option>
                  {manufacturingUnits.map(unit => (
                    <option key={unit._id} value={unit._id}>{unit.name}</option>
                  ))}
                </select>
              ) : (
                <TouchableOpacity
                  style={styles.rmSelectPress}
                  onPress={() => {
                    const options = ['all', ...manufacturingUnits.map(u => u._id)];
                    const currentIdx = options.indexOf(mfgUnitFilter);
                    const nextIdx = (currentIdx + 1) % options.length;
                    setMfgUnitFilter(options[nextIdx]);
                  }}
                >
                  <Text style={styles.rmSelectText}>
                    {mfgUnitFilter === 'all' ? 'All Units' : (manufacturingUnits.find(u => u._id === mfgUnitFilter)?.name || 'Unit')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={[styles.rmSelectShell, styles.rmSelectShellCompact, isDesktop && styles.rmSearchShellWide]}>
              <Ionicons name="search-outline" size={14} color={colors.text.muted} style={styles.rmSearchIcon} />
              <TextInput
                style={[styles.rmSearchInput, Platform.OS === 'web' ? webNoOutlineStyle : null]}
                placeholder="Search stocks..."
                placeholderTextColor={colors.text.muted}
                value={materialSearch}
                onChangeText={setMaterialSearch}
              />
              {materialSearch.length > 0 && (
                <TouchableOpacity onPress={() => setMaterialSearch('')} style={styles.rmClearSearch}>
                  <Ionicons name="close-circle" size={14} color={colors.text.muted} />
                </TouchableOpacity>
              )}
            </View>

            <View style={[styles.rmSelectShell, styles.rmSelectShellCompact]}>
              <Ionicons name="funnel-outline" size={12} color={colors.text.muted} style={styles.rmSelectIcon} />
              {Platform.OS === 'web' ? (
                <select
                  value={stockFilter}
                  onChange={(e: any) => setStockFilter(e.target.value)}
                  style={webSelectStyle(colors)}
                >
                  <option value="all">All Stocks</option>
                  <option value="low">Low Stock</option>
                  <option value="in_stock">In Stock</option>
                </select>
              ) : (
                <TouchableOpacity
                  style={styles.rmSelectPress}
                  onPress={() => {
                    const nextFilter = stockFilter === 'all' ? 'low' : (stockFilter === 'low' ? 'in_stock' : 'all');
                    setStockFilter(nextFilter);
                  }}
                >
                  <Text style={styles.rmSelectText}>{stockFilterLabels[stockFilter]}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        <View style={styles.rmTableBody}>
          {isDesktop && (
            <View style={styles.rmTableHead}>
              <Text style={styles.rmHeadName}>Material (SKU)</Text>
              <Text style={styles.rmHeadNum}>Stock</Text>
              <Text style={styles.rmHeadNum}>Min</Text>
              <Text style={styles.rmHeadActions}>Actions</Text>
            </View>
          )}
          {filteredMaterials.map((rm, idx) => {
            const lowStock = (rm.stockLevel || 0) < rm.minReorder;
            const hasStock = (rm.stockLevel || 0) > 0;

            return (
              <View
                key={rm._id}
                style={[
                  styles.rmRow,
                  idx === filteredMaterials.length - 1 ? null : styles.rmRowDivider,
                ]}
              >
                <View style={[rowInnerStyle, idx % 2 === 0 && styles.rmRowEven]}>
                  <View style={styles.rmNameCol}>
                    <View style={styles.rmNameRow}>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.rmItemName}>{rm.name}</Text>
                      <View style={styles.rmTag}>
                        <Text style={styles.rmTagText}>
                          {(rm as any).materialType === 'packaging' || rm.category === 'Packaging' || rm.category === 'Packaging Material' ? ' Pkg' : (rm.category === 'Excipient' ? ' Base' : (rm.category === 'General' ? ' Gen' : ' ' + (rm.category || 'Herb')))}
                        </Text>
                      </View>
                      {rm.pharmacopoeialStandard ? (
                        <View style={[styles.rmTag, styles.rmTagPrimary]}>
                          <Text style={styles.rmTagPrimaryText}>{rm.pharmacopoeialStandard}</Text>
                        </View>
                      ) : null}
                      {rm.isScheduleE1 ? (
                        <View style={[styles.rmTag, styles.rmTagDanger]}>
                          <Text style={styles.rmTagDangerText}> Schedule E1 Poison</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.rmMetaRow}>
                      {rm.botanicalName ? (
                        <Text style={styles.rmMetaBotanical}>
                          {rm.botanicalName}
                        </Text>
                      ) : null}
                      {rm.partUsed ? (
                        <Text style={styles.rmMetaPart}>
                          Part: {rm.partUsed}
                        </Text>
                      ) : null}
                      {rm.sku ? <Text style={styles.rmMetaSku}>SKU: {rm.sku}</Text> : null}
                    </View>
                  </View>
                  <View style={[styles.rmStockCol, isDesktop ? styles.rmStockColDesktop : styles.rmStockColMobile]}>
                    <View style={[styles.rmStockGroup, isDesktop && styles.rmStockGroupDesktop]}>
                      {!isDesktop && <Text style={styles.rmMicroLabel}>CURRENT STOCK</Text>}
                      <View style={[styles.rmStockPill, lowStock ? styles.rmStockPillLow : styles.rmStockPillOk]}>
                        <Ionicons name={lowStock ? 'alert-circle' : 'checkmark-circle'} size={13} color={lowStock ? colors.danger : colors.success} />
                        <Text style={lowStock ? styles.rmStockPillTextLow : styles.rmStockPillTextOk}>
                          {rm.stockLevel !== undefined ? (isIntegerQty(rm.unit, rm.category) ? formatNumber(rm.stockLevel, { maxDecimals: 0 }) : formatNumber(rm.stockLevel, { minDecimals: 1, maxDecimals: 1 })) : (isIntegerQty(rm.unit, rm.category) ? '0' : '0.0')} {rm.unit}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.rmStockGroup, isDesktop && styles.rmStockGroupDesktop]}>
                      {!isDesktop && <Text style={styles.rmMicroLabel}>REORDER LEVEL</Text>}
                      <Text style={styles.rmReorder}>{rm.minReorder} {rm.unit}</Text>
                    </View>
                  </View>
                  <View style={[styles.rmActions, isDesktop ? styles.rmActionsDesktop : styles.rmActionsMobile]}>
                    <TouchableOpacity
                      onPress={() => onEditMaterial(rm)}
                      style={[styles.rmActionBtn, styles.rmActionPrimary]}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${rm.name}`}
                    >
                      <Ionicons name="pencil-outline" size={13} color={colors.primary} />
                      <Text style={styles.rmActionPrimaryText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onTraceMaterial(rm)}
                      style={[styles.rmActionBtn, styles.rmActionSuccess]}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ledger for ${rm.name}`}
                    >
                      <Ionicons name="list-outline" size={13} color={colors.success} />
                      <Text style={styles.rmActionSuccessText}>Ledger</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onDeleteMaterial(rm)}
                      style={[styles.rmActionBtn, hasStock ? styles.rmActionDisabled : styles.rmActionDanger]}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${rm.name}`}
                    >
                      <Ionicons name="trash-outline" size={13} color={hasStock ? colors.text.muted : colors.danger} />
                      <Text style={hasStock ? styles.rmActionDisabledText : styles.rmActionDangerText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
        {filteredMaterials.length === 0 && (
          <EmptyState
            compact
            icon="flask-outline"
            title="No matching materials"
            message="Adjust the unit, search or stock filter."
          />
        )}
        {loadingMore && (
          <View style={styles.rmLoadingMore}>
            <Text style={styles.rmLoadingMoreText}>Loading more materials…</Text>
          </View>
        )}
      </View>
    </View>
  );
});
export default RawMaterialsTab;
