import React, { createContext, useState, useEffect, useContext } from 'react';
import { Platform } from 'react-native';
import { authStorage } from './storage';
import { api, setApiBaseUrl } from './api';
import { loadFirmDetailsFromStorage, updateActiveFirmDetails } from '../constants/firm';
import { logger } from './logger';

export type UserProfile = {
  id: string;
  name: string;
  email: string;
  role: string;
  canAccessCash?: boolean;
  mfaEnabled?: boolean;
  mustChangePassword?: boolean;
  workspaceProfile?: string;
  workspacesEnabled?: boolean;
  firmId?: string;
  firmRole?: string;
  mrId?: string;
};

type AuthContextType = {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ user: UserProfile; mfaEnrollmentRequired?: boolean } | { mfaRequired: true; mfaToken: string; user: Partial<UserProfile> }>;
  completeMfaLogin: (mfaToken: string, totpCode: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  updateUser: (updatedUser: UserProfile) => Promise<void>;
  switchFirm: (firmId: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Load token and user from storage on boot
  useEffect(() => {
    async function loadStoredAuth() {
      try {
        const storedApiUrl = await authStorage.getItem('vp_crm_api_url');
        if (storedApiUrl) {
          try {
            setApiBaseUrl(storedApiUrl);
          } catch (apiUrlError) {
            logger.warn('Ignoring invalid saved server URL:', apiUrlError);
            await authStorage.removeItem('vp_crm_api_url');
          }
        }

        // Restore last-known firm details immediately (fast, works offline)
        await loadFirmDetailsFromStorage();

        let storedToken = await authStorage.getItem('vp_crm_token');
        let storedUser = await authStorage.getItem('vp_crm_user');

        // A browser reload drops the in-memory access token. The refresh token
        // lives in an httpOnly cookie there, so the session is restored by
        // trading that cookie for a fresh access token.
        if (!storedToken && Platform.OS === 'web') {
          const refreshedToken = await api.refreshAccessToken();
          if (refreshedToken) {
            storedToken = refreshedToken;
            try {
              const me = await api.getMe();
              if (me) {
                const profile: UserProfile = { ...me, id: String(me._id) };
                storedUser = JSON.stringify(profile);
                await authStorage.setItem('vp_crm_user', storedUser);
              }
            } catch (meError) {
              logger.warn('Restored session without profile details:', meError);
            }
          }
        }

        if (storedToken && storedUser) {
          const parsedUser = JSON.parse(storedUser);
          setToken(storedToken);
          setUser(parsedUser);
          api.setToken(storedToken);
          
          api.getSystemSettings()
            .then((config) => {
              if (config) updateActiveFirmDetails(config);
            })
            .catch((err) => {
              logger.error('Failed to refresh firm details on boot:', err);
            });
        }
      } catch (err) {
        logger.error('Failed to load auth state:', err);
      } finally {
        setLoading(false);
      }
    }
    loadStoredAuth();
  }, []);

  const login = async (email: string, password: string) => {
    const response = await api.login(email, password);

    // MFA required — return mfaToken for the caller to handle step 2
    if (response?.mfaRequired) {
      if (!response.mfaToken) throw new Error('MFA challenge is missing its token');
      return { mfaRequired: true as const, mfaToken: response.mfaToken, user: response.user ?? {} };
    }

    if (!response || !response.token || !response.user) {
      throw new Error('Invalid authentication response');
    }

    await authStorage.setItem('vp_crm_token', response.token);
    if (response.refreshToken && Platform.OS !== 'web') await authStorage.setItem('vp_crm_refresh_token', response.refreshToken);
    await authStorage.setItem('vp_crm_user', JSON.stringify(response.user));

    setToken(response.token);
    setUser(response.user);
    api.setToken(response.token);
    
    api.getSystemSettings().then(config => {
      if (config) updateActiveFirmDetails(config);
    }).catch(error => logger.error(error));

    return response.mfaEnrollmentRequired
      ? { user: response.user, mfaEnrollmentRequired: true }
      : { user: response.user };
  };

  const completeMfaLogin = async (mfaToken: string, totpCode: string): Promise<UserProfile> => {
    const response = await api.verifyMfaLogin(mfaToken, totpCode);
    if (!response?.token || !response?.user) {
      throw new Error('MFA verification failed');
    }
    await authStorage.setItem('vp_crm_token', response.token);
    if (response.refreshToken && Platform.OS !== 'web') await authStorage.setItem('vp_crm_refresh_token', response.refreshToken);
    await authStorage.setItem('vp_crm_user', JSON.stringify(response.user));
    setToken(response.token);
    setUser(response.user);
    api.setToken(response.token);
    api.getSystemSettings().then(config => {
      if (config) updateActiveFirmDetails(config);
    }).catch(error => logger.error(error));
    return response.user;
  };

  const logout = async () => {
    try {
      try { const refreshToken = await authStorage.getItem('vp_crm_refresh_token'); await api.logout(refreshToken || undefined); } catch {}
      await authStorage.removeItem('vp_crm_token');
      await authStorage.removeItem('vp_crm_refresh_token');
      await authStorage.removeItem('vp_crm_user');
      setToken(null);
      setUser(null);
      api.setToken(null);
    } catch (err) {
      logger.error('Failed to logout:', err);
    }
  };

  const switchFirm = async (firmId: string) => {
    const response = await api.switchFirm(firmId);
    if (!response?.token) throw new Error('Unable to switch firm');
    await authStorage.setItem('vp_crm_token', response.token);
    const updated = user ? { ...user, role: response.role, firmId: response.firmId } : user;
    if (updated) { await authStorage.setItem('vp_crm_user', JSON.stringify(updated)); setUser(updated as UserProfile); }
    setToken(response.token); api.setToken(response.token);
    api.clearCache();
    try { const config = await api.getSystemSettings(); if (config) updateActiveFirmDetails(config); } catch {}
  };

  const updateUser = async (updatedUser: UserProfile) => {
    try {
      await authStorage.setItem('vp_crm_user', JSON.stringify(updatedUser));
      setUser(updatedUser);
      // Synchronize in API client as well
      api.setToken(token);
    } catch (err) {
      logger.error('Failed to update stored user:', err);
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, completeMfaLogin, logout, updateUser, switchFirm }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};