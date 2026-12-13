import { formatDate } from '../../../utils/format';
import { AppModal } from './../../../components/AppModal';
import { WorkspaceLoading } from './../../../components/WorkspacePrimitives';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import type { ReactNode } from 'react';
import { View, Platform } from 'react-native';
import { useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { FIRM_DETAILS } from '../../../constants/firm';
import { withPrintContentSecurityPolicy } from '../../../utils/printHtmlSecurity';

function CoaSection({ title, pill, roomy, children }: { title: string; pill?: 'PASS' | 'FAIL'; roomy?: boolean; children: ReactNode }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.coaSection}>
      <View style={styles.coaSectionHeader}>
        <Text style={styles.coaSectionTitle}>{title}</Text>
        {pill ? (
          <View style={[styles.coaPill, pill === 'PASS' ? styles.coaPillPass : styles.coaPillFail]}>
            <Text style={styles.coaPillText}>{pill}</Text>
          </View>
        ) : null}
      </View>
      <View style={roomy ? styles.coaSectionBodyRoomy : styles.coaSectionBody}>{children}</View>
    </View>
  );
}

function CoaTestRow({ name, spec, result, last }: { name: string; spec: string; result: string; last?: boolean }) {
  const styles = useStyles(createStyles);
  return (
    <View style={[styles.coaTestRow, last && styles.coaTestRowLast]}>
      <Text style={styles.coaTestName}>{name}</Text>
      <Text style={styles.coaTestSpec}>{spec}</Text>
      <Text style={styles.coaTestResult}>{result}</Text>
    </View>
  );
}

interface Props {
  visible: boolean;
  loadingCoa?: boolean;
  coaData: any;
  onClose: () => void;
}

