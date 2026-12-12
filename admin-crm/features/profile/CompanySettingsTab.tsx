import { ReactNode } from 'react';
import { View, ActivityIndicator, Platform, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { FormField } from '../../components/FormField';
import { Spacing, Radius, withAlpha } from '../../constants/theme';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { createStyles } from './profileStyles';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { api } from '../../utils/api';

type FieldGrow = 'base' | 'wider' | 'wide' | 'indented';

const GROW_STYLE: Record<FieldGrow, 'field' | 'fieldWider' | 'fieldWide' | 'fieldIndented'> = {
  base: 'field',
  wider: 'fieldWider',
  wide: 'fieldWide',
  indented: 'fieldIndented',
};

function Field({ label, grow = 'base', required, hint, children }: { label: string; grow?: FieldGrow; required?: boolean; hint?: ReactNode; children: ReactNode }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles[GROW_STYLE[grow]]}>
      <FormField label={label} required={required}>{children}</FormField>
      {hint}
    </View>
  );
}

const qrImageCss = (borderColor: string, backgroundColor: string) => ({
  height: 105,
  width: 105,
  borderRadius: Radius.sm,
  borderWidth: 1,
  borderStyle: 'solid' as const,
  borderColor,
  backgroundColor,
  padding: Spacing.xs,
  objectFit: 'contain' as const,
});

interface Props {
  bankAccountNo: string;
  bankBranch: string;
  bankIfsc: string;
  bankName: string;
  bankUpi: string;
  canEdit: any;
  challanPrefix: string;
  companyLoading: boolean;
  companySubTab: 'general' | 'integrations' | 'billing';
  defaultGstRate: string;
  defaultTerms: string;
  firmAddress: string;
  firmEmail: string;
  firmGstin: string;
  firmName: string;
  firmPhone: string;
  geminiApiKey: string;
  gmpCertificateNo: string;
  gmpValidTill: string;
  handleIfscChange: (val: string) => Promise<any>;
  handleRevertCompanyConfig: () => Promise<any>;
  handleSaveCompanyConfig: () => Promise<any>;
  handleSaveServerUrl: () => Promise<any>;
  invoicePrefix: string;
  isDesktop: any;
  licenseValidTill: string;
  loadingIfsc: boolean;
  manufacturingLicenseNo: string;
  paymentGatewayEnabled: boolean;
  qrImageBase64: string;
  qrImageUrl: string;
  qrUploading: boolean;
  quotationPrefix: string;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  serverUrl: any;
  setBankAccountNo: (value: string) => void;
  setBankBranch: (value: string) => void;
  setBankName: (value: string) => void;
  setBankUpi: (value: string) => void;
  setChallanPrefix: (value: string) => void;
  setCompanySubTab: (value: 'general' | 'integrations' | 'billing') => void;
  setDefaultGstRate: (value: string) => void;
  setDefaultTerms: (value: string) => void;
  setFirmAddress: (value: string) => void;
  setFirmEmail: (value: string) => void;
  setFirmGstin: (value: string) => void;
  setFirmName: (value: string) => void;
  setFirmPhone: (value: string) => void;
  setGeminiApiKey: (value: string) => void;
  setGmpCertificateNo: (value: string) => void;
  setGmpValidTill: (value: string) => void;
  setInvoicePrefix: (value: string) => void;
  setLicenseValidTill: (value: string) => void;
  setManufacturingLicenseNo: (value: string) => void;
  setPaymentGatewayEnabled: (value: boolean) => void;
  setQrImageBase64: (value: string) => void;
  setQrImageUrl: (value: string) => void;
  setQrUploading: (value: boolean) => void;
  setQuotationPrefix: (value: string) => void;
  setRazorpayKeyId: (value: string) => void;
  setRazorpayKeySecret: (value: string) => void;
  setRazorpayWebhookSecret: (value: string) => void;
  setServerUrl: (value: any) => void;
  showToast: any;
  socialAccounts: {
    id: string;
    name: string;
    page: string;
    followers: string;
    icon: any;
    connected: boolean;
    color: string;
    dbId?: string;
  }[];
  toggleAccountConnection: (id: string) => Promise<any>;
}

