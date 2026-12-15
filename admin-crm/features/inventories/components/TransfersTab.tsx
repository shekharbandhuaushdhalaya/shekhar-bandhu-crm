import type { StockTransfer } from '../../../utils/api';
import type { Permission } from '../../../utils/permissionKeys';
import React from 'react';
import { View, Platform } from 'react-native';
import { AppText as Text } from '../../../components/AppText';
import { DataTable } from '../../../components/DataTable';
import { EmptyState, StatusPill, WorkspaceError } from '../../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { Typography, Semibold } from '../../../constants/theme';
import { formatDate } from '../../../utils/format';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { printTransferChallan } from '../printTransferChallan';
import { useDetailTableStyles } from '../../../components/DetailTable';
import { rowKey } from '../../../utils/listKey';

interface Props {
  transfers: StockTransfer[];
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
  perm: { can: (permission: Permission) => boolean };
}

export default function TransfersTab({
  transfers, transferError, transferHasMore, transferLoadingMore, refreshing, loading,
  onRefresh, loadData, handleLoadMoreTransfers, handleShipTransfer, handleReceiveTransfer,
  handleCancelTransfer, setAddTransferVisible, perm,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();

  return (
            // --- STOCK TRANSFERS VIEW ---
            <View style={styles.fillMarginTopMd}>
              {transferError ? <WorkspaceError message={transferError} onRetry={loadData} /> : null}
              <DataTable 
                data={transfers} 
                keyExtractor={(item: StockTransfer, index: number) => item._id || String(index)} 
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
                    render: (item: StockTransfer) => (
                      <View>
                        <Text style={[detail.cellText, { ...Semibold }]}>{item.transferNo}</Text>
                        <Text style={styles.eyebrowMuted}>
                          {item.createdAt ? formatDate(item.createdAt) : ''}
                        </Text>
                      </View>
                    )
                  },
                  {
                    key: 'warehouses',
                    title: 'From  To',
                    flex: 1.5,
                    render: (item: StockTransfer) => (
                      <View>
                        <Text style={[detail.cellText, { ...Typography.caption }]}>{item.fromWarehouseName}</Text>
                        <Text style={styles.eyebrowMuted}> {item.toWarehouseName}</Text>
                      </View>
                    )
                  },
                  {
                    key: 'items',
                    title: 'Items',
                    flex: 2.0,
                    render: (item: StockTransfer) => (
                      <View>
                        {(item.items || []).map((it: StockTransfer['items'][number], i: number) => (
                          <Text key={rowKey(it, i)} style={styles.eyebrowColorPrimary} numberOfLines={1}>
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
                    render: (item: StockTransfer) => (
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
                    render: (item: StockTransfer) => (
                      <View style={[styles.actionsCell, { justifyContent: 'flex-end', width: '100%' }]}>
                        {item.status === 'pending' && perm.can('inventory:edit') && (
                          <WorkspaceButton label="Ship" onPress={() => handleShipTransfer(item._id)} variant="primary" size="sm" />
                        )}
                        {item.status === 'in_transit' && perm.can('inventory:edit') && (
                          <WorkspaceButton label="Receive" onPress={() => handleReceiveTransfer(item._id)} variant="primary" color={colors.success} size="sm" />
                        )}
                        {(item.status === 'in_transit' || item.status === 'completed') && Platform.OS === 'web' && (
                          <WorkspaceButton label="Print Challan" onPress={() => {
                              printTransferChallan(item);
                            }} variant="primary" color={colors.text.muted} size="sm" />
                        )}
                        {['pending', 'in_transit'].includes(item.status) && perm.can('inventory:edit') && (
                          <WorkspaceButton label="Cancel" onPress={() => handleCancelTransfer(item._id)} variant="primary" color={colors.danger} size="sm" />
                        )}
                      </View>
                    )
                  }
                ]}
                renderMobileCard={(item: StockTransfer) => (
                  <View style={styles.gapSm}>
                    <View style={styles.rowBetweenStart}>
                      <View style={styles.flexFill2}>
                        <Text style={[detail.cellText, { ...Semibold, paddingLeft: 0 }]}>{item.transferNo}</Text>
                        <Text style={styles.eyebrowMuted}>
                          {item.createdAt ? formatDate(item.createdAt) : ''}
                        </Text>
                      </View>
                      <StatusPill  label={<>{item.status.toUpperCase()}</>} status={item.status} />
                    </View>
                    <View style={styles.secondaryPanel}>
                      <Text style={[detail.cellText, { ...Typography.caption, paddingLeft: 0 }]}>{item.fromWarehouseName} → {item.toWarehouseName}</Text>
                      <View>
                        {(item.items || []).map((it: StockTransfer['items'][number], i: number) => (
                          <Text key={rowKey(it, i)} style={styles.eyebrowColorPrimary} numberOfLines={1}>
                            • {it.productName} ({it.qtyBoxes} Box{it.qtyBoxes !== 1 ? 'es' : ''})
                          </Text>
                        ))}
                      </View>
                    </View>
                    {['pending', 'in_transit'].includes(item.status) && perm.can('inventory:edit') && (
                      <View style={styles.transferActions}>
                        {item.status === 'pending' && (
                          <WorkspaceButton label="Dispatch" onPress={() => handleShipTransfer(item._id)} variant="primary" size="sm" />
                        )}
                        {item.status === 'in_transit' && (
                          <WorkspaceButton label="Receive" onPress={() => handleReceiveTransfer(item._id)} variant="primary" color={colors.success} size="sm" />
                        )}
                        <WorkspaceButton label="Cancel" onPress={() => handleCancelTransfer(item._id)} variant="primary" color={colors.danger} size="sm" />
                      </View>
                    )}
                  </View>
                )}
              />

                  {!transferError && transfers.length === 0 && (
                    <EmptyState icon="swap-horizontal-outline" title="No stock transfers yet" message="Transfers appear here once a warehouse sends or receives stock." />
                  )}

                  {perm.can('inventory:edit') && (
                    <WorkspaceButton label="Request Stock Transfer" icon="add-circle" onPress={() => setAddTransferVisible(true)} style={styles.centeredWidth200} />
                  )}
            </View>
  );
}
