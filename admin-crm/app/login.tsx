import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { AppText as Text } from './../components/AppText';
import { FormField } from './../components/FormField';
import React, { useState, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../utils/auth';
import { useToast } from '../utils/ToastContext';
import { api } from '../utils/api';
import { Spacing, Radius, ControlHeight, Shadows, LightColors, Typography, Medium, Semibold } from '../constants/theme';
import { useTheme, useStyles } from '../utils/themeContext';
import { messageOf } from '../utils/errorMessage';

// Ayurvedic Heritage Themes for the Left Pane
interface HeritageTheme {
  title: string;
  subtitle: string;
  quote: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const HERITAGE_THEMES: HeritageTheme[] = [
  {
    title: 'भगवान धन्वन्तरि',
    subtitle: 'आयुर्वेद के देव (LORD DHANVANTARI)',
    quote: '“देवताओं के चिकित्सक, अमृत कलश के धारक।”',
    description: 'समस्त पीढ़ियों में स्वास्थ्य, जीवन शक्ति और संतुलन बहाल करने के लिए दिव्य ज्ञान का उपयोग।',
    icon: 'sparkles-outline'
  },
  {
    title: 'महर्षि सुश्रुत',
    subtitle: 'शल्य चिकित्सा के जनक (ACHARYA SUSHRUTA)',
    quote: '“उपकरणों में सटीकता, व्यवहार में करुणा।”',
    description: '२५०० वर्ष पूर्व प्राचीन शल्य चिकित्सा, शरीर विज्ञान और समग्र उपचार पद्धतियों का सूत्रपात किया।',
    icon: 'bandage-outline'
  },
  {
    title: 'महर्षि चरक',
    subtitle: 'चिकित्सा विज्ञान के प्रणेता (ACHARYA CHARAKA)',
    quote: '“ज्ञान रूपी दीपक के बिना कोई भी चिकित्सक रोगी को ठीक नहीं कर सकता।”',
    description: 'रसायन (कायाकल्प), आहार विज्ञान और वात, पित्त तथा कफ के संवैधानिक संतुलन को व्यवस्थित किया।',
    icon: 'book-outline'
  },
  {
    title: 'रसायन और जड़ी-बूटियाँ',
    subtitle: 'प्रकृति की कीमिया (RASAYANA & HERBS)',
    quote: '“शरीर, मन और आत्मा को संतुलित करने के लिए पृथ्वी के शुद्ध तत्वों का उपयोग।”',
    description: 'दीर्घायु और आरोग्यता के लिए प्राकृतिक जड़ों, पत्तियों और खनिजों का चमत्कारी मिश्रण।',
    icon: 'leaf-outline'
  }
];

function SubmitAction({ label, icon, onPress, disabled, loading }: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const inert = disabled || loading;
  return (
    <TouchableOpacity
      style={[styles.submitRow, inert && styles.submitInert]}
      onPress={onPress}
      disabled={inert}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inert, busy: !!loading }}
    >
      <Text style={styles.submitLabel}>{label}</Text>
      <View style={styles.submitCircle}>
        {loading
          ? <ActivityIndicator color={colors.onPrimary} size="small" />
          : <Ionicons name={icon} size={16} color={colors.onPrimary} />}
      </View>
    </TouchableOpacity>
  );
}

