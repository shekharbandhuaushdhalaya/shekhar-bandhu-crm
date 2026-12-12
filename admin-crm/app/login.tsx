import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { AppText as Text } from './../components/AppText';
import { FormField } from './../components/FormField';
import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../utils/auth';
import { api } from '../utils/api';
import { Spacing, Radius, Shadows, LightColors, Typography } from '../constants/theme';
import { useTheme, useStyles } from '../utils/themeContext';

// Ayurvedic Heritage Themes for the Left Pane
interface HeritageTheme {
  title: string;
  subtitle: string;
  quote: string;
  description: string;
  icon: string;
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

export default function LoginScreen() {
  const { login, completeMfaLogin } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { width } = useWindowDimensions();
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [greeting, setGreeting] = useState('Welcome Back');
  const [theme, setTheme] = useState<HeritageTheme>(HERITAGE_THEMES[0]);
  const [recoveryStep, setRecoveryStep] = useState<'login' | 'request' | 'reset'>('login');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  // MFA state
  const [mfaStep, setMfaStep] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // Dynamic greeting and random theme picker
  useEffect(() => {
    const hrs = new Date().getHours();
    if (hrs < 12) setGreeting('Good Morning');
    else if (hrs < 17) setGreeting('Good Afternoon');
    else setGreeting('Good Evening');

    // Pick a random Ayurvedic heritage theme
    const randomIndex = Math.floor(Math.random() * HERITAGE_THEMES.length);
    setTheme(HERITAGE_THEMES[randomIndex]);
  }, []);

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
      }
      // If no mfaRequired, auth context already navigated
    } catch (err: any) {
      setError(err.message || 'Login failed. Please verify credentials.');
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
    } catch (err: any) {
      setError(err.message || 'Invalid code. Please try again.');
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
    } catch (err: any) {
      setError(err.message || 'Unable to request a password reset. Please try again.');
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
    } catch (err: any) {
      setError(err.message || 'Unable to reset password. Request a new code and try again.');
    } finally { setLoading(false); }
  };

  const isDesktop = width >= 768;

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
          <View style={[styles.artPanel, { backgroundColor: colors.primary }]}>
            <View style={styles.artOverlay}>
              <View style={styles.decoCircle1} />
              <View style={styles.decoCircle2} />
              <View style={styles.artContent}>
                {/* Logo Image with Golden/White circular container */}
                <View style={styles.cardWidth140Height140BorderRadius70BackgroundColorCardCenterCenterMarginBottomLgBorderWidth3BorderColorRgba255}>
                  <Image 
                    source={require('../assets/logo.png')} 
                    style={styles.width100Height75}
                    resizeMode="contain"
                  />
                </View>
                <View style={styles.rowCenterGapSnugMarginBottomSm}>
                  <Ionicons name={theme.icon as any} size={24} color={colors.warning} />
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
              <Text style={styles.greetingText}>{greeting}</Text>
              <Text style={styles.welcomeSub}>Please sign in to access your workspace</Text>

              {error && (
                <View style={styles.errorAlert}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.danger} style={styles.mrSm} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              )}
              {recoveryNotice && recoveryStep === 'login' ? (
                <Text style={styles.bodySmColorSuccessMarginBottomCompactTextAlignCenter}>{recoveryNotice}</Text>
              ) : null}

              {!mfaStep && recoveryStep === 'login' ? (
                <>
                  {/* Email Field */}
                  <FormField label="Email Address" style={styles.formGroup}>
                    <View style={[styles.inputContainer, error ? styles.inputError : null]}>
                      <Ionicons name="mail-outline" size={18} color={colors.primary} style={styles.inputIcon} />
                      <TextInput accessibilityLabel="Email Address"
                        style={styles.input}
                        placeholder="Enter your email address"
                        placeholderTextColor={colors.text.muted}
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="next"
                        onSubmitEditing={() => passwordRef.current?.focus()}
                      />
                    </View>
                  </FormField>

                  {/* Password Field */}
                  <FormField label="Password" style={styles.formGroup}>
                    <View style={[styles.inputContainer, error ? styles.inputError : null]}>
                      <Ionicons name="lock-closed-outline" size={18} color={colors.primary} style={styles.inputIcon} />
                      <TextInput accessibilityLabel="Password"
                        ref={passwordRef}
                        style={styles.input}
                        placeholder="••••••••"
                        placeholderTextColor={colors.text.muted}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="go"
                        onSubmitEditing={() => handleLogin()}
                      />
                      <TouchableOpacity onPress={() => setShowPassword(!showPassword)} accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} style={styles.passwordToggle}>
                        <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color={colors.text.muted} />
                      </TouchableOpacity>
                    </View>
                  </FormField>

                  {/* Submit Action */}
                  <TouchableOpacity style={styles.loginBtn} onPress={() => handleLogin()} disabled={loading} activeOpacity={0.9}>
                    {loading ? (
                      <ActivityIndicator color={colors.onPrimary} size="small" />
                    ) : (
                      <>
                        <Text style={styles.loginBtnText}>Sign In</Text>
                        <Ionicons name="arrow-forward" size={16} color={colors.onPrimary} style={styles.marginLeftTight} />
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { setRecoveryStep('request'); setRecoveryNotice(null); setError(null); }} style={styles.textLink}>
                    <Text style={styles.bodySmPrimaryAccent}>Forgot password?</Text>
                  </TouchableOpacity>
                </>
              ) : mfaStep ? (
                <>
                  {/* MFA Step 2 — TOTP entry */}
                  <View style={styles.centerMarginBottomComfortable}>
                    <View style={styles.brandBadge}>
                      <Ionicons name="shield-checkmark-outline" size={30} color={colors.primary} />
                    </View>
                    <Text style={styles.h3FontWeight600ColorPrimaryMarginBottomXs}>Two-Factor Authentication</Text>
                    <Text style={styles.bodySmColorSecondaryTextAlignCenter}>
                      Open Google Authenticator and enter the 6-digit code for your account.
                    </Text>
                  </View>

                  <FormField label="Authenticator Code" style={styles.formGroup}>
                    <View style={[styles.inputContainer, error ? styles.inputError : null]}>
                      <Ionicons name="keypad-outline" size={18} color={colors.primary} style={styles.inputIcon} />
                      <TextInput accessibilityLabel="Authenticator Code"
                        style={[styles.input, { ...Typography.h2, fontWeight: '600' }]}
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

                  <TouchableOpacity style={styles.loginBtn} onPress={handleMfaVerify} disabled={loading || totpCode.length !== 6} activeOpacity={0.9}>
                    {loading ? (
                      <ActivityIndicator color={colors.onPrimary} size="small" />
                    ) : (
                      <>
                        <Text style={styles.loginBtnText}>Verify & Sign In</Text>
                        <Ionicons name="shield-checkmark" size={16} color={colors.onPrimary} style={styles.marginLeftTight} />
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => { setMfaStep(false); setTotpCode(''); setError(null); }} style={styles.textLink}>
                    <Text style={styles.bodySmColorSecondaryFontWeight600}>← Back to Login</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <View>
                  <Text style={styles.greetingText}>{recoveryStep === 'request' ? 'Reset your password' : 'Enter reset code'}</Text>
                  <Text style={styles.welcomeSub}>{recoveryStep === 'request' ? 'We will email a one-time code if this account exists.' : 'Enter the 6-digit code sent to your email and choose a new password.'}</Text>
                  <FormField label="Email Address" style={styles.formGroup}>
                    <TextInput accessibilityLabel="Email Address" style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="Enter your email address" />
                  </FormField>
                  {recoveryNotice ? <Text style={styles.bodySmColorSuccessMarginBottomCompactTextAlignCenter}>{recoveryNotice}</Text> : null}
                  {recoveryStep === 'request' ? (
                    <TouchableOpacity style={styles.loginBtn} onPress={handleRequestPasswordReset} disabled={loading}>
                      {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.loginBtnText}>Send reset code</Text>}
                    </TouchableOpacity>
                  ) : (
                    <>
                      <FormField label="6-digit reset code" style={styles.formGroup}>
                        <TextInput accessibilityLabel="6-digit reset code" style={styles.input} value={resetCode} onChangeText={v => setResetCode(v.replace(/[^0-9]/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" />
                      </FormField>
                      <FormField label="New password" style={styles.formGroup}>
                        <TextInput accessibilityLabel="New password" style={styles.input} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="At least 12 characters" />
                      </FormField>
                      <TouchableOpacity style={styles.loginBtn} onPress={handleResetPassword} disabled={loading || resetCode.length !== 6 || newPassword.length < 12}>
                        {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.loginBtnText}>Reset password</Text>}
                      </TouchableOpacity>
                    </>
                  )}
                  <TouchableOpacity onPress={() => { setRecoveryStep('login'); setRecoveryNotice(null); setError(null); }} style={styles.marginTopMdCenter}>
                    <Text style={styles.bodySmColorSecondaryFontWeight600}>← Back to Login</Text>
                  </TouchableOpacity>
                </View>
              )}

              {!mfaStep ? (
                <Text style={styles.captionColorMutedTextAlignCenterMarginTopMd}>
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
    padding: Spacing.xxl,
    justifyContent: 'space-between',
  },
  decoCircle1: {
    position: 'absolute',
    top: '-15%',
    right: '-10%',
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  decoCircle2: {
    position: 'absolute',
    bottom: '-10%',
    left: '-5%',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  artContent: {
    marginTop: Spacing.xxl,
    maxWidth: 440,
  },
  artTitle: { ...Typography.display, fontFamily: 'NotoSansDevanagari_700', fontWeight: '600', color: colors.onPrimary },
  artSubtitle: { ...Typography.bodySm, fontFamily: 'NotoSansDevanagari_700', fontWeight: '600', color: colors.onPrimary, opacity: 0.8, marginTop: Spacing.xs },
  artDivider: {
    width: 50,
    height: 3,
    backgroundColor: colors.bg.card,
    marginVertical: Spacing.comfortable,
    borderRadius: Radius.xs,
  },
  artDescription: { ...Typography.body, fontFamily: 'NotoSansDevanagari_400', color: colors.onPrimary, opacity: 0.9, fontWeight: '500' },
  artFooter: { ...Typography.caption, color: colors.onPrimary, opacity: 0.7, fontWeight: '500' },
  formPanel: {
    flex: 1,
    backgroundColor: colors.bg.primary,
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  mobileHeader: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  heroLogo: {
    width: 110,
    height: 70,
    marginBottom: Spacing.tight,
  },
  mobileTitle: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  mobileSubtitle: { ...Typography.eyebrow, color: colors.text.secondary, marginTop: Spacing.xxs },
  card: {
    backgroundColor: colors.bg.card,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.wide,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    ...Shadows.hover,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  greetingText: { ...Typography.h1, fontWeight: '600', color: colors.text.primary, textAlign: 'center', marginBottom: Spacing.xs },
  welcomeSub: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center', marginBottom: Spacing.loose },
  formGroup: {
    marginBottom: Spacing.lg,
  },
  label: { ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.sm },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: Spacing.md,
    height: 46,
  },
  inputError: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerLight,
  },
  inputIcon: {
    marginRight: Spacing.snug,
  },
  // borderWidth:0 + transparent bg opts this out of AppTextInput's own border/fill,
  // which would otherwise draw a second border inside the bordered `inputContainer`.
  input: { ...Typography.bodySm, flex: 1, color: colors.text.primary, height: '100%', borderWidth: 0, backgroundColor: 'transparent' },
  passwordToggle: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textLink: {
    minHeight: 44,
    justifyContent: 'center',
    marginTop: Spacing.airy,
    alignItems: 'center',
  },
  loginBtn: {
    flexDirection: 'row',
    backgroundColor: colors.primary,
    borderRadius: Radius.md,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.sm,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    ...Shadows.card
  },
  loginBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.dangerLight,
    borderColor: colors.danger,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  errorText: { ...Typography.bodySm, color: colors.danger, fontWeight: '600', flex: 1 },
  footerText: { ...Typography.caption, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.loose, fontWeight: '500' },
  cardWidth140Height140BorderRadius70BackgroundColorCardCenterCenterMarginBottomLgBorderWidth3BorderColorRgba255: {
                  width: 140,
                  height: 140,
                  borderRadius: 70,
                  backgroundColor: colors.bg.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: Spacing.lg,
                  ...Shadows.card, 
                  borderWidth: 3,
                  borderColor: 'rgba(255, 255, 255, 0.4)'
                },
  width100Height75: { width: 100, height: 75 },
  rowCenterGapSnugMarginBottomSm: { flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, marginBottom: Spacing.sm },
  warningTagline: { ...Typography.h3, fontFamily: 'NotoSansDevanagari_400', fontWeight: '600', color: colors.warning, fontStyle: 'italic', marginBottom: Spacing.compact },
  mrSm: { marginRight: Spacing.sm },
  bodySmColorSuccessMarginBottomCompactTextAlignCenter: { ...Typography.bodySm, color: colors.success, marginBottom: Spacing.compact, textAlign: 'center' },
  marginLeftTight: { marginLeft: Spacing.tight },
  bodySmPrimaryAccent: { ...Typography.bodySm, color: colors.primary, fontWeight: '600' },
  centerMarginBottomComfortable: { alignItems: 'center', marginBottom: Spacing.comfortable },
  brandBadge: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primary + '18', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.compact },
  h3FontWeight600ColorPrimaryMarginBottomXs: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.xs },
  bodySmColorSecondaryTextAlignCenter: { ...Typography.bodySm, color: colors.text.secondary, textAlign: 'center' },
  bodySmColorSecondaryFontWeight600: { ...Typography.bodySm, color: colors.text.secondary, fontWeight: '600' },
  marginTopMdCenter: { marginTop: Spacing.md, alignItems: 'center' },
  captionColorMutedTextAlignCenterMarginTopMd: { ...Typography.caption, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.md }
});
