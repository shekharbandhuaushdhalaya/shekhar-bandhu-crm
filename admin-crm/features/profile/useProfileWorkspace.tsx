import CompanySettingsTab from '../../features/profile/CompanySettingsTab';
import { SOCIAL_PLATFORMS } from '../../constants/socialBrand';
import ProfileFormsTab from '../../features/profile/ProfileFormsTab';
import { AppText as Text } from '../../components/AppText';
import { EmptyState } from '../../components/WorkspacePrimitives';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing } from '../../constants/theme';
import { View, useWindowDimensions, Platform, Linking } from 'react-native';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { api } from '../../utils/api';
import type { CompanyConfig } from './useCompanyConfig';
import type { FirmSummary, ManufacturingUnit } from '../../utils/api';
import { createStyles } from '../../features/profile/profileStyles';
import { useAuth } from '../../utils/auth';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { useState, useCallback } from 'react';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { useCompanyConfig } from './useCompanyConfig';
import { useManufacturingUnits } from './useManufacturingUnits';
import { useProfileAccount } from './useProfileAccount';
import { messageOf } from '../../utils/errorMessage';

type SocialAccount = {
  id: string;
  name: string;
  page: string;
  followers: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  connected: boolean;
  color: string;
  dbId?: string;
};

const SOCIAL_DEFAULTS: SocialAccount[] = [
  { id: 'facebook', name: 'Facebook Page', page: 'Shekhar Bandhu Aushadhalaya', followers: '15.4k followers', icon: 'logo-facebook', connected: true, color: SOCIAL_PLATFORMS.facebook.color },
  { id: 'instagram', name: 'Instagram Business', page: '@shekhar_bandhu_official', followers: '8.9k followers', icon: 'logo-instagram', connected: true, color: SOCIAL_PLATFORMS.instagram.color },
  { id: 'google', name: 'Google Ads & Analytics', page: 'GA4 - Shekhar Bandhu CRM', followers: 'API Connected', icon: 'logo-google', connected: false, color: SOCIAL_PLATFORMS.google.color },
  { id: 'linkedin', name: 'LinkedIn Company', page: 'Shekhar Bandhu Pharmaceuticals', followers: '2.1k followers', icon: 'logo-linkedin', connected: false, color: SOCIAL_PLATFORMS.linkedin.color },
  { id: 'whatsapp', name: 'WhatsApp Business', page: '+91 98765 43210', followers: '3.2k reach', icon: 'logo-whatsapp', connected: true, color: SOCIAL_PLATFORMS.whatsapp.color },
];

function mergeSocialAccounts(
  connected: { platform: string; _id: string; accountName?: string; followersCount?: string }[],
): SocialAccount[] {
  return SOCIAL_DEFAULTS.map(acc => {
    const match = connected.find(c => c.platform === acc.id);
    if (!match) return { ...acc, connected: false, dbId: undefined };
    return {
      ...acc,
      connected: true,
      dbId: match._id,
      page: match.accountName || acc.page,
      followers: match.followersCount === 'Connected' ? acc.followers : match.followersCount || acc.followers,
    };
  });
}

export type ProfileWorkspacePrefill = {
  config: CompanyConfig | null;
  units: ManufacturingUnit[];
  firms: FirmSummary[];
  socialAccounts: Parameters<typeof mergeSocialAccounts>[0];
};

