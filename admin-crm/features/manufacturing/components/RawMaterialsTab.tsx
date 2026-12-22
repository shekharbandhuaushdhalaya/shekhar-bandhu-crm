import { formatDate, formatNumber } from '../../../utils/format';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View, Platform } from 'react-native';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { Ionicons } from '@expo/vector-icons';
import { EmptyState, MetricTile } from '../../../components/WorkspacePrimitives';
import { ListRow } from '../../../components/ListRow';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles, webNoOutlineStyle } from '../manufacturingStyles';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { populated } from '../../../utils/api/refs';
import { usePermission } from '../../../utils/permissions';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import type { ManufacturingUnit, RawMaterial, RawMaterialEntry } from '../../../utils/api';

interface Props {
  /** Raw material lots whose expiry falls inside the warning window. */
  expiryAlerts: RawMaterialEntry[];
  manufacturingUnits: ManufacturingUnit[];
  mfgUnitFilter: string;
  setMfgUnitFilter: (v: string) => void;
  materialSearch: string;
  setMaterialSearch: (v: string) => void;
  stockFilter: 'all' | 'low' | 'in_stock';
  setStockFilter: (v: 'all' | 'low' | 'in_stock') => void;
  filteredMaterials: RawMaterial[];
  isDesktop: boolean;
  isIntegerQty: (unit: string, category: string) => boolean;
  onEditMaterial: (rm: RawMaterial) => void;
  onTraceMaterial: (rm: RawMaterial) => void;
  onDeleteMaterial: (rm: RawMaterial) => void;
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
  const canDeleteMaterial = usePermission().can('manufacturing:delete');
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
          {expiryAlerts.map((alert, index) => (
            <ListRow
              key={alert._id}
              last={index === expiryAlerts.length - 1}
              title={populated(alert.rawMaterialId)?.name || 'Unknown Material'}
              meta={(
                <Text style={styles.rmExpiryMeta}>
                  Batch: <Text style={styles.rmExpiryMetaStrong}>{alert.batchNo}</Text> • Stock: {(() => {
                    const r = populated(alert.rawMaterialId);
                    return r && isIntegerQty(r.unit || '', r.category || '') ? formatNumber(alert.qty, { maxDecimals: 0 }) : formatNumber(alert.qty, { minDecimals: 2, maxDecimals: 2 });
                  })()} {populated(alert.rawMaterialId)?.unit || ''} • Expires on: <Text style={styles.rmExpiryMetaDanger}>{formatDate(alert.expiryDate || '')}</Text>
                </Text>
              )}
            />
          ))}
        </View>
      )}

      {/* Values follow the active unit, search and status filters. */}
      <View style={styles.rmStatsRow}>
        {([
          { label: 'Materials', value: filteredMaterials.length, icon: 'layers-outline', tone: 'primary' },
          { label: 'Low stock', value: filteredMaterials.filter(rm => (rm.stockLevel || 0) < (rm.minReorder || 0)).length, icon: 'alert-circle-outline', tone: 'warning' },
          { label: 'In stock', value: filteredMaterials.filter(rm => (rm.stockLevel || 0) > 0).length, icon: 'checkmark-circle-outline', tone: 'success' },
          { label: 'Near expiry', value: expiryAlerts.length, icon: 'time-outline', tone: expiryAlerts.length ? 'danger' : 'primary' },
        ] satisfies { label: string; value: number; icon: keyof typeof Ionicons.glyphMap; tone: 'primary' | 'success' | 'warning' | 'danger' }[]).map(item => (
          <MetricTile key={item.label} label={item.label} value={String(item.value)} icon={item.icon} tone={item.tone} />
        ))}
      </View>

      <View style={[styles.card, styles.rmCard]}>
        <View style={[styles.rmToolbar, isDesktop ? styles.rmToolbarDesktop : styles.rmToolbarMobile]}>
          <View style={styles.rmFilters}>
            <View style={styles.rmSelectWidth}>
              <ResponsiveSelect
                value={mfgUnitFilter}
                onChange={setMfgUnitFilter}
                options={[{ value: 'all', label: 'All units' }, ...manufacturingUnits.map(unit => ({ value: unit._id, label: unit.name }))]}
                accessibilityLabel="Filter by manufacturing unit"
              />
            </View>

            <View style={[styles.rmSelectShell, isDesktop && styles.rmSearchShellWide]}>
              <Ionicons name="search-outline" size={14} color={colors.text.muted} style={styles.rmSearchIcon} />
              <TextInput
                style={[styles.rmSearchInput, Platform.OS === 'web' ? webNoOutlineStyle : null]}
                placeholder="Search stocks..."
                accessibilityLabel="Search stock materials"
                placeholderTextColor={colors.text.muted}
                value={materialSearch}
                onChangeText={setMaterialSearch}
              />
              {materialSearch.length > 0 && (
                <TouchableOpacity onPress={() => setMaterialSearch('')} style={styles.rmClearSearch} accessibilityRole="button" accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={14} color={colors.text.muted} />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.rmSelectWidth}>
              <ResponsiveSelect
                value={stockFilter}
                onChange={(v) => setStockFilter(v === 'low' ? 'low' : v === 'in_stock' ? 'in_stock' : 'all')}
                options={[
                  { value: 'all', label: 'All stocks' },
                  { value: 'low', label: 'Low stock' },
                  { value: 'in_stock', label: 'In stock' },
                ]}
                accessibilityLabel="Filter by stock level"
              />
            </View>
          </View>
        </View>

        <View style={styles.rmTableBody}>
          {isDesktop && (
            <View style={styles.rmTableHead}>
              <Text style={styles.rmHeadName}>Material (SKU)</Text>
              <View style={styles.rmHeadStock}>
                <Text style={styles.rmHeadNum}>Stock</Text>
                <Text style={styles.rmHeadNum}>Min</Text>
              </View>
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
                          {rm.materialType === 'packaging' || rm.category === 'Packaging' || rm.category === 'Packaging Material' ? 'Pkg' : (rm.category === 'Excipient' ? 'Base' : (rm.category === 'General' ? 'Gen' : (rm.category || 'Herb')))}
                        </Text>
                      </View>
                      {rm.pharmacopoeialStandard ? (
                        <View style={[styles.rmTag, styles.rmTagPrimary]}>
                          <Text style={styles.rmTagPrimaryText}>{rm.pharmacopoeialStandard}</Text>
                        </View>
                      ) : null}
                      {rm.isScheduleE1 ? (
                        <View style={[styles.rmTag, styles.rmTagDanger]}>
                          <Text style={styles.rmTagDangerText}>Schedule E1 poison</Text>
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
                          {rm.stockLevel !== undefined ? (isIntegerQty(rm.unit || '', rm.category || '') ? formatNumber(rm.stockLevel, { maxDecimals: 0 }) : formatNumber(rm.stockLevel, { minDecimals: 1, maxDecimals: 1 })) : (isIntegerQty(rm.unit || '', rm.category || '') ? '0' : '0.0')} {rm.unit}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.rmStockGroup, isDesktop && styles.rmStockGroupDesktop]}>
                      {!isDesktop && <Text style={styles.rmMicroLabel}>REORDER LEVEL</Text>}
                      <Text style={styles.rmReorder}>{rm.minReorder} {rm.unit}</Text>
                    </View>
                  </View>
                  <View style={[styles.rmActions, isDesktop ? styles.rmActionsDesktop : styles.rmActionsMobile]}>
                    <WorkspaceButton label="Edit" onPress={() => onEditMaterial(rm)} variant="tint" color={colors.primary} icon="pencil-outline" size="sm" />
                    <WorkspaceButton label="Ledger" onPress={() => onTraceMaterial(rm)} variant="tint" color={colors.success} icon="list-outline" size="sm" />
                    {canDeleteMaterial && (
                      <WorkspaceButton label="Delete" onPress={() => onDeleteMaterial(rm)} variant="tint" color={colors.danger} icon="trash-outline" disabled={hasStock} size="sm" />
                    )}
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
