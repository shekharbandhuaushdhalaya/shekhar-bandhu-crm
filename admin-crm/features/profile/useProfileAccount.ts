import { useState } from 'react';
import { api, getApiBaseUrl, setApiBaseUrl } from '../../utils/api';
import { authStorage } from '../../utils/storage';
import type { ShowToast } from '../../utils/ToastContext';
import type { UserProfile } from '../../utils/auth';

type StrengthColors = { text: { muted: string }; danger: string; warning: string; primary: string; success: string };
type Strength = { score: number; label: string; color: string };

export function passwordStrength(pass: string, colors: StrengthColors): Strength {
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
}

type Params = {
  showToast: ShowToast;
  user: UserProfile | null;
  updateUser: (updatedUser: UserProfile) => Promise<void>;
  colors: StrengthColors;
};

export function useProfileAccount({ showToast, user, updateUser, colors }: Params) {
  const [name, setName] = useState(user?.name || '');
  const email = user?.email || '';
  const [profileLoading, setProfileLoading] = useState(false);

  const [serverUrl, setServerUrl] = useState(getApiBaseUrl());

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [mfaSetupModalVisible, setMfaSetupModalVisible] = useState(false);
  const [mfaDisableModalVisible, setMfaDisableModalVisible] = useState(false);
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaQrCode, setMfaQrCode] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaPassword, setMfaPassword] = useState('');
  const [mfaLoading, setMfaLoading] = useState(false);

  const passStrength = passwordStrength(newPassword, colors);
  const isMatching = confirmPassword.length > 0 && confirmPassword === newPassword;

  const handleSaveProfile = async () => {
    if (!name.trim() || !email.trim()) {
      showToast('Name and Email are required.', 'error');
      return;
    }
    setProfileLoading(true);
    try {
      const { _id, ...updatedUser } = await api.updateProfile({
        name: name.trim(),
        email: email.trim().toLowerCase(),
      });
      await updateUser({ ...updatedUser, id: String(_id) });
      showToast('Profile updated successfully!', 'success');
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      showToast(message || 'Failed to update profile.', 'error');
    } finally {
      setProfileLoading(false);
    }
  };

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
      await api.changePassword({ currentPassword, newPassword });
      showToast('Password changed successfully!', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      showToast(message || 'Failed to change password.', 'error');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleSetupMfa = async () => {
    try {
      setMfaLoading(true);
      const data = await api.setupMfa();
      setMfaSecret(data.secret);
      setMfaQrCode(data.qrCode);
      setMfaCode('');
      setMfaSetupModalVisible(true);
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      showToast(message || 'Failed to initialize MFA setup', 'error');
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
      if (user) await updateUser({ ...user, mfaEnabled: true });
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      showToast(message || 'Invalid code', 'error');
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
      if (user) await updateUser({ ...user, mfaEnabled: false });
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      showToast(message || 'Failed to disable MFA. Check your password and code.', 'error');
    } finally {
      setMfaLoading(false);
    }
  };

  const handleSaveServerUrl = async () => {
    if (!serverUrl.trim()) {
      showToast('Server URL cannot be empty.', 'error');
      return;
    }
    try {
      setApiBaseUrl(serverUrl.trim());
      await authStorage.setItem('vp_crm_api_url', getApiBaseUrl());
      showToast('Server connection URL saved!', 'success');
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      showToast(message || 'Failed to save Server URL.', 'error');
    }
  };

  return {
    name, setName,
    email,
    profileLoading,
    serverUrl, setServerUrl,
    currentPassword, setCurrentPassword,
    newPassword, setNewPassword,
    confirmPassword, setConfirmPassword,
    showCurrentPassword, setShowCurrentPassword,
    showNewPassword, setShowNewPassword,
    showConfirmPassword, setShowConfirmPassword,
    passwordLoading,
    mfaSetupModalVisible, setMfaSetupModalVisible,
    mfaDisableModalVisible, setMfaDisableModalVisible,
    mfaSecret,
    mfaQrCode,
    mfaCode, setMfaCode,
    mfaPassword, setMfaPassword,
    mfaLoading,
    passStrength,
    isMatching,
    handleSaveProfile,
    handleChangePassword,
    handleSetupMfa,
    handleVerifyMfa,
    handleDisableMfa,
    handleSaveServerUrl,
  };
}
