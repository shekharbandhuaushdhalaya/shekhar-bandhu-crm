import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { AppText as Text } from '../../../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Typography } from '../../../../constants/theme';
import { api, Vendor } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { isCompleteIfsc, isCompletePincode, lookupIfsc, lookupPincode } from '../../../../utils/lookup';
import { validateGstinWithState } from '../../../../utils/gst';
import { useToast } from '../../../../utils/ToastContext';
import { FormField } from '../../../../components/FormField';
import { AppModal } from '../../../../components/AppModal';
import { createStyles } from '../vendorStyles';

export default function AddEditVendorModal({ visible, onClose, onSaved, vendor }: { visible: boolean; onClose: () => void; onSaved: () => void; vendor?: Vendor | null }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const [registeredName, setRegisteredName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('');
  const [regularBalance, setRegularBalance] = useState('');
  const [cashBalance, setCashBalance] = useState('');
  const [recordTracking, setRecordTracking] = useState<'invoice_ledger' | 'cash_ledger'>('invoice_ledger');

  const [terms, setTerms] = useState('Net 30');
  const [selectedDropdownTerm, setSelectedDropdownTerm] = useState('Net 30');
  const [showTermsDropdown, setShowTermsDropdown] = useState(false);

  const standardTerms = ['Due on Receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90'];

  const handleDropdownTermChange = (value: string) => {
    setSelectedDropdownTerm(value);
    if (value !== 'Custom') {
      setTerms(value);
    } else {
      if (standardTerms.includes(terms)) {
        setTerms('');
      }
    }
  };

  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [addressPin, setAddressPin] = useState('');
  const [addressCity, setAddressCity] = useState('');
  const [state, setState] = useState('Maharashtra');

  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [manufacturingLicenseNo, setManufacturingLicenseNo] = useState('');
  const [manufacturingLicenseExpiry, setManufacturingLicenseExpiry] = useState('');

  const [loadingPin, setLoadingPin] = useState(false);
  const [loadingIfsc, setLoadingIfsc] = useState(false);
  const [loadingGst, setLoadingGst] = useState(false);

  useEffect(() => {
    if (vendor) {
      setRegisteredName(vendor.company || vendor.registeredName || '');
      setDisplayName(vendor.name || vendor.displayName || '');
      setContactPerson(vendor.contactPerson || '');
      setPhone(vendor.phone || '');
      setEmail(vendor.email || '');
      setCategory(vendor.productCategory || '');
      setRegularBalance(vendor.regularBalance.toString());
      setCashBalance(vendor.cashBalance ? vendor.cashBalance.toString() : '0');
      setRecordTracking((vendor as any).recordTracking || 'invoice_ledger');

      const currentTerms = vendor.paymentTerms || 'Net 30';
      setTerms(currentTerms);
      if (standardTerms.includes(currentTerms)) {
        setSelectedDropdownTerm(currentTerms);
      } else {
        setSelectedDropdownTerm('Custom');
      }

      setGstin(vendor.gstin || '');
      setPan(vendor.pan || '');
      setAddressPin(vendor.addressPin || '');
      setAddressCity(vendor.addressCity || '');
      setState(vendor.state || 'Maharashtra');
      setBankAccountNumber(vendor.bankAccountNumber || '');
      setBankIfsc(vendor.bankIfsc || '');
      setBankName(vendor.bankName || '');
      setBankBranch(vendor.bankBranch || '');
      setManufacturingLicenseNo(vendor.manufacturingLicenseNo || '');
      setManufacturingLicenseExpiry(vendor.manufacturingLicenseExpiry ? new Date(vendor.manufacturingLicenseExpiry).toISOString().slice(0, 10) : '');
    } else {
      setRegisteredName('');
      setDisplayName('');
      setContactPerson('');
      setPhone('');
      setEmail('');
      setCategory('');
      setRegularBalance('');
      setCashBalance('');
      setRecordTracking('invoice_ledger');

      setTerms('Net 30');
      setSelectedDropdownTerm('Net 30');
      setShowTermsDropdown(false);
      setGstin('');
      setPan('');
      setAddressPin('');
      setAddressCity('');
      setState('Maharashtra');
      setBankAccountNumber('');
      setBankIfsc('');
      setBankName('');
      setBankBranch('');
      setManufacturingLicenseNo('');
      setManufacturingLicenseExpiry('');
    }
  }, [vendor, visible]);

  // GSTIN changes -> Auto extract PAN
  const handleGstinChange = (val: string) => {
    setGstin(val);
    const cleaned = val.trim().toUpperCase();
    if (cleaned.length >= 12) {
      const panPart = cleaned.substring(2, 12);
      if (/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panPart)) {
        setPan(panPart);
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
      setRegisteredName(data.companyName);
      setDisplayName(data.companyName.split('(')[0].trim());
      setAddressCity(data.billingAddress.split(',')[3]?.trim() || 'Varanasi');
      setState(data.state);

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

  // PIN changes -> Auto fetch state/city
  const handlePinChange = async (val: string) => {
    setAddressPin(val);
    if (!isCompletePincode(val)) return;
    setLoadingPin(true);
    try {
      const result = await lookupPincode(val);
      if (!result) {
        showToast('Could not look up the city and state for this PIN. Enter them manually.', 'warning');
        return;
      }
      setAddressCity(result.city);
      setState(result.state);
    } finally {
      setLoadingPin(false);
    }
  };

  // IFSC changes -> Auto fetch bank details
  const handleIfscChange = async (val: string) => {
    setBankIfsc(val);
    if (!isCompleteIfsc(val)) return;
    setLoadingIfsc(true);
    try {
      const result = await lookupIfsc(val);
      if (!result) {
        showToast('Could not look up this IFSC. Enter the bank details manually.', 'warning');
        return;
      }
      setBankName(result.bankName);
      setBankBranch(result.branch);
    } finally {
      setLoadingIfsc(false);
    }
  };

  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const handleSave = async () => {
    const finalName = displayName.trim() || registeredName.trim();
    if (!finalName) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);

    if (gstin.trim()) {
      const gstCheck = validateGstinWithState(gstin.trim(), state);
      if (!gstCheck.valid) {
        showToast(gstCheck.error ?? 'Unable to verify this GSTIN.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        name: finalName,
        company: registeredName.trim() || displayName.trim(),
        registeredName: registeredName.trim(),
        displayName: displayName.trim(),
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        email: email.trim(),
        productCategory: category || 'General',
        regularBalance: parseInt(regularBalance) || 0,
        cashBalance: parseInt(cashBalance) || 0,
        recordTracking,

        paymentTerms: terms,
        gstin: gstin.trim(),
        pan: pan.trim(),
        addressPin: addressPin.trim(),
        addressCity: addressCity.trim(),
        state,
        bankAccountNumber: bankAccountNumber.trim(),
        bankIfsc: bankIfsc.trim().toUpperCase(),
        bankName: bankName.trim(),
        bankBranch: bankBranch.trim(),
        manufacturingLicenseNo: manufacturingLicenseNo.trim(),
        manufacturingLicenseExpiry: manufacturingLicenseExpiry ? new Date(manufacturingLicenseExpiry).toISOString() : null
      };

      if (vendor) {
        await api.updateVendor(vendor._id, payload);
      } else {
        await api.createVendor(payload);
      }
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Failed to save vendor', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={vendor ? 'Edit Vendor' : 'New Vendor'}
      subtitle={vendor ? vendor.displayName || vendor.name || undefined : undefined}
      size="lg"
      keyboardAvoiding
      loading={saving}
      bodyStyle={{ padding: Spacing.lg }}
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: vendor ? 'Save vendor' : 'Add vendor', primary: true, onPress: handleSave, loading: saving },
      ]}
    >
          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>General Profiles</Text></View>

          <FormField label="Registered Business Name" required error={showErrors && !registeredName.trim() && !displayName.trim() ? 'Registered Name or Display Name is required' : undefined}>
            <View style={styles.formInput}>
              <Ionicons name="business" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. Queen Industries Pvt Ltd" placeholderTextColor={colors.text.muted} value={registeredName} onChangeText={setRegisteredName} />
            </View>
          </FormField>

          <FormField label="Display Name" required error={showErrors && !registeredName.trim() && !displayName.trim() ? 'Registered Name or Display Name is required' : undefined}>
            <View style={styles.formInput}>
              <Ionicons name="person" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. Queen Industries" placeholderTextColor={colors.text.muted} value={displayName} onChangeText={setDisplayName} />
            </View>
          </FormField>

          <FormField label="Contact Person">
            <View style={styles.formInput}>
              <Ionicons name="people" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. Oliver Queen" placeholderTextColor={colors.text.muted} value={contactPerson} onChangeText={setContactPerson} />
            </View>
          </FormField>

          <FormField label="Phone Number">
            <View style={styles.formInput}>
              <Ionicons name="call" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. +91 9999999999" placeholderTextColor={colors.text.muted} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            </View>
          </FormField>

          <FormField label="Email Address">
            <View style={styles.formInput}>
              <Ionicons name="mail" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. billing@queen.com" placeholderTextColor={colors.text.muted} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
            </View>
          </FormField>

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Address Details (Lookup)</Text></View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>PIN Code (6 Digits)</Text>
            <View style={styles.formInput}>
              <Ionicons name="location" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. 400001" placeholderTextColor={colors.text.muted} value={addressPin} onChangeText={handlePinChange} keyboardType="numeric" maxLength={6} />
              {loadingPin && <ActivityIndicator size="small" color={colors.primary} />}
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>City (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="map" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="City name" placeholderTextColor={colors.text.muted} value={addressCity} onChangeText={setAddressCity} />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>State / UT (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="map-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="State name" placeholderTextColor={colors.text.muted} value={state} onChangeText={setState} />
            </View>
          </View>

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
            <Text style={styles.formLabel}>Manufacturing License Number (Job Work GMP)</Text>
            <View style={styles.formInput}>
              <Ionicons name="ribbon-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. AYUSH-GMP-2026/09" placeholderTextColor={colors.text.muted} value={manufacturingLicenseNo} onChangeText={setManufacturingLicenseNo} autoCapitalize="characters" />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>License Expiry Date (YYYY-MM-DD)</Text>
            <View style={styles.formInput}>
              <Ionicons name="calendar-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. 2029-12-31" placeholderTextColor={colors.text.muted} value={manufacturingLicenseExpiry} onChangeText={setManufacturingLicenseExpiry} />
            </View>
          </View>

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Bank Settlement Details</Text></View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Bank Account Number</Text>
            <View style={styles.formInput}>
              <Ionicons name="business" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. 9199920192019" placeholderTextColor={colors.text.muted} value={bankAccountNumber} onChangeText={setBankAccountNumber} keyboardType="numeric" />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>IFSC Code</Text>
            <View style={styles.formInput}>
              <Ionicons name="barcode" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. SBIN0000300" placeholderTextColor={colors.text.muted} value={bankIfsc} onChangeText={handleIfscChange} autoCapitalize="characters" />
              {loadingIfsc && <ActivityIndicator size="small" color={colors.primary} />}
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Bank Name (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="wallet-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="Bank Name" placeholderTextColor={colors.text.muted} value={bankName} onChangeText={setBankName} />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Bank Branch (Auto-filled)</Text>
            <View style={styles.formInput}>
              <Ionicons name="location-outline" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="Bank Branch" placeholderTextColor={colors.text.muted} value={bankBranch} onChangeText={setBankBranch} />
            </View>
          </View>

          <View style={styles.formSectionHeader}><Text style={styles.formSectionTitle}>Balances & Terms</Text></View>

          {canAccessCash && (
            <>
              <View style={styles.formLabel}><Text style={styles.formLabel}>Ledger Tracking Style</Text></View>
              <View style={[styles.formGroup, { flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.xs, marginBottom: Spacing.md }]}>
                <TouchableOpacity
                  style={[
                    styles.typeSelectorBtn,
                    recordTracking === 'invoice_ledger' && { backgroundColor: colors.primary + '18', borderColor: colors.primary }
                  ]}
                  onPress={() => setRecordTracking('invoice_ledger')}
                >
                  <Ionicons name="receipt-outline" size={16} color={recordTracking === 'invoice_ledger' ? colors.primary : colors.text.muted} />
                  <Text style={[styles.typeSelectorText, { color: recordTracking === 'invoice_ledger' ? colors.primary : colors.text.secondary }]}>
                    GST / Regular Invoice Ledger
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
            </>
          )}

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Opening Invoice Balance (GST) (₹)</Text>
            <View style={styles.formInput}>
              <Ionicons name="cash" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={regularBalance} onChangeText={setRegularBalance} keyboardType="numeric" />
            </View>
          </View>

          {canAccessCash && (
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Opening Cash/Challan Balance (₹)</Text>
              <View style={styles.formInput}>
                <Ionicons name="wallet-outline" size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder="0" placeholderTextColor={colors.text.muted} value={cashBalance} onChangeText={setCashBalance} keyboardType="numeric" />
              </View>
            </View>
          )}

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Product Category</Text>
            <View style={styles.formInput}>
              <Ionicons name="cube" size={16} color={colors.text.muted} />
              <TextInput style={styles.formInputText} placeholder="e.g. Raw Materials" placeholderTextColor={colors.text.muted} value={category} onChangeText={setCategory} />
            </View>
          </View>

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
                  value={terms}
                  onChangeText={setTerms}
                />
              </View>
            </View>
          )}
    </AppModal>
  );
}
