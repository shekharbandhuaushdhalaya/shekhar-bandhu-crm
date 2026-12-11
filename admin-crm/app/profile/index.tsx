import { AppModal } from '../../components/AppModal';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { PageHeader } from '../../components/PageHeader';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { View, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { useProfileWorkspace } from '../../features/profile/useProfileWorkspace';

export default function ProfileScreen() {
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
  } = useProfileWorkspace();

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
          <View style={{ backgroundColor: colors.danger + '15', padding: Spacing.snug, borderRadius: Radius.sm, marginBottom: Spacing.compact }}>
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

        <View style={{ flexDirection: 'row', gap: Spacing.snug }}>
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

        <View style={{ flexDirection: 'row', gap: Spacing.snug }}>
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
          <View style={{ alignItems: 'center', marginBottom: Spacing.comfortable }}>
            <Text style={{ ...Typography.bodySm, color: colors.text.primary, textAlign: 'center', marginBottom: Spacing.md }}>
              1. Download Google Authenticator or Authy.{'\n'}
              2. Scan the QR code below.
            </Text>
            {mfaQrCode ? (
              <View style={{ padding: Spacing.snug, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.md }}>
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

          <View style={{ marginTop: Spacing.comfortable }}>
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
          <View style={{ backgroundColor: colors.warning + '15', padding: Spacing.compact, borderRadius: Radius.sm, marginBottom: Spacing.comfortable }}>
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