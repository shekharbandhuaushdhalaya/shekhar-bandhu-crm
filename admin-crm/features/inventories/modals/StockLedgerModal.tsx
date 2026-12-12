import { formatDate } from '../../../utils/format';
import { AppModal } from '../../../components/AppModal';
import { StatusPill } from '../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography, withAlpha } from '../../../constants/theme';
import { useToast } from '../../../utils/ToastContext';
import { api, StockLedger } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { formatStock } from '../inventoryFormat';

const LEDGER_PAGE_SIZE = 100;
// The ledger endpoint answers with at most this many of the newest rows.
const LEDGER_FETCH_CAP = 500;

export default function StockLedgerModal({ visible, productInfo, warehouseId, onClose }: { visible: boolean; productInfo: { id: string; name: string; packing?: number; vendorId?: string } | null; warehouseId?: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const [ledger, setLedger] = useState<StockLedger[]>([]);
  const [loading, setLoading] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!productInfo) return;
    setLoading(true);
    try {
      const history = await api.getStockLedger(productInfo.id, warehouseId === 'all' ? undefined : warehouseId, productInfo.packing, productInfo.vendorId, startDate, endDate);
      setLedger(history);
      setShowAllRows(false);
    } catch (err: any) {
      console.error('Error fetching ledger:', err);
      showToast(err?.message || 'Unable to load stock ledger. Please retry.', 'error');
    } finally {
      setLoading(false);
    }
  }, [productInfo, warehouseId, startDate, endDate, showToast]);

  useEffect(() => {
    if (visible && productInfo) {
      loadLedger();
    }
  }, [visible, productInfo, loadLedger]);

  if (!productInfo) return null;

  return (
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Stock Ledger"
        size="xl"
        scrollable={false}
        bodyStyle={{ padding: 0 }}
        footer={[
          { label: 'Close', onPress: onClose },
        ]}
      >
        <View style={styles.panelHeaderRow}>
          <View style={styles.filterControl}>
            <Text style={styles.bodySmColorMutedMarginRightTight}>From:</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date',
                value: startDate,
                onChange: (e: any) => setStartDate(e.target.value),
                style: { ...Typography.bodySm, border: 'none', outline: 'none', background: 'transparent', color: colors.text.primary }
              })
            ) : (
              <TextInput
                style={styles.bodySmColorPrimaryMinWidth90}
                placeholder="YYYY-MM-DD"
                value={startDate}
                onChangeText={setStartDate}
              />
            )}
          </View>
          <View style={styles.filterControl}>
            <Text style={styles.bodySmColorMutedMarginRightTight}>To:</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date',
                value: endDate,
                onChange: (e: any) => setEndDate(e.target.value),
                style: { ...Typography.bodySm, border: 'none', outline: 'none', background: 'transparent', color: colors.text.primary }
              })
            ) : (
              <TextInput
                style={styles.bodySmColorPrimaryMinWidth90}
                placeholder="YYYY-MM-DD"
                value={endDate}
                onChangeText={setEndDate}
              />
            )}
          </View>
          {(startDate || endDate) && (
            <TouchableOpacity onPress={() => { setStartDate(''); setEndDate(''); }} style={styles.metricChip}>
              <Text style={styles.bodySmSecondary}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView style={styles.fillMarginVerticalMd} showsVerticalScrollIndicator={true}>
          {loading ? (
            <View style={styles.padXlCenter}>
              <Text style={styles.colorMuted}>खाता बही लोड हो रहा है...</Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.noShrink} contentContainerStyle={{ flexGrow: 1 }}>
              <View style={[styles.ledgerTable, { width: '100%', minWidth: '100%' }]}>
              {/* Headers */}
              <View style={styles.ledgerHeaderRow}>
                <Text style={[styles.ledgerHeaderCell, { flex: 1.2 }]}>Date &amp; Time</Text>
                <Text style={[styles.ledgerHeaderCell, { flex: 1.5 }]}>Godown</Text>
                <Text style={[styles.ledgerHeaderCell, { width: 90 }]}>Tx Type</Text>
                <Text style={[styles.ledgerHeaderCell, { width: 90, textAlign: 'center' }]}>Packing</Text>
                <Text style={[styles.ledgerHeaderCell, { width: 100, textAlign: 'right' }]}>Qty Change</Text>
                <Text style={[styles.ledgerHeaderCell, { width: 100, textAlign: 'right' }]}>Balance</Text>
                <Text style={[styles.ledgerHeaderCell, { flex: 2.5 }]}>Ref / Note / Mfg Unit</Text>
                <Text style={[styles.ledgerHeaderCell, { flex: 1 }]}>User</Text>
              </View>

              {/* Rows */}
              {(showAllRows ? ledger : ledger.slice(0, LEDGER_PAGE_SIZE)).map((log) => {
                const txDate = formatDate(log.createdAt, 'dateTimeShort');

                let badgeBg = colors.bg.secondary;
                let badgeText = colors.text.muted;
                if (log.type === 'IN') {
                  badgeBg = withAlpha(colors.success, 0.082);
                  badgeText = colors.success;
                } else if (log.type === 'OUT') {
                  badgeBg = withAlpha(colors.danger, 0.082);
                  badgeText = colors.danger;
                } else {
                  badgeBg = withAlpha(colors.primary, 0.082);
                  badgeText = colors.primary;
                }

                const qtyChangeStr = log.qtyBoxes > 0 ? `+${log.qtyBoxes}` : `${log.qtyBoxes}`;

                return (
                  <View key={log._id} style={styles.ledgerBodyRow}>
                    <Text style={[styles.ledgerCell, { ...Typography.caption, flex: 1.2 }]}>{txDate}</Text>
                    <Text style={[styles.ledgerCell, { flex: 1.5 }]} numberOfLines={1}>{log.warehouseName}</Text>
                    <View style={[styles.ledgerCell, { width: 90 }]}>
                      <StatusPill  label={<>{log.type}</>} textStyle={[styles.typeBadgeText, { color: badgeText }]} />
                    </View>
                    <Text style={[styles.ledgerCell, { width: 90, textAlign: 'center', color: colors.text.secondary }]}>
                      {log.packing || 0} Pcs
                    </Text>
                    <Text style={[styles.ledgerCell, { width: 100, textAlign: 'right', fontWeight: '600', color: log.type === 'IN' ? colors.success : log.type === 'OUT' ? colors.danger : colors.text.primary }]}>
                      {formatStock(log.qtyBoxes, log.packing || 1, true, true)}
                    </Text>
                    <Text style={[styles.ledgerCell, { width: 100, textAlign: 'right', fontWeight: '600' }]}>
                      {formatStock(log.balanceBoxes, log.packing || 1, false, true)}
                    </Text>
                    <View style={[styles.ledgerCell, { flex: 2.5 }]}>
                      {log.reference ? <Text style={styles.ledgerRefText}>Ref: {log.reference}</Text> : null}
                      {log.note ? <Text style={styles.ledgerNoteText}>{log.note}</Text> : null}
                      {log.manufacturingUnitName ? (
                        <Text style={styles.eyebrowColorPrimaryMarginTop1}>
                           {log.manufacturingUnitName}
                        </Text>
                      ) : null}
                      {!log.reference && !log.note && !log.manufacturingUnitName ? <Text style={styles.captionMuted2}>—</Text> : null}
                    </View>
                    <Text style={[styles.ledgerCell, { flex: 1 }]} numberOfLines={1}>{log.createdBy || 'System'}</Text>
                  </View>
                );
              })}

              {!showAllRows && ledger.length > LEDGER_PAGE_SIZE && (
                <TouchableOpacity
                  onPress={() => setShowAllRows(true)}
                  style={styles.padXlCenter}
                  accessibilityRole="button"
                  accessibilityLabel={`Show all ${ledger.length} ledger entries`}
                >
                  <Text style={styles.bodySmSecondary}>
                    Showing the newest {LEDGER_PAGE_SIZE} of {ledger.length} entries. Show all
                  </Text>
                </TouchableOpacity>
              )}

              {ledger.length >= LEDGER_FETCH_CAP && (
                <View style={styles.padXlCenter}>
                  <Text style={styles.bodySmColorMutedMarginTopTight}>
                    Only the newest {LEDGER_FETCH_CAP} entries are kept. Narrow the date range for older movements.
                  </Text>
                </View>
              )}

              {ledger.length === 0 && (
                <View style={styles.padXlCenter}>
                  <Ionicons name="clipboard-outline" size={24} color={colors.text.muted} />
                  <Text style={styles.bodySmColorMutedMarginTopTight}>No ledger actions recorded yet</Text>
                </View>
              )}
            </View>
            </ScrollView>
          )}
        </ScrollView>
      </AppModal>
  );
}
