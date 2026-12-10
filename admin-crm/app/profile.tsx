import { formatDate } from '../utils/format';
import { StatusPill } from './../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { AppText as Text } from './../components/AppText';
import React, { useState, useEffect, useCallback } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, useWindowDimensions, RefreshControl, Platform, Linking, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { useTheme, useStyles } from '../utils/themeContext';
import { useToast } from '../utils/ToastContext';
import { isCompleteIfsc, lookupIfsc } from '../utils/lookup';
import { api, getApiBaseUrl, setApiBaseUrl } from '../utils/api';
import { authStorage } from '../utils/storage';
import { CustomDatePicker } from '../components/CustomDatePicker';
import { useConfirm } from '../utils/ConfirmContext';
import { updateActiveFirmDetails } from '../constants/firm';
import { Spacing, Radius, LightColors, Typography } from '../constants/theme';
import { PageHeader } from '../components/PageHeader';
import AyurvedicLoader from '../components/AyurvedicLoader';
import { AppModal } from '../components/AppModal';
import { FormField } from '../components/FormField';
import { WorkspaceButton } from '../components/WorkspaceButton';
import { WorkspaceTabs } from '../components/WorkspacePrimitives';
import { createStyles } from './profile/profileStyles';
import CompanySettingsTab from './profile/CompanySettingsTab';
import ProfileFormsTab from './profile/ProfileFormsTab';

