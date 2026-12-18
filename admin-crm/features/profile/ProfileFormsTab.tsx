import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing } from '../../constants/theme';
import { useTheme, useStyles } from '../../utils/themeContext';
import { createStyles } from './profileStyles';
import { FormField } from '../../components/FormField';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import type { FirmSummary } from '../../utils/api';
import type { UserProfile } from '../../utils/auth';
import type { useProfileAccount } from './useProfileAccount';
type Account = ReturnType<typeof useProfileAccount>;

/** The account fields are the hook's own return type; the firm and user context come from the workspace. */
interface Props extends Pick<Account,
  | 'name' | 'setName' | 'email' | 'profileLoading'
  | 'currentPassword' | 'setCurrentPassword' | 'newPassword' | 'setNewPassword'
  | 'confirmPassword' | 'setConfirmPassword'
  | 'showCurrentPassword' | 'setShowCurrentPassword' | 'showNewPassword' | 'setShowNewPassword'
  | 'showConfirmPassword' | 'setShowConfirmPassword' | 'passwordLoading'
  | 'setMfaDisableModalVisible' | 'mfaLoading' | 'passStrength' | 'isMatching'
  | 'handleSaveProfile' | 'handleChangePassword' | 'handleSetupMfa'> {
  firmsList: FirmSummary[];
  handleSelectFirm: (firmId: string) => Promise<void>;
  isDesktop: boolean;
  switchingFirmId: string | null;
  user: UserProfile | null;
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
          <View style={[styles.card, { width: '100%', marginBottom: Spacing.lg }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="business-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Active Business Entity / Firm Context</Text>
            </View>
            <View style={styles.cardContent}>
              <Text style={[styles.label, { marginBottom: Spacing.md, textTransform: 'none' }]}>
                Select the active firm context for processing invoices, orders, inventory, and reports:
              </Text>
              <View style={styles.tabList}>
                {firmsList.map((f) => {
                  const isSelected = String(f._id) === String(user?.firmId) || (!user?.firmId && f.isDefault);
                  const isLoadingThis = switchingFirmId === String(f._id);
                  return (
                    <TouchableOpacity
                      key={String(f._id)}
                      style={[styles.firmOption, isSelected ? styles.firmOptionSelected : styles.firmOptionIdle]}
                      disabled={switchingFirmId !== null}
                      onPress={() => handleSelectFirm(String(f._id))}
                      activeOpacity={0.75}
                    >
                      <View style={styles.tabIcon}>
                        <Ionicons
                          name={isSelected ? 'checkmark-circle' : 'business-outline'}
                          size={22}
                          color={isSelected ? colors.primary : colors.text.muted}
                        />
                      </View>
                      <View style={styles.flexFill}>
                        <Text style={styles.profileCardTitle}>{f.name}</Text>
                        <Text style={styles.cardHint}>
                          {f.role || 'Member Entity'} {f.gstin ? `• GSTIN: ${f.gstin}` : ''}
                        </Text>
                      </View>
                      {isLoadingThis ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                      ) : isSelected ? (
                        <View style={styles.roleBadge}>
                          <Text style={styles.roleBadgeText}>Active</Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        <View style={[styles.splitRow, isDesktop ? styles.splitRowWide : styles.splitRowNarrow]}>
          {/* Personal Details Card */}
          <View style={[styles.card, { flex: 1, width: '100%' }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="person-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Personal Details & Account Security</Text>
            </View>
            <View style={[styles.cardContent, { justifyContent: 'space-between', flex: 1 }]}>
              <View style={styles.fieldStack}>
                <View>
                  <FormField label="Full name">
                    <TextInput
                      value={name}
                      onChangeText={setName}
                      placeholder="Enter full name"
                      placeholderTextColor={colors.text.muted}
                    />
                  </FormField>
                </View>
                <View>
                  <FormField label="Email address (account login - read only)">
                    <TextInput
                      style={styles.fieldDisabled}                    value={email}
                      editable={false}
                      placeholder="Enter email address"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </FormField>
                </View>
              </View>

              <WorkspaceButton label="Save profile details" onPress={handleSaveProfile} variant="primary" icon="checkmark-circle-outline" disabled={profileLoading || !isProfileChanged} />
            </View>
          </View>

          {/* Change Password Card */}
          <View style={[styles.card, { flex: 1, width: '100%' }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="key-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Change account password</Text>
            </View>
            <View style={[styles.cardContent, { justifyContent: 'space-between', flex: 1 }]}>
              <View style={styles.fieldStack}>
                <View>
                  <Text style={styles.label}>Current password</Text>
                  <View style={styles.fieldWrap}>
                    <TextInput
                      style={[styles.input, { paddingRight: Spacing.xxxl }]}
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                      placeholder="Enter current password"
                      placeholderTextColor={colors.text.muted}
                      secureTextEntry={!showCurrentPassword}
                    />
                    <TouchableOpacity
                      style={styles.inputAffix}
                      accessibilityRole="button"
                      accessibilityLabel={`Show or hide the current password`}
                      onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                    >
                      <Ionicons name={showCurrentPassword ? "eye-off-outline" : "eye-outline"} size={18} color={colors.text.muted} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={[styles.splitRowTight, isDesktop ? styles.splitRowWide : styles.splitRowNarrow]}>
                  <View style={styles.flexFill}>
                    <Text style={styles.label}>New password</Text>
                    <View style={styles.fieldWrap}>
                      <TextInput
                        style={[styles.input, { paddingRight: Spacing.xxxl }]}
                        value={newPassword}
                        onChangeText={setNewPassword}
                        placeholder="Enter new password"
                        placeholderTextColor={colors.text.muted}
                        secureTextEntry={!showNewPassword}
                      />
                      <TouchableOpacity
                        style={styles.inputAffix}
                        accessibilityRole="button"
                        accessibilityLabel={`Show or hide the new password`}
                        onPress={() => setShowNewPassword(!showNewPassword)}
                      >
                        <Ionicons name={showNewPassword ? "eye-off-outline" : "eye-outline"} size={18} color={colors.text.muted} />
                      </TouchableOpacity>
                    </View>

                    {newPassword.length > 0 && (
                      <View style={styles.strengthBlock}>
                        <View style={styles.strengthTrack}>
                          <View style={[styles.strengthFill, { width: `${passStrength.score}%`, backgroundColor: passStrength.color }]} />
                        </View>
                        <Text style={[styles.eyebrow, { color: passStrength.color }]}>
                          Strength: {passStrength.label}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.flexFill}>
                    <Text style={styles.label}>Confirm new password</Text>
                    <View style={styles.fieldWrap}>
                      <TextInput
                        style={[styles.input, { paddingRight: Spacing.xxxl }]}
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                        placeholder="Re-enter new password"
                        placeholderTextColor={colors.text.muted}
                        secureTextEntry={!showConfirmPassword}
                      />
                      <TouchableOpacity
                        style={styles.inputAffix}
                        accessibilityRole="button"
                        accessibilityLabel={`Show or hide the confirm new password`}
                        onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                      >
                        <Ionicons name={showConfirmPassword ? "eye-off-outline" : "eye-outline"} size={18} color={colors.text.muted} />
                      </TouchableOpacity>
                    </View>

                    {confirmPassword.length > 0 && (
                      <View style={styles.matchRow}>
                        <Ionicons
                          name={isMatching ? "checkmark-circle" : "close-circle"}
                          size={14}
                          color={isMatching ? colors.success : colors.danger}
                        />
                        <Text style={[styles.eyebrow, { color: isMatching ? colors.success : colors.danger }]}>
                          {isMatching ? ' Passwords Match' : ' Passwords do not match'}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>

              <WorkspaceButton label="Update password" onPress={handleChangePassword} variant="primary" color={colors.warning} icon="lock-closed-outline" disabled={passwordLoading || !isPasswordValid} />
            </View>
          </View>
        </View>

        {/* Two-Factor Authentication (MFA) Card */}
        <View style={[styles.card, { marginTop: Spacing.lg }]}>
          <View style={styles.cardHeader}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            <Text style={styles.cardTitle}>Two-Factor Authentication (2FA)</Text>
          </View>
          <View style={[styles.cardContent, { flexDirection: isDesktop ? 'row' : 'column', justifyContent: 'space-between', alignItems: isDesktop ? 'center' : 'flex-start', gap: Spacing.lg }]}>
            <View style={styles.flexFill}>
              <Text style={styles.profileSectionTitle}>
                {user?.mfaEnabled ? '2FA is Currently Enabled' : '2FA is Not Enabled'}
              </Text>
              <Text style={styles.captionColorMuted}>
                Add an extra layer of security to your account. When enabled, you will need to enter a time-based code from an authenticator app (like Google Authenticator) during login.
              </Text>
            </View>
            <View>
              {user?.mfaEnabled ? (
                <WorkspaceButton label="Disable 2FA" onPress={() => setMfaDisableModalVisible(true)} variant="primary" color={colors.danger} icon="shield-half-outline" />
              ) : (
                <WorkspaceButton label="Enable 2FA" onPress={handleSetupMfa} variant="primary" icon="shield-checkmark-outline" disabled={mfaLoading} />
              )}
            </View>
          </View>
        </View>
      </View>
    );
}
