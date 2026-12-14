import { Platform, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import { FilterDropdown } from '../../../components/FilterDropdown';
import { ListToolbar } from '../../../components/ListToolbar';
import { PendingWritesBanner } from '../../../components/PendingWritesBanner';
import { AppText as Text } from '../../../components/AppText';
import { FilterChip } from '../../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { Vendor, Warehouse } from '../../../utils/api';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { toTitleCase } from '../inventoryFormat';

const dropdownOverlayStyle = {
  zIndex: 900,
  position: Platform.OS === 'web' ? 'fixed' : 'absolute',
} as unknown as ViewStyle;

export type InventoryTab =
  | 'stock'
  | 'transfers'
  | 'warehouses'
  | 'ledger'
  | 'raw_material_ledger'
  | 'packing_material_ledger'
  | 'stock_movements';

export interface StockFilters {
  search: string;
  onSearchChange: (value: string) => void;
  itemCount: number;
  stockMode: 'in-stock' | 'zero' | 'dead';
  onSelectStockMode: (mode: 'in-stock' | 'zero' | 'dead') => void;
  vendors: Vendor[];
  selectedVendorId: string;
  onSelectVendor: (id: string) => void;
  currentVendorName: string;
  warehouses: Warehouse[];
  selectedWarehouseId: string;
  onSelectWarehouse: (id: string) => void;
  currentWarehouseName: string;
  vendorDropdownOpen: boolean;
  warehouseDropdownOpen: boolean;
  onToggleVendorDropdown: () => void;
  onToggleWarehouseDropdown: () => void;
}

export function InventoryControlsBar({
  activeTab,
  stock,
  canEdit,
  onAddStock,
  onAddTransfer,
  onAddWarehouse,
}: {
  activeTab: InventoryTab;
  stock: StockFilters;
  canEdit: boolean;
  onAddStock: () => void;
  onAddTransfer: () => void;
  onAddWarehouse: () => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const dropdownOpen = stock.vendorDropdownOpen || stock.warehouseDropdownOpen;

  return (
    <View style={styles.controlsWrap}>
      {dropdownOpen && (
        <Pressable
          style={[StyleSheet.absoluteFill, dropdownOverlayStyle]}
          onPress={() => {
            if (stock.vendorDropdownOpen) stock.onToggleVendorDropdown();
            if (stock.warehouseDropdownOpen) stock.onToggleWarehouseDropdown();
          }}
        />
      )}

      {activeTab === 'stock' && (
        <>
          <PendingWritesBanner />
          <ListToolbar
            containerStyle={styles.toolbarInset}
            searchPlaceholder="Search items..."
            itemCount={stock.itemCount}
            searchValue={stock.search}
            onSearchChange={stock.onSearchChange}
            renderFilters={() => (
              <View style={styles.filterRow}>
                <View style={styles.chipGroup}>
                  <FilterChip
                    label="In-Stock"
                    selected={stock.stockMode === 'in-stock'}
                    accessibilityLabel="Show in-stock items"
                    onPress={() => stock.onSelectStockMode('in-stock')}
                  />
                  <FilterChip
                    label="Zero Stock"
                    selected={stock.stockMode === 'zero'}
                    accessibilityLabel="Show zero-stock items"
                    onPress={() => stock.onSelectStockMode('zero')}
                  />
                  <FilterChip
                    label="Dead Stock"
                    selected={stock.stockMode === 'dead'}
                    accessibilityLabel="Show dead-stock items"
                    onPress={() => stock.onSelectStockMode('dead')}
                  />
                </View>

                <FilterDropdown
                  variant="bordered"
                  icon="business-outline"
                  iconColor={colors.success}
                  label={stock.currentVendorName}
                  accessibilityLabel="Filter stock by vendor"
                  open={stock.vendorDropdownOpen}
                  onToggle={stock.onToggleVendorDropdown}
                  selectedId={stock.selectedVendorId}
                  onSelect={stock.onSelectVendor}
                  options={[
                    { id: 'all', label: 'All Vendors' },
                    ...stock.vendors.map(v => ({
                      id: v._id,
                      label: toTitleCase(v.displayName || v.name),
                      meta: v.company || undefined,
                    })),
                  ]}
                />

                <FilterDropdown
                  variant="bordered"
                  icon="location"
                  iconColor={colors.primary}
                  label={stock.currentWarehouseName}
                  accessibilityLabel="Filter stock by godown"
                  open={stock.warehouseDropdownOpen}
                  onToggle={stock.onToggleWarehouseDropdown}
                  selectedId={stock.selectedWarehouseId}
                  onSelect={stock.onSelectWarehouse}
                  options={[
                    { id: 'all', label: 'All Warehouses (Consolidated)' },
                    ...stock.warehouses.map(w => ({
                      id: w._id,
                      label: w.name,
                      meta: [w.city, w.state].filter(Boolean).join(', ') || undefined,
                    })),
                  ]}
                />
              </View>
            )}
            {...(canEdit ? {
              primaryAction: { label: 'Add Stock', icon: 'add-circle' as const, onPress: onAddStock },
            } : {})}
          />
        </>
      )}

      {activeTab === 'transfers' && (
        <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
          <View style={styles.flexSpacer} />
          {canEdit && (
            <WorkspaceButton label="Request Transfer" icon="add-circle" onPress={onAddTransfer} style={styles.tabActionBtn} />
          )}
        </View>
      )}

      {activeTab === 'warehouses' && (
        <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
          <View style={styles.flexSpacer} />
          {canEdit && (
            <WorkspaceButton label="Add Warehouse" icon="add-circle" onPress={onAddWarehouse} style={styles.tabActionBtn} />
          )}
        </View>
      )}

      {activeTab === 'ledger' && (
        <View style={[styles.controlsBar, { justifyContent: 'space-between', paddingHorizontal: 0 }]}>
          <View style={styles.flexSpacer}>
            <Text style={styles.hintText}>Click Ledger button on any stock item to view its history here.</Text>
          </View>
        </View>
      )}
    </View>
  );
}
