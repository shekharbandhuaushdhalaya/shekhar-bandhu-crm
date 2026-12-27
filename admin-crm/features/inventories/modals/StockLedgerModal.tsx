import { formatDate } from '../../../utils/format';
import { AppModal } from '../../../components/AppModal';
import { StatusPill } from '../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '../../../constants/theme';
import { useToast } from '../../../utils/ToastContext';
import { api, StockLedger } from '../../../utils/api';
import { DetailRow } from '../../../components/DetailTable';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { formatStock } from '../inventoryFormat';
import { messageOf } from '../../../utils/errorMessage';
import { WebDateInput } from '../../../components/WebDateInput';
import { logger } from '../../../utils/logger';

const LEDGER_PAGE_SIZE = 100;
// The ledger endpoint answers with at most this many of the newest rows.
const LEDGER_FETCH_CAP = 500;

export default function StockLedgerModal({ visible, productInfo, warehouseId, onClose }: { visible: boolean; productInfo: { id: string; name: string; packing?: number; vendorId?: string } | null; warehouseId?: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const [ledger, setLedger] = useState<StockLedger[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);

  useEffect(() => {
    if (!visible || !productInfo) return;
    let cancelled = false;
    (async () => {
      try {
        const history = await api.getStockLedger(productInfo.id, warehouseId === 'all' ? undefined : warehouseId, productInfo.packing, productInfo.vendorId, startDate, endDate);
        if (cancelled) return;
        setLedger(history);
        setShowAllRows(false);
      } catch (err) {
        logger.error('Error fetching ledger:', err);
        if (!cancelled) showToast(messageOf(err, 'Unable to load stock ledger. Please retry.'), 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [visible, productInfo, warehouseId, startDate, endDate, showToast]);

  if (!productInfo) return null;

  return (
      <AppModal
        visible={visible}
        onClose={onClose}
        title="Stock ledger"
        size="xl"
        scrollable={false}
        footer={[
          { label: 'Close', onPress: onClose },
        ]}
      >
        <View style={styles.panelHeaderRow}>
          <View style={styles.filterControl}>
            <Text style={styles.fieldLabelMuted}>From:</Text>
            {Platform.OS === 'web' ? (
              <WebDateInput
                value={startDate}
                onChange={setStartDate}
                accessibilityLabel="From date"
                style={styles.ledgerDateInput}
              />
            ) : (
              <TextInput
                style={styles.bodyColorPrimaryMinWidth90}
                placeholder="YYYY-MM-DD"
                value={startDate}
                onChangeText={setStartDate}
              />
            )}
          </View>
          <View style={styles.filterControl}>
            <Text style={styles.fieldLabelMuted}>To:</Text>
            {Platform.OS === 'web' ? (
              <WebDateInput
                value={endDate}
                onChange={setEndDate}
                accessibilityLabel="To date"
                style={styles.ledgerDateInput}
              />
            ) : (
              <TextInput
                style={styles.bodyColorPrimaryMinWidth90}
                placeholder="YYYY-MM-DD"
                value={endDate}
                onChangeText={setEndDate}
              />
            )}
          </View>
          {(startDate || endDate) && (
            <TouchableOpacity onPress={() => { setStartDate(''); setEndDate(''); }} style={styles.metricChip}>
              <Text style={styles.bodySecondary}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView style={styles.ledgerScroll} showsVerticalScrollIndicator={true}>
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
                <Text style={[styles.ledgerHeaderCell, { width: 90 }]}>Tx type</Text>
                <Text style={[styles.ledgerHeaderCell, { width: 90, textAlign: 'center' }]}>Packing</Text>
                <Text style={[styles.ledgerHeaderCell, { width: 100, textAlign: 'right' }]}>Qty change</Text>
                <Text style={[styles.ledgerHeaderCell, { width: 100, textAlign: 'right' }]}>Balance</Text>
                <Text style={[styles.ledgerHeaderCell, { flex: 2.5 }]}>Ref / Note / Mfg Unit</Text>
                <Text style={[styles.ledgerHeaderCell, { flex: 1 }]}>User</Text>
              </View>

              {/* Rows */}
              {(showAllRows ? ledger : ledger.slice(0, LEDGER_PAGE_SIZE)).map((log) => {
                const txDate = formatDate(log.createdAt, 'dateTimeShort');

                let badgeText = colors.text.muted;
                if (log.type === 'IN') {
                  badgeText = colors.success;
                } else if (log.type === 'OUT') {
                  badgeText = colors.danger;
                } else {
                  badgeText = colors.primary;
                }


                return (
                  <DetailRow key={log._id} style={styles.ledgerBodyRow}>
                    <Text style={[styles.ledgerCell, { ...Typography.caption, flex: 1.2 }]}>{txDate}</Text>
                    <Text style={[styles.ledgerCell, { flex: 1.5 }]} numberOfLines={1}>{log.warehouseName}</Text>
                    <View style={[styles.ledgerCell, { width: 90 }]}>
                      <StatusPill  label={<>{log.type}</>} textStyle={[styles.typeBadgeText, { color: badgeText }]} />
                    </View>
                    <Text style={[styles.ledgerCell, { width: 90, textAlign: 'center', color: colors.text.secondary }]}>
                      {log.packing || 0} Pcs
                    </Text>
                    <Text style={[styles.ledgerCell, { width: 100, textAlign: 'right', ...Typography.bodyStrong, color: log.type === 'IN' ? colors.success : log.type === 'OUT' ? colors.danger : colors.text.primary }]}>
                      {formatStock(log.qtyBoxes, log.packing || 1, true, true)}
                    </Text>
                    <Text style={[styles.ledgerCell, { width: 100, textAlign: 'right', ...Typography.bodyStrong }]}>
                      {formatStock(log.balanceBoxes, log.packing || 1, false, true)}
                    </Text>
                    <View style={[styles.ledgerCell, { flex: 2.5 }]}>
                      {log.reference ? <Text style={styles.ledgerRefText}>Ref: {log.reference}</Text> : null}
                      {log.note ? <Text style={styles.ledgerNoteText}>{log.note}</Text> : null}
                      {log.manufacturingUnitName ? (
                        <Text style={styles.brandEyebrow}>
                           {log.manufacturingUnitName}
                        </Text>
                      ) : null}
                      {!log.reference && !log.note && !log.manufacturingUnitName ? <Text style={styles.captionMuted2}>—</Text> : null}
                    </View>
                    <Text style={[styles.ledgerCell, { flex: 1 }]} numberOfLines={1}>{log.createdBy || 'System'}</Text>
                  </DetailRow>
                );
              })}

              {!showAllRows && ledger.length > LEDGER_PAGE_SIZE && (
                <TouchableOpacity
                  onPress={() => setShowAllRows(true)}
                  style={styles.padXlCenter}
                  accessibilityRole="button"
                  accessibilityLabel={`Show all ${ledger.length} ledger entries`}
                >
                  <Text style={styles.bodySecondary}>
                    Showing the newest {LEDGER_PAGE_SIZE} of {ledger.length} entries. Show all
                  </Text>
                </TouchableOpacity>
              )}

              {ledger.length >= LEDGER_FETCH_CAP && (
                <View style={styles.padXlCenter}>
                  <Text style={styles.mutedBodySpaced}>
                    Only the newest {LEDGER_FETCH_CAP} entries are kept. Narrow the date range for older movements.
                  </Text>
                </View>
              )}

              {ledger.length === 0 && (
                <View style={styles.padXlCenter}>
                  <Ionicons name="clipboard-outline" size={24} color={colors.text.muted} />
                  <Text style={styles.mutedBodySpaced}>No ledger actions recorded yet</Text>
                </View>
              )}
            </View>
            </ScrollView>
          )}
        </ScrollView>
      </AppModal>
  );
}
