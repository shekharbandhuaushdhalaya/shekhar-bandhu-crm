import { useState } from 'react';
import { api } from '../../utils/api';
import { authStorage } from '../../utils/storage';
import { isCompleteIfsc, lookupIfsc } from '../../utils/lookup';
import { updateActiveFirmDetails } from '../../constants/firm';
import type { ShowToast } from '../../utils/ToastContext';
import { logger } from '../../utils/logger';

export type CompanyConfig = Partial<{
  firmName: string; firmAddress: string; firmEmail: string; firmPhone: string; firmGstin: string;
  bankName: string; bankAccountNo: string; bankIfsc: string; bankBranch: string; bankUpi: string;
  invoicePrefix: string; quotationPrefix: string; challanPrefix: string; dispatchPrefix: string;
  defaultTerms: string; defaultGstRate: number;
  signatureBase64: string; signatureUrl: string; qrImageBase64: string; qrImageUrl: string;
  dscSignatoryName: string; dscCertificateName: string;
  paymentGatewayEnabled: boolean;
  tdsTcsEnabled: boolean;
  razorpayKeyId: string; razorpayKeySecret: string; razorpayWebhookSecret: string; geminiApiKey: string;
  manufacturingLicenseNo: string; gmpCertificateNo: string; licenseValidTill: string | null; gmpValidTill: string | null;
}>;

type Params = { showToast: ShowToast; initial: CompanyConfig | null };

