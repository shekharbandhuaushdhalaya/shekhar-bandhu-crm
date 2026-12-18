import { Platform, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { FormField } from '../../components/FormField';
import { withAlpha } from '../../constants/theme';
import { useTheme, useStyles } from '../../utils/themeContext';
import { createStyles } from './profileStyles';
import { Props } from './company/companyTabProps';
import { Field } from './company/CompanyField';
import { CompanyGeneralTab } from './company/CompanyGeneralTab';
import { WorkspaceButton } from '../../components/WorkspaceButton';



const COMPANY_SUB_TABS: ReadonlyArray<{
  id: 'general' | 'integrations' | 'billing';
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: 'general', label: 'General info', icon: 'business-outline' },
  { id: 'integrations', label: 'Integrations & AI', icon: 'logo-instagram' },
  { id: 'billing', label: 'Billing & server', icon: 'options-outline' },
];

export default function CompanySettingsTab(props: Props) {
  const {
    canEdit,
    challanPrefix,
    companyLoading,
    companySubTab,
    defaultGstRate,
    defaultTerms,
    geminiApiKey,
    handleRevertCompanyConfig,
    handleSaveCompanyConfig,
    handleSaveServerUrl,
    invoicePrefix,
    isDesktop,
    quotationPrefix,
    serverUrl,
    setChallanPrefix,
    setCompanySubTab,
    setDefaultGstRate,
    setDefaultTerms,
    setGeminiApiKey,
    setInvoicePrefix,
    setQuotationPrefix,
    setServerUrl,
    socialAccounts,
    toggleAccountConnection,
  } = props;
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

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
        {COMPANY_SUB_TABS.map(tab => (
          <TouchableOpacity
            key={tab.id}
            style={[styles.subTab, companySubTab === tab.id && styles.subTabActive]}
            onPress={() => setCompanySubTab(tab.id)}
          >
            <Ionicons name={tab.icon} size={14} color={companySubTab === tab.id ? colors.primary : colors.text.secondary} />
            <Text style={[styles.subTabText, companySubTab === tab.id && styles.subTabTextActive]} numberOfLines={1}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {companySubTab === 'general' && <CompanyGeneralTab {...props} />}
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
                      <View style={[styles.socialIcon, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(acc.color, 0.082) }]}>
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

              <Text style={styles.label}>Google gemini API key</Text>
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
              <Text style={styles.cardTitle}>App server settings</Text>
            </View>
            <View style={styles.cardContent}>
              <Text style={styles.label}>Base API server URL</Text>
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
                <WorkspaceButton label="Save link" onPress={handleSaveServerUrl} variant="primary" icon="save-outline" />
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
                <Field label="Invoice prefix">
                  <TextInput
                    value={invoicePrefix}
                    onChangeText={setInvoicePrefix}
                    placeholder="e.g. SB"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>
                <Field label="Quotation prefix" grow="indented">
                  <TextInput
                    value={quotationPrefix}
                    onChangeText={setQuotationPrefix}
                    placeholder="e.g. QT"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>
              </View>

              <View style={styles.rowInputs}>
                <Field label="Challan prefix">
                  <TextInput
                    value={challanPrefix}
                    onChangeText={setChallanPrefix}
                    placeholder="e.g. CH"
                    placeholderTextColor={colors.text.muted}
                  />
                </Field>
                <Field label="Default GST slab (%)" grow="indented">
                  <TextInput
                    value={defaultGstRate}
                    onChangeText={setDefaultGstRate}
                    placeholder="e.g. 18"
                    placeholderTextColor={colors.text.muted}
                    keyboardType="numeric"
                  />
                </Field>
              </View>

              <FormField label="Invoice terms & conditions">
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
          <WorkspaceButton label="Update global settings" onPress={handleSaveCompanyConfig} variant="primary" color={colors.success} icon="cloud-upload-outline" disabled={companyLoading} />

          <WorkspaceButton label="Revert changes" onPress={handleRevertCompanyConfig} variant="secondary" icon="refresh-outline" disabled={companyLoading} />
        </View>
      )}
    </View>
  );
}
