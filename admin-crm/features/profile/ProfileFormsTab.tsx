import React from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, useWindowDimensions, RefreshControl, Platform, Linking, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { useTheme, useStyles } from '../../utils/themeContext';
import { createStyles } from './profileStyles';
import { FormField } from '../../components/FormField';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
interface Props {
  confirmPassword: string;
  currentPassword: string;
  email: any;
  firmsList: any[];
  handleChangePassword: () => Promise<any>;
  handleSaveProfile: () => Promise<any>;
  handleSelectFirm: (firmId: string) => Promise<any>;
  handleSetupMfa: () => Promise<any>;
  isDesktop: any;
  isMatching: any;
  mfaLoading: boolean;
  newPassword: string;
  passStrength: any;
  passwordLoading: boolean;
  profileLoading: boolean;
  setConfirmPassword: (value: string) => void;
  setCurrentPassword: (value: string) => void;
  setMfaDisableModalVisible: (value: boolean) => void;
  name: string;
  setName: (value: string) => void;
  setNewPassword: (value: string) => void;
  setShowConfirmPassword: (value: boolean) => void;
  setShowCurrentPassword: (value: boolean) => void;
  setShowNewPassword: (value: boolean) => void;
  showConfirmPassword: boolean;
  showCurrentPassword: boolean;
  showNewPassword: boolean;
  switchingFirmId: string | null;
  user: any;
}

