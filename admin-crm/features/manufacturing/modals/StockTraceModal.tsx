import { formatDate, formatNumber } from '../../../utils/format';
import { AppModal } from './../../../components/AppModal';
import { WorkspaceLoading, StatusPill, WorkspaceTabs } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import type {
  TraceResult, TraceRawMaterialEntry, TraceProductionBatch,
  TraceFinishedGood, TraceChallan, TraceInvoice, TraceDispatch,
} from '../../../utils/api';
import { TraceTable, TraceColumn, useTraceCellStyles } from '../TraceTable';
import { createStockTraceStyles } from './stockTraceStyles';
import { Money } from '../../../components/Money';

interface Props {
  visible: boolean;
  traceLoading: boolean;
  traceResult: TraceResult | null;
  traceBatchNo: string;
  traceSearch: string;
  setTraceSearch: (v: string) => void;
  traceSubTab: 'in' | 'out';
  setTraceSubTab: (v: 'in' | 'out') => void;
  isDesktop?: boolean;
  onClose: () => void;
  isIntegerQty: (unit: string, category: string) => boolean;
}

const IN_COLUMNS: TraceColumn[] = [
  { key: 'date', label: 'Date', width: 95 },
  { key: 'batchNo', label: 'Batch no', width: 125 },
  { key: 'material', label: 'Raw material', flex: 1.2, minWidth: 120 },
  { key: 'purchaseRef', label: 'Purchase ref', width: 100 },
  { key: 'vendor', label: 'Vendor / source', flex: 1.2, minWidth: 110 },
  { key: 'qty', label: 'IN qty', width: 130 },
  { key: 'warehouse', label: 'Warehouse', width: 130 },
];

const OUT_COLUMNS: TraceColumn[] = [
  { key: 'date', label: 'Date', width: 90 },
  { key: 'batchNo', label: 'Production batch no', width: 140 },
  { key: 'product', label: 'Product name', flex: 1.5 },
  { key: 'qty', label: 'Consumed qty', width: 100, align: 'right' },
  { key: 'unit', label: 'Manufacturing unit', width: 140, align: 'right' },
];

const FINISHED_COLUMNS: TraceColumn[] = [
  { key: 'product', label: 'Product name', flex: 1.5, minWidth: 150 },
  { key: 'qty', label: 'In-Stock qty', width: 100 },
  { key: 'warehouse', label: 'Warehouse', width: 140 },
  { key: 'mfg', label: 'Mfg date', width: 100 },
  { key: 'exp', label: 'Exp date', width: 100 },
];

const CHALLAN_COLUMNS: TraceColumn[] = [
  { key: 'docNo', label: 'Doc no', width: 120 },
  { key: 'date', label: 'Date', width: 90 },
  { key: 'party', label: 'Party', flex: 1, minWidth: 220 },
  { key: 'warehouse', label: 'Warehouse', width: 130 },
  { key: 'status', label: 'Status', width: 100 },
];

const INVOICE_COLUMNS: TraceColumn[] = [
  { key: 'docNo', label: 'Doc no', width: 120 },
  { key: 'date', label: 'Date', width: 90 },
  { key: 'party', label: 'Party', flex: 1, minWidth: 220 },
  { key: 'warehouse', label: 'Warehouse', width: 130 },
  { key: 'status', label: 'Status', width: 100 },
  { key: 'amount', label: 'Amount', width: 100, align: 'right' },
];

const DISPATCH_COLUMNS: TraceColumn[] = [
  { key: 'date', label: 'Date', width: 95 },
  { key: 'docNo', label: 'Doc no', width: 110 },
  { key: 'consignee', label: 'Consignee name', flex: 1.2, minWidth: 140 },
  { key: 'transporter', label: 'Transporter / LR No', flex: 1, minWidth: 110 },
  { key: 'trackingId', label: 'Tracking ID', width: 100 },
];

const matches = <T extends object>(row: T, term: string, fields: (keyof T)[]) => {
  if (!term) return true;
  const needle = term.toLowerCase();
  return fields.some((field) => {
    const value = row[field];
    return typeof value === 'string' && value.toLowerCase().includes(needle);
  });
};

