import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { AppText as Text } from '../../../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { api, Customer } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { isCompletePincode, lookupPincode } from '../../../../utils/lookup';
import { validateGstinWithState } from '../../../../utils/gst';
import { useToast } from '../../../../utils/ToastContext';
import { AppModal } from '../../../../components/AppModal';
import { FormField } from '../../../../components/FormField';
import { createStyles } from '../customerStyles';
import { GST_STATE_CODES } from '../partyConstants';

export default function AddEditCustomerModal({
  visible, onClose, onSaved, customer
}: { visible: boolean; onClose: () => void; onSaved: () => void; customer?: Customer | null }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const [customerType, setCustomerType] = useState<'gst' | 'cash'>('gst');
  const [customerSegment, setCustomerSegment] = useState<'b2c' | 'b2b' | 'doctor'>('b2b');
  const [partySubType, setPartySubType] = useState<'individual' | 'retailer' | 'pharmacy' | 'distributor' | 'super_stockist' | 'wholesaler' | 'stockist' | 'hospital' | 'clinic' | 'institution' | 'doctor' | 'other'>('distributor');
  const [recordTracking, setRecordTracking] = useState<'invoice_ledger' | 'cash_ledger'>('invoice_ledger');
  const [company, setCompany] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [selectedDropdownTerm, setSelectedDropdownTerm] = useState('Net 30');
  const [showTermsDropdown, setShowTermsDropdown] = useState(false);

  const standardTerms = ['Due on Receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90'];

  const handleDropdownTermChange = (value: string) => {
    setSelectedDropdownTerm(value);
    if (value !== 'Custom') {
      setPaymentTerms(value);
    } else {
      if (standardTerms.includes(paymentTerms)) {
        setPaymentTerms('');
      }
    }
  };

  // Billing Address
  const [billingStreet, setBillingStreet] = useState('');
  const [billingPin, setBillingPin] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [billingState, setBillingState] = useState('Maharashtra');

  // Shipping Address Same Checkbox
  const [shippingSameAsBilling, setShippingSameAsBilling] = useState(false);

  // Shipping Address
  const [shippingStreet, setShippingStreet] = useState('');
  const [shippingPin, setShippingPin] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingState, setShippingState] = useState('Maharashtra');

  // Balances
  const [regularBalance, setRegularBalance] = useState('');
  const [cashBalance, setCashBalance] = useState('');

  const [salesVolume, setSalesVolume] = useState('');
  const [saving, setSaving] = useState(false);

  const [loadingBillingPin, setLoadingBillingPin] = useState(false);
  const [loadingShippingPin, setLoadingShippingPin] = useState(false);
  const [loadingGst, setLoadingGst] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (customer) {
      setCustomerSegment(customer.customerSegment || 'b2b');
      setCustomerType(customer.customerSegment === 'b2c' ? 'cash' : customer.customerType || 'gst');
      setPartySubType(customer.partySubType || (customer.customerSegment === 'b2c' ? 'individual' : 'distributor'));
      setCompany(customer.company || '');
      setContactPerson(customer.contactPerson || customer.name || '');
      setPhone(customer.phone || '');
      setEmail(customer.email || '');
      setGstin(customer.gstin || '');
      setPan(customer.pan || '');
      setPlaceOfSupply(customer.placeOfSupply || customer.state || '');

      const currentTerms = customer.paymentTerms || 'Net 30';
      setPaymentTerms(currentTerms);
      if (standardTerms.includes(currentTerms)) {
        setSelectedDropdownTerm(currentTerms);
      } else {
        setSelectedDropdownTerm('Custom');
      }

      const billing = customer.billingAddress || { street: '', pin: '', city: '', state: '' };
      setBillingStreet(billing.street || '');
      setBillingPin(billing.pin || '');
      setBillingCity(billing.city || '');
      setBillingState(billing.state || 'Maharashtra');

      setShippingSameAsBilling(!!customer.shippingSameAsBilling);

      const shipping = customer.shippingAddress || { street: '', pin: '', city: '', state: '' };
      setShippingStreet(shipping.street || '');
      setShippingPin(shipping.pin || '');
      setShippingCity(shipping.city || '');
      setShippingState(shipping.state || 'Maharashtra');

      setRegularBalance(customer.regularBalance.toString());
      setCashBalance(customer.cashBalance ? customer.cashBalance.toString() : '0');
      setRecordTracking(customer.recordTracking || 'invoice_ledger');

      setSalesVolume(customer.salesVolume.toString());
    } else {
      setCustomerType('gst');
      setCustomerSegment('b2b');
      setPartySubType('distributor');
      setRecordTracking('invoice_ledger');
      setCompany('');
      setContactPerson('');
      setPhone('');
      setEmail('');
      setGstin('');
      setPan('');
      setPlaceOfSupply('');
      setPaymentTerms('Net 30');
      setSelectedDropdownTerm('Net 30');
      setShowTermsDropdown(false);
      setBillingStreet('');
      setBillingPin('');
      setBillingCity('');
      setBillingState('Maharashtra');
      setShippingSameAsBilling(false);
      setShippingStreet('');
      setShippingPin('');
      setShippingCity('');
      setShippingState('Maharashtra');
      setRegularBalance('');
      setCashBalance('');

      setSalesVolume('');
    }
  }, [customer, visible]);

  // GSTIN Changes -> Extract PAN and Place of Supply State
  const handleGstinChange = (val: string) => {
    setGstin(val);
    const cleaned = val.trim().toUpperCase();

    // PAN Extract (char 3 to 12)
    if (cleaned.length >= 12) {
      const panPart = cleaned.substring(2, 12);
      if (/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panPart)) {
        setPan(panPart);
      }
    }

    // Place of supply extract (char 1-2 state code)
    if (cleaned.length >= 2) {
      const stateCode = cleaned.substring(0, 2);
      const stateName = GST_STATE_CODES[stateCode];
      if (stateName) {
        setPlaceOfSupply(stateName);
      }
    }
  };

  const handleAutoFillGst = async () => {
    if (!gstin.trim()) {
      showToast('Please enter a GSTIN first.', 'error');
      return;
    }
    setLoadingGst(true);
    try {
      const data = await api.verifyGSTIN(gstin.trim());
      setCompany(data.companyName);
      setContactPerson(data.companyName.split('(')[0].trim());
      setBillingStreet(data.billingAddress);
      setBillingState(data.state);
      setPlaceOfSupply(data.placeOfSupply);

      if (gstin.length >= 12) {
        setPan(gstin.substring(2, 12).toUpperCase());
      }

      showToast('GSTIN verified & profile auto-filled!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Verification failed. Please check GSTIN format.', 'error');
    } finally {
      setLoadingGst(false);
    }
  };

  // Billing Pin Change Handler
  const handleBillingPinChange = async (val: string) => {
    setBillingPin(val);
    if (!isCompletePincode(val)) return;
    setLoadingBillingPin(true);
    try {
      const result = await lookupPincode(val);
      if (!result) {
        showToast('Could not look up the city and state for this PIN. Enter them manually.', 'warning');
        return;
      }
      setBillingCity(result.city);
      setBillingState(result.state);
      if (shippingSameAsBilling) {
        setShippingCity(result.city);
        setShippingState(result.state);
        setShippingPin(val);
      }
    } finally {
      setLoadingBillingPin(false);
    }
  };

  // Shipping Pin Change Handler
  const handleShippingPinChange = async (val: string) => {
    setShippingPin(val);
    if (!isCompletePincode(val)) return;
    setLoadingShippingPin(true);
    try {
      const result = await lookupPincode(val);
      if (!result) {
        showToast('Could not look up the city and state for this PIN. Enter them manually.', 'warning');
        return;
      }
      setShippingCity(result.city);
      setShippingState(result.state);
    } finally {
      setLoadingShippingPin(false);
    }
  };

  // Checkbox Change Handler
  const handleCheckboxChange = (checked: boolean) => {
    setShippingSameAsBilling(checked);
    if (checked) {
      setShippingStreet(billingStreet);
      setShippingPin(billingPin);
      setShippingCity(billingCity);
      setShippingState(billingState);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    if (customerSegment === 'doctor') { showToast('Doctor profiles are created and approved through the Medical Representative lifecycle.', 'success'); return; }
    const isCash = customerSegment === 'b2c' || customerType === 'cash';
    const primaryName = isCash ? contactPerson.trim() : company.trim();

    if (!primaryName) {
      setShowErrors(true);
      showToast(isCash ? 'Customer / Contact Name is required' : 'Company Name is required', 'error');
      return;
    }
    setShowErrors(false);

    if (!isCash && gstin.trim()) {
      const targetState = placeOfSupply.trim() || billingState.trim();
      const gstCheck = validateGstinWithState(gstin.trim(), targetState);
      if (!gstCheck.valid) {
        showToast(gstCheck.error ?? 'Unable to verify this GSTIN.', 'error');
        return;
      }
    }

    const payload = {
      name: contactPerson.trim() || company.trim(),
      company: isCash ? '' : company.trim(),
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      email: email.trim(),
      customerType,
      recordTracking,
      gstin: isCash ? '' : gstin.trim().toUpperCase(),
      pan: isCash ? '' : pan.trim().toUpperCase(),
      placeOfSupply: isCash ? '' : placeOfSupply.trim(),
      state: placeOfSupply.trim() || billingState,
      paymentTerms: paymentTerms.trim(),
      billingAddress: {
        street: billingStreet.trim(),
        pin: billingPin.trim(),
        city: billingCity.trim(),
        state: billingState.trim()
      },
      shippingAddress: {
        street: shippingSameAsBilling ? billingStreet.trim() : shippingStreet.trim(),
        pin: shippingSameAsBilling ? billingPin.trim() : shippingPin.trim(),
        city: shippingSameAsBilling ? billingCity.trim() : shippingCity.trim(),
        state: shippingSameAsBilling ? billingState.trim() : shippingState.trim()
      },
      shippingSameAsBilling,
      regularBalance: isCash ? 0 : (parseInt(regularBalance) || 0),
      cashBalance: canAccessCash ? (parseInt(cashBalance) || 0) : 0,

      salesVolume: parseInt(salesVolume) || 0,
    };

    setSaving(true);
    try {
      if (customer) {
        await api.updateCustomer(customer._id, payload);
      } else {
        await api.createCustomer(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : 'Failed to save customer details', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={customer ? 'Edit Customer' : 'Add Customer'}
      subtitle={customer ? customer.company || customer.name || undefined : undefined}
      size="lg"
      keyboardAvoiding
      bodyStyle={{ padding: Spacing.lg }}
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: customer ? 'Save customer' : 'Add customer', primary: true, onPress: handleSave, loading: saving },
      ]}
    >
          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Business Segment</Text></View>
          {customer?.customerSegment === 'doctor' ? (
            <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginBottom: Spacing.compact }}>Doctor / Healthcare Professional records are managed through the MR approval workflow and are read-only in this customer form.</Text>
          ) : (
            <View style={{ flexDirection: 'row', gap: Spacing.snug, marginBottom: Spacing.airy }}>
              {([{ value: 'b2c', label: 'B2C · Individual', icon: 'person-outline' }, { value: 'b2b', label: 'B2B · Business', icon: 'business-outline' }] as const).map(option => (
                <TouchableOpacity key={option.value} onPress={() => { setCustomerSegment(option.value); if (option.value === 'b2c') { setCustomerType('cash'); setRecordTracking('cash_ledger'); } else { setCustomerType('gst'); setRecordTracking('invoice_ledger'); } }} style={[styles.typeSelectorBtn, { borderColor: customerSegment === option.value ? colors.primary : colors.border, backgroundColor: customerSegment === option.value ? colors.primary + '14' : colors.bg.card }]}>
                  <Ionicons name={option.icon as any} size={16} color={customerSegment === option.value ? colors.primary : colors.text.muted} />
                  <Text style={[styles.typeSelectorText, { color: customerSegment === option.value ? colors.primary : colors.text.secondary }]}>{option.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {customerSegment === 'b2b' && (
            <FormField label="Business account subtype">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                {([
                  ['distributor', 'Distributor'], ['super_stockist', 'Super stockist'], ['wholesaler', 'Wholesaler'],
                  ['retailer', 'Retailer'], ['pharmacy', 'Pharmacy'], ['hospital', 'Hospital'],
                  ['clinic', 'Clinic'], ['institution', 'Institution'], ['other', 'Other']
                ] as const).map(([value, label]) => (
                  <TouchableOpacity key={value} onPress={() => setPartySubType(value)} style={{ paddingHorizontal: Spacing.snug, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: partySubType === value ? colors.primary : colors.border, backgroundColor: partySubType === value ? colors.primary + '14' : colors.bg.card }}>
                    <Text style={{ ...Typography.caption, color: partySubType === value ? colors.primary : colors.text.secondary }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </FormField>
          )}

          {customerSegment === 'b2b' && canAccessCash && (
            <>
              <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Tax / Billing Registration</Text></View>

              <View style={styles.formGroup}>
                <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.xs }}>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      customerType === 'gst' && { backgroundColor: colors.primary + '18', borderColor: colors.primary }
                    ]}
                    onPress={() => {
                      setCustomerType('gst');
                      setRecordTracking('invoice_ledger');
                    }}
                  >
                    <Ionicons name="business-outline" size={16} color={customerType === 'gst' ? colors.primary : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: customerType === 'gst' ? colors.primary : colors.text.secondary }]}>
                      GST Registered
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      customerType === 'cash' && { backgroundColor: colors.warning + '18', borderColor: colors.warning }
                    ]}
                    onPress={() => {
                      setCustomerType('cash');
                      setRecordTracking('cash_ledger');
                    }}
                  >
                    <Ionicons name="cash-outline" size={16} color={customerType === 'cash' ? colors.warning : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: customerType === 'cash' ? colors.warning : colors.text.secondary }]}>
                      Cash / Unregistered
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Ledger / Record Tracking style</Text></View>

              <View style={styles.formGroup}>
                <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.xs }}>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      recordTracking === 'invoice_ledger' && { backgroundColor: colors.primary + '18', borderColor: colors.primary },
                      customerType === 'cash' && { opacity: 0.4 }
                    ]}
                    disabled={customerType === 'cash'}
                    onPress={() => setRecordTracking('invoice_ledger')}
                  >
                    <Ionicons name="receipt-outline" size={16} color={recordTracking === 'invoice_ledger' ? colors.primary : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: recordTracking === 'invoice_ledger' ? colors.primary : colors.text.secondary }]}>
                      GST / Regular Invoice Ledger {customerType === 'cash' ? '(Disabled)' : ''}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.typeSelectorBtn,
                      recordTracking === 'cash_ledger' && { backgroundColor: colors.warning + '18', borderColor: colors.warning }
                    ]}
                    onPress={() => setRecordTracking('cash_ledger')}
                  >
                    <Ionicons name="wallet-outline" size={16} color={recordTracking === 'cash_ledger' ? colors.warning : colors.text.muted} />
                    <Text style={[styles.typeSelectorText, { color: recordTracking === 'cash_ledger' ? colors.warning : colors.text.secondary }]}>
                      Cash / Challan Ledger
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>General Profile</Text></View>

          {customerSegment === 'b2b' && customerType === 'gst' ? (
            <FormField label="Company / Business Name" required error={showErrors && !company.trim() ? 'Company Name is required' : undefined}>
              <View style={styles.formInput}>
                <Ionicons name="business" size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder="e.g. Acme Corp Pvt Ltd" placeholderTextColor={colors.text.muted} value={company} onChangeText={setCompany} />
              </View>
            </FormField>
          ) : null}

          <FormField label={customerSegment === 'b2c' || customerType === 'cash' ? 'Customer Name' : 'Contact Person'} required={customerSegment === 'b2c' || customerType === 'cash'} error={showErrors && (customerSegment === 'b2c' || customerType === 'cash') && !contactPerson.trim() ? 'Customer Name is required' : undefined}>
            <View style={styles.formInput}>
              <Ionicons name="person" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. Clark Kent" placeholderTextColor={colors.text.muted} value={contactPerson} onChangeText={setContactPerson} />
            </View>
          </FormField>

          <FormField label="Phone Number">
            <View style={styles.formInput}>
              <Ionicons name="call" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. +91 9876543210" placeholderTextColor={colors.text.muted} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            </View>
          </FormField>

          <FormField label="Email Address (Optional)">
            <View style={styles.formInput}>
              <Ionicons name="mail" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. billing@acme.com" placeholderTextColor={colors.text.muted} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
            </View>
          </FormField>

          <View style={[styles.formGroup, { zIndex: 1010 }]}>
            <Text style={styles.formLabel}>Payment Terms</Text>
            <View style={styles.formInput}>
              <Ionicons name="time" size={16} color={colors.text.muted} />
              {Platform.OS === 'web' ? React.createElement('select', {
                value: selectedDropdownTerm,
                onChange: (e: any) => handleDropdownTermChange(e.target.value),
                style: { ...Typography.body, flex: 1, padding: Spacing.sm, border: 'none', outline: 'none', backgroundColor: 'transparent', color: colors.text.primary }
              }, [
                React.createElement('option', { value: 'Due on Receipt', key: 'receipt' }, 'Due on Receipt'),
                React.createElement('option', { value: 'Net 15', key: '15' }, 'Net 15 (15 Days)'),
                React.createElement('option', { value: 'Net 30', key: '30' }, 'Net 30 (30 Days)'),
                React.createElement('option', { value: 'Net 45', key: '45' }, 'Net 45 (45 Days)'),
                React.createElement('option', { value: 'Net 60', key: '60' }, 'Net 60 (60 Days)'),
                React.createElement('option', { value: 'Net 90', key: '90' }, 'Net 90 (90 Days)'),
                React.createElement('option', { value: 'Custom', key: 'custom' }, 'Custom...')
              ]) : (
                <>
                  <TouchableOpacity style={{ flex: 1, height: '100%', justifyContent: 'center' }} onPress={() => setShowTermsDropdown(!showTermsDropdown)}>
                    <Text style={{ ...Typography.body, color: selectedDropdownTerm ? colors.text.primary : colors.text.muted }}>
                      {selectedDropdownTerm === 'Custom' ? 'Custom...' : (selectedDropdownTerm || 'Select Terms...')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setShowTermsDropdown(!showTermsDropdown)}>
                    <Ionicons name={showTermsDropdown ? "chevron-up" : "chevron-down"} size={16} color={colors.text.muted} />
                  </TouchableOpacity>
                </>
              )}
            </View>

            {showTermsDropdown && Platform.OS !== 'web' && (
              <View style={[styles.customSelectPanel, { top: 75 }]}>
                <ScrollView nestedScrollEnabled style={{ maxHeight: 150 }} keyboardShouldPersistTaps="handled">
                  {[
                    { val: 'Due on Receipt', label: 'Due on Receipt' },
                    { val: 'Net 15', label: 'Net 15 (15 Days)' },
                    { val: 'Net 30', label: 'Net 30 (30 Days)' },
                    { val: 'Net 45', label: 'Net 45 (45 Days)' },
                    { val: 'Net 60', label: 'Net 60 (60 Days)' },
                    { val: 'Net 90', label: 'Net 90 (90 Days)' },
                    { val: 'Custom', label: 'Custom...' },
                  ].map(t => (
                    <TouchableOpacity
                      key={t.val}
                      style={styles.customSelectItem}
                      onPress={() => {
                        handleDropdownTermChange(t.val);
                        setShowTermsDropdown(false);
                      }}
                    >
                      <Text style={styles.customSelectItemText}>{t.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>

          {selectedDropdownTerm === 'Custom' && (
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Custom Payment Terms</Text>
              <View style={styles.formInput}>
                <Ionicons name="create-outline" size={16} color={colors.text.muted} />
                <TextInput
                  style={styles.formInputText}
                  placeholder="e.g. Net 7 or 10 Days"
                  placeholderTextColor={colors.text.muted}
                  value={paymentTerms}
                  onChangeText={setPaymentTerms}
                />
              </View>
            </View>
          )}

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Billing Address (Lookup)</Text></View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Street Address</Text>
            <View style={styles.formInput}>
              <Ionicons name="home-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="Shop/Office Number, Building, Area" placeholderTextColor={colors.text.muted} value={billingStreet} onChangeText={(val) => { setBillingStreet(val); if (shippingSameAsBilling) setShippingStreet(val); }} />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>PIN Code</Text>
            <View style={styles.formInput}>
              <Ionicons name="location" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="6-digit PIN code" placeholderTextColor={colors.text.muted} value={billingPin} onChangeText={handleBillingPinChange} keyboardType="numeric" maxLength={6} />
              {loadingBillingPin && <ActivityIndicator size="small" color={colors.primary} />}
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>City (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="map" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="City name" placeholderTextColor={colors.text.muted} value={billingCity} onChangeText={(val) => { setBillingCity(val); if (shippingSameAsBilling) setShippingCity(val); }} />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>State / UT (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="map-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="State name" placeholderTextColor={colors.text.muted} value={billingState} onChangeText={(val) => { setBillingState(val); if (shippingSameAsBilling) setShippingState(val); }} />
            </View>
          </View>

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Shipping Address</Text></View>

          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'center', marginVertical: Spacing.compact, gap: Spacing.sm }}
            onPress={() => handleCheckboxChange(!shippingSameAsBilling)}
          >
            <Ionicons
              name={shippingSameAsBilling ? "checkbox" : "square-outline"}
              size={24}
              color={shippingSameAsBilling ? colors.primary : colors.text.muted}
            />
            <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>
              Shipping Address is same as Billing Address
            </Text>
          </TouchableOpacity>

          {!shippingSameAsBilling && (
            <View>
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Street Address</Text>
                <View style={styles.formInput}>
                  <Ionicons name="home-outline" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="Delivery address street details" placeholderTextColor={colors.text.muted} value={shippingStreet} onChangeText={setShippingStreet} />
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>PIN Code</Text>
                <View style={styles.formInput}>
                  <Ionicons name="location" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="Shipping PIN Code" placeholderTextColor={colors.text.muted} value={shippingPin} onChangeText={handleShippingPinChange} keyboardType="numeric" maxLength={6} />
                  {loadingShippingPin && <ActivityIndicator size="small" color={colors.primary} />}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>City (Auto-filled)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="map" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="City name" placeholderTextColor={colors.text.muted} value={shippingCity} onChangeText={setShippingCity} />
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>State / UT (Auto-filled)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="map-outline" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="State name" placeholderTextColor={colors.text.muted} value={shippingState} onChangeText={setShippingState} />
                </View>
              </View>
            </View>
          )}

          {customerType === 'gst' ? (
            <>
              <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Tax & Statutory Information</Text></View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>GSTIN</Text>
                <View style={styles.formInput}>
                  <Ionicons name="finger-print" size={16} color={colors.text.muted} />
                  <TextInput style={[styles.formInputText, { flex: 1 }]} placeholder="e.g. 27AAAAA1111A1Z1" placeholderTextColor={colors.text.muted} value={gstin} onChangeText={handleGstinChange} autoCapitalize="characters" />
                  {loadingGst ? (
                    <ActivityIndicator size="small" color={colors.primary} style={{ marginLeft: Spacing.sm }} />
                  ) : (
                    <TouchableOpacity
                      onPress={handleAutoFillGst}
                      style={{ paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, backgroundColor: colors.primary + '15', borderRadius: Radius.xs, marginLeft: Spacing.sm }}
                    >
                      <Text style={{ ...Typography.caption, color: colors.primary }}>Auto-Fill</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>PAN Card Number (Auto-extracted)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="card" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="PAN details" placeholderTextColor={colors.text.muted} value={pan} onChangeText={setPan} autoCapitalize="characters" />
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Place of Supply (GST State - Auto-extracted)</Text>
                <View style={styles.formInput}>
                  <Ionicons name="map" size={16} color={colors.text.muted} />
                  <TextInput style={styles.formInputText} placeholder="State place of supply" placeholderTextColor={colors.text.muted} value={placeOfSupply} onChangeText={setPlaceOfSupply} />
                </View>
              </View>
            </>
          ) : null}

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Balances & Volumes</Text></View>

          {customerType === 'gst' ? (
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Opening Invoice Balance (₹)</Text>
              <View style={styles.formInput}>
                <Ionicons name="cash" size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={regularBalance} onChangeText={setRegularBalance} keyboardType="numeric" />
              </View>
            </View>
          ) : null}

          {canAccessCash ? (
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Opening Cash/Challan Balance (₹)</Text>
              <View style={styles.formInput}>
                <Ionicons name="wallet-outline" size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={cashBalance} onChangeText={setCashBalance} keyboardType="numeric" />
              </View>
            </View>
          ) : null}

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Initial Sales Volume (₹)</Text>
            <View style={styles.formInput}>
              <Ionicons name="cart" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={salesVolume} onChangeText={setSalesVolume} keyboardType="numeric" />
            </View>
          </View>
    </AppModal>
  );
}
