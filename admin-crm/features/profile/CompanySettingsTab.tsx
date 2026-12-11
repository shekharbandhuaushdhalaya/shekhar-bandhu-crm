import { View, ActivityIndicator, Platform, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { FormField } from '../../components/FormField';
import { Spacing, Radius, Typography } from '../../constants/theme';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { createStyles } from './profileStyles';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { api } from '../../utils/api';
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
  roleColors: any;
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
  user: any;
  userInitials: any;
}

export default function CompanySettingsTab({
bankAccountNo, bankBranch, bankIfsc, bankName, bankUpi, canEdit, challanPrefix, companyLoading, companySubTab, defaultGstRate, defaultTerms, firmAddress, firmEmail, firmGstin, firmName, firmPhone, geminiApiKey, gmpCertificateNo, gmpValidTill, handleIfscChange, handleRevertCompanyConfig, handleSaveCompanyConfig, handleSaveServerUrl, invoicePrefix, isDesktop, licenseValidTill, loadingIfsc, manufacturingLicenseNo, paymentGatewayEnabled, qrImageBase64, qrImageUrl, qrUploading, quotationPrefix, razorpayKeyId, razorpayKeySecret, razorpayWebhookSecret, roleColors, serverUrl, setBankAccountNo, setBankBranch, setBankName, setBankUpi, setChallanPrefix, setCompanySubTab, setDefaultGstRate, setDefaultTerms, setFirmAddress, setFirmEmail, setFirmGstin, setFirmName, setFirmPhone, setGeminiApiKey, setGmpCertificateNo, setGmpValidTill, setInvoicePrefix, setLicenseValidTill, setManufacturingLicenseNo, setPaymentGatewayEnabled, setQrImageBase64, setQrImageUrl, setQrUploading, setQuotationPrefix, setRazorpayKeyId, setRazorpayKeySecret, setRazorpayWebhookSecret, setServerUrl, showToast, socialAccounts, toggleAccountConnection, user, userInitials
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();

  return (

    <View style={styles.formContainer}>
      {!canEdit && (
        <View style={{ backgroundColor: colors.warning + '20', padding: Spacing.md, borderRadius: Radius.sm, marginBottom: Spacing.md }}>
          <Text style={{ ...Typography.bodySm, color: colors.warning, fontWeight: '600' }}>
            Viewing company configuration. Only administrators can edit these settings.
          </Text>
        </View>
      )}

      {/* Company Sub-Tab Selector */}
      <View style={{ flexDirection: 'row', gap: Spacing.tight, marginBottom: Spacing.compact, backgroundColor: 'transparent', padding: 0, borderRadius: Radius.md, borderWidth: 0 }}>
        {[
          { id: 'general', label: 'General Info', icon: 'business-outline' },
          { id: 'integrations', label: 'Integrations & AI', icon: 'logo-instagram' },
          { id: 'billing', label: 'Billing & Server', icon: 'options-outline' },
        ].map(tab => (
          <TouchableOpacity
            key={tab.id}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: Spacing.tight,
              paddingVertical: Spacing.sm,
              borderRadius: Radius.sm,
              backgroundColor: companySubTab === tab.id ? colors.primary + '12' : 'transparent',
              borderWidth: companySubTab === tab.id ? 1 : 0,
              borderColor: colors.primary,
            }}
            onPress={() => setCompanySubTab(tab.id as any)}
          >
            <Ionicons name={tab.icon as any} size={14} color={companySubTab === tab.id ? colors.primary : colors.text.secondary} />
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: companySubTab === tab.id ? colors.primary : colors.text.secondary }} numberOfLines={1}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {companySubTab === 'general' && (
        <>
          {/* Firm details card */}
          <View style={[styles.card, !canEdit && { opacity: 0.85 }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="business-outline" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Firm Details</Text>
            </View>
            <View style={[styles.cardContent, { pointerEvents: canEdit ? 'auto' : 'none' }]}>
              {/* Row 1: Firm Name, GSTIN, Phone */}
              <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.compact }}>
                <View style={{ flex: 1 }}>
                  <FormField label="Firm / Company Name">
                    <TextInput
                      value={firmName}
                      onChangeText={setFirmName}
                      placeholder="Enter firm name"
                      placeholderTextColor={colors.text.muted}
                    />
                  </FormField>
                </View>
                <View style={{ flex: 1 }}>
                  <FormField label="GSTIN / Tax ID">
                    <TextInput
                      value={firmGstin}
                      onChangeText={setFirmGstin}
                      placeholder="GSTIN number"
                      placeholderTextColor={colors.text.muted}
                      autoCapitalize="characters"
                    />
                  </FormField>
                </View>
                <View style={{ flex: 1 }}>
                  <FormField label="Phone Number">
                    <TextInput
                      value={firmPhone}
                      onChangeText={setFirmPhone}
                      placeholder="Phone number"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="phone-pad"
                    />
                  </FormField>
                </View>
              </View>

              {/* Row 2: Address, Email */}
              <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.compact, marginTop: Spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <FormField label="Address">
                    <TextInput
                      style={{ minHeight: 40 }}                    value={firmAddress}
                      onChangeText={setFirmAddress}
                      placeholder="Enter billing address"
                      placeholderTextColor={colors.text.muted}
                      multiline
                    />
                  </FormField>
                </View>
                <View style={{ flex: 1 }}>
                  <FormField label="Firm Email Address">
                    <TextInput
                      value={firmEmail}
                      onChangeText={setFirmEmail}
                      placeholder="Enter contact email"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </FormField>
                </View>
              </View>

              <View style={[styles.divider, { marginVertical: Spacing.compact }]} />

              {/* AYUSH Manufacturing License & GMP Section */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.sm }}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.success} />
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>AYUSH Manufacturing License & GMP</Text>
              </View>

              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.snug }}>
                Enter your AYUSH / State Drug Authority manufacturing license number and GMP certificate details. License format: e.g. "AYU/MFG/UP/12345" or as issued by your State Licensing Authority under Drugs & Cosmetics Act.
              </Text>

              {/* Row 3: All 4 License & GMP Fields in One Row */}
              <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.compact }}>
                <View style={{ flex: 2 }}>
                  <FormField label="Manufacturing License No." required>
                    <TextInput
                      style={[styles.input, manufacturingLicenseNo.trim() && !/^[A-Z0-9\/\-\.\s]+$/i.test(manufacturingLicenseNo.trim()) ? { borderColor: colors.danger } : {}]}
                      value={manufacturingLicenseNo}
                      onChangeText={setManufacturingLicenseNo}
                      placeholder="e.g. AYU/MFG/UP/12345"
                      placeholderTextColor={colors.text.muted}
                      autoCapitalize="characters"
                    />
                  </FormField>
                  {manufacturingLicenseNo.trim() && !/^[A-Z0-9\/\-\.\s]+$/i.test(manufacturingLicenseNo.trim()) ? (
                    <Text style={{ ...Typography.eyebrow, color: colors.danger, marginTop: -2, marginBottom: Spacing.tight }}> Invalid format</Text>
                  ) : manufacturingLicenseNo.trim() ? (
                    <Text style={{ ...Typography.eyebrow, color: colors.success, marginTop: -2, marginBottom: Spacing.tight }}> Valid format</Text>
                  ) : null}
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Valid Till</Text>
                  <CustomDatePicker
                    value={licenseValidTill}
                    onChange={setLicenseValidTill}
                    placeholder="YYYY-MM-DD"
                    compact
                  />
                  {licenseValidTill && new Date(licenseValidTill) < new Date() ? (
                    <Text style={{ ...Typography.eyebrow, color: colors.danger, marginTop: Spacing.xs, marginBottom: Spacing.tight }}> Expired</Text>
                  ) : null}
                </View>

                <View style={{ flex: 2 }}>
                  <FormField label="GMP Certificate No.">
                    <TextInput
                      value={gmpCertificateNo}
                      onChangeText={setGmpCertificateNo}
                      placeholder="e.g. GMP/UP/2026/789"
                      placeholderTextColor={colors.text.muted}
                    />
                  </FormField>
                </View>

                <View style={{ flex: 1 }}>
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
            <View style={[styles.cardContent, { pointerEvents: canEdit ? 'auto' : 'none' }]}>
              <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.loose }}>
                {/* Left Side: Bank Account Details */}
                <View style={{ flex: 1.2 }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginBottom: Spacing.compact }}>
                     Bank Account Details
                  </Text>

                  <View style={{ flexDirection: 'row', gap: Spacing.compact, marginBottom: Spacing.compact }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>IFSC Code *</Text>
                      <View style={{ position: 'relative', justifyContent: 'center' }}>
                        <TextInput
                          style={[styles.input, { paddingRight: loadingIfsc ? 36 : 12 }, bankIfsc.trim() && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(bankIfsc.trim()) ? { borderColor: colors.danger } : {}]}
                          value={bankIfsc}
                          onChangeText={handleIfscChange}
                          placeholder="e.g. SBIN0001234"
                          placeholderTextColor={colors.text.muted}
                          autoCapitalize="characters"
                          maxLength={11}
                        />
                        {loadingIfsc && (
                          <View style={{ position: 'absolute', right: 10, top: 12 }}>
                            <ActivityIndicator size="small" color={colors.primary} />
                          </View>
                        )}
                      </View>
                      {bankIfsc.trim() && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(bankIfsc.trim()) ? (
                        <Text style={{ ...Typography.eyebrow, color: colors.danger, marginTop: Spacing.xs, marginBottom: Spacing.tight }}> Invalid 11-digit IFSC code</Text>
                      ) : null}
                    </View>

                    <View style={{ flex: 1.2 }}>
                      <FormField label="Account Number" required>
                        <TextInput
                          value={bankAccountNo}
                          onChangeText={setBankAccountNo}
                          placeholder="e.g. 30123456789"
                          placeholderTextColor={colors.text.muted}
                          keyboardType="numeric"
                        />
                      </FormField>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: Spacing.compact }}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                        <Text style={styles.label}>Bank Name</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontStyle: 'italic', marginBottom: Spacing.tight }}>(Auto-filled)</Text>
                      </View>
                      <TextInput
                        style={styles.input}
                        value={bankName}
                        onChangeText={setBankName}
                        placeholder="Auto-filled from IFSC"
                        placeholderTextColor={colors.text.muted}
                      />
                    </View>

                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                        <Text style={styles.label}>Branch Name</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontStyle: 'italic', marginBottom: Spacing.tight }}>(Auto-filled)</Text>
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
                {isDesktop && <View style={{ width: 1, backgroundColor: colors.border, alignSelf: 'stretch' }} />}

                {/* Right Side: UPI & QR Code Details */}
                <View style={{ flex: 1.2 }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginBottom: Spacing.compact }}>
                     UPI & QR Code Details
                  </Text>

                  <View style={{ flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' }}>
                    {/* Left sub-column: UPI ID + Upload Button */}
                    <View style={{ flex: 1 }}>
                      <View style={{ marginBottom: Spacing.snug }}>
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
                        style={{
                          backgroundColor: colors.primary + '12',
                          borderWidth: 1,
                          borderStyle: 'dashed',
                          borderColor: colors.primary,
                          borderRadius: Radius.md,
                          paddingHorizontal: Spacing.compact,
                          height: 42,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: Spacing.tight,
                        }}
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
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }} numberOfLines={1}>
                          {qrUploading ? 'Uploading...' : (qrImageUrl || qrImageBase64) ? 'Change QR' : 'Upload QR Image'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Right sub-column: QR Code Preview */}
                    {(qrImageUrl || qrImageBase64) ? (
                      <View style={{ alignItems: 'flex-start' }}>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.xs }}>
                          Invoice QR Preview
                        </Text>

                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                          {Platform.OS === 'web' ? (
                            <img 
                              src={qrImageUrl || qrImageBase64} 
                              style={{ 
                                height: 105, 
                                width: 105, 
                                borderRadius: Radius.sm, 
                                border: `1px solid ${colors.border}`, 
                                backgroundColor: colors.bg.card,
                                padding: Spacing.xs,
                                objectFit: 'contain',
                                
                              }} 
                            />
                          ) : (
                            <View style={{ padding: Spacing.sm, backgroundColor: colors.bg.card, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border }}>
                              <Ionicons name="qr-code" size={80} color={colors.text.primary} />
                            </View>
                          )}

                          {/* Delete Button OUTSIDE the QR Image Box */}
                          <TouchableOpacity
                            style={{
                              padding: Spacing.sm,
                              backgroundColor: colors.danger + '12',
                              borderRadius: Radius.md,
                              borderWidth: 1,
                              borderColor: colors.danger + '30',
                              justifyContent: 'center',
                              alignItems: 'center',
                            }}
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
              <View style={{ height: 1, backgroundColor: colors.border, marginVertical: Spacing.md }} />

              {/* Bottom Section: Payment Gateway Credentials (Razorpay) */}
              <View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.tight }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>
                     Online Payment Gateway Credentials (Razorpay)
                  </Text>

                  <TouchableOpacity
                    style={[styles.toggleBtn, paymentGatewayEnabled && { backgroundColor: colors.success }]}
                    onPress={() => setPaymentGatewayEnabled(!paymentGatewayEnabled)}
                  >
                    <Text style={{ ...Typography.caption, color: paymentGatewayEnabled ? colors.onPrimary : colors.text.secondary, fontWeight: '600' }}>
                      {paymentGatewayEnabled ? 'ENABLED' : 'DISABLED'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.compact }}>
                  Configure your Razorpay API keys to accept online customer invoice payments & auto-reconcile settlements.
                </Text>

                <View style={{ flexDirection: isDesktop ? 'row' : 'column', gap: Spacing.compact }}>
                  <View style={{ flex: 1 }}>
                    <FormField label="Razorpay Key ID">
                      <TextInput
                        value={razorpayKeyId}
                        onChangeText={setRazorpayKeyId}
                        placeholder="e.g. rzp_live_xxxxxxxx"
                        placeholderTextColor={colors.text.muted}
                        autoCapitalize="none"
                      />
                    </FormField>
                  </View>

                  <View style={{ flex: 1 }}>
                    <FormField label="Razorpay Key Secret">
                      <TextInput
                        value={razorpayKeySecret}
                        onChangeText={setRazorpayKeySecret}
                        placeholder="Enter secret key"
                        placeholderTextColor={colors.text.muted}
                        autoCapitalize="none"
                        secureTextEntry
                      />
                    </FormField>
                  </View>

                  <View style={{ flex: 1 }}>
                    <FormField label="Webhook Secret (Optional)">
                      <TextInput
                        value={razorpayWebhookSecret}
                        onChangeText={setRazorpayWebhookSecret}
                        placeholder="For auto-confirming payments"
                        placeholderTextColor={colors.text.muted}
                        autoCapitalize="none"
                        secureTextEntry
                      />
                    </FormField>
                  </View>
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
              <Text style={{ ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.compact }}>
                Link your brand's official social media pages, Google Ads, and communication channels to enable automated multi-platform promotions and analytics sync.
              </Text>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.snug }}>
                {socialAccounts.map(acc => (
                  <View 
                    key={acc.id} 
                    style={{ 
                      width: isDesktop ? 'calc(20% - 8px)' as any : '48%', 
                      backgroundColor: colors.bg.primary, 
                      borderWidth: 1, 
                      borderColor: colors.border, 
                      borderRadius: Radius.md, 
                      padding: Spacing.snug, 
                      gap: Spacing.xxs 
                    }}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.xs }}>
                      <View style={{ width: 28, height: 28, borderRadius: Radius.lg, backgroundColor: acc.color + '15', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name={acc.icon} size={16} color={acc.color} />
                      </View>
                      <Switch
                        value={acc.connected}
                        onValueChange={() => toggleAccountConnection(acc.id)}
                        trackColor={{ false: colors.border, true: colors.primary + '80' }}
                        thumbColor={acc.connected ? colors.primary : colors.bg.cardHover}
                        style={Platform.OS === 'web' ? { transform: [{ scale: 0.8 }] } : { transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
                      />
                    </View>
                    <Text style={{ ...Typography.caption, color: colors.text.primary }} numberOfLines={1}>{acc.name}</Text>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.secondary }} numberOfLines={1}>
                      {acc.connected ? acc.page : 'Not Connected'}
                    </Text>
                    {acc.connected && (
                      <Text style={{ ...Typography.eyebrow, color: colors.primary, marginTop: 1 }} numberOfLines={1}>
                        {acc.followers}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* Google Gemini AI Analytics Key Card */}
          <View style={[styles.card, !canEdit && { opacity: 0.85 }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="sparkles" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Artificial Intelligence Credentials (Google Gemini 2.5)</Text>
            </View>
            <View style={[styles.cardContent, { pointerEvents: canEdit ? 'auto' : 'none' }]}>
              <Text style={{ ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.compact }}>
                Configure your Google AI Studio API Key to power the natural language Business AI Assistant and executive CRM analytics.
              </Text>

              <Text style={styles.label}>Google Gemini API Key</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug }}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  value={geminiApiKey}
                  onChangeText={setGeminiApiKey}
                  placeholder="Paste your Gemini API Key (e.g. AIzaSy...)"
                  placeholderTextColor={colors.text.muted}
                  secureTextEntry
                />
              </View>
              <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.tight }}>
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
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug }}>
                <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0 }]}
                  value={serverUrl}
                  onChangeText={setServerUrl}
                  placeholder="e.g. http://192.168.1.100:5000/api"
                  placeholderTextColor={colors.text.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={[styles.btnPrimary, { width: 'auto', paddingHorizontal: Spacing.md, height: 42, marginTop: 0 }]}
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
            <View style={[styles.cardContent, { pointerEvents: canEdit ? 'auto' : 'none' }]}>
              <View style={styles.rowInputs}>
                <View style={{ flex: 1 }}>
                  <FormField label="Invoice Prefix">
                    <TextInput
                      value={invoicePrefix}
                      onChangeText={setInvoicePrefix}
                      placeholder="e.g. SB"
                      placeholderTextColor={colors.text.muted}
                    />
                  </FormField>
                </View>
                <View style={{ flex: 1, marginLeft: Spacing.compact }}>
                  <FormField label="Quotation Prefix">
                    <TextInput
                      value={quotationPrefix}
                      onChangeText={setQuotationPrefix}
                      placeholder="e.g. QT"
                      placeholderTextColor={colors.text.muted}
                    />
                  </FormField>
                </View>
              </View>

              <View style={styles.rowInputs}>
                <View style={{ flex: 1 }}>
                  <FormField label="Challan Prefix">
                    <TextInput
                      value={challanPrefix}
                      onChangeText={setChallanPrefix}
                      placeholder="e.g. CH"
                      placeholderTextColor={colors.text.muted}
                    />
                  </FormField>
                </View>
                <View style={{ flex: 1, marginLeft: Spacing.compact }}>
                  <FormField label="Default GST Slab (%)">
                    <TextInput
                      value={defaultGstRate}
                      onChangeText={setDefaultGstRate}
                      placeholder="e.g. 18"
                      placeholderTextColor={colors.text.muted}
                      keyboardType="numeric"
                    />
                  </FormField>
                </View>
              </View>

              <FormField label="Invoice Terms & Conditions">
                <TextInput
                  style={{ ...Typography.bodySm, minHeight: 100 }}                value={defaultTerms}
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
        <View style={{ flexDirection: 'row', gap: Spacing.compact, marginTop: Spacing.compact }}>
          <TouchableOpacity
            style={[styles.btnPrimary, { flex: 1, backgroundColor: colors.success, marginTop: 0 }]}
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
            style={{
              height: 42,
              paddingHorizontal: Spacing.md,
              borderRadius: Radius.md,
              backgroundColor: colors.bg.card,
              borderWidth: 1,
              borderColor: colors.border,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: Spacing.tight
            }}
            onPress={handleRevertCompanyConfig}
            disabled={companyLoading}
            activeOpacity={0.8}
          >
            <Ionicons name="refresh-outline" size={16} color={colors.text.secondary} />
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }}>Revert Changes</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  const renderSidebar = () => (
    <View style={styles.sidebarContainer}>
      <View style={styles.card}>
        <View style={styles.overviewAvatarContainer}>
          <View style={[styles.avatar, { borderColor: roleColors[user?.role || 'agent'] }]}>
            <Text style={[styles.avatarText, { color: roleColors[user?.role || 'agent'] }]}>{userInitials}</Text>
          </View>
          <Text style={styles.overviewName}>{user?.name}</Text>
          <Text style={styles.overviewEmail}>{user?.email}</Text>

          <StatusPill  label={<>
              {user?.role?.toUpperCase()}
            </>} textStyle={[styles.badgeText, { color: roleColors[user?.role || 'agent'] }]} />
        </View>
      </View>
    </View>
  );
}