export function useProfileWorkspace({ prefill }: { prefill: ProfileWorkspacePrefill }) {
  const { user, updateUser, switchFirm } = useAuth();
  const perm = usePermission();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  const [firmsList, setFirmsList] = useState<FirmSummary[]>(prefill.firms);
  const [switchingFirmId, setSwitchingFirmId] = useState<string | null>(null);

  const loadFirmsList = async () => {
    try {
      const list = await api.getFirms();
      setFirmsList(list || []);
    } catch (error) {
      showToast(messageOf(error, 'Unable to load the firm list. Please try again.'), 'error');
    }
  };

  const handleSelectFirm = async (firmId: string) => {
    if (String(firmId) === String(user?.firmId)) return;
    setSwitchingFirmId(firmId);
    try {
      await switchFirm(firmId);
      showToast('Active business firm switched successfully!', 'success');
    } catch (err) {
      showToast(messageOf(err, 'Failed to switch active firm.'), 'error');
    } finally {
      setSwitchingFirmId(null);
    }
  };


  const [activeTab, setActiveTab] = useState<'profile' | 'company' | 'units'>('profile');
  const [companySubTab, setCompanySubTab] = useState<'general' | 'integrations' | 'billing'>('general');

  const [refreshing, setRefreshing] = useState(false);

  const company = useCompanyConfig({ showToast, initial: prefill.config });
  const units = useManufacturingUnits({ showToast, initial: prefill.units });
  const account = useProfileAccount({ showToast, user, updateUser, colors });







  const {
    firmName,
    setFirmName,
    firmAddress,
    setFirmAddress,
    firmEmail,
    setFirmEmail,
    firmPhone,
    setFirmPhone,
    firmGstin,
    setFirmGstin,
    bankName,
    setBankName,
    bankAccountNo,
    setBankAccountNo,
    bankIfsc,
    bankBranch,
    setBankBranch,
    bankUpi,
    setBankUpi,
    loadingIfsc,
    invoicePrefix,
    setInvoicePrefix,
    quotationPrefix,
    setQuotationPrefix,
    challanPrefix,
    setChallanPrefix,
    defaultTerms,
    setDefaultTerms,
    defaultGstRate,
    setDefaultGstRate,
    qrImageBase64,
    setQrImageBase64,
    qrImageUrl,
    setQrImageUrl,
    qrUploading,
    setQrUploading,
    paymentGatewayEnabled,
    setPaymentGatewayEnabled,
    tdsTcsEnabled,
    setTdsTcsEnabled,
    razorpayKeyId,
    setRazorpayKeyId,
    razorpayKeySecret,
    setRazorpayKeySecret,
    razorpayWebhookSecret,
    setRazorpayWebhookSecret,
    geminiApiKey,
    setGeminiApiKey,
    manufacturingLicenseNo,
    setManufacturingLicenseNo,
    gmpCertificateNo,
    setGmpCertificateNo,
    licenseValidTill,
    setLicenseValidTill,
    gmpValidTill,
    setGmpValidTill,
    companyLoading,
    
    handleIfscChange,
    handleSaveCompanyConfig,
    handleRevertCompanyConfig,
  } = company;

  const {
    manufacturingUnits,
    unitModalVisible,
    setUnitModalVisible,
    editingUnitId,
    unitName,
    setUnitName,
    unitCode,
    setUnitCode,
    unitAddress,
    setUnitAddress,
    unitCity,
    setUnitCity,
    unitState,
    setUnitState,
    unitPincode,
    setUnitPincode,
    unitContact,
    setUnitContact,
    unitPhone,
    setUnitPhone,
    unitError,
    savingUnit,
    
    handleOpenEditUnit,
    handleSaveUnit,
  } = units;

  const {
    name,
    setName,
    email,
    profileLoading,
    serverUrl,
    setServerUrl,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    showCurrentPassword,
    setShowCurrentPassword,
    showNewPassword,
    setShowNewPassword,
    showConfirmPassword,
    setShowConfirmPassword,
    passwordLoading,
    mfaSetupModalVisible,
    setMfaSetupModalVisible,
    mfaDisableModalVisible,
    setMfaDisableModalVisible,
    mfaSecret,
    mfaQrCode,
    mfaCode,
    setMfaCode,
    mfaPassword,
    setMfaPassword,
    mfaLoading,
    passStrength,
    isMatching,
    handleSaveProfile,
    handleChangePassword,
    handleSetupMfa,
    handleVerifyMfa,
    handleDisableMfa,
    handleSaveServerUrl,
  } = account;

  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>(() => mergeSocialAccounts(prefill.socialAccounts));

  const fetchSocialAccounts = useCallback(async () => {
    try {
      setSocialAccounts(mergeSocialAccounts(await api.getSocialAccounts()));
    } catch (err) {
      console.error('Failed to fetch social integrations:', err);
    }
  }, []);

  const toggleAccountConnection = async (id: string) => {
    const acc = socialAccounts.find(a => a.id === id);
    if (!acc) return;

    if (acc.connected) {
      confirm({
        title: 'Disconnect integration',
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
          } catch (err) {
            showToast(messageOf(err, 'Failed to disconnect account'), 'error');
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
      } catch (err) {
        showToast(messageOf(err, 'Meta OAuth initiation failed'), 'error');
      }
    }
  };


  const loadAll = useCallback(async () => {
    await Promise.all([
      loadFirmsList(), fetchSocialAccounts(),
      company.loadCompanyConfig(), units.loadManufacturingUnits(),
    ]);
    // Loaders are plain closures recreated per render; listing them would refetch on every render.
  }, [fetchSocialAccounts]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = async () => {
    setRefreshing(true);
    api.clearCache();
    await loadAll();
    setRefreshing(false);
  };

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
        tdsTcsEnabled={tdsTcsEnabled}
        setTdsTcsEnabled={setTdsTcsEnabled}
        qrImageBase64={qrImageBase64}
        qrImageUrl={qrImageUrl}
        qrUploading={qrUploading}
        quotationPrefix={quotationPrefix}
        razorpayKeyId={razorpayKeyId}
        razorpayKeySecret={razorpayKeySecret}
        razorpayWebhookSecret={razorpayWebhookSecret}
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
      />;

  const renderManufacturingUnits = () => (
    <View style={styles.formContainer}>
      <View style={[styles.card, { padding: Spacing.lg }]}>
        <View style={styles.profileHeaderRow}>
          <View style={styles.rowCenterTight}>
            <Ionicons name="business-outline" size={20} color={colors.primary} />
            <Text style={styles.h3Strong}>Manufacturing Facilities & Units</Text>
          </View>
          {canEdit && (
            <WorkspaceButton label="Define unit" icon="add-circle-outline" onPress={() => setUnitModalVisible(true)} style={styles.marginTop0WidthAuto} />
          )}
        </View>

        {manufacturingUnits.length > 0 ? (
          <View style={styles.gapCompact}>
            {manufacturingUnits.map(unit => (
              <View key={unit._id} style={styles.formCard}>
                <View style={styles.profileRowBetween}>
                  <View style={styles.rowCenterTight}>
                    <Text style={styles.bodyStrong}>{unit.name}</Text>
                    {unit.code ? (
                      <View style={styles.accentPill}>
                        <Text style={styles.eyebrowColorPrimary}>{unit.code}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.rowCenterTight}>
                    <View style={styles.successPill}>
                      <Text style={styles.eyebrowColorSuccess}>Operational</Text>
                    </View>
                    {canEdit && (
                      <TouchableOpacity
                        style={styles.countChip}
                        onPress={() => handleOpenEditUnit(unit)}
                      >
                        <Ionicons name="pencil" size={12} color={colors.primary} />
                        <Text style={styles.captionPrimary}>Edit unit</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={styles.profileChipRow}>
                  <View style={styles.fillMinWidth120}>
                    <Text style={styles.captionMuted}>Location</Text>
                    <Text style={styles.profileCaption}>
                      {[unit.addressLine1, unit.city, unit.state, unit.pincode].filter(Boolean).join(', ') || 'No address specified'}
                    </Text>
                  </View>
                  {unit.contactPerson ? (
                    <View style={styles.fillMinWidth120}>
                      <Text style={styles.captionMuted}>Contact</Text>
                      <Text style={styles.profileCaption}>
                         {unit.contactPerson} {unit.phone ? `(${unit.phone})` : ''}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : (
          <EmptyState
            icon="business-outline"
            title="No manufacturing units configured"
            message="Add a unit to record where batches are produced."
            actionLabel={canEdit ? 'Define first unit' : undefined}
            onAction={canEdit ? () => setUnitModalVisible(true) : undefined}
          />
        )}
      </View>
    </View>
  );

  const renderActiveTabContent = () => {
    if (activeTab === 'profile') return renderForms();
    if (activeTab === 'company') return renderCompanySettings();
    return renderManufacturingUnits();
  };


  return {
    colors,
    styles,
    activeTab,
    setActiveTab,
    manufacturingUnits,
    unitModalVisible,
    setUnitModalVisible,
    editingUnitId,
    unitName,
    setUnitName,
    unitCode,
    setUnitCode,
    unitAddress,
    setUnitAddress,
    unitCity,
    setUnitCity,
    unitState,
    setUnitState,
    unitPincode,
    setUnitPincode,
    unitContact,
    setUnitContact,
    unitPhone,
    setUnitPhone,
    unitError,
    savingUnit,
    mfaSetupModalVisible,
    setMfaSetupModalVisible,
    mfaDisableModalVisible,
    setMfaDisableModalVisible,
    mfaSecret,
    mfaQrCode,
    mfaCode,
    setMfaCode,
    mfaPassword,
    setMfaPassword,
    mfaLoading,
    refreshing,
    handleRefresh,
    handleSaveUnit,
    handleVerifyMfa,
    handleDisableMfa,
    canEdit,
    renderActiveTabContent,
  };
}