export default function ProfileScreen() {
  const { user, updateUser, switchFirm } = useAuth();
  const perm = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [firmsList, setFirmsList] = useState<any[]>([]);
  const [switchingFirmId, setSwitchingFirmId] = useState<string | null>(null);

  const loadFirmsList = async () => {
    try {
      const list = await api.getFirms();
      setFirmsList(list || []);
    } catch (error: any) {
      showToast(error?.message || 'Unable to load the firm list. Please try again.', 'error');
    }
  };

  const handleSelectFirm = async (firmId: string) => {
    if (String(firmId) === String(user?.firmId)) return;
    setSwitchingFirmId(firmId);
    try {
      await switchFirm(firmId);
      showToast('Active business firm switched successfully!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to switch active firm.', 'error');
    } finally {
      setSwitchingFirmId(null);
    }
  };

  // Tab State for Admin & Profile
  const [activeTab, setActiveTab] = useState<'profile' | 'company' | 'units'>('profile');
  const [companySubTab, setCompanySubTab] = useState<'general' | 'integrations' | 'billing'>('general');

  // Manufacturing Units state
  const [manufacturingUnits, setManufacturingUnits] = useState<any[]>([]);
  const [unitModalVisible, setUnitModalVisible] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitName, setUnitName] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [unitAddress, setUnitAddress] = useState('');
  const [unitCity, setUnitCity] = useState('');
  const [unitState, setUnitState] = useState('');
  const [unitPincode, setUnitPincode] = useState('');
  const [unitContact, setUnitContact] = useState('');
  const [unitPhone, setUnitPhone] = useState('');
  const [unitError, setUnitError] = useState('');
  const [savingUnit, setSavingUnit] = useState(false);

  const [socialAccounts, setSocialAccounts] = useState<{
    id: string;
    name: string;
    page: string;
    followers: string;
    icon: any;
    connected: boolean;
    color: string;
    dbId?: string;
  }[]>([
    { id: 'facebook', name: 'Facebook Page', page: 'Shekhar Bandhu Aushadhalaya', followers: '15.4k followers', icon: 'logo-facebook' as const, connected: true, color: '#1877f2' },
    { id: 'instagram', name: 'Instagram Business', page: '@shekhar_bandhu_official', followers: '8.9k followers', icon: 'logo-instagram' as const, connected: true, color: '#e1306c' },
    { id: 'google', name: 'Google Ads & Analytics', page: 'GA4 - Shekhar Bandhu CRM', followers: 'API Connected', icon: 'logo-google' as const, connected: false, color: '#ea4335' },
    { id: 'linkedin', name: 'LinkedIn Company', page: 'Shekhar Bandhu Pharmaceuticals', followers: '2.1k followers', icon: 'logo-linkedin' as const, connected: false, color: '#0077b5' },
    { id: 'whatsapp', name: 'WhatsApp Business', page: '+91 98765 43210', followers: '3.2k reach', icon: 'logo-whatsapp' as const, connected: true, color: '#25d366' },
  ]);

  const fetchSocialAccounts = useCallback(async () => {
    try {
      const connectedList = await api.getSocialAccounts();
      setSocialAccounts(prev => prev.map(acc => {
        const match = connectedList.find((c: any) => c.platform === acc.id);
        if (match) {
          return {
            ...acc,
            connected: true,
            dbId: match._id,
            page: match.accountName || acc.page,
            followers: match.followersCount === 'Connected' ? acc.followers : match.followersCount || acc.followers
          };
        }
        return { ...acc, connected: false, dbId: undefined };
      }));
    } catch (err) {
      console.error('Failed to fetch social integrations:', err);
    }
  }, []);

  const toggleAccountConnection = async (id: string) => {
    const acc = socialAccounts.find(a => a.id === id);
    if (!acc) return;

    if (acc.connected) {
      confirm({
        title: 'Disconnect Integration',
        description: `Disconnect your ${acc.name} Integration?`,
        destructive: true,
        iconName: 'trash',
        onConfirm: async () => {
          try {
            if (acc.dbId) {
              await api.disconnectSocialAccount(acc.dbId);
            }
            setSocialAccounts(prev => prev.map(a => a.id === id ? { ...a, connected: false, dbId: undefined } : a));
            showToast(`${acc.name} disconnected successfully.`, 'success');
          } catch (err: any) {
            showToast(err.message || 'Failed to disconnect account', 'error');
          }
        }
      });
      return;
    } else {
      try {
        const { url } = await api.getSocialAuthUrl();
        if (Platform.OS === 'web') {
          window.open(url, '_blank');
        } else {
          Linking.openURL(url);
        }
        showToast('Meta consent page opened. Once authenticated, refresh to see linked accounts!', 'info');
      } catch (err: any) {
        showToast(err.message || 'Meta OAuth initiation failed', 'error');
      }
    }
  };

  const loadManufacturingUnits = async () => {
    try {
      const units = await api.getManufacturingUnits();
      setManufacturingUnits(units);
    } catch (error: any) {
      showToast(error?.message || 'Unable to load manufacturing units. Please try again.', 'error');
    }
  };

  // Form states for profile details
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [profileLoading, setProfileLoading] = useState(false);

  // Form state for API Base URL
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl());

  // Form states for change password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);

  // MFA states
  const [mfaSetupModalVisible, setMfaSetupModalVisible] = useState(false);
  const [mfaDisableModalVisible, setMfaDisableModalVisible] = useState(false);
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaQrCode, setMfaQrCode] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaPassword, setMfaPassword] = useState('');
  const [mfaLoading, setMfaLoading] = useState(false);

  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, label: '', color: colors.text.muted };
    let score = 0;
    if (pass.length >= 6) score += 25;
    if (pass.length >= 10) score += 25;
    if (/[0-9]/.test(pass)) score += 25;
    if (/[^A-Za-z0-9]/.test(pass)) score += 25;

    if (score <= 25) return { score: 25, label: 'Weak', color: colors.danger };
    if (score <= 50) return { score: 50, label: 'Moderate', color: colors.warning };
    if (score <= 75) return { score: 75, label: 'Good', color: colors.primary };
    return { score: 100, label: 'Strong & Secure', color: colors.success };
  };

  const passStrength = getPasswordStrength(newPassword);
  const isMatching = confirmPassword.length > 0 && confirmPassword === newPassword;
  const isMismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

  // Form states for Company Config (Admin Only)
  const [firmName, setFirmName] = useState('');
  const [firmAddress, setFirmAddress] = useState('');
  const [firmEmail, setFirmEmail] = useState('');
  const [firmPhone, setFirmPhone] = useState('');
  const [firmGstin, setFirmGstin] = useState('');

  const [bankName, setBankName] = useState('');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [bankUpi, setBankUpi] = useState('');
  const [loadingIfsc, setLoadingIfsc] = useState(false);

  const handleIfscChange = async (val: string) => {
    setBankIfsc(val.toUpperCase());
    if (!isCompleteIfsc(val)) return;
    setLoadingIfsc(true);
    try {
      const result = await lookupIfsc(val);
      if (!result) {
        showToast('Could not look up this IFSC. Enter the bank details manually.', 'warning');
        return;
      }
      if (result.bankName) setBankName(result.bankName);
      if (result.branch) setBankBranch(result.branch);
    } finally {
      setLoadingIfsc(false);
    }
  };

  const [invoicePrefix, setInvoicePrefix] = useState('');
  const [quotationPrefix, setQuotationPrefix] = useState('');
  const [challanPrefix, setChallanPrefix] = useState('');
  const [dispatchPrefix, setDispatchPrefix] = useState('');

  const [defaultTerms, setDefaultTerms] = useState('');
  const [defaultGstRate, setDefaultGstRate] = useState('18');
  const [signatureBase64, setSignatureBase64] = useState('');
  const [signatureUrl, setSignatureUrl] = useState('');
  const [signatureUploading, setSignatureUploading] = useState(false);
  const [qrImageBase64, setQrImageBase64] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [qrUploading, setQrUploading] = useState(false);
  const [dscSignatoryName, setDscSignatoryName] = useState('Authorised Representative');
  const [dscCertificateName, setDscCertificateName] = useState('eMudhra / Class 3 DSC');
  const [paymentGatewayEnabled, setPaymentGatewayEnabled] = useState(false);
  const [razorpayKeyId, setRazorpayKeyId] = useState('');
  const [razorpayKeySecret, setRazorpayKeySecret] = useState('');
  const [razorpayWebhookSecret, setRazorpayWebhookSecret] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [manufacturingLicenseNo, setManufacturingLicenseNo] = useState('');
  const [gmpCertificateNo, setGmpCertificateNo] = useState('');
  const [licenseValidTill, setLicenseValidTill] = useState('');
  const [gmpValidTill, setGmpValidTill] = useState('');
  const [companyLoading, setCompanyLoading] = useState(false);

  // User session states
  const [sessionInfo, setSessionInfo] = useState<{
    lastActive?: string;
    ipAddress?: string;
    deviceInfo?: string;
    createdAt?: string;
  }>({});
  const [refreshing, setRefreshing] = useState(false);

  // Load latest database session details
  const loadSessionDetails = async () => {
    try {
      const latestUser = await api.getMe();
      if (latestUser) {
        setSessionInfo({
          lastActive: latestUser.lastActive || new Date().toISOString(),
          ipAddress: latestUser.ipAddress || '127.0.0.1',
          deviceInfo: latestUser.deviceInfo || 'Web Dashboard',
          createdAt: latestUser.createdAt || new Date().toISOString()
        });
      }
    } catch (err) {
      setSessionInfo({
        lastActive: new Date().toISOString(),
        ipAddress: '127.0.0.1',
        deviceInfo: 'Web Browser',
        createdAt: new Date().toISOString()
      });
    }
  };

  // Load company config from DB
  const loadCompanyConfig = async () => {
    try {
      const config = await api.getSystemSettings();
      if (config) {
        setFirmName(config.firmName || '');
        setFirmAddress(config.firmAddress || '');
        setFirmEmail(config.firmEmail || '');
        setFirmPhone(config.firmPhone || '');
        setFirmGstin(config.firmGstin || '');
        setBankName(config.bankName || '');
        setBankAccountNo(config.bankAccountNo || '');
        setBankIfsc(config.bankIfsc || '');
        setBankBranch(config.bankBranch || '');
        setBankUpi(config.bankUpi || '');
        setInvoicePrefix(config.invoicePrefix || '');
        setQuotationPrefix(config.quotationPrefix || '');
        setChallanPrefix(config.challanPrefix || '');
        setDispatchPrefix(config.dispatchPrefix || '');
        setDefaultTerms(config.defaultTerms || '');
        setDefaultGstRate(config.defaultGstRate ? config.defaultGstRate.toString() : '18');
        setSignatureBase64(config.signatureBase64 || '');
        setSignatureUrl(config.signatureUrl || '');
        setQrImageBase64(config.qrImageBase64 || '');
        setQrImageUrl(config.qrImageUrl || '');
        setDscSignatoryName(config.dscSignatoryName || 'Authorised Representative');
        setDscCertificateName(config.dscCertificateName || 'eMudhra / Class 3 DSC');
        setPaymentGatewayEnabled(config.paymentGatewayEnabled || false);
        setRazorpayKeyId(config.razorpayKeyId || '');
        setRazorpayKeySecret(config.razorpayKeySecret || '');
        setRazorpayWebhookSecret(config.razorpayWebhookSecret || '');
        setGeminiApiKey(config.geminiApiKey || '');
        setManufacturingLicenseNo(config.manufacturingLicenseNo || '');
        setGmpCertificateNo(config.gmpCertificateNo || '');
        setLicenseValidTill(config.licenseValidTill ? config.licenseValidTill.split('T')[0] : '');
        setGmpValidTill(config.gmpValidTill ? config.gmpValidTill.split('T')[0] : '');

        // Instantly synchronize in-memory config on frontend
        updateActiveFirmDetails(config);
      }
    } catch (err) {
      console.error('Failed to load company configuration:', err);
    }
  };

  useEffect(() => {
    const init = async () => {
      await Promise.all([loadSessionDetails(), loadCompanyConfig(), loadManufacturingUnits(), fetchSocialAccounts(), loadFirmsList()]);
    };
    init();
  }, [user, fetchSocialAccounts]);

  const handleRefresh = async () => {
    setRefreshing(true);
    api.clearCache();
    await loadSessionDetails();
    await loadCompanyConfig();
    await loadManufacturingUnits();
    await fetchSocialAccounts();
    await loadFirmsList();
    setRefreshing(false);
  };

  const handleOpenAddUnit = () => {
    setEditingUnitId(null);
    setUnitName('');
    setUnitCode('');
    setUnitAddress('');
    setUnitCity('');
    setUnitState('');
    setUnitPincode('');
    setUnitContact('');
    setUnitPhone('');
    setUnitError('');
    setUnitModalVisible(true);
  };

  const handleOpenEditUnit = (unit: any) => {
    setEditingUnitId(unit._id);
    setUnitName(unit.name || '');
    setUnitCode(unit.code || '');
    setUnitAddress(unit.addressLine1 || '');
    setUnitCity(unit.city || '');
    setUnitState(unit.state || '');
    setUnitPincode(unit.pincode || '');
    setUnitContact(unit.contactPerson || '');
    setUnitPhone(unit.phone || '');
    setUnitError('');
    setUnitModalVisible(true);
  };

  const handleSaveUnit = async () => {
    if (!unitName.trim() || !unitCode.trim()) {
      setUnitError('Unit Name and Code are required.');
      return;
    }
    setSavingUnit(true);
    setUnitError('');
    try {
      const payload = {
        name: unitName.trim(),
        code: unitCode.trim().toUpperCase(),
        addressLine1: unitAddress.trim(),
        city: unitCity.trim(),
        state: unitState.trim(),
        pincode: unitPincode.trim(),
        contactPerson: unitContact.trim(),
        phone: unitPhone.trim()
      };

      if (editingUnitId) {
        await api.updateManufacturingUnit(editingUnitId, payload);
        showToast('Manufacturing Unit updated successfully!', 'success');
      } else {
        await api.createManufacturingUnit(payload);
        showToast('Manufacturing Unit created successfully!', 'success');
      }

      setEditingUnitId(null);
      setUnitName('');
      setUnitCode('');
      setUnitAddress('');
      setUnitCity('');
      setUnitState('');
      setUnitPincode('');
      setUnitContact('');
      setUnitPhone('');
      setUnitModalVisible(false);
      await loadManufacturingUnits();
    } catch (err: any) {
      setUnitError(err.message || 'Failed to save manufacturing unit');
    } finally {
      setSavingUnit(false);
    }
  };

  // Profile update handler
  const handleSaveProfile = async () => {
    if (!name.trim() || !email.trim()) {
      showToast('Name and Email are required.', 'error');
      return;
    }
    setProfileLoading(true);
    try {
      const updatedUser = await api.updateProfile({
        name: name.trim(),
        email: email.trim().toLowerCase(),
      });
      await updateUser(updatedUser);
      showToast('Profile updated successfully!', 'success');
      loadSessionDetails();
    } catch (err: any) {
      showToast(err.message || 'Failed to update profile.', 'error');
    } finally {
      setProfileLoading(false);
    }
  };

  // Change password handler
  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      showToast('All password fields are required.', 'error');
      return;
    }
    if (newPassword.length < 6) {
      showToast('New password must be at least 6 characters long.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }

    setPasswordLoading(true);
    try {
      await api.changePassword({
        currentPassword,
        newPassword
      });
      showToast('Password changed successfully!', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      showToast(err.message || 'Failed to change password.', 'error');
    } finally {
      setPasswordLoading(false);
    }
  };

  // MFA Handlers
  const handleSetupMfa = async () => {
    try {
      setMfaLoading(true);
      const data = await api.setupMfa();
      setMfaSecret(data.secret);
      setMfaQrCode(data.qrCode);
      setMfaCode('');
      setMfaSetupModalVisible(true);
    } catch (err: any) {
      showToast(err.message || 'Failed to initialize MFA setup', 'error');
    } finally {
      setMfaLoading(false);
    }
  };

  const handleVerifyMfa = async () => {
    if (!mfaCode || mfaCode.length !== 6) {
      showToast('Enter a valid 6-digit code', 'error');
      return;
    }
    try {
      setMfaLoading(true);
      await api.verifyMfaSetup(mfaCode);
      showToast('MFA successfully enabled!', 'success');
      setMfaSetupModalVisible(false);
      setMfaCode('');
      // Update user context to reflect MFA enabled
      if (user) {
        await updateUser({ ...user, mfaEnabled: true });
      }
    } catch (err: any) {
      showToast(err.message || 'Invalid code', 'error');
    } finally {
      setMfaLoading(false);
    }
  };

  const handleDisableMfa = async () => {
    if (!mfaPassword || !mfaCode || mfaCode.length !== 6) {
      showToast('Password and 6-digit TOTP code are required', 'error');
      return;
    }
    try {
      setMfaLoading(true);
      await api.disableMfa(mfaPassword, mfaCode);
      showToast('MFA successfully disabled', 'success');
      setMfaDisableModalVisible(false);
      setMfaPassword('');
      setMfaCode('');
      // Update user context
      if (user) {
        await updateUser({ ...user, mfaEnabled: false });
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to disable MFA. Check your password and code.', 'error');
    } finally {
      setMfaLoading(false);
    }
  };

  // Server URL update handler
  const handleSaveServerUrl = async () => {
    if (!serverUrl.trim()) {
      showToast('Server URL cannot be empty.', 'error');
      return;
    }
    try {
      setApiBaseUrl(serverUrl.trim());
      await authStorage.setItem('vp_crm_api_url', getApiBaseUrl());
      showToast('Server connection URL saved!', 'success');
      loadSessionDetails();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save Server URL.', 'error');
    }
  };

  // Company Settings update handler (Admin Only)
  const handleSaveCompanyConfig = async () => {
    if (!firmName.trim()) {
      showToast('Firm name is required.', 'error');
      return;
    }
    setCompanyLoading(true);
    try {
      const payload = {
        key: 'company_config',
        firmName: firmName.trim(),
        firmAddress: firmAddress.trim(),
        firmEmail: (firmEmail.trim() && firmEmail.includes('@')) ? firmEmail.trim() : 'info@shekharbandhuaushadhalaya.in',
        firmPhone: firmPhone.trim(),
        firmGstin: firmGstin.trim().toUpperCase(),
        bankName: bankName.trim(),
        bankAccountNo: bankAccountNo.trim(),
        bankIfsc: bankIfsc.trim().toUpperCase(),
        bankBranch: bankBranch.trim(),
        bankUpi: bankUpi.trim(),
        invoicePrefix: invoicePrefix.trim(),
        quotationPrefix: quotationPrefix.trim(),
        challanPrefix: challanPrefix.trim(),
        dispatchPrefix: dispatchPrefix.trim(),
        defaultTerms: defaultTerms.trim(),
        defaultGstRate: Number(defaultGstRate) || 18,
        signatureBase64,
        signatureUrl,
        qrImageBase64,
        qrImageUrl,
        dscSignatoryName: dscSignatoryName.trim(),
        dscCertificateName: dscCertificateName.trim(),
        paymentGatewayEnabled,
        razorpayKeyId: razorpayKeyId.trim(),
        razorpayKeySecret: razorpayKeySecret.trim(),
        razorpayWebhookSecret: razorpayWebhookSecret.trim(),
        geminiApiKey: geminiApiKey.trim(),
        manufacturingLicenseNo: manufacturingLicenseNo.trim(),
        gmpCertificateNo: gmpCertificateNo.trim(),
        licenseValidTill: licenseValidTill || null,
        gmpValidTill: gmpValidTill || null,
      };
      (payload as any).value = { ...payload };

      const updated = await api.updateSystemSettings(payload);

      // Update AsyncStorage cache for offline retrieval
      await authStorage.setItem('vp_crm_firm_settings', JSON.stringify(updated));

      // Update in-memory proxy
      updateActiveFirmDetails(updated);

      showToast('Company settings saved successfully!', 'success');
    } catch (err: any) {
      let errMsg = err.message || 'Failed to save company settings.';
      if (err.issues && Array.isArray(err.issues) && err.issues.length > 0) {
        errMsg = `Validation failed: ${err.issues.map((i: any) => `${i.path}: ${i.message}`).join(', ')}`;
      }
      showToast(errMsg, 'error');
    } finally {
      setCompanyLoading(false);
    }
  };

  const handleRevertCompanyConfig = async () => {
    try {
      setCompanyLoading(true);
      await loadCompanyConfig();
      showToast('Changes reverted to saved database settings.', 'info');
    } finally {
      setCompanyLoading(false);
    }
  };

  const roleColors: { [key: string]: string } = {
    admin: colors.danger,
    manager: colors.warning,
    agent: colors.success,
  };

  const formatTimestamp = (dateStr?: string) => {
    if (!dateStr) return '—';
    return formatDate(dateStr, 'dateTime');
  };

  const userInitials = user?.name ? user.name.split(' ').map(n => n.charAt(0)).join('').toUpperCase().slice(0, 2) : 'U';

  const renderForms = () => (
    <ProfileFormsTab
      name={name}
        confirmPassword={confirmPassword}
        currentPassword={currentPassword}
        email={email}
        firmsList={firmsList}
        handleChangePassword={handleChangePassword}
        handleSaveProfile={handleSaveProfile}
        handleSelectFirm={handleSelectFirm}
        handleSetupMfa={handleSetupMfa}
        isDesktop={isDesktop}
        isMatching={isMatching}
        mfaLoading={mfaLoading}
        newPassword={newPassword}
        passStrength={passStrength}
        passwordLoading={passwordLoading}
        profileLoading={profileLoading}
        setConfirmPassword={setConfirmPassword}
        setCurrentPassword={setCurrentPassword}
        setMfaDisableModalVisible={setMfaDisableModalVisible}
        setName={setName}
        setNewPassword={setNewPassword}
        setShowConfirmPassword={setShowConfirmPassword}
        setShowCurrentPassword={setShowCurrentPassword}
        setShowNewPassword={setShowNewPassword}
        showConfirmPassword={showConfirmPassword}
        showCurrentPassword={showCurrentPassword}
        showNewPassword={showNewPassword}
        switchingFirmId={switchingFirmId}
        user={user}
      />
  );

  const canEdit = perm.can('settings:edit');

  const renderCompanySettings = () => <CompanySettingsTab
        bankAccountNo={bankAccountNo}
        bankBranch={bankBranch}
        bankIfsc={bankIfsc}
        bankName={bankName}
        bankUpi={bankUpi}
        canEdit={canEdit}
        challanPrefix={challanPrefix}
        companyLoading={companyLoading}
        companySubTab={companySubTab}
        defaultGstRate={defaultGstRate}
        defaultTerms={defaultTerms}
        firmAddress={firmAddress}
        firmEmail={firmEmail}
        firmGstin={firmGstin}
        firmName={firmName}
        firmPhone={firmPhone}
        geminiApiKey={geminiApiKey}
        gmpCertificateNo={gmpCertificateNo}
        gmpValidTill={gmpValidTill}
        handleIfscChange={handleIfscChange}
        handleRevertCompanyConfig={handleRevertCompanyConfig}
        handleSaveCompanyConfig={handleSaveCompanyConfig}
        handleSaveServerUrl={handleSaveServerUrl}
        invoicePrefix={invoicePrefix}
        isDesktop={isDesktop}
        licenseValidTill={licenseValidTill}
        loadingIfsc={loadingIfsc}
        manufacturingLicenseNo={manufacturingLicenseNo}
        paymentGatewayEnabled={paymentGatewayEnabled}
        qrImageBase64={qrImageBase64}
        qrImageUrl={qrImageUrl}
        qrUploading={qrUploading}
        quotationPrefix={quotationPrefix}
        razorpayKeyId={razorpayKeyId}
        razorpayKeySecret={razorpayKeySecret}
        razorpayWebhookSecret={razorpayWebhookSecret}
        roleColors={roleColors}
        serverUrl={serverUrl}
        setBankAccountNo={setBankAccountNo}
        setBankBranch={setBankBranch}
        setBankName={setBankName}
        setBankUpi={setBankUpi}
        setChallanPrefix={setChallanPrefix}
        setCompanySubTab={setCompanySubTab}
        setDefaultGstRate={setDefaultGstRate}
        setDefaultTerms={setDefaultTerms}
        setFirmAddress={setFirmAddress}
        setFirmEmail={setFirmEmail}
        setFirmGstin={setFirmGstin}
        setFirmName={setFirmName}
        setFirmPhone={setFirmPhone}
        setGeminiApiKey={setGeminiApiKey}
        setGmpCertificateNo={setGmpCertificateNo}
        setGmpValidTill={setGmpValidTill}
        setInvoicePrefix={setInvoicePrefix}
        setLicenseValidTill={setLicenseValidTill}
        setManufacturingLicenseNo={setManufacturingLicenseNo}
        setPaymentGatewayEnabled={setPaymentGatewayEnabled}
        setQrImageBase64={setQrImageBase64}
        setQrImageUrl={setQrImageUrl}
        setQrUploading={setQrUploading}
        setQuotationPrefix={setQuotationPrefix}
        setRazorpayKeyId={setRazorpayKeyId}
        setRazorpayKeySecret={setRazorpayKeySecret}
        setRazorpayWebhookSecret={setRazorpayWebhookSecret}
        setServerUrl={setServerUrl}
        showToast={showToast}
        socialAccounts={socialAccounts}
        toggleAccountConnection={toggleAccountConnection}
        user={user}
        userInitials={userInitials}
      />;

  const renderManufacturingUnits = () => (
    <View style={styles.formContainer}>
      <View style={[styles.card, { padding: Spacing.md }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
            <Ionicons name="business-outline" size={20} color={colors.primary} />
            <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary }}>Manufacturing Facilities & Units</Text>
          </View>
          {canEdit && (
            <WorkspaceButton label="Define Unit" icon="add-circle-outline" onPress={() => setUnitModalVisible(true)} style={{ marginTop: 0, width: 'auto' }} />
          )}
        </View>

        {manufacturingUnits.length > 0 ? (
          <View style={{ gap: 12 }}>
            {manufacturingUnits.map((unit: any) => (
              <View key={unit._id} style={{ backgroundColor: colors.bg.primary, borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: colors.border, borderLeftColor: colors.primary, borderLeftWidth: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                    <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>{unit.name}</Text>
                    {unit.code ? (
                      <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs }}>
                        <Text style={{ ...Typography.eyebrow, color: colors.primary }}>{unit.code}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                    <View style={{ backgroundColor: colors.success + '15', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.sm }}>
                      <Text style={{ ...Typography.eyebrow, color: colors.success }}>Operational</Text>
                    </View>
                    {canEdit && (
                      <TouchableOpacity
                        style={{ paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.sm, backgroundColor: colors.primary + '15', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}
                        onPress={() => handleOpenEditUnit(unit)}
                      >
                        <Ionicons name="pencil" size={12} color={colors.primary} />
                        <Text style={{ ...Typography.caption, color: colors.primary }}>Edit Unit</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
                  <View style={{ flex: 1, minWidth: 120 }}>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Location</Text>
                    <Text style={{ ...Typography.caption, color: colors.text.primary, marginTop: 2 }}>
                      {[unit.addressLine1, unit.city, unit.state, unit.pincode].filter(Boolean).join(', ') || 'No address specified'}
                    </Text>
                  </View>
                  {unit.contactPerson ? (
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Contact</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.primary, marginTop: 2 }}>
                         {unit.contactPerson} {unit.phone ? `(${unit.phone})` : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ padding: 24, alignItems: 'center' }}>
            <Ionicons name="business-outline" size={40} color={colors.text.muted} />
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginTop: Spacing.sm }}>No Manufacturing Units Configured</Text>
            {canEdit && (
              <TouchableOpacity
                style={[styles.btnPrimary, { width: 'auto', paddingHorizontal: Spacing.md, marginTop: 12 }]}
                onPress={() => setUnitModalVisible(true)}
              >
                <Text style={styles.btnText}>+ Define First Unit</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    </View>
  );

  const renderActiveTabContent = () => {
    if (activeTab === 'profile') return renderForms();
    if (activeTab === 'company') return renderCompanySettings();
    return renderManufacturingUnits();
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
    >
      <PageHeader 
        title="Settings & Profile" 
        subtitle="Manage credentials, workspace preferences, and application settings."
      />
      {/* Tabs */}
      <WorkspaceTabs
        tabs={[
          { id: 'profile', label: 'My Credentials', icon: 'key-outline' },
          { id: 'company', label: 'Company Configuration', icon: 'business-outline' },
          { id: 'units', label: 'Manufacturing Facilities', icon: 'hammer-outline', badge: manufacturingUnits.length },
        ] as { id: 'profile' | 'company' | 'units'; label: string; icon: any; badge?: number }[]}
        value={activeTab}
        onChange={setActiveTab}
      />

      <View style={styles.layoutGrid}>
        <View style={{ flex: 1 }}>
          {renderActiveTabContent()}
        </View>
      </View>

      {/* Modal: Define Manufacturing Unit */}
      {canEdit && (
        <AppModal
          visible={unitModalVisible}
          onClose={() => setUnitModalVisible(false)}
          title={editingUnitId ? 'Edit Manufacturing Unit' : 'Define New Manufacturing Unit'}
          size="md"
          keyboardAvoiding
          bodyStyle={{ padding: Spacing.lg }}
          footer={[
            { label: 'Cancel', variant: 'secondary', onPress: () => setUnitModalVisible(false), disabled: savingUnit },
            { label: 'Save unit', primary: true, onPress: handleSaveUnit, loading: savingUnit, disabled: savingUnit },
          ]}
        >
        {unitError ? (
          <View style={{ backgroundColor: colors.danger + '15', padding: 10, borderRadius: Radius.sm, marginBottom: 12 }}>
          <Text style={{ ...Typography.caption, color: colors.danger, fontWeight: '600' }}>{unitError}</Text>
          </View>
        ) : null}

        <FormField label="Unit Name" required>
          <TextInput placeholder="e.g. Varanasi Main Factory" placeholderTextColor={colors.text.muted} value={unitName} onChangeText={setUnitName} />
        </FormField>

        <FormField label="Unit Code / Abbreviation" required>
          <TextInput placeholder="e.g. MFG-VARANASI" placeholderTextColor={colors.text.muted} value={unitCode} onChangeText={setUnitCode} />
        </FormField>

        <FormField label="Address Line 1">
          <TextInput placeholder="Address..." placeholderTextColor={colors.text.muted} value={unitAddress} onChangeText={setUnitAddress} />
        </FormField>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <FormField label="City">
              <TextInput placeholder="City" placeholderTextColor={colors.text.muted} value={unitCity} onChangeText={setUnitCity} />
            </FormField>
          </View>
          <View style={{ flex: 1 }}>
            <FormField label="State">
              <TextInput placeholder="State" placeholderTextColor={colors.text.muted} value={unitState} onChangeText={setUnitState} />
            </FormField>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <FormField label="Pincode">
              <TextInput placeholder="Pincode" placeholderTextColor={colors.text.muted} value={unitPincode} onChangeText={setUnitPincode} keyboardType="numeric" />
            </FormField>
          </View>
          <View style={{ flex: 1 }}>
            <FormField label="Phone">
              <TextInput placeholder="Phone" placeholderTextColor={colors.text.muted} value={unitPhone} onChangeText={setUnitPhone} keyboardType="phone-pad" />
            </FormField>
          </View>
        </View>

        <FormField label="Contact Person">
          <TextInput placeholder="Contact Person Name" placeholderTextColor={colors.text.muted} value={unitContact} onChangeText={setUnitContact} />
        </FormField>
        </AppModal>
      )}

      {/* MFA Setup Modal */}
      <AppModal
        visible={mfaSetupModalVisible}
        onClose={() => setMfaSetupModalVisible(false)}
        title="Set Up Two-Factor Authentication"
        size="sm"
        bodyStyle={{ padding: Spacing.xl }}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setMfaSetupModalVisible(false) },
          { label: 'Verify & enable', primary: true, onPress: handleVerifyMfa, loading: mfaLoading, disabled: mfaLoading || mfaCode.length !== 6 },
        ]}
      >
          <View style={{ alignItems: 'center', marginBottom: 20 }}>
            <Text style={{ ...Typography.bodySm, color: colors.text.primary, textAlign: 'center', marginBottom: Spacing.md }}>
              1. Download Google Authenticator or Authy.{'\n'}
              2. Scan the QR code below.
            </Text>
            {mfaQrCode ? (
              <View style={{ padding: 10, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md }}>
                <img src={mfaQrCode} style={{ width: 180, height: 180 }} alt="QR Code" />
              </View>
            ) : (
              <View style={{ width: 180, height: 180, backgroundColor: colors.bg.primary, justifyContent: 'center', alignItems: 'center', borderRadius: Radius.sm, marginBottom: Spacing.md }}>
                <ActivityIndicator color={colors.primary} />
              </View>
            )}

            <Text style={{ ...Typography.caption, color: colors.text.muted }}>Can't scan? Use this secret key:</Text>
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginTop: Spacing.xs }}>
              {mfaSecret}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={{ marginTop: 20 }}>
            <FormField label="3. Enter 6-Digit Code">
              <TextInput
                style={{ ...Typography.h2, fontWeight: '600', textAlign: 'center' }}                  placeholder="000000"
                placeholderTextColor={colors.text.muted}
                value={mfaCode}
                onChangeText={v => setMfaCode(v.replace(/[^0-9]/g, '').slice(0, 6))}
                keyboardType="number-pad"
                maxLength={6}
              />
            </FormField>
          </View>

      </AppModal>

      {/* MFA Disable Modal */}
      <AppModal
        visible={mfaDisableModalVisible}
        onClose={() => setMfaDisableModalVisible(false)}
        title="Disable Two-Factor Auth"
        size="sm"
        bodyStyle={{ padding: Spacing.lg }}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setMfaDisableModalVisible(false) },
          { label: 'Disable 2FA', variant: 'danger', onPress: handleDisableMfa, loading: mfaLoading, disabled: mfaLoading || !mfaPassword || mfaCode.length !== 6 },
        ]}
      >
          <View style={{ backgroundColor: colors.warning + '15', padding: 12, borderRadius: Radius.sm, marginBottom: 20 }}>
            <Text style={{ ...Typography.bodySm, color: colors.warning, fontWeight: '600' }}>
              Disabling 2FA makes your account less secure.
            </Text>
          </View>

          <View style={{ gap: Spacing.md }}>
            <View>
              <FormField label="Current Password">
                <TextInput
                  placeholder="Enter password"
                  secureTextEntry
                  value={mfaPassword}
                  onChangeText={setMfaPassword}
                />
              </FormField>
            </View>

            <View>
              <FormField label="Authenticator Code">
                <TextInput
                  style={{ ...Typography.h3, fontWeight: '600' }}                    placeholder="000000"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={mfaCode}
                  onChangeText={v => setMfaCode(v.replace(/[^0-9]/g, '').slice(0, 6))}
                />
              </FormField>
            </View>
          </View>

      </AppModal>

    </ScrollView>
  );
}