export default function CompanySettingsTab({
bankAccountNo, bankBranch, bankIfsc, bankName, bankUpi, canEdit, challanPrefix, companyLoading, companySubTab, defaultGstRate, defaultTerms, firmAddress, firmEmail, firmGstin, firmName, firmPhone, geminiApiKey, gmpCertificateNo, gmpValidTill, handleIfscChange, handleRevertCompanyConfig, handleSaveCompanyConfig, handleSaveServerUrl, invoicePrefix, isDesktop, licenseValidTill, loadingIfsc, manufacturingLicenseNo, paymentGatewayEnabled, qrImageBase64, qrImageUrl, qrUploading, quotationPrefix, razorpayKeyId, razorpayKeySecret, razorpayWebhookSecret, serverUrl, setBankAccountNo, setBankBranch, setBankName, setBankUpi, setChallanPrefix, setCompanySubTab, setDefaultGstRate, setDefaultTerms, setFirmAddress, setFirmEmail, setFirmGstin, setFirmName, setFirmPhone, setGeminiApiKey, setGmpCertificateNo, setGmpValidTill, setInvoicePrefix, setLicenseValidTill, setManufacturingLicenseNo, setPaymentGatewayEnabled, setQrImageBase64, setQrImageUrl, setQrUploading, setQuotationPrefix, setRazorpayKeyId, setRazorpayKeySecret, setRazorpayWebhookSecret, setServerUrl, showToast, socialAccounts, toggleAccountConnection
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();

  return (

    <View style={styles.formContainer}>
      {!canEdit && (
        <View style={styles.readOnlyBanner}>
          <Text style={styles.readOnlyBannerText}>
            Viewing company configuration. Only administrators can edit these settings.
          </Text>
        </View>
      )}

      {/* Company Sub-Tab Selector */}
      <View style={styles.subTabRow}>
        {[
          { id: 'general', label: 'General Info', icon: 'business-outline' },
          { id: 'integrations', label: 'Integrations & AI', icon: 'logo-instagram' },
          { id: 'billing', label: 'Billing & Server', icon: 'options-outline' },
        ].map(tab => (
          <TouchableOpacity
            key={tab.id}
            style={[styles.subTab, companySubTab === tab.id && styles.subTabActive]}
            onPress={() => setCompanySubTab(tab.id as any)}
          >
            <Ionicons name={tab.icon as any} size={14} color={companySubTab === tab.id ? colors.primary : colors.text.secondary} />
            <Text style={[styles.subTabText, companySubTab === tab.id && styles.subTabTextActive]} numberOfLines={1}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {companySubTab === 'general' && (
        <>
          {/* Firm details card */}
          <View style={[styles.card, !canEdit && styles.cardReadOnly]}>
            <View style={styles.cardHeader}>
              <Ionicons name="business-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Firm Details</Text>
            </View>
            <View style={[styles.cardContent, canEdit ? styles.editable : styles.locked]}>
              {/* Row 1: Firm Name, GSTIN, Phone */}
              <View style={isDesktop ? styles.rowDesktop : styles.rowStacked}>
                <Field label="Firm / Company Name">
                  <TextInput
                    value={firmName}
                    onChangeText={setFirmName}
                    placeholder="Enter firm name"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>
                <Field label="GSTIN / Tax ID">
                  <TextInput
                    value={firmGstin}
                    onChangeText={setFirmGstin}
                    placeholder="GSTIN number"
                    placeholderTextColor={colors.text.muted}
                    autoCapitalize="characters"
                  />
                </Field>
                <Field label="Phone Number">
                  <TextInput
                    value={firmPhone}
                    onChangeText={setFirmPhone}
                    placeholder="Phone number"
                    placeholderTextColor={colors.text.muted}
                    keyboardType="phone-pad"
                  />
                </Field>
              </View>

              {/* Row 2: Address, Email */}
              <View style={[isDesktop ? styles.rowDesktop : styles.rowStacked, styles.rowSpaced]}>
                <Field label="Address">
                  <TextInput
                    style={styles.inputMultiline}
                    value={firmAddress}
                    onChangeText={setFirmAddress}
                    placeholder="Enter billing address"
                    placeholderTextColor={colors.text.muted}
                    multiline
                  />
                </Field>
                <Field label="Firm Email Address">
                  <TextInput
                    value={firmEmail}
                    onChangeText={setFirmEmail}
                    placeholder="Enter contact email"
                    placeholderTextColor={colors.text.muted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </Field>
              </View>

              <View style={[styles.divider, { marginVertical: Spacing.md }]} />

              {/* AYUSH Manufacturing License & GMP Section */}
              <View style={styles.subHeader}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.success} />
                <Text style={styles.subHeaderTitle}>AYUSH Manufacturing License & GMP</Text>
              </View>

              <Text style={styles.sectionNote}>
                Enter your AYUSH / State Drug Authority manufacturing license number and GMP certificate details. License format: e.g. "AYU/MFG/UP/12345" or as issued by your State Licensing Authority under Drugs & Cosmetics Act.
              </Text>

              {/* Row 3: All 4 License & GMP Fields in One Row */}
              <View style={isDesktop ? styles.rowDesktop : styles.rowStacked}>
                <Field
                  label="Manufacturing License No."
                  required
                  grow="wide"
                  hint={manufacturingLicenseNo.trim() && !/^[A-Z0-9\/\-\.\s]+$/i.test(manufacturingLicenseNo.trim()) ? (
                    <Text style={styles.hintDanger}> Invalid format</Text>
                  ) : manufacturingLicenseNo.trim() ? (
                    <Text style={styles.hintSuccess}> Valid format</Text>
                  ) : null}
                >
                  <TextInput
                    style={[styles.input, manufacturingLicenseNo.trim() && !/^[A-Z0-9\/\-\.\s]+$/i.test(manufacturingLicenseNo.trim()) && styles.inputInvalid]}
                    value={manufacturingLicenseNo}
                    onChangeText={setManufacturingLicenseNo}
                    placeholder="e.g. AYU/MFG/UP/12345"
                    placeholderTextColor={colors.text.muted}
                    autoCapitalize="characters"
                  />
                </Field>

                <View style={styles.field}>
                  <Text style={styles.label}>Valid Till</Text>
                  <CustomDatePicker
                    value={licenseValidTill}
                    onChange={setLicenseValidTill}
                    placeholder="YYYY-MM-DD"
                    compact
                  />
                  {licenseValidTill && new Date(licenseValidTill) < new Date() ? (
                    <Text style={styles.hintDangerSpaced}> Expired</Text>
                  ) : null}
                </View>

                <Field label="GMP Certificate No." grow="wide">
                  <TextInput
                    value={gmpCertificateNo}
                    onChangeText={setGmpCertificateNo}
                    placeholder="e.g. GMP/UP/2026/789"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>

                <View style={styles.field}>
                  <Text style={styles.label}>GMP Valid Till</Text>
                  <CustomDatePicker
                    value={gmpValidTill}
                    onChange={setGmpValidTill}
                    placeholder="YYYY-MM-DD"
                    compact
                    alignRight
                  />
                </View>
              </View>
            </View>
          </View>

          {/* Bank, UPI & Payment Gateway Settlement Details Card */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="card-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Bank, UPI & Payment Gateway Settlement Details</Text>
            </View>
            <View style={[styles.cardContent, canEdit ? styles.editable : styles.locked]}>
              <View style={isDesktop ? styles.rowDesktopLoose : styles.rowStackedLoose}>
                {/* Left Side: Bank Account Details */}
                <View style={styles.fieldWider}>
                  <Text style={styles.sectionTitle}>
                    Bank Account Details
                  </Text>

                  <View style={styles.rowGap}>
                    <View style={styles.field}>
                      <Text style={styles.label}>IFSC Code *</Text>
                      <View style={styles.inputWrap}>
                        <TextInput
                          style={[styles.input, loadingIfsc ? styles.inputWithSpinner : styles.inputNoSpinner, bankIfsc.trim() && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(bankIfsc.trim()) && styles.inputInvalid]}
                          value={bankIfsc}
                          onChangeText={handleIfscChange}
                          placeholder="e.g. SBIN0001234"
                          placeholderTextColor={colors.text.muted}
                          autoCapitalize="characters"
                          maxLength={11}
                        />
                        {loadingIfsc && (
                          <View style={styles.spinnerOverlay}>
                            <ActivityIndicator size="small" color={colors.primary} />
                          </View>
                        )}
                      </View>
                      {bankIfsc.trim() && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(bankIfsc.trim()) ? (
                        <Text style={styles.hintDangerSpaced}> Invalid 11-digit IFSC code</Text>
                      ) : null}
                    </View>

                    <Field label="Account Number" required grow="wider">
                      <TextInput
                        value={bankAccountNo}
                        onChangeText={setBankAccountNo}
                        placeholder="e.g. 30123456789"
                        placeholderTextColor={colors.text.muted}
                        keyboardType="numeric"
                      />
                    </Field>
                  </View>

                  <View style={styles.rowDesktop}>
                    <View style={styles.field}>
                      <View style={styles.autoFillRow}>
                        <Text style={styles.label}>Bank Name</Text>
                        <Text style={styles.autoFillNote}>(Auto-filled)</Text>
                      </View>
                      <TextInput
                        style={styles.input}
                        value={bankName}
                        onChangeText={setBankName}
                        placeholder="Auto-filled from IFSC"
                        placeholderTextColor={colors.text.muted}
                      />
                    </View>

                    <View style={styles.field}>
                      <View style={styles.autoFillRow}>
                        <Text style={styles.label}>Branch Name</Text>
                        <Text style={styles.autoFillNote}>(Auto-filled)</Text>
                      </View>
                      <TextInput
                        style={styles.input}
                        value={bankBranch}
                        onChangeText={setBankBranch}
                        placeholder="Branch details"
                        placeholderTextColor={colors.text.muted}
                      />
                    </View>
                  </View>
                </View>

                {/* Vertical Divider for Desktop */}
                {isDesktop && <View style={styles.vDivider} />}

                {/* Right Side: UPI & QR Code Details */}
                <View style={styles.fieldWider}>
                  <Text style={styles.sectionTitle}>
                    UPI & QR Code Details
                  </Text>

                  <View style={styles.upiRow}>
                    {/* Left sub-column: UPI ID + Upload Button */}
                    <View style={styles.field}>
                      <View style={styles.fieldSpacer}>
                        <FormField label="UPI ID">
                          <TextInput
                            value={bankUpi}
                            onChangeText={setBankUpi}
                            placeholder="e.g. firm@upi"
                            placeholderTextColor={colors.text.muted}
                            autoCapitalize="none"
                          />
                        </FormField>
                      </View>

                      <Text style={styles.label}>QR Code Image</Text>
                      <TouchableOpacity
                        style={styles.qrUploadBtn}
                        onPress={() => {
                          if (Platform.OS === 'web') {
                            const input = document.createElement('input');
                            input.type = 'file';
                            input.accept = 'image/png, image/jpeg, image/jpg';
                            input.onchange = (e: any) => {
                              const file = e.target.files[0];
                              if (file) {
                                setQrUploading(true);
                                const reader = new FileReader();
                                reader.onload = async (uploadEvent: any) => {
                                  try {
                                    const { url } = await api.uploadFile(uploadEvent.target.result, file.name);
                                    setQrImageUrl(url);
                                    setQrImageBase64('');
                                    showToast('QR code image uploaded!', 'success');
                                  } catch (err: any) {
                                    showToast(err.message || 'QR image upload failed.', 'error');
                                  } finally {
                                    setQrUploading(false);
                                  }
                                };
                                reader.readAsDataURL(file);
                              }
                            };
                            input.click();
                          } else {
                            showToast('Please upload QR image on Web dashboard.', 'info');
                          }
                        }}
                      >
                        {qrUploading ? (
                          <ActivityIndicator size="small" color={colors.primary} />
                        ) : (
                          <Ionicons name="cloud-upload-outline" size={16} color={colors.primary} />
                        )}
                        <Text style={styles.qrUploadText} numberOfLines={1}>
                          {qrUploading ? 'Uploading...' : (qrImageUrl || qrImageBase64) ? 'Change QR' : 'Upload QR Image'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Right sub-column: QR Code Preview */}
                    {(qrImageUrl || qrImageBase64) ? (
                      <View style={styles.qrPreviewCol}>
                        <Text style={styles.qrPreviewLabel}>
                          Invoice QR Preview
                        </Text>

                        <View style={styles.qrPreviewRow}>
                          {Platform.OS === 'web' ? (
                            <img
                              src={qrImageUrl || qrImageBase64}
                              style={qrImageCss(colors.border, colors.bg.card)}
                            />
                          ) : (
                            <View style={styles.qrFallback}>
                              <Ionicons name="qr-code" size={80} color={colors.text.primary} />
                            </View>
                          )}

                          {/* Delete Button OUTSIDE the QR Image Box */}
                          <TouchableOpacity
                            style={styles.qrDeleteBtn}
                            onPress={() => {
                              confirm({
                                title: 'Clear QR Image',
                                description: 'Are you sure you want to clear the QR code image?',
                                destructive: true,
                                iconName: 'trash',
                                onConfirm: async () => {
                                  setQrImageBase64('');
                                  setQrImageUrl('');
                                  showToast('QR code cleared.', 'info');
                                }
                              });
                            }}
                          >
                            <Ionicons name="trash-outline" size={16} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* Horizontal Divider */}
              <View style={styles.dividerLine} />

              {/* Bottom Section: Payment Gateway Credentials (Razorpay) */}
              <View>
                <View style={styles.gatewayHeader}>
                  <Text style={styles.sectionTitle}>
                    Online Payment Gateway Credentials (Razorpay)
                  </Text>

                  <TouchableOpacity
                    style={[styles.toggleBtn, paymentGatewayEnabled && { backgroundColor: colors.success }]}
                    onPress={() => setPaymentGatewayEnabled(!paymentGatewayEnabled)}
                  >
                    <Text style={[styles.gatewayState, { color: paymentGatewayEnabled ? colors.onPrimary : colors.text.secondary }]}>
                      {paymentGatewayEnabled ? 'ENABLED' : 'DISABLED'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.captionNote}>
                  Configure your Razorpay API keys to accept online customer invoice payments & auto-reconcile settlements.
                </Text>

                <View style={isDesktop ? styles.rowDesktop : styles.rowStacked}>
                  <Field label="Razorpay Key ID">
                    <TextInput
                      value={razorpayKeyId}
                      onChangeText={setRazorpayKeyId}
                      placeholder="e.g. rzp_live_xxxxxxxx"
                      placeholderTextColor={colors.text.muted}
                      autoCapitalize="none"
                    />
                  </Field>

                  <Field label="Razorpay Key Secret">
                    <TextInput
                      value={razorpayKeySecret}
                      onChangeText={setRazorpayKeySecret}
                      placeholder="Enter secret key"
                      placeholderTextColor={colors.text.muted}
                      autoCapitalize="none"
                      secureTextEntry
                    />
                  </Field>

                  <Field label="Webhook Secret (Optional)">
                    <TextInput
                      value={razorpayWebhookSecret}
                      onChangeText={setRazorpayWebhookSecret}
                      placeholder="For auto-confirming payments"
                      placeholderTextColor={colors.text.muted}
                      autoCapitalize="none"
                      secureTextEntry
                    />
                  </Field>
                </View>
              </View>
            </View>
          </View>
        </>
      )}

      {companySubTab === 'integrations' && (
        <>
          {/* Connected Pages & Accounts Card */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="link-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Connected Pages & Accounts</Text>
            </View>
            <View style={styles.cardContent}>
              <Text style={styles.captionNote}>
                Link your brand's official social media pages, Google Ads, and communication channels to enable automated multi-platform promotions and analytics sync.
              </Text>

              <View style={styles.socialGrid}>
                {socialAccounts.map(acc => (
                  <View
                    key={acc.id}
                    style={[styles.socialCard, isDesktop ? styles.socialCardWide : styles.socialCardNarrow]}
                  >
                    <View style={styles.socialCardTop}>
                      <View style={[styles.socialIcon, { backgroundColor: withAlpha(acc.color, 0.082) }]}>
                        <Ionicons name={acc.icon} size={16} color={acc.color} />
                      </View>
                      <Switch
                        value={acc.connected}
                        onValueChange={() => toggleAccountConnection(acc.id)}
                        trackColor={{ false: colors.border, true: withAlpha(colors.primary, 0.502) }}
                        thumbColor={acc.connected ? colors.primary : colors.bg.cardHover}
                        style={Platform.OS === 'web' ? { transform: [{ scale: 0.8 }] } : { transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
                      />
                    </View>
                    <Text style={styles.socialName} numberOfLines={1}>{acc.name}</Text>
                    <Text style={styles.socialMeta} numberOfLines={1}>
                      {acc.connected ? acc.page : 'Not Connected'}
                    </Text>
                    {acc.connected && (
                      <Text style={styles.socialFollowers} numberOfLines={1}>
                        {acc.followers}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* Google Gemini AI Analytics Key Card */}
          <View style={[styles.card, !canEdit && styles.cardReadOnly]}>
            <View style={styles.cardHeader}>
              <Ionicons name="sparkles" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Artificial Intelligence Credentials (Google Gemini 2.5)</Text>
            </View>
            <View style={[styles.cardContent, canEdit ? styles.editable : styles.locked]}>
              <Text style={styles.captionNote}>
                Configure your Google AI Studio API Key to power the natural language Business AI Assistant and executive CRM analytics.
              </Text>

              <Text style={styles.label}>Google Gemini API Key</Text>
              <View style={styles.inlineInputRow}>
                <TextInput
                  style={[styles.input, styles.inlineInput]}
                  value={geminiApiKey}
                  onChangeText={setGeminiApiKey}
                  placeholder="Paste your Gemini API Key (e.g. AIzaSy...)"
                  placeholderTextColor={colors.text.muted}
                  secureTextEntry
                />
              </View>
              <Text style={styles.keyStatus}>
                Status: {geminiApiKey ? ' Key configured (Gemini 2.5 Flash Engine Enabled)' : ' Not configured'}
              </Text>
            </View>
          </View>

          {/* App Server Settings Card */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="server-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>App Server Settings</Text>
            </View>
            <View style={styles.cardContent}>
              <Text style={styles.label}>Base API Server URL</Text>
              <View style={styles.inlineInputRow}>
                <TextInput
                  style={[styles.input, styles.inlineInput]}
                  value={serverUrl}
                  onChangeText={setServerUrl}
                  placeholder="e.g. http://192.168.1.100:5000/api"
                  placeholderTextColor={colors.text.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={[styles.btnPrimary, styles.saveInlineBtn]}
                  onPress={handleSaveServerUrl}
                  activeOpacity={0.8}
                >
                  <Ionicons name="save-outline" size={16} color={colors.onPrimary} />
                  <Text style={styles.btnText}>Save Link</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </>
      )}

      {companySubTab === 'billing' && (
        <>
          {/* Bill Prefixes & Taxes Card */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="options-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Prefixes, Terms & Taxes</Text>
            </View>
            <View style={[styles.cardContent, canEdit ? styles.editable : styles.locked]}>
              <View style={styles.rowInputs}>
                <Field label="Invoice Prefix">
                  <TextInput
                    value={invoicePrefix}
                    onChangeText={setInvoicePrefix}
                    placeholder="e.g. SB"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>
                <Field label="Quotation Prefix" grow="indented">
                  <TextInput
                    value={quotationPrefix}
                    onChangeText={setQuotationPrefix}
                    placeholder="e.g. QT"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>
              </View>

              <View style={styles.rowInputs}>
                <Field label="Challan Prefix">
                  <TextInput
                    value={challanPrefix}
                    onChangeText={setChallanPrefix}
                    placeholder="e.g. CH"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>
                <Field label="Default GST Slab (%)" grow="indented">
                  <TextInput
                    value={defaultGstRate}
                    onChangeText={setDefaultGstRate}
                    placeholder="e.g. 18"
                    placeholderTextColor={colors.text.muted}
                    keyboardType="numeric"
                  />
                </Field>
              </View>

              <FormField label="Invoice Terms & Conditions">
                <TextInput
                  style={styles.termsInput}
                  value={defaultTerms}
                  onChangeText={setDefaultTerms}
                  placeholder="Type default terms printed on documents..."
                  placeholderTextColor={colors.text.muted}
                  multiline
                />
              </FormField>
            </View>
          </View>

        </>
      )}

      {/* Save & Revert Action Buttons */}
      {canEdit && (
        <View style={styles.footerActions}>
          <TouchableOpacity
            style={[styles.btnPrimary, styles.btnFlex, styles.btnSuccess]}
            onPress={handleSaveCompanyConfig}
            disabled={companyLoading}
            activeOpacity={0.8}
          >
            {companyLoading ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={16} color={colors.onPrimary} />
                <Text style={styles.btnText}>Update Global Settings</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.btnSecondary}
            onPress={handleRevertCompanyConfig}
            disabled={companyLoading}
            activeOpacity={0.8}
          >
            <Ionicons name="refresh-outline" size={16} color={colors.text.secondary} />
            <Text style={styles.btnSecondaryText}>Revert Changes</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}
