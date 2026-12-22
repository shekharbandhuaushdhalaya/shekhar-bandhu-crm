import { ActivityIndicator, Platform, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { CustomDatePicker } from '../../../components/CustomDatePicker';
import { FormField } from '../../../components/FormField';
import { Spacing } from '../../../constants/theme';
import { api } from '../../../utils/api';
import { useConfirm } from '../../../utils/ConfirmContext';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createStyles } from '../profileStyles';
import { Field, qrImageCss } from './CompanyField';
import { Props } from './companyTabProps';

/** Firm identity, licences, bank/UPI details and the payment-gateway credentials. */
export function CompanyGeneralTab({
  bankAccountNo,
  bankBranch,
  bankIfsc,
  bankName,
  bankUpi,
  canEdit,
  firmAddress,
  firmEmail,
  firmGstin,
  firmName,
  firmPhone,
  gmpCertificateNo,
  gmpValidTill,
  handleIfscChange,
  isDesktop,
  licenseValidTill,
  loadingIfsc,
  manufacturingLicenseNo,
  paymentGatewayEnabled,
  tdsTcsEnabled,
  setTdsTcsEnabled,
  qrImageBase64,
  qrImageUrl,
  qrUploading,
  razorpayKeyId,
  razorpayKeySecret,
  razorpayWebhookSecret,
  setBankAccountNo,
  setBankBranch,
  setBankName,
  setBankUpi,
  setFirmAddress,
  setFirmEmail,
  setFirmGstin,
  setFirmName,
  setFirmPhone,
  setGmpCertificateNo,
  setGmpValidTill,
  setLicenseValidTill,
  setManufacturingLicenseNo,
  setPaymentGatewayEnabled,
  setQrImageBase64,
  setQrImageUrl,
  setQrUploading,
  setRazorpayKeyId,
  setRazorpayKeySecret,
  setRazorpayWebhookSecret,
  showToast,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();

  return (
    <>
  {/* Firm details card */}
  <View style={[styles.card, !canEdit && styles.cardReadOnly]}>
    <View style={styles.cardHeader}>
      <Ionicons name="business-outline" size={18} color={colors.primary} />
      <Text style={styles.cardTitle}>Firm details</Text>
    </View>
    <View style={[styles.cardContent, canEdit ? styles.editable : styles.locked]}>
      {/* Row 1: Firm Name, GSTIN, Phone */}
      <View style={isDesktop ? styles.rowDesktop : styles.rowStacked}>
        <Field label="Firm / company name">
          <TextInput
            value={firmName}
            onChangeText={setFirmName}
            placeholder="Enter firm name"
            placeholderTextColor={colors.text.muted}
          />
        </Field>
        <Field label="GSTIN / tax ID">
          <TextInput
            value={firmGstin}
            onChangeText={setFirmGstin}
            placeholder="GSTIN number"
            placeholderTextColor={colors.text.muted}
            autoCapitalize="characters"
          />
        </Field>
        <Field label="Phone number">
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
        <Field label="Firm email address">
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
          label="Manufacturing license no."
          required
          grow="wide"
          hint={manufacturingLicenseNo.trim() && !/^[A-Z0-9/\-.\s]+$/i.test(manufacturingLicenseNo.trim()) ? (
            <Text style={styles.hintDanger}> Invalid format</Text>
          ) : manufacturingLicenseNo.trim() ? (
            <Text style={styles.hintSuccess}> Valid format</Text>
          ) : null}
        >
          <TextInput
            style={[styles.input, manufacturingLicenseNo.trim() && !/^[A-Z0-9/\-.\s]+$/i.test(manufacturingLicenseNo.trim()) && styles.inputInvalid]}
            value={manufacturingLicenseNo}
            onChangeText={setManufacturingLicenseNo}
            placeholder="e.g. AYU/MFG/UP/12345"
            placeholderTextColor={colors.text.muted}
            autoCapitalize="characters"
          />
        </Field>

        <View style={styles.field}>
          <Text style={styles.label}>Valid till</Text>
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

        <Field label="GMP certificate no." grow="wide">
          <TextInput
            value={gmpCertificateNo}
            onChangeText={setGmpCertificateNo}
            placeholder="e.g. GMP/UP/2026/789"
            placeholderTextColor={colors.text.muted}
          />
        </Field>

        <View style={styles.field}>
          <Text style={styles.label}>GMP valid till</Text>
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

  {/* TDS / TCS Card */}
  <View style={styles.card}>
    <View style={styles.cardHeader}>
      <Ionicons name="receipt-outline" size={18} color={colors.primary} />
      <Text style={styles.cardTitle}>Tax Deducted and Collected at Source</Text>
    </View>
    <View style={[styles.cardContent, canEdit ? styles.editable : styles.locked]}>
      <View style={styles.gatewayHeader}>
        <Text style={styles.sectionTitle}>TDS / TCS</Text>
        <TouchableOpacity
          style={[styles.toggleBtn, tdsTcsEnabled && { backgroundColor: colors.success }]}
          onPress={() => canEdit && setTdsTcsEnabled(!tdsTcsEnabled)}
        >
          <Text style={[styles.gatewayState, { color: tdsTcsEnabled ? colors.onPrimary : colors.text.secondary }]}>
            {tdsTcsEnabled ? 'ENABLED' : 'DISABLED'}
          </Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.captionNote}>
        Off by default. Turn this on only if the firm deducts TDS on vendor bills or collects TCS on sales
        above the ₹50 lakh threshold. While it is off, no TDS or TCS is added to an invoice total.
      </Text>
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

            <Field label="Account number" required grow="wider">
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
                <Text style={styles.label}>Bank name</Text>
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
                <Text style={styles.label}>Branch name</Text>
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

              <Text style={styles.label}>QR code image</Text>
              <TouchableOpacity
                style={styles.qrUploadBtn}
                onPress={() => {
                  if (Platform.OS === 'web') {
                    const input = document.createElement('input');
                    input.type = 'file';
                    input.accept = 'image/png, image/jpeg, image/jpg';
                    input.onchange = (e: Event) => {
                      const target = e.target as HTMLInputElement;
                      if (!target.files) return;
                      const file = target.files[0];
                      if (file) {
                        setQrUploading(true);
                        const reader = new FileReader();
                        reader.onload = async (uploadEvent: ProgressEvent<FileReader>) => {
                          try {
                            const { url } = await api.uploadFile(String(uploadEvent.target?.result ?? ''), file.name);
                            setQrImageUrl(url);
                            setQrImageBase64('');
                            showToast('QR code image uploaded!', 'success');
                          } catch (err) {
                            showToast((err as Error).message || 'QR image upload failed.', 'error');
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
                    accessibilityRole="button"
                    accessibilityLabel="Clear QR code image"
                    onPress={() => {
                      confirm({
                        title: 'Clear QR image',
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
          <Field label="Razorpay key ID">
            <TextInput
              value={razorpayKeyId}
              onChangeText={setRazorpayKeyId}
              placeholder="e.g. rzp_live_xxxxxxxx"
              placeholderTextColor={colors.text.muted}
              autoCapitalize="none"
            />
          </Field>

          <Field label="Razorpay key secret">
            <TextInput
              value={razorpayKeySecret}
              onChangeText={setRazorpayKeySecret}
              placeholder="Enter secret key"
              placeholderTextColor={colors.text.muted}
              autoCapitalize="none"
              secureTextEntry
            />
          </Field>

          <Field label="Webhook secret (optional)">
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
  );
}