export default function StockTraceModal({
  visible, traceLoading, traceResult, traceBatchNo, traceSearch, setTraceSearch,
  traceSubTab, setTraceSubTab, onClose, isIntegerQty
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStockTraceStyles);
  const cell = useTraceCellStyles();

  const parseDate = (val?: string | null) => {
    if (!val) return new Date();
    const d = new Date(val);
    return isNaN(d.getTime()) ? new Date() : d;
  };

  const qty = (value: number, row: TraceRawMaterialEntry) =>
    (isIntegerQty(row.unit, row.category || '') ? formatNumber(value, { maxDecimals: 0 }) : formatNumber(value, { minDecimals: 1, maxDecimals: 1 }));

  const inEntries: TraceRawMaterialEntry[] = traceResult?.rawMaterialEntries || [];
  const outEntries: TraceProductionBatch[] = (traceResult?.productionBatches || [])
    .filter((batch) => batch.relation === 'raw_material_consumed_in');
  const outUnit = inEntries[0]?.unit || '';
  const outCategory = inEntries[0]?.category || '';
  const outIsInteger = isIntegerQty(outUnit, outCategory);

  const filteredIn = inEntries.filter((entry) => matches(entry, traceSearch, ['batchNo', 'materialName', 'purchaseRef']));
  const filteredOut = outEntries.filter((batch) => matches(batch, traceSearch, ['batchNo', 'productName', 'warehouseName']));

  const hasNothing = !inEntries.length && !outEntries.length &&
    !traceResult?.finishedGoodsEntries?.length && !traceResult?.challans?.length &&
    !traceResult?.invoices?.length && !traceResult?.dispatches?.length;

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="End-to-End batch trace"
      subtitle={traceResult ? `Batch: ${traceResult.batchNo}` : 'Enter a batch number to trace'}
      size="xl"
      bodyPadding="tight"
      bodyStyle={styles.bodyStack}
      footer={[{ label: 'Close', onPress: onClose }]}
    >
      {traceLoading ? (
        <View style={styles.loading}>
          <WorkspaceLoading />
          <Text style={styles.loadingLabel}>Fetching raw material stock ledger...</Text>
        </View>
      ) : (
        <>
          <View style={styles.frame}>
            <View style={styles.frameBanner}>
              <View style={styles.frameTitleRow}>
                <Text style={styles.frameTitle}>
                  Raw Material Stock Ledger: {traceResult?.materialName || traceResult?.rawMaterialEntries?.[0]?.materialName || traceBatchNo || traceResult?.batchNo || 'Stock Trace'}
                </Text>
                {(traceResult?.materialSku || traceResult?.rawMaterialEntries?.[0]?.materialSku) && (
                  <View style={styles.skuBadge}>
                    <Text style={styles.skuText}>
                      SKU: {traceResult?.materialSku || traceResult?.rawMaterialEntries?.[0]?.materialSku}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            <View style={styles.searchBar}>
              <Ionicons name="search-outline" size={15} color={colors.text.muted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search by batch number..."
                accessibilityLabel="Search by batch number"
                placeholderTextColor={colors.text.muted}
                value={traceSearch}
                onChangeText={setTraceSearch}
              />
              {traceSearch.length > 0 && (
                <TouchableOpacity onPress={() => setTraceSearch('')} accessibilityLabel="Clear trace search">
                  <Ionicons name="close-circle" size={15} color={colors.text.muted} />
                </TouchableOpacity>
              )}
            </View>

            <WorkspaceTabs
              accessibilityLabel="Stock trace direction"
              value={traceSubTab}
              onChange={setTraceSubTab}
              tabs={[
                { id: 'in' as const, label: 'Incoming stock (IN)', icon: 'arrow-down-circle-outline' as const, badge: inEntries.length || undefined },
                { id: 'out' as const, label: 'Outgoing stock (OUT)', icon: 'arrow-up-circle-outline' as const, badge: outEntries.length || undefined },
              ]}
            />

            {traceSubTab === 'in' ? (
              <TraceTable
                framed={false}
                columns={IN_COLUMNS}
                rows={filteredIn}
                empty="No matching incoming stock found."
                rowKey={(row) => String(row._id)}
                renderCell={(row, column) => {
                  switch (column.key) {
                    case 'date':
                      return <Text style={[cell.caption, cell.muted]}>{formatDate(parseDate(row.createdAt), 'day')}</Text>;
                    case 'batchNo':
                      return (
                        <>
                          <Text style={cell.caption}>{row.batchNo}</Text>
                          {row.cleaningNotes ? (
                            <Text style={[cell.note, cell.warning]}>{row.cleaningNotes}</Text>
                          ) : null}
                        </>
                      );
                    case 'material':
                      return <Text style={[cell.caption, cell.emphasis]} numberOfLines={1}>{row.materialName || 'Raw Material'}</Text>;
                    case 'purchaseRef':
                      return <Text style={[cell.caption, cell.emphasis]}>{row.purchaseRef || 'Inward'}</Text>;
                    case 'vendor':
                      return <Text style={[cell.caption, cell.muted]} numberOfLines={1}>{row.vendorName || 'Direct'}</Text>;
                    case 'qty': {
                      const started = row.initialQty !== undefined ? row.initialQty : row.qty;
                      return (
                        <>
                          <Text style={[cell.caption, cell.success]}>{qty(started, row)} {row.unit}</Text>
                          {row.initialQty !== undefined && row.initialQty !== row.qty ? (
                            <Text style={[cell.note, cell.stacked]}>({qty(row.qty, row)} remaining)</Text>
                          ) : null}
                        </>
                      );
                    }
                    default:
                      return <Text style={[cell.caption, cell.primary, cell.emphasis]} numberOfLines={1}>{row.warehouseName || '-'}</Text>;
                  }
                }}
              />
            ) : (
              <TraceTable
                framed={false}
                columns={OUT_COLUMNS}
                rows={filteredOut}
                empty="No matching outgoing consumption found."
                rowKey={(row) => String(row.batchProductionId || row.batchNo)}
                renderCell={(row, column) => {
                  switch (column.key) {
                    case 'date':
                      return <Text style={[cell.caption, cell.muted]}>{formatDate(parseDate(row.startDate || row.endDate), 'day')}</Text>;
                    case 'batchNo':
                      return <Text style={[cell.caption, cell.emphasis]}>{row.batchNo}</Text>;
                    case 'product':
                      return <Text style={cell.caption} numberOfLines={1}>{row.productName}</Text>;
                    case 'qty':
                      return (
                        <Text style={[cell.caption, cell.warning, cell.emphasis, cell.right]}>
                          {(outIsInteger ? formatNumber(row.qtyConsumed ?? 0, { maxDecimals: 0 }) : formatNumber(row.qtyConsumed ?? 0, { minDecimals: 1, maxDecimals: 1 }))} {outUnit}
                        </Text>
                      );
                    default:
                      return <Text style={[cell.caption, cell.primary, cell.emphasis, cell.right]} numberOfLines={1}>{row.warehouseName || 'Factory Unit'}</Text>;
                  }
                }}
              />
            )}
          </View>

          {!!traceResult?.finishedGoodsEntries?.length && (
            <TraceTable
              title={`Finished Goods Stock (${traceResult.finishedGoodsEntries.length})`}
              tone="success"
              columns={FINISHED_COLUMNS}
              rows={traceResult.finishedGoodsEntries}
              empty="No finished goods in stock."
              rowKey={(row) => String(row._id)}
              renderCell={(row: TraceFinishedGood, column) => {
                switch (column.key) {
                  case 'product':
                    return <Text style={[cell.caption, cell.emphasis]}>{row.productName}</Text>;
                  case 'qty':
                    return <Text style={[cell.caption, cell.success, cell.emphasis]}>{row.qtyBoxes * (row.packing || 1)} Pcs</Text>;
                  case 'warehouse':
                    return <Text style={[cell.caption, cell.primary, cell.emphasis]}>{row.warehouseName}</Text>;
                  case 'mfg':
                    return <Text style={[cell.caption, cell.muted]}>{row.mfgDate ? formatDate(row.mfgDate) : '—'}</Text>;
                  default:
                    return <Text style={[cell.caption, cell.muted]}>{row.expiryDate ? formatDate(row.expiryDate) : '—'}</Text>;
                }
              }}
            />
          )}

          {!!traceResult?.challans?.length && (
            <TraceTable
              title={`Challans / Delivery Challans (${traceResult.challans.length})`}
              columns={CHALLAN_COLUMNS}
              rows={traceResult.challans}
              empty="No challans for this batch."
              rowKey={(row) => String(row._id)}
              renderCell={(row: TraceChallan, column) => {
                switch (column.key) {
                  case 'docNo':
                    return <Text style={[cell.caption, cell.primary, cell.emphasis]}>{row.challanNo}</Text>;
                  case 'date':
                    return <Text style={[cell.caption, cell.muted]}>{formatDate(row.date)}</Text>;
                  case 'party':
                    return <Text style={cell.caption} numberOfLines={1}>{row.partyName}</Text>;
                  case 'warehouse':
                    return <Text style={[cell.caption, cell.muted]} numberOfLines={1}>{row.warehouseName || '—'}</Text>;
                  default:
                    return (
                      <StatusPill
                        label={<>{row.status.toUpperCase()}</>}
                        textStyle={[cell.caption, cell.emphasis, row.status === 'dispatched' ? cell.success : (row.status === 'draft' ? cell.primary : cell.faint)]}
                      />
                    );
                }
              }}
            />
          )}

          {!!traceResult?.invoices?.length && (
            <TraceTable
              title={`Invoices / Customer Bills (${traceResult.invoices.length})`}
              tone="success"
              columns={INVOICE_COLUMNS}
              rows={traceResult.invoices}
              empty="No invoices for this batch."
              rowKey={(row) => String(row._id)}
              renderCell={(row: TraceInvoice, column) => {
                switch (column.key) {
                  case 'docNo':
                    return <Text style={[cell.caption, cell.primary, cell.emphasis]}>{row.invoiceNo}</Text>;
                  case 'date':
                    return <Text style={[cell.caption, cell.muted]}>{formatDate(row.date)}</Text>;
                  case 'party':
                    return <Text style={cell.caption} numberOfLines={1}>{row.customerName}</Text>;
                  case 'warehouse':
                    return <Text style={[cell.caption, cell.muted]} numberOfLines={1}>{row.warehouseName || '—'}</Text>;
                  case 'status':
                    return (
                      <StatusPill
                        label={<>{row.status === 'Cancelled' ? 'CANCELLED' : (row.isFinalized ? (row.status === 'paid' ? 'PAID' : 'FINALIZED') : 'DRAFT')}</>}
                        textStyle={[cell.caption, cell.emphasis, row.status === 'Cancelled' ? cell.danger : (row.isFinalized ? cell.success : cell.warning)]}
                      />
                    );
                  default:
                    return <Money value={row.amount} compact style={[cell.caption, cell.emphasis, cell.right]} />;
                }
              }}
            />
          )}

          {!!traceResult?.dispatches?.length && (
            <TraceTable
              title={`Dispatch Logistics (${traceResult.dispatches.length})`}
              tone="warning"
              columns={DISPATCH_COLUMNS}
              rows={traceResult.dispatches}
              empty="No dispatches for this batch."
              rowKey={(row) => String(row._id)}
              renderCell={(row: TraceDispatch, column) => {
                switch (column.key) {
                  case 'date':
                    return <Text style={[cell.caption, cell.muted]}>{row.dispatchDate ? formatDate(row.dispatchDate) : '—'}</Text>;
                  case 'docNo':
                    return <Text style={[cell.caption, cell.emphasis]}>{row.dispatchNo}</Text>;
                  case 'consignee':
                    return <Text style={cell.caption}>{row.customerName}</Text>;
                  case 'transporter':
                    return (
                      <Text style={cell.caption} numberOfLines={1}>
                        {row.transporter || '—'} {row.lrNo ? `| LR: ${row.lrNo}` : ''}
                      </Text>
                    );
                  default:
                    return <Text style={[cell.caption, cell.primary, cell.emphasis]} numberOfLines={1}>{row.trackingId || '—'}</Text>;
                }
              }}
            />
          )}

          {hasNothing && (
            <View style={styles.noRecords}>
              <Ionicons name="search-outline" size={40} color={colors.text.muted} />
              <Text style={styles.noRecordsText}>
                No trace records found for "{decodeURIComponent(traceResult?.materialName || traceResult?.batchNo || traceBatchNo || '')}"
              </Text>
            </View>
          )}
        </>
      )}
    </AppModal>
  );
}
