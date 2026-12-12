import React from 'react';
import { View, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../components/PressableOpacity';
import { AppTextInput as TextInput } from '../components/AppTextInput';
import { AppText as Text } from '../components/AppText';
import { Spacing, Radius, Typography } from '../constants/theme';
import { Payment, Customer, Vendor, api } from '../utils/api';
import { AppModal } from '../components/AppModal';
import { FormField } from '../components/FormField';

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
            res = await api.getCustomers();
          } else if (partyType === 'Vendor') {
            res = await api.getVendors();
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
      <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm, zIndex: 100 } as any}>
        <Text style={styles.label}>{partyType} *</Text>
        {/* Inner wrapper is the positioning anchor — dropdown left:0/right:0 matches input width */}
        <View style={{ position: 'relative' }}>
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
                      GST Bal: ₹{formatNumber((p.regularBalance || 0))}
                      {canAccessCash && ` | Cash Bal: ₹${formatNumber((p.cashBalance || 0))}`}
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
          <View style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: 10, marginBottom: Spacing.md, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>Current due balance</Text>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: 2 }}>
                GST: ₹{formatNumber(((parties.find(p => p._id === partyId)?.regularBalance) || 0))}
                {canAccessCash && ` | Cash: ₹${formatNumber((parties.find(p => p._id === partyId)?.cashBalance) || 0)}`}
              </Text>
            </View>
            <TouchableOpacity
              style={{ backgroundColor: colors.primary + '15', borderColor: colors.primary + '40', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.xs }}
              onPress={() => {
                const selParty = parties.find(p => p._id === partyId);
                if (selParty) {
                  const bal = mode === 'cash' ? (selParty.cashBalance || 0) : (selParty.regularBalance || 0);
                  if (bal > 0) setAmount(bal.toString());
                }
              }}
            >
              <Text style={{ ...Typography.caption, color: colors.primary }}>Fill Due</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Amount */}
        <View style={{ marginBottom: Spacing.md }}>
          <Text style={styles.label}>Amount *</Text>
          <View style={[styles.input, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 0 }]}>
            <Text style={{ paddingLeft: 12, paddingRight: Spacing.xs, color: colors.text.secondary, fontWeight: '600' }}>₹</Text>
            <TextInput
              style={{ ...Typography.body, flex: 1, height: '100%', color: colors.text.primary }}
              placeholder="0.00"
              placeholderTextColor={colors.text.muted}
              value={amount}
              onChangeText={setAmount}
              keyboardType="numeric"
            />
          </View>
        </View>

        {/* Date */}
        <View style={{ marginBottom: Spacing.md }}>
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
                style={{ ...Typography.body, flex: 1, height: '100%', color: colors.text.primary }}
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
            <View style={{ flex: 1, zIndex: 1000 }}>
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
          
          <View style={{ marginBottom: Spacing.md }}>
            <Text style={styles.label}>Payment Method</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: Spacing.xs }}>
              {methods.map(m => (
                <TouchableOpacity
                  key={m}
                  style={[
                    styles.toggleBtn, 
                    { marginRight: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: 9999 },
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
        <View style={{ marginBottom: Spacing.md, zIndex: 500, position: 'relative' }}>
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
        <View style={{ marginBottom: Spacing.md, zIndex: 100, position: 'relative' }}>
          <FormField label="Notes">
            <TextInput
              style={{ height: 80, paddingTop: 10 }}                placeholder="Remarks..."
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