export function useCompanyConfig({ showToast, initial }: Params) {
  const [firmName, setFirmName] = useState(initial?.firmName || '');
  const [firmAddress, setFirmAddress] = useState(initial?.firmAddress || '');
  const [firmEmail, setFirmEmail] = useState(initial?.firmEmail || '');
  const [firmPhone, setFirmPhone] = useState(initial?.firmPhone || '');
  const [firmGstin, setFirmGstin] = useState(initial?.firmGstin || '');

  const [bankName, setBankName] = useState(initial?.bankName || '');
  const [bankAccountNo, setBankAccountNo] = useState(initial?.bankAccountNo || '');
  const [bankIfsc, setBankIfsc] = useState(initial?.bankIfsc || '');
  const [bankBranch, setBankBranch] = useState(initial?.bankBranch || '');
  const [bankUpi, setBankUpi] = useState(initial?.bankUpi || '');
  const [loadingIfsc, setLoadingIfsc] = useState(false);

  const [invoicePrefix, setInvoicePrefix] = useState(initial?.invoicePrefix || '');
  const [quotationPrefix, setQuotationPrefix] = useState(initial?.quotationPrefix || '');
  const [challanPrefix, setChallanPrefix] = useState(initial?.challanPrefix || '');
  const [dispatchPrefix, setDispatchPrefix] = useState(initial?.dispatchPrefix || '');
  const [defaultTerms, setDefaultTerms] = useState(initial?.defaultTerms || '');
  const [defaultGstRate, setDefaultGstRate] = useState(initial?.defaultGstRate ? String(initial.defaultGstRate) : '18');

  const [signatureBase64, setSignatureBase64] = useState(initial?.signatureBase64 || '');
  const [signatureUrl, setSignatureUrl] = useState(initial?.signatureUrl || '');
  const [signatureUploading, setSignatureUploading] = useState(false);
  const [qrImageBase64, setQrImageBase64] = useState(initial?.qrImageBase64 || '');
  const [qrImageUrl, setQrImageUrl] = useState(initial?.qrImageUrl || '');
  const [qrUploading, setQrUploading] = useState(false);
  const [dscSignatoryName, setDscSignatoryName] = useState(initial?.dscSignatoryName || 'Authorised Representative');
  const [dscCertificateName, setDscCertificateName] = useState(initial?.dscCertificateName || 'eMudhra / Class 3 DSC');

  const [paymentGatewayEnabled, setPaymentGatewayEnabled] = useState(initial?.paymentGatewayEnabled || false);
  const [tdsTcsEnabled, setTdsTcsEnabled] = useState(initial?.tdsTcsEnabled === true);
  const [razorpayKeyId, setRazorpayKeyId] = useState(initial?.razorpayKeyId || '');
  const [razorpayKeySecret, setRazorpayKeySecret] = useState(initial?.razorpayKeySecret || '');
  const [razorpayWebhookSecret, setRazorpayWebhookSecret] = useState(initial?.razorpayWebhookSecret || '');
  const [geminiApiKey, setGeminiApiKey] = useState(initial?.geminiApiKey || '');

  const [manufacturingLicenseNo, setManufacturingLicenseNo] = useState(initial?.manufacturingLicenseNo || '');
  const [gmpCertificateNo, setGmpCertificateNo] = useState(initial?.gmpCertificateNo || '');
  const [licenseValidTill, setLicenseValidTill] = useState(initial?.licenseValidTill ? initial.licenseValidTill.split('T')[0] : '');
  const [gmpValidTill, setGmpValidTill] = useState(initial?.gmpValidTill ? initial.gmpValidTill.split('T')[0] : '');
  const [companyLoading, setCompanyLoading] = useState(false);

  const loadCompanyConfig = async () => {
    try {
      const config = await api.getSystemSettings() as CompanyConfig | null;
      if (!config) return;
      setFirmName(config.firmName || '');
      setFirmAddress(config.firmAddress || '');
      setFirmEmail(config.firmEmail || '');
      setFirmPhone(config.firmPhone || '');
      setFirmGstin(config.firmGstin || '');
      setBankName(config.bankName || '');
      setBankAccountNo(config.bankAccountNo || '');
      setBankIfsc(config.bankIfsc || '');
      setBankBranch(config.bankBranch || '');
      setBankUpi(config.bankUpi || '');
      setInvoicePrefix(config.invoicePrefix || '');
      setQuotationPrefix(config.quotationPrefix || '');
      setChallanPrefix(config.challanPrefix || '');
      setDispatchPrefix(config.dispatchPrefix || '');
      setDefaultTerms(config.defaultTerms || '');
      setDefaultGstRate(config.defaultGstRate ? config.defaultGstRate.toString() : '18');
      setSignatureBase64(config.signatureBase64 || '');
      setSignatureUrl(config.signatureUrl || '');
      setQrImageBase64(config.qrImageBase64 || '');
      setQrImageUrl(config.qrImageUrl || '');
      setDscSignatoryName(config.dscSignatoryName || 'Authorised Representative');
      setDscCertificateName(config.dscCertificateName || 'eMudhra / Class 3 DSC');
      setPaymentGatewayEnabled(config.paymentGatewayEnabled || false);
      setTdsTcsEnabled(config.tdsTcsEnabled === true);
      setRazorpayKeyId(config.razorpayKeyId || '');
      setRazorpayKeySecret(config.razorpayKeySecret || '');
      setRazorpayWebhookSecret(config.razorpayWebhookSecret || '');
      setGeminiApiKey(config.geminiApiKey || '');
      setManufacturingLicenseNo(config.manufacturingLicenseNo || '');
      setGmpCertificateNo(config.gmpCertificateNo || '');
      setLicenseValidTill(config.licenseValidTill ? config.licenseValidTill.split('T')[0] : '');
      setGmpValidTill(config.gmpValidTill ? config.gmpValidTill.split('T')[0] : '');

      updateActiveFirmDetails(config as Parameters<typeof updateActiveFirmDetails>[0]);
    } catch (error) {
      logger.error('Failed to load company configuration:', error);
    }
  };

  const handleIfscChange = async (val: string) => {
    setBankIfsc(val.toUpperCase());
    if (!isCompleteIfsc(val)) return;
    setLoadingIfsc(true);
    try {
      const result = await lookupIfsc(val);
      if (!result) {
        showToast('Could not look up this IFSC. Enter the bank details manually.', 'warning');
        return;
      }
      if (result.bankName) setBankName(result.bankName);
      if (result.branch) setBankBranch(result.branch);
    } finally {
      setLoadingIfsc(false);
    }
  };

  const handleSaveCompanyConfig = async () => {
    if (!firmName.trim()) {
      showToast('Firm name is required.', 'error');
      return;
    }
    setCompanyLoading(true);
    try {
      const payload = {
        key: 'company_config',
        firmName: firmName.trim(),
        firmAddress: firmAddress.trim(),
        firmEmail: (firmEmail.trim() && firmEmail.includes('@')) ? firmEmail.trim() : 'info@shekharbandhuaushdhalaya.in',
        firmPhone: firmPhone.trim(),
        firmGstin: firmGstin.trim().toUpperCase(),
        bankName: bankName.trim(),
        bankAccountNo: bankAccountNo.trim(),
        bankIfsc: bankIfsc.trim().toUpperCase(),
        bankBranch: bankBranch.trim(),
        bankUpi: bankUpi.trim(),
        invoicePrefix: invoicePrefix.trim(),
        quotationPrefix: quotationPrefix.trim(),
        challanPrefix: challanPrefix.trim(),
        dispatchPrefix: dispatchPrefix.trim(),
        defaultTerms: defaultTerms.trim(),
        defaultGstRate: Number(defaultGstRate) || 18,
        signatureBase64,
        signatureUrl,
        qrImageBase64,
        qrImageUrl,
        dscSignatoryName: dscSignatoryName.trim(),
        dscCertificateName: dscCertificateName.trim(),
        paymentGatewayEnabled,
        tdsTcsEnabled,
        razorpayKeyId: razorpayKeyId.trim(),
        razorpayKeySecret: razorpayKeySecret.trim(),
        razorpayWebhookSecret: razorpayWebhookSecret.trim(),
        geminiApiKey: geminiApiKey.trim(),
        manufacturingLicenseNo: manufacturingLicenseNo.trim(),
        gmpCertificateNo: gmpCertificateNo.trim(),
        licenseValidTill: licenseValidTill || null,
        gmpValidTill: gmpValidTill || null,
      };
      const body = { ...payload, value: { ...payload } };

      const updated = await api.updateSystemSettings(body);
      await authStorage.setItem('vp_crm_firm_settings', JSON.stringify(updated));
      updateActiveFirmDetails(updated);
      showToast('Company settings saved successfully!', 'success');
    } catch (error: unknown) {
      const failure = error as { message?: string; issues?: { path?: string; message?: string }[] };
      let message = failure?.message || 'Failed to save company settings.';
      if (Array.isArray(failure?.issues) && failure.issues.length > 0) {
        message = `Validation failed: ${failure.issues.map(i => `${i.path}: ${i.message}`).join(', ')}`;
      }
      showToast(message, 'error');
    } finally {
      setCompanyLoading(false);
    }
  };

  const handleRevertCompanyConfig = async () => {
    try {
      setCompanyLoading(true);
      await loadCompanyConfig();
      showToast('Changes reverted to saved database settings.', 'info');
    } finally {
      setCompanyLoading(false);
    }
  };

  return {
    firmName, setFirmName,
    firmAddress, setFirmAddress,
    firmEmail, setFirmEmail,
    firmPhone, setFirmPhone,
    firmGstin, setFirmGstin,
    bankName, setBankName,
    bankAccountNo, setBankAccountNo,
    bankIfsc, setBankIfsc,
    bankBranch, setBankBranch,
    bankUpi, setBankUpi,
    loadingIfsc,
    invoicePrefix, setInvoicePrefix,
    quotationPrefix, setQuotationPrefix,
    challanPrefix, setChallanPrefix,
    dispatchPrefix, setDispatchPrefix,
    defaultTerms, setDefaultTerms,
    defaultGstRate, setDefaultGstRate,
    signatureBase64, setSignatureBase64,
    signatureUrl, setSignatureUrl,
    signatureUploading, setSignatureUploading,
    qrImageBase64, setQrImageBase64,
    qrImageUrl, setQrImageUrl,
    qrUploading, setQrUploading,
    dscSignatoryName, setDscSignatoryName,
    dscCertificateName, setDscCertificateName,
    paymentGatewayEnabled, setPaymentGatewayEnabled,
    tdsTcsEnabled, setTdsTcsEnabled,
    razorpayKeyId, setRazorpayKeyId,
    razorpayKeySecret, setRazorpayKeySecret,
    razorpayWebhookSecret, setRazorpayWebhookSecret,
    geminiApiKey, setGeminiApiKey,
    manufacturingLicenseNo, setManufacturingLicenseNo,
    gmpCertificateNo, setGmpCertificateNo,
    licenseValidTill, setLicenseValidTill,
    gmpValidTill, setGmpValidTill,
    companyLoading,
    loadCompanyConfig,
    handleIfscChange,
    handleSaveCompanyConfig,
    handleRevertCompanyConfig,
  };
}