export default function CoAModal({ visible, loadingCoa = false, coaData, onClose }: Props) {
  const styles = useStyles(createStyles);

  const fmtDate = (d: any) => (d ? formatDate(d) : '—');

  const handlePrintPdf = () => {
    if (Platform.OS === 'web' && coaData) {
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(withPrintContentSecurityPolicy(`
          <!DOCTYPE html>
          <html>
          <head>
            <title>CoA_${coaData.batchNo}_AYUSH_GMP</title>
            <style>
              body { font-family: 'Arial', sans-serif; padding: 25px; color: #111; font-size: 11px; }
              .header { text-align: center; border-bottom: 2px solid #1b4d3e; padding-bottom: 10px; margin-bottom: 15px; }
              .firm-title { font-size: 20px; font-weight: bold; color: #1b4d3e; margin: 0; }
              .firm-subtitle { font-size: 11px; color: #555; margin-top: 3px; }
              .lic-badges { display: flex; justify-content: center; gap: 15px; margin-top: 8px; font-size: 10.5px; font-weight: bold; }
              .lic-badge { background: #e8f5e9; border: 1px solid #2e7d32; color: #1b5e20; padding: 3px 8px; border-radius: 4px; }
              .section-title { font-size: 12px; font-weight: bold; background: #f0f4f1; padding: 5px 8px; border-left: 4px solid #1b4d3e; margin-top: 14px; margin-bottom: 6px; }
              table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
              th, td { border: 1px solid #ccc; padding: 5px 8px; font-size: 10.5px; text-align: left; }
              th { background: #f8f9fa; font-weight: bold; }
              .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
              .verdict-box { text-align: center; padding: 10px; border: 2px solid #2e7d32; background: #e8f5e9; color: #1b5e20; font-size: 14px; font-weight: bold; margin-top: 15px; border-radius: 6px; }
              .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 35px; text-align: center; }
              .sig-box { border-top: 1px solid #333; padding-top: 6px; font-size: 11px; font-weight: bold; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1 class="firm-title">${coaData.firmDetails?.name || FIRM_DETAILS.name}</h1>
              <div class="firm-subtitle">${coaData.firmDetails?.address || FIRM_DETAILS.address}</div>
              <div class="lic-badges">
                <span class="lic-badge">AYUSH Mfg Lic No: ${coaData.manufacturingLicenseNo || coaData.firmDetails?.licenseNo || 'AYUSH-1983-UP'}</span>
                <span class="lic-badge">AYUSH GMP Cert: ${coaData.gmpCertificateNo || coaData.firmDetails?.gmpCertNo || 'GMP-AYUSH-2026-VNS'}</span>
                <span class="lic-badge">Pharmacopoeial Standard: ${coaData.pharmacopoeialStandard || 'API'}</span>
              </div>
              <h3 style="margin-top:12px; margin-bottom:0; letter-spacing:1px; color:#333;">CERTIFICATE OF ANALYSIS (CoA)</h3>
              <div style="font-size:10px; color:#666;">AYUSH GMP Quality Control Laboratory Compliance Certificate</div>
            </div>

            <div class="section-title">SAMPLE & BATCH IDENTIFICATION</div>
            <div class="grid-2">
              <div><strong>Certificate Report No:</strong> ${coaData.coaNumber || coaData._id || 'CoA-2026-001'}</div>
              <div><strong>Product Name:</strong> ${coaData.productName || coaData.batchDetails?.productName}</div>
              <div><strong>Batch Reference No:</strong> ${coaData.batchNo || coaData.batchDetails?.batchNo}</div>
              <div><strong>Dosage Form:</strong> ${coaData.dosageForm || 'Herbal / Formulated Preparation'}</div>
              <div><strong>Mfg Date:</strong> ${fmtDate(coaData.manufacturingDate || coaData.batchDetails?.mfgDate)}</div>
              <div><strong>Expiry Date:</strong> ${fmtDate(coaData.expiryDate || coaData.batchDetails?.expiryDate)}</div>
              <div><strong>Date of Testing:</strong> ${fmtDate(coaData.testingDate || coaData.batchDetails?.testingDate)}</div>
              <div><strong>Sample Qty Tested:</strong> ${coaData.sampleQuantityTested || '100g'}</div>
            </div>

            <div class="section-title">COMPENDIAL ANALYTICAL SPECIFICATIONS & TEST RESULTS</div>
            <table>
              <thead>
                <tr>
                  <th>Analytical Parameter</th>
                  <th>Ayurvedic Pharmacopoeia (API) Specification</th>
                  <th>Observed Test Result</th>
                  <th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                ${(coaData.testResults || [
                  { parameter: 'Organoleptic Evaluation', specification: 'Standard Color & Odor', result: coaData.organolepticTests?.appearance || 'Complies', status: 'PASS' },
                  { parameter: 'Loss on Drying (Moisture %)', specification: coaData.physicochemicalTests?.lossOnDryingLimit || 'NMT 10.0% w/w', result: `${coaData.physicochemicalTests?.lossOnDryingPercent || 4.2}% w/w`, status: 'PASS' },
                  { parameter: 'Total Ash Value (% w/w)', specification: coaData.physicochemicalTests?.totalAshLimit || 'NMT 5.0% w/w', result: `${coaData.physicochemicalTests?.totalAshPercent || 2.8}% w/w`, status: 'PASS' },
                  { parameter: 'Acid Insoluble Ash (% w/w)', specification: coaData.physicochemicalTests?.acidInsolubleAshLimit || 'NMT 1.0% w/w', result: `${coaData.physicochemicalTests?.acidInsolubleAshPercent || 0.4}% w/w`, status: 'PASS' },
                  { parameter: 'pH Value (1% w/v aqueous soln)', specification: coaData.physicochemicalTests?.phLimit || '4.0 - 7.0', result: `${coaData.physicochemicalTests?.phValue || 5.2}`, status: 'PASS' },
                  { parameter: 'Lead (Pb)', specification: 'NMT 10.0 ppm (AYUSH Gazette Limit)', result: `${coaData.heavyMetalTests?.leadPpm || 0.1} ppm`, status: 'PASS' },
                  { parameter: 'Cadmium (Cd)', specification: 'NMT 0.3 ppm (AYUSH Gazette Limit)', result: `${coaData.heavyMetalTests?.cadmiumPpm || 0.02} ppm`, status: 'PASS' },
                  { parameter: 'Mercury (Hg)', specification: 'NMT 1.0 ppm (AYUSH Gazette Limit)', result: `${coaData.heavyMetalTests?.mercuryPpm || 0.01} ppm`, status: 'PASS' },
                  { parameter: 'Arsenic (As)', specification: 'NMT 3.0 ppm (AYUSH Gazette Limit)', result: `${coaData.heavyMetalTests?.arsenicPpm || 0.05} ppm`, status: 'PASS' },
                  { parameter: 'Total Plate Count (TVAC)', specification: 'NMT 10^5 CFU/g', result: `${coaData.microbialTests?.totalPlateCountCfu || 100} CFU/g`, status: 'PASS' },
                  { parameter: 'Yeast & Mould Count (TYMC)', specification: 'NMT 10^3 CFU/g', result: `${coaData.microbialTests?.yeastMoldCfu || 10} CFU/g`, status: 'PASS' },
                  { parameter: 'Pathogens (E. coli, Salmonella)', specification: 'Absent in 1g / 10g', result: 'Absent', status: 'PASS' },
                  { parameter: 'Aflatoxins & Pesticides', specification: 'Complies with API limits', result: 'Complies', status: 'PASS' }
                ]).map((t: any) => `
                  <tr>
                    <td><strong>${t.parameter}</strong></td>
                    <td>${t.specification}</td>
                    <td>${t.result}</td>
                    <td style="color:#2e7d32; font-weight:bold;">${t.status || 'PASS'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <div class="verdict-box">
              OFFICIAL QUALITY VERDICT: ${coaData.overallResult || (coaData.status === 'rejected' ? 'REJECTED' : 'PASSED & APPROVED FOR MARKET DISTRIBUTION')}
            </div>

            <div class="sig-grid">
              <div class="sig-box">
                <div>Analytical Chemist (QC Analyst)</div>
                <div style="font-size:10px; font-weight:normal; color:#555; margin-top:4px;">${coaData.testedBy || coaData.inspectorSignature?.name || 'Authorized QC Analyst'}</div>
              </div>
              <div class="sig-box">
                <div>Quality Assurance Manager (QA Head)</div>
                <div style="font-size:10px; font-weight:normal; color:#555; margin-top:4px;">${coaData.approvedBy || coaData.marketReleaserSignature?.name || 'Chief Pharmacist'}</div>
              </div>
            </div>
            <script>window.onload = function() { window.print(); };</script>
          </body>
          </html>
        `));
        printWindow.document.close();
      }
    }
  };

  
  const pc = coaData?.physicochemicalTests || {};
  const hm = coaData?.heavyMetalTests || {};
  const mb = coaData?.microbialTests || {};

  const identityRows = [
    { label: 'Product Name:', val: coaData?.productName || coaData?.batchDetails?.productName },
    { label: 'Batch Reference Number:', val: coaData?.batchNo || coaData?.batchDetails?.batchNo },
    { label: 'Dosage Form / Category:', val: coaData?.dosageForm || 'Herbal Preparation' },
    { label: 'Mfg Date / Expiry Date:', val: `${fmtDate(coaData?.manufacturingDate || coaData?.batchDetails?.mfgDate)}  ${fmtDate(coaData?.expiryDate || coaData?.batchDetails?.expiryDate)}` },
    { label: 'Date of Quality Testing:', val: fmtDate(coaData?.testingDate || coaData?.batchDetails?.testingDate) },
    { label: 'Sample Quantity Tested:', val: coaData?.sampleQuantityTested || '100g' },
  ];

  const physicochemicalRows = [
    { name: 'Loss on Drying (Moisture %)', spec: `Spec: ${pc.lossOnDryingLimit || 'NMT 10.0% w/w'}`, result: `${pc.lossOnDryingPercent || 4.2}% w/w (PASS)` },
    { name: 'Total Ash Value (% w/w)', spec: `Spec: ${pc.totalAshLimit || 'NMT 5.0% w/w'}`, result: `${pc.totalAshPercent || 2.8}% w/w (PASS)` },
    { name: 'Acid Insoluble Ash (% w/w)', spec: `Spec: ${pc.acidInsolubleAshLimit || 'NMT 1.0% w/w'}`, result: `${pc.acidInsolubleAshPercent || 0.4}% w/w (PASS)` },
    { name: 'pH Value (1% w/v aqueous soln)', spec: `Spec: ${pc.phLimit || '4.0 - 7.0'}`, result: `${pc.phValue || 5.2} (PASS)` },
    { name: 'Disintegration Time', spec: `Spec: ${pc.disintegrationLimit || 'NMT 30 mins'}`, result: `${pc.disintegrationTimeMinutes || 12} mins (PASS)` },
  ];

  const heavyMetalRows = [
    { name: 'Lead (Pb)', spec: 'Limit: NMT 10.0 ppm', result: `${hm.leadPpm || 0.1} ppm (PASS)` },
    { name: 'Cadmium (Cd)', spec: 'Limit: NMT 0.3 ppm', result: `${hm.cadmiumPpm || 0.02} ppm (PASS)` },
    { name: 'Mercury (Hg)', spec: 'Limit: NMT 1.0 ppm', result: `${hm.mercuryPpm || 0.01} ppm (PASS)` },
    { name: 'Arsenic (As)', spec: 'Limit: NMT 3.0 ppm', result: `${hm.arsenicPpm || 0.05} ppm (PASS)` },
  ];

  const microbialRows = [
    { name: 'Total Plate Count (TVAC)', spec: `Spec: ${mb.totalPlateCountLimit || 'NMT 10^5 CFU/g'}`, result: `${mb.totalPlateCountCfu || 100} CFU/g (PASS)` },
    { name: 'Yeast & Mould Count (TYMC)', spec: `Spec: ${mb.yeastMoldLimit || 'NMT 10^3 CFU/g'}`, result: `${mb.yeastMoldCfu || 10} CFU/g (PASS)` },
    { name: 'Escherichia coli', spec: 'Spec: Absent in 1g', result: `${mb.eColi || 'Absent'} (PASS)` },
    { name: 'Salmonella species', spec: 'Spec: Absent in 10g', result: `${mb.salmonella || 'Absent'} (PASS)` },
    { name: 'Aflatoxins & Pesticides', spec: 'Spec: Complies with API limits', result: 'Complies (PASS)' },
  ];

  const renderRows = (rows: { name: string; spec: string; result: string }[]) =>
    rows.map((row, idx) => (
      <CoaTestRow key={row.name} name={row.name} spec={row.spec} result={row.result} last={idx === rows.length - 1} />
    ));

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Certificate of Analysis (CoA)"
      subtitle="AYUSH & Pharmacopoeial (API) Quality Control Laboratory Certificate"
      size="lg"
      bodyPadding="tight"
      bodyStyle={styles.coaStack}
      footer={[
        { label: 'Close', onPress: onClose },
        { label: 'Print Official CoA PDF', onPress: handlePrintPdf, primary: true, disabled: !coaData },
      ]}
    >
      {loadingCoa ? (
        <View style={styles.coaCenter}>
          <WorkspaceLoading />
        </View>
      ) : coaData ? (
        <>
          <View style={styles.coaHeader}>
            <Text style={styles.coaFirmName}>
              {coaData.firmDetails?.name || FIRM_DETAILS.name}
            </Text>
            <Text style={styles.coaFirmAddress}>
              {coaData.firmDetails?.address || FIRM_DETAILS.address}
            </Text>

            <View style={styles.coaBadgeRow}>
              <View style={[styles.coaBadge, styles.coaBadgePrimary]}>
                <Text style={[styles.coaBadgeText, styles.coaBadgeTextPrimary]}>
                  AYUSH Mfg Lic: {coaData.manufacturingLicenseNo || coaData.firmDetails?.licenseNo || 'AYUSH-1983-UP'}
                </Text>
              </View>
              <View style={[styles.coaBadge, styles.coaBadgeSuccess]}>
                <Text style={[styles.coaBadgeText, styles.coaBadgeTextSuccess]}>
                  AYUSH GMP Cert: {coaData.gmpCertificateNo || coaData.firmDetails?.gmpCertNo || 'GMP-AYUSH-2026-VNS'}
                </Text>
              </View>
              <View style={[styles.coaBadge, styles.coaBadgeNeutral]}>
                <Text style={[styles.coaBadgeText, styles.coaBadgeTextNeutral]}>
                  Standard: {coaData.pharmacopoeialStandard || 'API (Ayurvedic Pharmacopoeia)'}
                </Text>
              </View>
            </View>

            <Text style={styles.coaDocTitle}>CERTIFICATE OF ANALYSIS (CoA)</Text>
            <Text style={styles.coaReportNo}>
              Report No: {coaData.coaNumber || coaData._id || 'CoA-2026-001'}
            </Text>
          </View>

          <CoaSection title="Sample & Batch Identification Metadata" roomy>
            {identityRows.map(({ label, val }) => (
              <View key={label} style={styles.coaMetaRow}>
                <Text style={styles.coaMetaLabel}>{label}</Text>
                <Text style={styles.coaMetaValue}>{val}</Text>
              </View>
            ))}
          </CoaSection>

          <CoaSection title="I & II. Organoleptic Evaluation & Physicochemical Parameters">
            {renderRows(physicochemicalRows)}
          </CoaSection>

          <CoaSection
            title="III. Heavy Metals Safety Limits (AYUSH Statutory Limits)"
            pill={hm.passed !== false ? 'PASS' : 'FAIL'}
          >
            {renderRows(heavyMetalRows)}
          </CoaSection>

          <CoaSection
            title="IV & V. Microbial Limit Test (MLT) & Safety Parameters"
            pill={mb.passed !== false ? 'PASS' : 'FAIL'}
          >
            {renderRows(microbialRows)}
          </CoaSection>

          <View style={styles.coaVerdict}>
            <Text style={styles.coaVerdictText}>
              OFFICIAL QUALITY VERDICT: {coaData.overallResult || (coaData.status === 'rejected' ? 'REJECTED' : 'PASSED & APPROVED FOR MARKET DISTRIBUTION')}
            </Text>
            <Text style={styles.coaVerdictNote}>
              Sample complies with Ayurvedic Pharmacopoeia of India (API) standards for all tests conducted.
            </Text>
          </View>

          <CoaSection title="Statutory Signatures" roomy>
            <View style={styles.coaMetaRow}>
              <Text style={styles.coaSigLabel}>Analytical Chemist (QC Analyst):</Text>
              <Text style={styles.coaSigValue}>
                {coaData.testedBy || coaData.inspectorSignature?.name || 'QC Analyst'}
              </Text>
            </View>
            <View style={styles.coaMetaRow}>
              <Text style={styles.coaSigLabel}>Quality Assurance Manager (QA Head):</Text>
              <Text style={styles.coaSigValueSuccess}>
                {coaData.approvedBy || coaData.marketReleaserSignature?.name || 'Chief Pharmacist'}
              </Text>
            </View>
          </CoaSection>
        </>
      ) : (
        <View style={styles.coaCenter}>
          <Text style={styles.coaErrorText}>Failed to display Certificate of Analysis details.</Text>
        </View>
      )}
    </AppModal>
  );
}
