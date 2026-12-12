import { formatDate } from '../../../utils/format';
import { AppModal } from '../../../components/AppModal';
import { StatusPill } from '../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { useToast } from '../../../utils/ToastContext';
import { api, StockLedger } from '../../../utils/api';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../inventoryStyles';
import { formatStock } from '../inventoryFormat';

export default function StockLedgerModal({ visible, productInfo, warehouseId, onClose }: { visible: boolean; productInfo: { id: string; name: string; packing?: number; vendorId?: string } | null; warehouseId?: string; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const [ledger, setLedger] = useState<StockLedger[]>([]);
  const [loading, setLoading] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const loadLedger = useCallback(async () => {
    if (!productInfo) return;
    setLoading(true);
    try {
      const history = await api.getStockLedger(productInfo.id, warehouseId === 'all' ? undefined : warehouseId, productInfo.packing, productInfo.vendorId, startDate, endDate);
      setLedger(history);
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.primary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.snug, height: 32 }}>
            <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginRight: Spacing.tight }}>From:</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date',
                value: startDate,
                onChange: (e: any) => setStartDate(e.target.value),
                style: { ...Typography.bodySm, border: 'none', outline: 'none', background: 'transparent', color: colors.text.primary }
              })
            ) : (
              <TextInput
                style={{ ...Typography.bodySm, color: colors.text.primary, minWidth: 90 }}
                placeholder="YYYY-MM-DD"
                value={startDate}
                onChangeText={setStartDate}
              />
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.primary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.snug, height: 32 }}>
            <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginRight: Spacing.tight }}>To:</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date',
                value: endDate,
                onChange: (e: any) => setEndDate(e.target.value),
                style: { ...Typography.bodySm, border: 'none', outline: 'none', background: 'transparent', color: colors.text.primary }
              })
            ) : (
              <TextInput
                style={{ ...Typography.bodySm, color: colors.text.primary, minWidth: 90 }}
                placeholder="YYYY-MM-DD"
                value={endDate}
                onChangeText={setEndDate}
              />
            )}
          </View>
          {(startDate || endDate) && (
            <TouchableOpacity onPress={() => { setStartDate(''); setEndDate(''); }} style={{ paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>

        <ScrollView style={{ flex: 1, marginVertical: Spacing.md }} showsVerticalScrollIndicator={true}>
          {loading ? (
            <View style={{ padding: Spacing.xl, alignItems: 'center' }}>
              <Text style={{ color: colors.text.muted }}>खाता बही लोड हो रहा है...</Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ flexGrow: 1 }}>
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
              {ledger.map((log) => {
                const txDate = formatDate(log.createdAt, 'dateTimeShort');

                let badgeBg = colors.bg.secondary;
                let badgeText = colors.text.muted;
                if (log.type === 'IN') {
                  badgeBg = colors.success + '15';
                  badgeText = colors.success;
                } else if (log.type === 'OUT') {
                  badgeBg = colors.danger + '15';
                  badgeText = colors.danger;
                } else {
                  badgeBg = colors.primary + '15';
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
                        <Text style={{ ...Typography.eyebrow, color: colors.primary, marginTop: 1 }}>
                           {log.manufacturingUnitName}
                        </Text>
                      ) : null}
                      {!log.reference && !log.note && !log.manufacturingUnitName ? <Text style={{ ...Typography.caption, color: colors.text.muted }}>—</Text> : null}
                    </View>
                    <Text style={[styles.ledgerCell, { flex: 1 }]} numberOfLines={1}>{log.createdBy || 'System'}</Text>
                  </View>
                );
              })}

              {ledger.length === 0 && (
                <View style={{ padding: Spacing.xl, alignItems: 'center' }}>
                  <Ionicons name="clipboard-outline" size={24} color={colors.text.muted} />
                  <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.tight }}>No ledger actions recorded yet</Text>
                </View>
              )}
            </View>
            </ScrollView>
          )}
        </ScrollView>
      </AppModal>
  );
}
