import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { AppText as Text } from '../../../../components/AppText';
import React, { useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, Vendor } from '../../../../utils/api';
import { useAuth } from '../../../../utils/auth';
import { useTheme, useStyles } from '../../../../utils/themeContext';
import { isCompleteIfsc, isCompletePincode, lookupIfsc, lookupPincode } from '../../../../utils/lookup';
import { validateGstinWithState } from '../../../../utils/gst';
import { useToast } from '../../../../utils/ToastContext';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { InputShell } from '../../../../components/InputShell';
import { SearchableSelect } from '../../../../components/SearchableSelect';
import { ModalFormDialog, type ModalFormField } from '../../../../components/ModalForm';
import { createStyles } from '../vendorStyles';
import { messageOf } from '../../../../utils/errorMessage';

const STANDARD_TERMS = ['Due on receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90'];

type AddEditVendorModalProps = {
  visible: boolean; onClose: () => void; onSaved: () => void; vendor?: Vendor | null;
};

export default function AddEditVendorModal(props: AddEditVendorModalProps) {
  // A fresh open, or a different record, mounts a fresh form: the fields below are seeded
  // from the record, so no effect has to overwrite them after the first paint.
  if (!props.visible) return null;
  return <VendorForm key={props.vendor?._id ?? 'new'} {...props} />;
}

