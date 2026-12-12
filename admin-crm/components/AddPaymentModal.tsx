import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, ScrollView, Platform, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatMoneyAuto } from '../utils/format';
import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppTextInput as TextInput } from './AppTextInput';
import { AppText as Text } from './AppText';
import { Spacing, Radius, LightColors, Typography, Shadows, withAlpha } from '../constants/theme';
import { api } from '../utils/api';
import { useAuth } from '../utils/auth';
import { useTheme, useStyles } from '../utils/themeContext';
import { useToast } from '../utils/ToastContext';
import { AppModal } from './AppModal';
import { FormField } from './FormField';
import { unwrapList } from '../utils/api/core';

export const GATEWAY_CLEARING_ACCOUNTS = [
  { _id: 'clearing_razorpay', name: 'Razorpay Online Gateway Clearing Account', code: 'RAZORPAY', type: 'online_gateway' },
  { _id: 'clearing_cod_courier', name: 'Courier COD Clearing Account (Delhivery/Shiprocket)', code: 'COD_COURIER', type: 'cod_courier' },
  { _id: 'clearing_cash_box', name: 'Store Counter Cash Box Clearing Account', code: 'CASH_BOX', type: 'counter_cash' },
];

export function AddPaymentModal({ visible, onClose, onSaved, initialType, fixedPartyId, fixedPartyName }: { visible: boolean, onClose: () => void, onSaved: () => void, initialType: 'receive' | 'make', fixedPartyId?: string, fixedPartyName?: string }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const getLocalDateString = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const [type, setType] = useState<'receive' | 'make'>(initialType);
  const [partyType, setPartyType] = useState<'Customer' | 'Vendor' | 'Gateway Clearing'>(initialType === 'receive' ? 'Customer' : 'Vendor');
  const [parties, setParties] = useState<any[]>([]);
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [showPartyDropdown, setShowPartyDropdown] = useState(false);
  const partyInputRef = useRef<any>(null);
  const [dropdownLayout, setDropdownLayout] = useState<{ x: number; y: number; width: number } | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getLocalDateString());
  const [mode, setMode] = useState<'regular' | 'cash'>('regular');
  const [method, setMethod] = useState<'Cash' | 'Bank Transfer' | 'Cheque' | 'UPI'>('Cash');
  const [showMethodDropdown, setShowMethodDropdown] = useState(false);
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  const methods = ['Cash', 'Bank Transfer', 'Cheque', 'UPI'];

  useEffect(() => {
    if (visible) {
      setType(initialType);
      setPartyType(initialType === 'receive' ? 'Customer' : 'Vendor');
      setPartyId(fixedPartyId || '');
      setPartyName(fixedPartyName || '');
      setShowPartyDropdown(false);
      setAmount('');
      setDate(getLocalDateString());
      setMode('regular');
      setMethod('Cash');
      setReferenceNo('');
      setNotes('');
    }
  }, [visible, initialType]);

  useEffect(() => {
    if (visible) {
      const loadParties = async () => {
        try {
          let res: any[] = [];
          if (partyType === 'Customer') {
            res = unwrapList(await api.getCustomers());
          } else if (partyType === 'Vendor') {
            res = unwrapList(await api.getVendors());
          } else {
            res = GATEWAY_CLEARING_ACCOUNTS;
          }
          setParties(res);

          // Auto-populate partyName if fixedPartyId was passed without name
          if (fixedPartyId && !partyName) {
            const found = res.find((p: any) => p._id === fixedPartyId);
            if (found) setPartyName(found.company || found.name);
          }
        } catch (err) {
          console.error(err);
        }
      };
      loadParties();
    }
  }, [visible, partyType, fixedPartyId]);

  const filteredParties = partyName
    ? parties.filter(p => (p.company || p.name).toLowerCase().includes(partyName.toLowerCase()))
    : parties;

  const handleSelectParty = (p: any) => {
    setPartyId(p._id);
    setPartyName(p.company || p.name);
    setShowPartyDropdown(false);
    setDropdownLayout(null);
  };

  const measureInput = useCallback(() => {
    if (partyInputRef.current && !fixedPartyId) {
      partyInputRef.current.measureInWindow((x: number, y: number, width: number, height: number) => {
        setDropdownLayout({ x, y: y + height + 4, width });
      });
    }
  }, [fixedPartyId]);

  const handleSave = async () => {
    if (!partyId || !amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      showToast('Please select a party and enter a valid amount.', 'error');
      return;
    }

    const parsedDate = date ? new Date(date) : new Date();
    if (isNaN(parsedDate.getTime())) {
      showToast('Please enter a valid date (YYYY-MM-DD).', 'error');
      return;
    }

    try {
      await api.createPayment({
        type,
        partyType: partyType as any,
        partyId,
        partyName,
        amount: Number(amount),
        mode,
        paymentMethod: method,
        referenceNo: referenceNo.trim(),
        notes: notes.trim(),
        date: parsedDate.toISOString(),
      });
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save payment.', 'error');
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={type === 'receive' ? 'Receive Payment' : 'Make Payment'}
      size="md"
      keyboardAvoiding
      scrollable={false}
      bodyStyle={{ padding: 0 }}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save payment', primary: true, onPress: handleSave, disabled: !(partyId && amount) },
      ]}
    >
      {/* Party Selection — outside ScrollView so dropdown can render below without being clipped by ScrollView */}
      <View style={{ paddingHorizontal: Spacing.xxl, paddingTop: Spacing.lg, paddingBottom: Spacing.sm, zIndex: 100 } as any}>
        <Text style={styles.label}>{partyType} *</Text>
        {/* Inner wrapper is the positioning anchor — dropdown left:0/right:0 matches input width */}
        <View style={styles.positionRelative}>
          <TextInput
            style={[styles.input, fixedPartyId && { backgroundColor: colors.bg.secondary, color: colors.text.muted }]}
            placeholder={`Search ${type === 'receive' ? 'customer' : 'vendor'}...`}
            placeholderTextColor={colors.text.muted}
            value={partyName}
            onChangeText={(txt) => {
              setPartyName(txt);
              const exact = parties.find(p => (p.company || p.name).toLowerCase() === txt.trim().toLowerCase());
              if (exact) { setPartyId(exact._id); } else { setPartyId(''); }
              setShowPartyDropdown(true);
            }}
            onFocus={() => { if (!fixedPartyId) setShowPartyDropdown(true); }}
            editable={!fixedPartyId}
          />
          {showPartyDropdown && filteredParties.length > 0 && (
            <View style={[styles.dropdownList, { maxHeight: 220 }]}>
              <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                {filteredParties.slice(0, 8).map((p) => (
                  <TouchableOpacity
                    key={p._id}
                    style={styles.dropdownItem}
                    onPress={() => handleSelectParty(p)}
                  >
                    <Text style={styles.dropdownItemText}>{p.company || p.name}</Text>
                    <Text style={styles.dropdownItemSub}>
                      GST Bal: {formatMoneyAuto((p.regularBalance || 0))}
                      {canAccessCash && ` | Cash Bal: ${formatMoneyAuto((p.cashBalance || 0))}`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </View>


      <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Selected Party Balance Preview & Quick Fill */}
        {partyId && (
          <View style={styles.summaryRow}>
            <View>
              <Text style={styles.eyebrowColorMutedFontWeight600}>Current due balance</Text>
              <Text style={styles.bodySmFontWeight600ColorPrimaryMarginTop2}>
                GST: {formatMoneyAuto(((parties.find(p => p._id === partyId)?.regularBalance) || 0))}
                {canAccessCash && ` | Cash: ${formatMoneyAuto((parties.find(p => p._id === partyId)?.cashBalance) || 0)}`}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.accentChip}
              onPress={() => {
                const selParty = parties.find(p => p._id === partyId);
                if (selParty) {
                  const bal = mode === 'cash' ? (selParty.cashBalance || 0) : (selParty.regularBalance || 0);
                  if (bal > 0) setAmount(bal.toString());
                }
              }}
            >
              <Text style={styles.captionPrimary}>Fill Due</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Amount */}
        <View style={styles.mbMd}>
          <Text style={styles.label}>Amount *</Text>
          <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 0 }]}>
            <Text style={styles.paddingLeft12PaddingRightXsColorSecondaryFontWeight600}>₹</Text>
            <TextInput
              style={styles.bodyFillHeight100ColorPrimary}
              placeholder="0.00"
              placeholderTextColor={colors.text.muted}
              value={amount}
              onChangeText={setAmount}
              keyboardType="numeric"
            />
          </View>
        </View>

        {/* Date */}
        <View style={styles.mbMd}>
          <Text style={styles.label}>Date *</Text>
          <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: 12 }]}>
            <Ionicons name="calendar-outline" size={16} color={colors.text.muted} />
            {Platform.OS === 'web' ? React.createElement('input', {
              type: 'date',
              value: date,
              onChange: (e: any) => setDate(e.target.value),
              style: { ...Typography.body, flex: 1, height: '100%', border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
            }) : (
              <TextInput
                style={styles.bodyFillHeight100ColorPrimary}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.text.muted}
                value={date}
                onChangeText={setDate}
              />
            )}
          </View>
        </View>

        {/* Mode & Method row */}
        {canAccessCash && (
          <View style={[styles.row, { zIndex: 1000, position: 'relative' }]}>
            <View style={styles.fillZIndex1000}>
              <Text style={styles.label}>Mode</Text>
              <View style={styles.toggleGroup}>
                <TouchableOpacity
                  style={[styles.toggleBtn, mode === 'regular' && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  onPress={() => setMode('regular')}
                >
                  <Text style={[styles.toggleText, mode === 'regular' && { color: colors.onPrimary }]}>GST (Regular)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.toggleBtn, mode === 'cash' && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  onPress={() => setMode('cash')}
                >
                  <Text style={[styles.toggleText, mode === 'cash' && { color: colors.onPrimary }]}>Cash</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
          
          <View style={styles.mbMd}>
            <Text style={styles.label}>Payment Method</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mtXs}>
              {methods.map(m => (
                <TouchableOpacity
                  key={m}
                  style={[
                    styles.toggleBtn, 
                    { marginRight: Spacing.sm, paddingHorizontal: Spacing.lg, borderRadius: 9999 },
                    method === m && { backgroundColor: colors.primary, borderColor: colors.primary }
                  ]}
                  onPress={() => setMethod(m as any)}
                >
                  <Text style={[styles.toggleText, method === m && { color: colors.onPrimary }]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

        {/* Reference */}
        <View style={styles.marginBottomMdZIndex500PositionRelative}>
          <FormField label="Reference No. (Cheque / UTR)">
            <TextInput
              placeholder="Optional"
              placeholderTextColor={colors.text.muted}
              value={referenceNo}
              onChangeText={setReferenceNo}
            />
          </FormField>
        </View>

        {/* Notes */}
        <View style={styles.marginBottomMdZIndex100PositionRelative}>
          <FormField label="Notes">
            <TextInput
              style={styles.height80PaddingTop10}                placeholder="Remarks..."
              placeholderTextColor={colors.text.muted}
              value={notes}
              onChangeText={setNotes}
              multiline
              textAlignVertical="top"
            />
          </FormField>
        </View>
  </ScrollView>
    </AppModal>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%' },
  headerBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg, marginBottom: Spacing.sm },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, paddingHorizontal: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, gap: 10 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  
  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 12, minHeight: 44, gap: 6 },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 160, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: withAlpha(colors.primary, 0.031) },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  tableCard: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  tableHeader: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.bg.secondary, borderBottomWidth: 1, borderBottomColor: colors.border },
  th: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },
  tableRow: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1, borderBottomColor: colors.border },
  td: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs },
  badgeText: { ...Typography.eyebrow },
  statCard: { flex: 1, minWidth: 130, backgroundColor: colors.bg.card, borderRadius: Radius.lg, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border },
  statLabel: { ...Typography.eyebrow },
  statValue: { ...Typography.h3, fontWeight: '600', marginTop: 2 },
  actionPillBtn: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, minHeight: 44, borderRadius: Radius.md, borderWidth: 1, backgroundColor: withAlpha(colors.primary, 0.082), borderColor: withAlpha(colors.primary, 0.251) },
  actionPillText: { ...Typography.caption },
  iconBtn: { padding: 6 },
  emptyContainer: { padding: Spacing.xxxl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.body, marginTop: 10, color: colors.text.muted },

  modalBody: { padding: Spacing.xxl },
  row: { flexDirection: 'row', gap: Spacing.lg, marginBottom: Spacing.lg },
  label: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: 6 },
  input: { ...Typography.body, height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 12, backgroundColor: colors.bg.primary, color: colors.text.primary },
  
  toggleGroup: { flexDirection: 'row', height: 44, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  toggleBtn: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary },
  toggleText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  
  dropdownWrap: { position: 'relative' },
  dropdownList: { position: 'absolute', top: '100%', left: 0, right: 0, backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, marginTop: Spacing.xs, maxHeight: 220, zIndex: 9999, ...Shadows.modal, overflow: 'hidden' },
  dropdownItem: { padding: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  dropdownItemSub: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },
  positionRelative: { position: 'relative' },
  summaryRow: { backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: 10, marginBottom: Spacing.lg, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrowColorMutedFontWeight600: { ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' },
  bodySmFontWeight600ColorPrimaryMarginTop2: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: 2 },
  accentChip: { backgroundColor: withAlpha(colors.primary, 0.082), borderColor: withAlpha(colors.primary, 0.251), borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.xs },
  captionPrimary: { ...Typography.caption, color: colors.primary },
  mbMd: { marginBottom: Spacing.lg },
  paddingLeft12PaddingRightXsColorSecondaryFontWeight600: { paddingLeft: 12, paddingRight: Spacing.xs, color: colors.text.secondary, fontWeight: '600' },
  bodyFillHeight100ColorPrimary: { ...Typography.body, flex: 1, height: '100%', color: colors.text.primary },
  fillZIndex1000: { flex: 1, zIndex: 1000 },
  mtXs: { marginTop: Spacing.xs },
  marginBottomMdZIndex500PositionRelative: { marginBottom: Spacing.lg, zIndex: 500, position: 'relative' },
  marginBottomMdZIndex100PositionRelative: { marginBottom: Spacing.lg, zIndex: 100, position: 'relative' },
  height80PaddingTop10: { height: 80, paddingTop: 10 }
});