export default function ProfileFormsTab({
confirmPassword, currentPassword, email, firmsList, handleChangePassword, handleSaveProfile, handleSelectFirm, handleSetupMfa, isDesktop, isMatching, mfaLoading, name, newPassword, passStrength, passwordLoading, profileLoading, setConfirmPassword, setCurrentPassword, setMfaDisableModalVisible, setName, setNewPassword, setShowConfirmPassword, setShowCurrentPassword, setShowNewPassword, showConfirmPassword, showCurrentPassword, showNewPassword, switchingFirmId, user
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);


    const isProfileChanged = name.trim() !== (user?.name || '').trim();
    const isPasswordValid = currentPassword.trim().length > 0 && newPassword.length >= 6 && confirmPassword === newPassword;

    return (
      <View style={styles.formContainer}>
        {/* Active Firm Selection Card */}
        {firmsList.length > 0 && (
          <View style={[styles.card, { width: '100%', marginBottom: Spacing.md }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="business-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Active Business Entity / Firm Context</Text>
            </View>
            <View style={styles.cardContent}>
              <Text style={[styles.label, { marginBottom: Spacing.snug, textTransform: 'none' }]}>
                Select the active firm context for processing invoices, orders, inventory, and reports:
              </Text>
              <View style={{ gap: Spacing.snug }}>
                {firmsList.map((f) => {
                  const isSelected = String(f._id) === String(user?.firmId) || (!user?.firmId && f.isDefault);
                  const isLoadingThis = switchingFirmId === String(f._id);
                  return (
                    <TouchableOpacity
                      key={String(f._id)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        padding: Spacing.airy,
                        borderRadius: Radius.md,
                        borderWidth: 1.5,
                        borderColor: isSelected ? colors.primary : colors.border,
                        backgroundColor: isSelected ? colors.primaryLight : colors.bg.primary,
                      }}
                      disabled={switchingFirmId !== null}
                      onPress={() => handleSelectFirm(String(f._id))}
                      activeOpacity={0.75}
                    >
                      <View style={{ marginRight: Spacing.compact }}>
                        <Ionicons
                          name={isSelected ? 'checkmark-circle' : 'business-outline'}
                          size={22}
                          color={isSelected ? colors.primary : colors.text.muted}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>{f.name}</Text>
                        <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xxs }}>
                          {f.role || 'Member Entity'} {f.firmGstin ? `• GSTIN: ${f.firmGstin}` : ''}
                        </Text>
                      </View>
                      {isLoadingThis ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : isSelected ? (
                        <View style={{ paddingHorizontal: Spacing.snug, paddingVertical: Spacing.xs, borderRadius: Radius.md, backgroundColor: colors.primary }}>
                          <Text style={{ ...Typography.eyebrow, color: '#ffffff' }}>Active</Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.md, alignItems: 'stretch' }}>
          {/* Personal Details Card */}
          <View style={[styles.card, { flex: 1, width: '100%' }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="person-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Personal Details & Account Security</Text>
            </View>
            <View style={[styles.cardContent, { justifyContent: 'space-between', flex: 1 }]}>
              <View style={{ gap: Spacing.compact }}>
                <View>
                  <FormField label="Full Name">
                    <TextInput
                      value={name}
                      onChangeText={setName}
                      placeholder="Enter full name"
                      placeholderTextColor={colors.text.muted}
                    />
                  </FormField>
                </View>
                <View>
                  <FormField label="Email Address (Account Login - Read Only)">
                    <TextInput
                      style={{ opacity: 0.7, backgroundColor: colors.bg.primary }}                    value={email}
                      editable={false}
                      placeholder="Enter email address"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </FormField>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.btnPrimary, { marginTop: Spacing.comfortable }, (!isProfileChanged || profileLoading) && { opacity: 0.5 }]}
                onPress={handleSaveProfile}
                disabled={profileLoading || !isProfileChanged}
                activeOpacity={0.8}
              >
                {profileLoading ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={16} color={colors.onPrimary} />
                    <Text style={styles.btnText}>Save Profile Details</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Change Password Card */}
          <View style={[styles.card, { flex: 1, width: '100%' }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="key-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Change Account Password</Text>
            </View>
            <View style={[styles.cardContent, { justifyContent: 'space-between', flex: 1 }]}>
              <View style={{ gap: Spacing.compact }}>
                <View>
                  <Text style={styles.label}>Current Password</Text>
                  <View style={{ position: 'relative', justifyContent: 'center' }}>
                    <TextInput
                      style={[styles.input, { paddingRight: Spacing.xl }]}
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      placeholder="Enter current password"
                      placeholderTextColor={colors.text.muted}
                      secureTextEntry={!showCurrentPassword}
                    />
                    <TouchableOpacity
                      style={{ position: 'absolute', right: 12, top: 0, bottom: 12, justifyContent: 'center' }}
                      onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                    >
                      <Ionicons name={showCurrentPassword ? "eye-off-outline" : "eye-outline"} size={18} color={colors.text.muted} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.compact }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>New Password</Text>
                    <View style={{ position: 'relative', justifyContent: 'center' }}>
                      <TextInput
                        style={[styles.input, { paddingRight: Spacing.xl }]}
                        value={newPassword}
                        onChangeText={setNewPassword}
                        placeholder="Enter new password"
                        placeholderTextColor={colors.text.muted}
                        secureTextEntry={!showNewPassword}
                      />
                      <TouchableOpacity
                        style={{ position: 'absolute', right: 12, top: 0, bottom: 12, justifyContent: 'center' }}
                        onPress={() => setShowNewPassword(!showNewPassword)}
                      >
                        <Ionicons name={showNewPassword ? "eye-off-outline" : "eye-outline"} size={18} color={colors.text.muted} />
                      </TouchableOpacity>
                    </View>

                    {newPassword.length > 0 && (
                      <View style={{ marginTop: Spacing.tight, gap: Spacing.xs }}>
                        <View style={{ height: 4, backgroundColor: colors.border, borderRadius: Radius.xs, overflow: 'hidden' }}>
                          <View style={{ width: `${passStrength.score}%`, height: '100%', backgroundColor: passStrength.color }} />
                        </View>
                        <Text style={{ ...Typography.eyebrow, color: passStrength.color }}>
                          Strength: {passStrength.label}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Confirm New Password</Text>
                    <View style={{ position: 'relative', justifyContent: 'center' }}>
                      <TextInput
                        style={[styles.input, { paddingRight: Spacing.xl }]}
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                        placeholder="Re-enter new password"
                        placeholderTextColor={colors.text.muted}
                        secureTextEntry={!showConfirmPassword}
                      />
                      <TouchableOpacity
                        style={{ position: 'absolute', right: 12, top: 0, bottom: 12, justifyContent: 'center' }}
                        onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                      >
                        <Ionicons name={showConfirmPassword ? "eye-off-outline" : "eye-outline"} size={18} color={colors.text.muted} />
                      </TouchableOpacity>
                    </View>

                    {confirmPassword.length > 0 && (
                      <View style={{ marginTop: Spacing.tight, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                        <Ionicons
                          name={isMatching ? "checkmark-circle" : "close-circle"}
                          size={14}
                          color={isMatching ? colors.success : colors.danger}
                        />
                        <Text style={{ ...Typography.eyebrow, color: isMatching ? colors.success : colors.danger }}>
                          {isMatching ? ' Passwords Match' : ' Passwords do not match'}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.btnPrimary, { backgroundColor: colors.warning, marginTop: Spacing.comfortable }, (!isPasswordValid || passwordLoading) && { opacity: 0.5 }]}
                onPress={handleChangePassword}
                disabled={passwordLoading || !isPasswordValid}
                activeOpacity={0.8}
              >
                {passwordLoading ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <>
                    <Ionicons name="lock-closed-outline" size={16} color={colors.onPrimary} />
                    <Text style={styles.btnText}>Update Password</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Two-Factor Authentication (MFA) Card */}
        <View style={[styles.card, { marginTop: Spacing.md }]}>
          <View style={styles.cardHeader}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            <Text style={styles.cardTitle}>Two-Factor Authentication (2FA)</Text>
          </View>
          <View style={[styles.cardContent, { flexDirection: isDesktop ? 'row' : 'column', justifyContent: 'space-between', alignItems: isDesktop ? 'center' : 'flex-start', gap: Spacing.md }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs }}>
                {user?.mfaEnabled ? '2FA is Currently Enabled' : '2FA is Not Enabled'}
              </Text>
              <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                Add an extra layer of security to your account. When enabled, you will need to enter a time-based code from an authenticator app (like Google Authenticator) during login.
              </Text>
            </View>
            <View>
              {user?.mfaEnabled ? (
                <TouchableOpacity
                  style={[styles.btnPrimary, { backgroundColor: colors.danger, minWidth: 160, marginTop: 0 }]}
                  onPress={() => setMfaDisableModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="shield-half-outline" size={16} color={colors.onPrimary} />
                  <Text style={styles.btnText}>Disable 2FA</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.btnPrimary, { minWidth: 160, marginTop: 0 }]}
                  onPress={handleSetupMfa}
                  disabled={mfaLoading}
                  activeOpacity={0.8}
                >
                  {mfaLoading ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <>
                      <Ionicons name="shield-checkmark-outline" size={16} color={colors.onPrimary} />
                      <Text style={styles.btnText}>Enable 2FA</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </View>
    );
}
