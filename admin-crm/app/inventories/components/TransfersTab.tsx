import React from 'react';
import { View, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { DataTable } from '../../../components/DataTable';
import { StatusPill, WorkspaceError } from '../../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { formatDate } from '../../../utils/format';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { printTransferChallan } from '../printTransferChallan';

interface Props {
  transfers: any[];
  transferError: string;
  transferHasMore: boolean;
  transferLoadingMore: boolean;
  refreshing: boolean;
  loading: boolean;
  onRefresh: () => void;
  loadData: () => void;
  handleLoadMoreTransfers: () => void;
  handleShipTransfer: (id: string) => void;
  handleReceiveTransfer: (id: string) => void;
  handleCancelTransfer: (id: string) => void;
  setAddTransferVisible: (visible: boolean) => void;
  perm: { can: (permission: string) => boolean };
}

export default function TransfersTab({
  transfers, transferError, transferHasMore, transferLoadingMore, refreshing, loading,
  onRefresh, loadData, handleLoadMoreTransfers, handleShipTransfer, handleReceiveTransfer,
  handleCancelTransfer, setAddTransferVisible, perm,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (
            // --- STOCK TRANSFERS VIEW ---
            <View style={{ flex: 1, marginTop: Spacing.md }}>
              {transferError ? <WorkspaceError message={transferError} onRetry={loadData} /> : null}
              <DataTable 
                data={transfers} 
                keyExtractor={(item: any, index: number) => item._id || String(index)} 
                minWidth={900} 
                isRefreshing={refreshing}
                isLoading={loading}
                onRefresh={onRefresh}
                onLoadMore={handleLoadMoreTransfers}
                hasMore={transferHasMore}
                isLoadingMore={transferLoadingMore}
                columns={[
                  {
                    key: 'transferNo',
                    title: 'Transfer No',
                    flex: 1.2,
                    render: (item: any) => (
                      <View>
                        <Text style={[styles.tableCell, { fontWeight: '600' }]}>{item.transferNo}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>
                          {item.createdAt ? formatDate(item.createdAt) : ''}
                        </Text>
                      </View>
                    )
                  },
                  {
                    key: 'warehouses',
                    title: 'From  To',
                    flex: 1.5,
                    render: (item: any) => (
                      <View>
                        <Text style={[styles.tableCell, { ...Typography.caption }]}>{item.fromWarehouseName}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}> {item.toWarehouseName}</Text>
                      </View>
                    )
                  },
                  {
                    key: 'items',
                    title: 'Items',
                    flex: 2.0,
                    render: (item: any) => (
                      <View>
                        {(item.items || []).map((it: any, i: number) => (
                          <Text key={i} style={{ ...Typography.eyebrow, color: colors.text.primary }} numberOfLines={1}>
                            • {it.productName} ({it.qtyBoxes} Box{it.qtyBoxes !== 1 ? 'es' : ''})
                          </Text>
                        ))}
                      </View>
                    )
                  },
                  {
                    key: 'status',
                    title: 'Status',
                    flex: 1.0,
                    render: (item: any) => (
                      <StatusPill  label={<>
                          {item.status.toUpperCase()}
                        </>} status={item.status} />
                    )
                  },
                  {
                    key: 'actions',
                    title: 'Actions',
                    flex: 1.8,
                    align: 'right',
                    render: (item: any) => (
                      <View style={[styles.actionsCell, { justifyContent: 'flex-end', width: '100%' }]}>
                        {item.status === 'pending' && perm.can('inventory:edit') && (
                          <TouchableOpacity
                            style={[styles.btnSmall, { backgroundColor: colors.primary }]}
                            onPress={() => handleShipTransfer(item._id)}
                          >
                            <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600' }}>Ship</Text>
                          </TouchableOpacity>
                        )}
                        {item.status === 'in_transit' && perm.can('inventory:edit') && (
                          <TouchableOpacity
                            style={[styles.btnSmall, { backgroundColor: colors.success }]}
                            onPress={() => handleReceiveTransfer(item._id)}
                          >
                            <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600' }}>Receive</Text>
                          </TouchableOpacity>
                        )}
                        {(item.status === 'in_transit' || item.status === 'completed') && Platform.OS === 'web' && (
                          <TouchableOpacity
                            style={[styles.btnSmall, { backgroundColor: colors.text.muted }]}
                            onPress={() => {
                              printTransferChallan(item);
                            }}
                          >
                            <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600' }}>Print Challan</Text>
                          </TouchableOpacity>
                        )}
                        {['pending', 'in_transit'].includes(item.status) && perm.can('inventory:edit') && (
                          <TouchableOpacity
                            style={[styles.btnSmall, { backgroundColor: colors.danger }]}
                            onPress={() => handleCancelTransfer(item._id)}
                          >
                            <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600' }}>Cancel</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )
                  }
                ]}
                renderMobileCard={(item: any) => (
                  <View style={{ gap: Spacing.sm }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.tableCell, { fontWeight: '600', paddingLeft: 0 }]}>{item.transferNo}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>
                          {item.createdAt ? formatDate(item.createdAt) : ''}
                        </Text>
                      </View>
                      <StatusPill  label={<>{item.status.toUpperCase()}</>} status={item.status} />
                    </View>
                    <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderRadius: Radius.sm, gap: Spacing.xs }}>
                      <Text style={[styles.tableCell, { ...Typography.caption, paddingLeft: 0 }]}>{item.fromWarehouseName} → {item.toWarehouseName}</Text>
                      <View>
                        {(item.items || []).map((it: any, i: number) => (
                          <Text key={i} style={{ ...Typography.eyebrow, color: colors.text.primary }} numberOfLines={1}>
                            • {it.productName} ({it.qtyBoxes} Box{it.qtyBoxes !== 1 ? 'es' : ''})
                          </Text>
                        ))}
                      </View>
                    </View>
                    {['pending', 'in_transit'].includes(item.status) && perm.can('inventory:edit') && (
                      <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs, justifyContent: 'flex-end' }}>
                        {item.status === 'pending' && (
                          <TouchableOpacity
                            style={[styles.btnSmall, { backgroundColor: colors.primary }]}
                            onPress={() => handleShipTransfer(item._id)}
                          >
                            <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600' }}>Dispatch</Text>
                          </TouchableOpacity>
                        )}
                        {item.status === 'in_transit' && (
                          <TouchableOpacity
                            style={[styles.btnSmall, { backgroundColor: colors.success }]}
                            onPress={() => handleReceiveTransfer(item._id)}
                          >
                            <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600' }}>Receive</Text>
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={[styles.btnSmall, { backgroundColor: colors.danger }]}
                          onPress={() => handleCancelTransfer(item._id)}
                        >
                          <Text style={{ ...Typography.eyebrow, color: colors.onPrimary, fontWeight: '600' }}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}
              />

                  {!transferError && transfers.length === 0 && (
                    <View style={{ padding: Spacing.xl, alignItems: 'center' }}>
                      <Ionicons name="swap-horizontal-outline" size={36} color={colors.text.muted} />
                      <Text style={{ ...Typography.bodySm, marginTop: Spacing.sm, color: colors.text.muted }}>No warehouse stock transfers found.</Text>
                    </View>
                  )}

                  {perm.can('inventory:edit') && (
                    <WorkspaceButton label="Request Stock Transfer" icon="add-circle" onPress={() => setAddTransferVisible(true)} style={{ alignSelf: 'center', marginVertical: Spacing.md, width: 200, marginTop: Spacing.md }} />
                  )}
            </View>
  );
}