function VendorForm({ onClose, onSaved, vendor }: AddEditVendorModalProps) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  const initialTerms = vendor?.paymentTerms || 'Net 30';

  const [registeredName, setRegisteredName] = useState(vendor?.company || vendor?.registeredName || '');
  const [displayName, setDisplayName] = useState(vendor?.name || vendor?.displayName || '');
  const [contactPerson, setContactPerson] = useState(vendor?.contactPerson || '');
  const [phone, setPhone] = useState(vendor?.phone || '');
  const [email, setEmail] = useState(vendor?.email || '');
  const [category, setCategory] = useState(vendor?.productCategory || '');
  const [regularBalance, setRegularBalance] = useState(vendor ? String(vendor.regularBalance ?? '') : '');
  const [cashBalance, setCashBalance] = useState(vendor?.cashBalance ? String(vendor.cashBalance) : '0');
  const [recordTracking, setRecordTracking] = useState<'invoice_ledger' | 'cash_ledger'>(
    vendor?.recordTracking || 'invoice_ledger',
  );

  const [terms, setTerms] = useState(initialTerms);
  const [selectedDropdownTerm, setSelectedDropdownTerm] = useState(
    STANDARD_TERMS.includes(initialTerms) ? initialTerms : 'Custom',
  );
  const [showTermsDropdown, setShowTermsDropdown] = useState(false);

  const handleDropdownTermChange = (value: string) => {
    setSelectedDropdownTerm(value);
    if (value !== 'Custom') {
      setTerms(value);
    } else {
      if (STANDARD_TERMS.includes(terms)) {
        setTerms('');
      }
    }
  };

  const [gstin, setGstin] = useState(vendor?.gstin || '');
  const [pan, setPan] = useState(vendor?.pan || '');
  const [addressPin, setAddressPin] = useState(vendor?.addressPin || '');
  const [addressCity, setAddressCity] = useState(vendor?.addressCity || '');
  const [state, setState] = useState(vendor?.state || 'Maharashtra');

  const [bankAccountNumber, setBankAccountNumber] = useState(vendor?.bankAccountNumber || '');
  const [bankIfsc, setBankIfsc] = useState(vendor?.bankIfsc || '');
  const [bankName, setBankName] = useState(vendor?.bankName || '');
  const [bankBranch, setBankBranch] = useState(vendor?.bankBranch || '');
  const [manufacturingLicenseNo, setManufacturingLicenseNo] = useState(vendor?.manufacturingLicenseNo || '');
  const [manufacturingLicenseExpiry, setManufacturingLicenseExpiry] = useState(
    vendor?.manufacturingLicenseExpiry
      ? new Date(vendor.manufacturingLicenseExpiry).toISOString().slice(0, 10)
      : '',
  );

  const [loadingPin, setLoadingPin] = useState(false);
  const [loadingIfsc, setLoadingIfsc] = useState(false);
  const [loadingGst, setLoadingGst] = useState(false);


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
    } catch (err) {
      showToast(messageOf(err, 'Verification failed. Please check GSTIN format.'), 'error');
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
        regularBalance: parseInt(regularBalance, 10) || 0,
        cashBalance: parseInt(cashBalance, 10) || 0,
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
    } catch (err) {
      showToast(messageOf(err, 'Failed to save vendor'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const nameError = showErrors && !registeredName.trim() && !displayName.trim() ? 'Registered Name or Display Name is required' : undefined;

  const fields: ModalFormField[] = [
    {
      key: 'registeredName',
      label: 'Registered business name',
      required: true,
      section: 'General Profiles',
      control: <InputShell icon="business" placeholder="e.g. Queen Industries Pvt Ltd" placeholderTextColor={colors.text.muted} value={registeredName} onChangeText={setRegisteredName} />,
    },
    {
      key: 'displayName',
      label: 'Display name',
      required: true,
      control: <InputShell icon="person" placeholder="e.g. Queen Industries" placeholderTextColor={colors.text.muted} value={displayName} onChangeText={setDisplayName} />,
    },
    {
      key: 'contactPerson',
      label: 'Contact person',
      control: <InputShell icon="people" placeholder="e.g. Oliver Queen" placeholderTextColor={colors.text.muted} value={contactPerson} onChangeText={setContactPerson} />,
    },
    {
      key: 'phone',
      label: 'Phone number',
      control: <InputShell icon="call" placeholder="e.g. +91 9999999999" placeholderTextColor={colors.text.muted} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />,
    },
    {
      key: 'email',
      label: 'Email address',
      control: <InputShell icon="mail" placeholder="e.g. billing@queen.com" placeholderTextColor={colors.text.muted} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />,
    },
    {
      key: 'pin',
      label: 'PIN code (6 digits)',
      section: 'Address Details (Lookup)',
      control: <InputShell icon="location" placeholder="e.g. 400001" placeholderTextColor={colors.text.muted} value={addressPin} onChangeText={handlePinChange} keyboardType="numeric" maxLength={6} right={loadingPin ? <ActivityIndicator size="small" color={colors.primary} /> : null} />,
    },
    {
      key: 'city',
      label: 'City (auto-filled)',
      control: <InputShell icon="map" placeholder="City name" placeholderTextColor={colors.text.muted} value={addressCity} onChangeText={setAddressCity} />,
    },
    {
      key: 'state',
      label: 'State / UT (auto-filled)',
      control: <InputShell icon="map-outline" placeholder="State name" placeholderTextColor={colors.text.muted} value={state} onChangeText={setState} />,
    },
    {
      key: 'gstin',
      label: 'GSTIN',
      section: 'Tax & Statutory Information',
      control: (
        <InputShell
          icon="finger-print"
          placeholder="e.g. 27AAAAA1111A1Z1"
          placeholderTextColor={colors.text.muted}
          value={gstin}
          onChangeText={handleGstinChange}
          autoCapitalize="characters"
          right={loadingGst
            ? <ActivityIndicator size="small" color={colors.primary} />
            : (
              <WorkspaceButton label="Auto-fill" size="sm" variant="tint" onPress={handleAutoFillGst} accessibilityLabel="Auto-fill from GST number" />
            )}
        />
      ),
    },
    {
      key: 'pan',
      label: 'PAN card number (auto-extracted)',
      control: <InputShell icon="card" placeholder="PAN details" placeholderTextColor={colors.text.muted} value={pan} onChangeText={setPan} autoCapitalize="characters" />,
    },
    {
      key: 'license',
      label: 'Manufacturing license number (job work GMP)',
      control: <InputShell icon="ribbon-outline" placeholder="e.g. AYUSH-GMP-2026/09" placeholderTextColor={colors.text.muted} value={manufacturingLicenseNo} onChangeText={setManufacturingLicenseNo} autoCapitalize="characters" />,
    },
    {
      key: 'licenseExpiry',
      label: 'License expiry date (YYYY-MM-DD)',
      control: <InputShell icon="calendar-outline" placeholder="e.g. 2029-12-31" placeholderTextColor={colors.text.muted} value={manufacturingLicenseExpiry} onChangeText={setManufacturingLicenseExpiry} />,
    },
    {
      key: 'bankAccount',
      label: 'Bank account number',
      section: 'Bank Settlement Details',
      control: <InputShell icon="business" placeholder="e.g. 9199920192019" placeholderTextColor={colors.text.muted} value={bankAccountNumber} onChangeText={setBankAccountNumber} keyboardType="numeric" />,
    },
    {
      key: 'ifsc',
      label: 'IFSC code',
      control: <InputShell icon="barcode" placeholder="e.g. SBIN0000300" placeholderTextColor={colors.text.muted} value={bankIfsc} onChangeText={handleIfscChange} autoCapitalize="characters" right={loadingIfsc ? <ActivityIndicator size="small" color={colors.primary} /> : null} />,
    },
    {
      key: 'bankName',
      label: 'Bank name (auto-filled)',
      control: <InputShell icon="wallet-outline" placeholder="Bank name" placeholderTextColor={colors.text.muted} value={bankName} onChangeText={setBankName} />,
    },
    {
      key: 'bankBranch',
      label: 'Bank branch (auto-filled)',
      control: <InputShell icon="location-outline" placeholder="Bank branch" placeholderTextColor={colors.text.muted} value={bankBranch} onChangeText={setBankBranch} />,
    },
    ...(canAccessCash ? [{
      key: 'tracking',
      label: 'Ledger tracking style',
      section: 'Balances & Terms',
      wide: true,
      control: (
        <View style={styles.trackingRow}>
          <TouchableOpacity
            style={[styles.typeSelectorBtn, recordTracking === 'invoice_ledger' && { backgroundColor: colors.bg.secondary, borderColor: colors.primary }]}
            onPress={() => setRecordTracking('invoice_ledger')}
          >
            <Ionicons name="receipt-outline" size={16} color={recordTracking === 'invoice_ledger' ? colors.primary : colors.text.muted} />
            <Text style={[styles.typeSelectorText, { color: recordTracking === 'invoice_ledger' ? colors.primary : colors.text.secondary }]}>
              GST / Regular Invoice Ledger
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.typeSelectorBtn, recordTracking === 'cash_ledger' && { backgroundColor: colors.bg.secondary, borderColor: colors.warning }]}
            onPress={() => setRecordTracking('cash_ledger')}
          >
            <Ionicons name="wallet-outline" size={16} color={recordTracking === 'cash_ledger' ? colors.warning : colors.text.muted} />
            <Text style={[styles.typeSelectorText, { color: recordTracking === 'cash_ledger' ? colors.warning : colors.text.secondary }]}>
              Cash / Challan Ledger
            </Text>
          </TouchableOpacity>
        </View>
      ),
    }] : []),
    {
      key: 'regularBalance',
      label: 'Opening invoice balance (GST)',
      section: canAccessCash ? undefined : 'Balances & Terms',
      control: <InputShell icon="cash" placeholder="0" placeholderTextColor={colors.text.muted} value={regularBalance} onChangeText={setRegularBalance} keyboardType="numeric" />,
    },
    ...(canAccessCash ? [{
      key: 'cashBalance',
      label: 'Opening cash/Challan balance',
      control: <InputShell icon="wallet-outline" placeholder="0" placeholderTextColor={colors.text.muted} value={cashBalance} onChangeText={setCashBalance} keyboardType="numeric" />,
    }] : []),
    {
      key: 'category',
      label: 'Product category',
      control: <InputShell icon="cube" placeholder="e.g. Raw Materials" placeholderTextColor={colors.text.muted} value={category} onChangeText={setCategory} />,
    },
    {
      key: 'terms',
      label: 'Payment terms',
      layer: 1010,
      control: (
        <SearchableSelect
          icon="time"
          value={selectedDropdownTerm}
          onSelect={option => handleDropdownTermChange(option.value)}
          open={showTermsDropdown}
          onToggleOpen={setShowTermsDropdown}
          placeholder="Select terms..."
          accessibilityLabel="Choose payment terms"
          maxHeight={150}
          options={[
            { value: 'Due on receipt', label: 'Due on receipt' },
            { value: 'Net 15', label: 'Net 15 (15 days)' },
            { value: 'Net 30', label: 'Net 30 (30 days)' },
            { value: 'Net 45', label: 'Net 45 (45 days)' },
            { value: 'Net 60', label: 'Net 60 (60 days)' },
            { value: 'Net 90', label: 'Net 90 (90 days)' },
            { value: 'Custom', label: 'Custom...' },
          ]}
        />
      ),
    },
    ...(selectedDropdownTerm === 'Custom' ? [{
      key: 'customTerms',
      label: 'Custom payment terms',
      control: <InputShell icon="create-outline" placeholder="e.g. Net 7 or 10 Days" placeholderTextColor={colors.text.muted} value={terms} onChangeText={setTerms} />,
    }] : []),
  ];

  return (
    <ModalFormDialog
      visible
      onClose={onClose}
      title={vendor ? 'Edit vendor' : 'New vendor'}
      subtitle={vendor ? vendor.displayName || vendor.name || undefined : undefined}
      size="lg"
      busy={saving}
      fields={fields.map(field => (field.key === 'registeredName' || field.key === 'displayName' ? { ...field, error: nameError } : field))}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: vendor ? 'Save vendor' : 'Add vendor', primary: true, onPress: handleSave, loading: saving, disabled: saving },
      ]}
    />
  );
}
