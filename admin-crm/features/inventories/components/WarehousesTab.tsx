import type { Permission } from '../../../utils/permissionKeys';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { DataTable } from '../../../components/DataTable';
import { Spacing, Typography } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';

interface Props {
  warehouses: any[];
  refreshing: boolean;
  loading: boolean;
  onRefresh: () => void;
  setEditingWarehouse: (warehouse: any) => void;
  setAddWarehouseVisible: (visible: boolean) => void;
  perm: { can: (permission: Permission) => boolean };
}

export default function WarehousesTab({
  warehouses, refreshing, loading, onRefresh, setEditingWarehouse, setAddWarehouseVisible, perm,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
            <View style={{ flex: 1, marginTop: Spacing.md }}>
              <DataTable 
                data={warehouses} 
                keyExtractor={(item) => item._id} 
                minWidth={600} 
                isRefreshing={refreshing}
                isLoading={loading}
                onRefresh={onRefresh}
                columns={[
                  {
                    key: 'name',
                    title: 'Warehouse Name',
                    flex: 2,
                    render: (item: any) => (
                      <View>
                        <Text style={[styles.tableCell, { fontWeight: '600' }]}>{item.name}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{item.city}, {item.state}</Text>
                      </View>
                    )
                  },
                  {
                    key: 'address',
                    title: 'Address',
                    flex: 3,
                    render: (item: any) => (
                      <Text style={styles.tableCell} numberOfLines={2}>
                        {item.addressLine1} {item.addressLine2}
                      </Text>
                    )
                  },
                  {
                    key: 'contact',
                    title: 'Contact Person',
                    flex: 2,
                    render: (item: any) => (
                      <View>
                        <Text style={styles.tableCell}>{item.contactPerson || '-'}</Text>
                        {item.phone ? <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{item.phone}</Text> : null}
                      </View>
                    )
                  },
                  {
                    key: 'actions',
                    title: '',
                    width: 80,
                    align: 'right',
                    render: (item: any) => (
                      perm.can('inventory:viewValue') ? (
                        <TouchableOpacity
                          style={{ padding: Spacing.sm }}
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
                renderMobileCard={(item: any) => (
                  <View style={{ gap: Spacing.sm }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{item.name}</Text>
                      {perm.can('inventory:viewValue') && (
                        <TouchableOpacity onPress={() => { setEditingWarehouse(item); setAddWarehouseVisible(true); }}>
                          <Ionicons name="pencil" size={16} color={colors.primary} />
                        </TouchableOpacity>
                      )}
                    </View>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary }}>{item.city}, {item.state}</Text>
                  </View>
                )}
              />
            </View>
  );
}
