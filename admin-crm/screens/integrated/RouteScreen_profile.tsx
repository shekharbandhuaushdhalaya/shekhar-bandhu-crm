import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { View, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { Ionicons } from '@expo/vector-icons';
import { useProfileWorkspace, type ProfileWorkspacePrefill } from '../../features/profile/useProfileWorkspace';
import type { CompanyConfig } from '../../features/profile/useCompanyConfig';
import { api } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createStyles } from '../../features/profile/profileStyles';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useCallback } from 'react';

export default function ProfileScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const prefill = useRetainedQuery(
    `profile:workspace:${user?.firmId ?? ''}`,
    useCallback(async () => {
      const [config, units, firms, socialAccounts] = await Promise.all([
        api.getSystemSettings() as Promise<CompanyConfig | null>,
        api.getManufacturingUnits(),
        api.getFirms(),
        api.getSocialAccounts(),
      ]);
      return { config: config ?? null, units, firms: firms || [], socialAccounts };
    }, []),
    'Could not load your settings. Pull to refresh to try again.',
  );
  if (!prefill.data) {
    return (
      <View style={styles.loadingScreen}>
        {prefill.error
          ? <Text style={styles.loadingText}>{prefill.error}</Text>
          : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }
  return <ProfileBody key={user?.firmId ?? 'default'} prefill={prefill.data} />;
}

function ProfileBody({ prefill }: { prefill: ProfileWorkspacePrefill }) {
  const {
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
  } = useProfileWorkspace({ prefill });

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
        ] as { id: 'profile' | 'company' | 'units'; label: string; icon: keyof typeof Ionicons.glyphMap; badge?: number }[]}
        value={activeTab}
        onChange={setActiveTab}
      />

      <View style={styles.layoutGrid}>
        <View style={styles.flexFill}>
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
          bodyPadding="normal"
          footer={[
            { label: 'Cancel', variant: 'secondary', onPress: () => setUnitModalVisible(false), disabled: savingUnit },
            { label: 'Save unit', primary: true, onPress: handleSaveUnit, loading: savingUnit, disabled: savingUnit },
          ]}
        >
        {unitError ? (
          <View style={styles.dangerNotice}>
          <Text style={styles.dangerNoticeText}>{unitError}</Text>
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

        <View style={styles.rowSnug}>
          <View style={styles.flexFill}>
            <FormField label="City">
              <TextInput placeholder="City" placeholderTextColor={colors.text.muted} value={unitCity} onChangeText={setUnitCity} />
            </FormField>
          </View>
          <View style={styles.flexFill}>
            <FormField label="State">
              <TextInput placeholder="State" placeholderTextColor={colors.text.muted} value={unitState} onChangeText={setUnitState} />
            </FormField>
          </View>
        </View>

        <View style={styles.rowSnug}>
          <View style={styles.flexFill}>
            <FormField label="Pincode">
              <TextInput placeholder="Pincode" placeholderTextColor={colors.text.muted} value={unitPincode} onChangeText={setUnitPincode} keyboardType="numeric" />
            </FormField>
          </View>
          <View style={styles.flexFill}>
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
        bodyPadding="normal"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setMfaSetupModalVisible(false) },
          { label: 'Verify & enable', primary: true, onPress: handleVerifyMfa, loading: mfaLoading, disabled: mfaLoading || mfaCode.length !== 6 },
        ]}
      >
          <View style={styles.mfaIntroBlock}>
            <Text style={styles.mfaIntroText}>
              1. Download Google Authenticator or Authy.{'\n'}
              2. Scan the QR code below.
            </Text>
            {mfaQrCode ? (
              <View style={styles.qrFrame}>
                <img src={mfaQrCode} style={styles.qrImage} alt="QR Code" />
              </View>
            ) : (
              <View style={styles.qrPlaceholder}>
                <ActivityIndicator color={colors.primary} />
              </View>
            )}

            <Text style={styles.captionColorMuted}>Can't scan? Use this secret key:</Text>
            <Text style={styles.secretValue}>
              {mfaSecret}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.marginTopComfortable}>
            <FormField label="3. Enter 6-Digit Code">
              <TextInput
                style={styles.codeInputLarge}
                placeholder="000000"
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
        bodyPadding="normal"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setMfaDisableModalVisible(false) },
          { label: 'Disable 2FA', variant: 'danger', onPress: handleDisableMfa, loading: mfaLoading, disabled: mfaLoading || !mfaPassword || mfaCode.length !== 6 },
        ]}
      >
          <View style={styles.warningNotice}>
            <Text style={styles.warningNoticeText}>
              Disabling 2FA makes your account less secure.
            </Text>
          </View>

          <View style={styles.gapMd}>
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
                  style={styles.codeInputMedium}
                  placeholder="000000"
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