import type { Warehouse } from '../../../utils/api';
import type { Permission } from '../../../utils/permissionKeys';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { DataTable } from '../../../components/DataTable';
import { EmptyState } from '../../../components/WorkspacePrimitives';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { DetailText, useDetailTableStyles } from '../../../components/DetailTable';
import { Typography } from '../../../constants/theme';
import { warehouseTypeLabel } from '../../../constants/warehouses';

interface Props {
  warehouses: Warehouse[];
  refreshing: boolean;
  loading: boolean;
  onRefresh: () => void;
  setEditingWarehouse: (warehouse: Warehouse) => void;
  setAddWarehouseVisible: (visible: boolean) => void;
  perm: { can: (permission: Permission) => boolean };
}

export default function WarehousesTab({
  warehouses, refreshing, loading, onRefresh, setEditingWarehouse, setAddWarehouseVisible, perm,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();

  return (
            <View style={styles.tabBody}>
              <DataTable 
                data={warehouses} 
                keyExtractor={(item) => item._id} 
                minWidth={600} 
                isRefreshing={refreshing}
                isLoading={loading}
                onRefresh={onRefresh}
                ListEmptyComponent={<EmptyState title="No warehouses yet" message="Add a warehouse to start tracking stock locations." />}
                columns={[
                  {
                    key: 'name',
                    title: 'Warehouse name',
                    flex: 2,
                    render: (item: Warehouse) => (
                      <View>
                        <Text style={[detail.cellText, { ...Typography.bodyStrong }]}>{item.name}</Text>
                        <Text style={styles.eyebrowMuted2}>{warehouseTypeLabel(item.type)}</Text>
                        <Text style={styles.eyebrowMuted2}>{item.city}, {item.state}</Text>
                      </View>
                    )
                  },
                  {
                    key: 'address',
                    title: 'Address',
                    flex: 3,
                    render: (item: Warehouse) => (
                      <DetailText numberOfLines={2}>
                        {item.addressLine1} {item.addressLine2}
                      </DetailText>
                    )
                  },
                  {
                    key: 'contact',
                    title: 'Contact person',
                    flex: 2,
                    render: (item: Warehouse) => (
                      <View>
                        <DetailText>{item.contactPerson || '-'}</DetailText>
                        {item.phone ? <Text style={styles.eyebrowMuted2}>{item.phone}</Text> : null}
                      </View>
                    )
                  },
                  {
                    key: 'actions',
                    title: '',
                    width: 80,
                    align: 'right',
                    render: (item: Warehouse) => (
                      perm.can('inventory:viewValue') ? (
                        <TouchableOpacity
                          style={styles.paddingSm}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${item.name}`}
                          onPress={() => {
                            setEditingWarehouse(item);
                            setAddWarehouseVisible(true);
                          }}
                        >
                          <Ionicons name="pencil" size={16} color={colors.primary} />
                        </TouchableOpacity>
                      ) : null
                    )
                  }
                ]}
                renderMobileCard={(item: Warehouse) => (
                  <View style={styles.gapSm2}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.bodyStrong}>{item.name}</Text>
                      {perm.can('inventory:viewValue') && (
                        <TouchableOpacity onPress={() => { setEditingWarehouse(item); setAddWarehouseVisible(true); }} accessibilityRole="button" accessibilityLabel={`Edit ${item.name}`}>
                          <Ionicons name="pencil" size={16} color={colors.primary} />
                        </TouchableOpacity>
                      )}
                    </View>
                    <Text style={styles.captionSecondary}>{item.city}, {item.state}</Text>
                  </View>
                )}
              />
            </View>
  );
}