export default function LoginScreen() {
  const { login, completeMfaLogin } = useAuth();
  const { showToast } = useToast();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width } = useWindowDimensions();
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [greeting] = useState(() => {
    const hrs = new Date().getHours();
    if (hrs < 12) return 'Good Morning';
    if (hrs < 17) return 'Good Afternoon';
    return 'Good Evening';
  });
  const [theme] = useState<HeritageTheme>(() => HERITAGE_THEMES[Math.floor(Math.random() * HERITAGE_THEMES.length)]);
  const [recoveryStep, setRecoveryStep] = useState<'login' | 'request' | 'reset'>('login');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  // MFA state
  const [mfaStep, setMfaStep] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setError('Please enter your credentials');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const result = await login(email.trim(), password);
      if ('mfaRequired' in result && result.mfaRequired) {
        // MFA required — switch to TOTP entry step
        setMfaToken(result.mfaToken);
        setMfaStep(true);
      } else if ('mfaEnrollmentRequired' in result && result.mfaEnrollmentRequired) {
        // The role requires MFA but this account has not enrolled. The server let the
        // login through (MFA_ENFORCEMENT=warn) so the owner is told, once, rather than
        // discovering it when the policy is switched to block.
        showToast('Two-factor authentication is not on for this account — ask the owner to add it in Settings, Security.', 'info');
      }
      // If no mfaRequired, auth context already navigated
    } catch (err) {
      setError(messageOf(err, 'Login failed. Please verify credentials.'));
    } finally {
      setLoading(false);
    }
  };

  const handleMfaVerify = async () => {
    if (!totpCode.trim() || totpCode.trim().length !== 6) {
      setError('Please enter the 6-digit code from your authenticator app.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await completeMfaLogin(mfaToken, totpCode.trim());
      // Auth context sets user, navigation happens automatically
    } catch (err) {
      setError(messageOf(err, 'Invalid code. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestPasswordReset = async () => {
    if (!email.trim()) { setError('Enter your email address first.'); return; }
    setError(null); setRecoveryNotice(null); setLoading(true);
    try {
      const result = await api.requestPasswordReset(email.trim());
      setRecoveryNotice(result.message || 'If that email address is registered, a reset code has been issued.');
      setRecoveryStep('reset');
    } catch (err) {
      setError(messageOf(err, 'Unable to request a password reset. Please try again.'));
    } finally { setLoading(false); }
  };

  const handleResetPassword = async () => {
    if (resetCode.length !== 6) { setError('Enter the 6-digit code sent to your email.'); return; }
    if (newPassword.length < 12) { setError('Your new password must be at least 12 characters.'); return; }
    setError(null); setLoading(true);
    try {
      const result = await api.resetPassword(email.trim(), resetCode, newPassword);
      setRecoveryNotice(result.message || 'Password reset successfully. You may now sign in.');
      setRecoveryStep('login'); setResetCode(''); setNewPassword(''); setPassword('');
    } catch (err) {
      setError(messageOf(err, 'Unable to reset password. Request a new code and try again.'));
    } finally { setLoading(false); }
  };

  const isDesktop = width >= 768;
  const stepEyebrow = mfaStep ? 'TWO-STEP VERIFICATION'
    : recoveryStep === 'login' ? 'SECURE SIGN-IN'
    : 'PASSWORD RESET';
  const stepHeading = mfaStep ? 'Two-factor authentication'
    : recoveryStep === 'request' ? 'Reset your password'
    : recoveryStep === 'reset' ? 'Enter reset code'
    : greeting;
  const stepLead = mfaStep ? 'Open Google Authenticator and enter the 6-digit code for your account.'
    : recoveryStep === 'request' ? 'We will email a one-time code if this account exists.'
    : recoveryStep === 'reset' ? 'Enter the 6-digit code sent to your email and choose a new password.'
    : 'Sign in to pick up where you left off.';

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      {Platform.OS === 'web' && (
        <style dangerouslySetInnerHTML={{__html: `
          input:-webkit-autofill,
          input:-webkit-autofill:hover,
          input:-webkit-autofill:focus,
          input:-webkit-autofill:active {
            -webkit-box-shadow: 0 0 0 1000px #ffffff inset !important;
            -webkit-text-fill-color: ${colors.text.primary} !important;
            transition: background-color 5000s ease-in-out 0s;
          }
        `}} />
      )}
      <View style={[styles.mainWrapper, isDesktop && styles.desktopWrapper]}>
        
        {/* Left Side: Brand Heritage Art Panel (Visible on Desktop) */}
        {isDesktop && (
          <View style={[styles.artPanel, { backgroundColor: colors.brandSurface }]}>
            <View style={styles.artOverlay}>
              <View style={styles.decoCircle1} />
              <View style={styles.decoCircle2} />
              <View style={styles.artContent}>
                {/* Logo Image with Golden/White circular container */}
                <View style={styles.logoBadge}>
                  <Image 
                    source={require('../assets/logo.png')} 
                    style={styles.width100Height75}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.logoRow}>
                  <Ionicons name={theme.icon} size={24} color={colors.warning} />
                  <Text style={styles.artTitle}>{theme.title}</Text>
                </View>
                <Text style={styles.artSubtitle}>{theme.subtitle}</Text>
                <View style={styles.artDivider} />
                <Text style={styles.warningTagline}>
                  {theme.quote}
                </Text>
                <Text style={styles.artDescription}>
                  {theme.description}
                </Text>
              </View>
              <Text style={styles.artFooter}>© 2026 Shekhar Bandhu. All rights reserved.</Text>
            </View>
          </View>
        )}

        {/* Right Side: Login Form Panel */}
        <View style={styles.formPanel}>
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">

            {/* Header for Mobile (Hidden on Desktop) */}
            {!isDesktop && (
              <View style={styles.mobileHeader}>
                <Image
                  source={require('../assets/logo.png')}
                  style={styles.heroLogo}
                  resizeMode="contain"
                />
                <Text style={styles.mobileTitle}>SHEKHAR BANDHU</Text>
                <Text style={styles.mobileSubtitle}>AUSHADHALAYA • CRM PORTAL</Text>
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.eyebrow}>{stepEyebrow}</Text>
              <Text style={styles.heading}>{stepHeading}</Text>
              <Text style={styles.lead}>{stepLead}</Text>

              {error && (
                <View style={styles.errorAlert}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.danger} style={styles.mrSm} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              )}
              {recoveryNotice && recoveryStep === 'login' ? (
                <Text style={styles.recoveryNoticeText}>{recoveryNotice}</Text>
              ) : null}

              {!mfaStep && recoveryStep === 'login' ? (
                <>
                  <FormField label="Email address" style={styles.formGroup}>
                    <View style={[styles.inputContainer, error ? styles.inputError : null, focusedField === 'email' && styles.inputFocused]}>
                      <Ionicons name="mail-outline" size={16} color={colors.text.muted} style={styles.inputIcon} />
                      <TextInput accessibilityLabel="Email Address"
                        style={styles.input}
                        placeholder="you@shekharbandhu.in"
                        placeholderTextColor={colors.text.muted}
                        value={email}
                        onChangeText={setEmail}
                        onFocus={() => setFocusedField('email')}
                        onBlur={() => setFocusedField(null)}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="next"
                        onSubmitEditing={() => passwordRef.current?.focus()}
                      />
                    </View>
                  </FormField>

                  <FormField label="Password" style={styles.formGroup}>
                    <View style={[styles.inputContainer, error ? styles.inputError : null, focusedField === 'password' && styles.inputFocused]}>
                      <Ionicons name="lock-closed-outline" size={16} color={colors.text.muted} style={styles.inputIcon} />
                      <TextInput accessibilityLabel="Password"
                        ref={passwordRef}
                        style={styles.input}
                        placeholder="••••••••"
                        placeholderTextColor={colors.text.muted}
                        value={password}
                        onChangeText={setPassword}
                        onFocus={() => setFocusedField('password')}
                        onBlur={() => setFocusedField(null)}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="go"
                        onSubmitEditing={() => handleLogin()}
                      />
                      <TouchableOpacity onPress={() => setShowPassword(!showPassword)} accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} style={styles.passwordToggle}>
                        <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={16} color={colors.text.muted} />
                      </TouchableOpacity>
                    </View>
                  </FormField>

                  <TouchableOpacity onPress={() => { setRecoveryStep('request'); setRecoveryNotice(null); setError(null); }} style={styles.forgotRow} accessibilityRole="button" accessibilityLabel="Forgot password?">
                    <Text style={styles.forgotLink}>Forgot password?</Text>
                  </TouchableOpacity>

                  <SubmitAction label="Sign in" icon="arrow-forward" onPress={handleLogin} loading={loading} />
                  <View style={styles.securityNote}>
                    <Ionicons name="shield-checkmark-outline" size={14} color={colors.text.muted} />
                    <Text style={styles.securityNoteText}>A two-factor code is requested on every new device.</Text>
                  </View>
                </>
              ) : mfaStep ? (
                <>
                  <FormField label="Authenticator code" style={styles.formGroup}>
                    <View style={[styles.inputContainer, error ? styles.inputError : null]}>
                      <Ionicons name="keypad-outline" size={16} color={colors.text.muted} style={styles.inputIcon} />
                      <TextInput accessibilityLabel="Authenticator Code"
                        style={[styles.input, styles.codeInput]}
                        placeholder="000000"
                        placeholderTextColor={colors.text.muted}
                        value={totpCode}
                        onChangeText={v => setTotpCode(v.replace(/[^0-9]/g, '').slice(0, 6))}
                        keyboardType="number-pad"
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxLength={6}
                        returnKeyType="go"
                        onSubmitEditing={handleMfaVerify}
                        autoFocus
                      />
                    </View>
                  </FormField>

                  <SubmitAction label="Verify and sign in" icon="shield-checkmark" onPress={handleMfaVerify} disabled={totpCode.length !== 6} loading={loading} />
                  <TouchableOpacity onPress={() => { setMfaStep(false); setTotpCode(''); setError(null); }} style={styles.backRow} accessibilityRole="button" accessibilityLabel="Back to sign in">
                    <Text style={styles.backLink}>← Back to sign in</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <FormField label="Email address" style={styles.formGroup}>
                    <View style={styles.inputContainer}>
                      <Ionicons name="mail-outline" size={16} color={colors.text.muted} style={styles.inputIcon} />
                      <TextInput accessibilityLabel="Email Address" style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="you@shekharbandhu.in" placeholderTextColor={colors.text.muted} />
                    </View>
                  </FormField>
                  {recoveryNotice ? <Text style={styles.recoveryNoticeText}>{recoveryNotice}</Text> : null}
                  {recoveryStep === 'request' ? (
                    <SubmitAction label="Send reset code" icon="mail-outline" onPress={handleRequestPasswordReset} loading={loading} />
                  ) : (
                    <>
                      <FormField label="6-digit reset code" style={styles.formGroup}>
                        <View style={styles.inputContainer}>
                          <TextInput accessibilityLabel="6-digit reset code" style={[styles.input, styles.codeInput]} value={resetCode} onChangeText={v => setResetCode(v.replace(/[^0-9]/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" placeholderTextColor={colors.text.muted} />
                        </View>
                      </FormField>
                      <FormField label="New password" style={styles.formGroup}>
                        <View style={styles.inputContainer}>
                          <TextInput accessibilityLabel="New password" style={styles.input} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="At least 12 characters" placeholderTextColor={colors.text.muted} />
                        </View>
                      </FormField>
                      <SubmitAction label="Reset password" icon="arrow-forward" onPress={handleResetPassword} disabled={resetCode.length !== 6 || newPassword.length < 12} loading={loading} />
                    </>
                  )}
                  <TouchableOpacity onPress={() => { setRecoveryStep('login'); setRecoveryNotice(null); setError(null); }} style={styles.backRow} accessibilityRole="button" accessibilityLabel="Back to sign in">
                    <Text style={styles.backLink}>← Back to sign in</Text>
                  </TouchableOpacity>
                </>
              )}

              {!mfaStep ? (
                <Text style={styles.loginFootnote}>
                  Need access to a workspace? Contact your workspace administrator.
                </Text>
              ) : null}
            </View>

          </ScrollView>
        </View>

      </View>
    </KeyboardAvoidingView>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.primary,
  },
  mainWrapper: {
    flex: 1,
    flexDirection: 'row',
  },
  desktopWrapper: {
    height: '100%',
  },
  artPanel: {
    flex: 1.1,
    position: 'relative',
    overflow: 'hidden',
  },
  artOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
    padding: Spacing.huge,
    justifyContent: 'space-between',
  },
  decoCircle1: {
    position: 'absolute',
    top: '-15%',
    right: '-10%',
    width: 320,
    height: 320,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  decoCircle2: {
    position: 'absolute',
    bottom: '-10%',
    left: '-5%',
    width: 260,
    height: 260,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  artContent: {
    marginTop: Spacing.huge,
    maxWidth: 440,
  },
  artTitle: { ...Typography.display, fontFamily: 'NotoSansDevanagari_700', ...Semibold, color: colors.onBrand },
  artSubtitle: { ...Typography.body, fontFamily: 'NotoSansDevanagari_700', ...Semibold, color: colors.onBrand, opacity: 0.8, marginTop: Spacing.xs },
  artDivider: {
    width: 50,
    height: 3,
    backgroundColor: colors.onBrand,
    marginVertical: Spacing.xl,
    borderRadius: Radius.sm,
  },
 artDescription: { ...Typography.body, fontFamily: 'NotoSansDevanagari_400', color: colors.onBrand, opacity: 0.9 },
  artFooter: { ...Typography.caption, color: colors.onBrand, opacity: 0.7, ...Medium },
  logoBadge: {
    width: 140,
    height: 140,
    borderRadius: Radius.pill,
    backgroundColor: colors.bg.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xxl,
    ...Shadows.card,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  width100Height75: { width: 100, height: 75 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm },
  warningTagline: { ...Typography.h3, fontFamily: 'NotoSansDevanagari_400', ...Semibold, color: colors.onBrand, opacity: 0.92, fontStyle: 'italic', marginBottom: Spacing.md },
  mrSm: { marginRight: Spacing.sm },

  // The form side is one column on the canvas: no card box, no border, no shadow.
  // Hierarchy comes from the step label, the heading and one filled control.
  formPanel: {
    flex: 1,
    backgroundColor: colors.bg.secondary,
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.xxl,
  },
  mobileHeader: {
    alignItems: 'center',
    marginBottom: Spacing.xxl,
  },
  heroLogo: {
    width: 110,
    height: 70,
    marginBottom: Spacing.sm,
  },
  mobileTitle: { ...Typography.h1, ...Semibold, color: colors.text.primary },
  mobileSubtitle: { ...Typography.caption, color: colors.text.secondary, marginTop: Spacing.xs },
  card: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  eyebrow: { ...Typography.caption, ...Semibold, color: colors.primary, letterSpacing: 1.4, marginBottom: Spacing.md },
  heading: { ...Typography.metric, color: colors.text.primary, marginBottom: Spacing.sm },
  lead: { ...Typography.body, color: colors.text.secondary, marginBottom: Spacing.xxl },
  formGroup: {
    marginBottom: Spacing.xl,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: colors.border,
    height: ControlHeight.input,
  },
  inputFocused: { borderColor: colors.primary },
  inputError: { borderColor: colors.danger },
  inputIcon: {
    marginRight: Spacing.sm,
  },
  // borderWidth:0 + transparent bg opts this out of AppTextInput's own border/fill,
  // which would otherwise draw a second border inside the underlined row.
  input: { ...Typography.body, flex: 1, color: colors.text.primary, height: '100%', borderWidth: 0, backgroundColor: 'transparent' },
  codeInput: { ...Typography.h2, ...Semibold, letterSpacing: 2 },
  passwordToggle: {
    minWidth: ControlHeight.input,
    minHeight: ControlHeight.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  submitInert: { opacity: 0.5 },
  submitLabel: { ...Typography.h2, color: colors.primary },
  submitCircle: {
    width: ControlHeight.buttonSm,
    height: ControlHeight.buttonSm,
    borderRadius: Radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xl,
  },
  securityNoteText: { ...Typography.caption, color: colors.text.muted, flex: 1 },
  backRow: { marginTop: Spacing.lg },
  backLink: { ...Typography.body, color: colors.text.secondary },
  forgotRow: { alignItems: 'flex-end', marginTop: Spacing.sm },
  forgotLink: { ...Typography.body, ...Semibold, color: colors.primary },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.dangerLight,
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  errorText: { ...Typography.body, color: colors.danger, ...Semibold, flex: 1 },
  recoveryNoticeText: { ...Typography.body, color: colors.success, marginBottom: Spacing.md },
  loginFootnote: { ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xl },
});
