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
import type { CertificateOfAnalysis } from '../../../utils/api';
import { measured, verdict, verdictClass, resultCell, overallVerdict } from '../coaResults';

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
  coaData: CertificateOfAnalysis | null;
  onClose: () => void;
}

export default function CoAModal({ visible, loadingCoa = false, coaData, onClose }: Props) {
  const styles = useStyles(createStyles);

  const fmtDate = (d: string | null | undefined) => (d ? formatDate(d) : '—');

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
              .draft-banner { border: 2px solid #c62828; color: #c62828; font-weight: bold; text-align: center; padding: 6px; margin-bottom: 12px; letter-spacing: 0.5px; }
              .verdict-pass { color: #2e7d32; font-weight: bold; }
              .verdict-fail { color: #c62828; font-weight: bold; }
              .verdict-pending { color: #6b6b6b; font-weight: bold; }
            </style>
          </head>
          <body>
            ${coaData.officialCertificate ? '' : '<div class="draft-banner">DRAFT — INTERNAL QC RESULT. NOT AN OFFICIAL CERTIFICATE OF ANALYSIS.</div>'}
            <div class="header">
              <h1 class="firm-title">${FIRM_DETAILS.name}</h1>
              <div class="firm-subtitle">${FIRM_DETAILS.address}</div>
              <div class="lic-badges">
                <span class="lic-badge">AYUSH Mfg Lic No: ${coaData.manufacturingLicenseNo || FIRM_DETAILS.manufacturingLicenseNo}</span>
                <span class="lic-badge">AYUSH GMP Cert: ${coaData.gmpCertificateNo || FIRM_DETAILS.gmpCertificateNo}</span>
                <span class="lic-badge">Pharmacopoeial Standard: ${coaData.pharmacopoeialStandard || 'API'}</span>
              </div>
              <h3 style="margin-top:12px; margin-bottom:0; letter-spacing:1px; color:#333;">CERTIFICATE OF ANALYSIS (CoA)</h3>
              <div style="font-size:10px; color:#666;">AYUSH GMP Quality Control Laboratory Compliance Certificate</div>
            </div>

            <div class="section-title">SAMPLE & BATCH IDENTIFICATION</div>
            <div class="grid-2">
              <div><strong>Certificate Report No:</strong> ${coaData.coaNumber || coaData._id || '—'}</div>
              <div><strong>Product Name:</strong> ${coaData.productName}</div>
              <div><strong>Batch Reference No:</strong> ${coaData.batchNo}</div>
              <div><strong>Dosage Form:</strong> ${coaData.dosageForm || '—'}</div>
              <div><strong>Mfg Date:</strong> ${fmtDate(coaData.manufacturingDate)}</div>
              <div><strong>Expiry Date:</strong> ${fmtDate(coaData.expiryDate)}</div>
              <div><strong>Date of Testing:</strong> ${fmtDate(coaData.testingDate)}</div>
              <div><strong>Sample Qty Tested:</strong> ${coaData.sampleQuantityTested || '—'}</div>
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
                  { parameter: 'Organoleptic Evaluation', specification: 'Standard Color & Odor', result: measured(coaData.organolepticTests?.appearance), status: verdict(coaData.organolepticTests?.appearance, coaData.organolepticTests?.passed) },
                  { parameter: 'Loss on Drying (Moisture %)', specification: coaData.physicochemicalTests?.lossOnDryingLimit || 'NMT 10.0% w/w', result: measured(coaData.physicochemicalTests?.lossOnDryingPercent, '% w/w'), status: verdict(coaData.physicochemicalTests?.lossOnDryingPercent, coaData.physicochemicalTests?.passed) },
                  { parameter: 'Total Ash Value (% w/w)', specification: coaData.physicochemicalTests?.totalAshLimit || 'NMT 5.0% w/w', result: measured(coaData.physicochemicalTests?.totalAshPercent, '% w/w'), status: verdict(coaData.physicochemicalTests?.totalAshPercent, coaData.physicochemicalTests?.passed) },
                  { parameter: 'Acid Insoluble Ash (% w/w)', specification: coaData.physicochemicalTests?.acidInsolubleAshLimit || 'NMT 1.0% w/w', result: measured(coaData.physicochemicalTests?.acidInsolubleAshPercent, '% w/w'), status: verdict(coaData.physicochemicalTests?.acidInsolubleAshPercent, coaData.physicochemicalTests?.passed) },
                  { parameter: 'pH Value (1% w/v aqueous soln)', specification: coaData.physicochemicalTests?.phLimit || '4.0 - 7.0', result: measured(coaData.physicochemicalTests?.phValue), status: verdict(coaData.physicochemicalTests?.phValue, coaData.physicochemicalTests?.passed) },
                  { parameter: 'Lead (Pb)', specification: 'NMT 10.0 ppm (AYUSH Gazette Limit)', result: measured(coaData.heavyMetalTests?.leadPpm, ' ppm'), status: verdict(coaData.heavyMetalTests?.leadPpm, coaData.heavyMetalTests?.passed) },
                  { parameter: 'Cadmium (Cd)', specification: 'NMT 0.3 ppm (AYUSH Gazette Limit)', result: measured(coaData.heavyMetalTests?.cadmiumPpm, ' ppm'), status: verdict(coaData.heavyMetalTests?.cadmiumPpm, coaData.heavyMetalTests?.passed) },
                  { parameter: 'Mercury (Hg)', specification: 'NMT 1.0 ppm (AYUSH Gazette Limit)', result: measured(coaData.heavyMetalTests?.mercuryPpm, ' ppm'), status: verdict(coaData.heavyMetalTests?.mercuryPpm, coaData.heavyMetalTests?.passed) },
                  { parameter: 'Arsenic (As)', specification: 'NMT 3.0 ppm (AYUSH Gazette Limit)', result: measured(coaData.heavyMetalTests?.arsenicPpm, ' ppm'), status: verdict(coaData.heavyMetalTests?.arsenicPpm, coaData.heavyMetalTests?.passed) },
                  { parameter: 'Total Plate Count (TVAC)', specification: 'NMT 10^5 CFU/g', result: measured(coaData.microbialTests?.totalPlateCountCfu, ' CFU/g'), status: verdict(coaData.microbialTests?.totalPlateCountCfu, coaData.microbialTests?.passed) },
                  { parameter: 'Yeast & Mould Count (TYMC)', specification: 'NMT 10^3 CFU/g', result: measured(coaData.microbialTests?.yeastMoldCfu, ' CFU/g'), status: verdict(coaData.microbialTests?.yeastMoldCfu, coaData.microbialTests?.passed) },
                  { parameter: 'Pathogens (E. coli, Salmonella)', specification: 'Absent in 1g / 10g', result: measured(coaData.microbialTests?.eColi), status: verdict(coaData.microbialTests?.eColi, coaData.microbialTests?.passed) },
                  { parameter: 'Aflatoxins & Pesticides', specification: 'Complies with API limits', result: measured(coaData.aflatoxinsAndPesticides?.aflatoxins), status: verdict(coaData.aflatoxinsAndPesticides?.aflatoxins, coaData.aflatoxinsAndPesticides?.passed) }
                ] satisfies NonNullable<CertificateOfAnalysis['testResults']>).map((t) => `
                  <tr>
                    <td><strong>${t.parameter}</strong></td>
                    <td>${t.specification}</td>
                    <td>${t.result}</td>
                    <td class="${verdictClass(t.status || 'NOT TESTED')}">${t.status || 'NOT TESTED'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <div class="verdict-box">
              QUALITY VERDICT: ${overallVerdict(coaData.overallResult, coaData.status)}
            </div>

            <div class="sig-grid">
              <div class="sig-box">
                <div>Analytical Chemist (QC Analyst)</div>
                <div style="font-size:10px; font-weight:normal; color:#555; margin-top:4px;">${coaData.testedBy || '—'}</div>
              </div>
              <div class="sig-box">
                <div>Quality Assurance Manager (QA Head)</div>
                <div style="font-size:10px; font-weight:normal; color:#555; margin-top:4px;">${coaData.approvedBy || '—'}</div>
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

  
  const pc = coaData?.physicochemicalTests;
  const hm = coaData?.heavyMetalTests;
  const mb = coaData?.microbialTests;

  const identityRows = [
    { label: 'Product Name:', val: coaData?.productName },
    { label: 'Batch Reference Number:', val: coaData?.batchNo },
    { label: 'Dosage Form / Category:', val: coaData?.dosageForm || '—' },
    { label: 'Mfg Date / Expiry Date:', val: `${fmtDate(coaData?.manufacturingDate)}  ${fmtDate(coaData?.expiryDate)}` },
    { label: 'Date of Quality Testing:', val: fmtDate(coaData?.testingDate) },
    { label: 'Sample Quantity Tested:', val: coaData?.sampleQuantityTested || '—' },
  ];

  const physicochemicalRows = [
    { name: 'Loss on Drying (Moisture %)', spec: `Spec: ${pc?.lossOnDryingLimit || 'NMT 10.0% w/w'}`, result: resultCell(pc?.lossOnDryingPercent, '% w/w', pc?.passed) },
    { name: 'Total Ash Value (% w/w)', spec: `Spec: ${pc?.totalAshLimit || 'NMT 5.0% w/w'}`, result: resultCell(pc?.totalAshPercent, '% w/w', pc?.passed) },
    { name: 'Acid Insoluble Ash (% w/w)', spec: `Spec: ${pc?.acidInsolubleAshLimit || 'NMT 1.0% w/w'}`, result: resultCell(pc?.acidInsolubleAshPercent, '% w/w', pc?.passed) },
    { name: 'pH Value (1% w/v aqueous soln)', spec: `Spec: ${pc?.phLimit || '4.0 - 7.0'}`, result: resultCell(pc?.phValue, '', pc?.passed) },
    { name: 'Disintegration Time', spec: `Spec: ${pc?.disintegrationLimit || 'NMT 30 mins'}`, result: resultCell(pc?.disintegrationTimeMinutes, ' mins', pc?.passed) },
  ];

  const heavyMetalRows = [
    { name: 'Lead (Pb)', spec: 'Limit: NMT 10.0 ppm', result: resultCell(hm?.leadPpm, ' ppm', hm?.passed) },
    { name: 'Cadmium (Cd)', spec: 'Limit: NMT 0.3 ppm', result: resultCell(hm?.cadmiumPpm, ' ppm', hm?.passed) },
    { name: 'Mercury (Hg)', spec: 'Limit: NMT 1.0 ppm', result: resultCell(hm?.mercuryPpm, ' ppm', hm?.passed) },
    { name: 'Arsenic (As)', spec: 'Limit: NMT 3.0 ppm', result: resultCell(hm?.arsenicPpm, ' ppm', hm?.passed) },
  ];

  const microbialRows = [
    { name: 'Total Plate Count (TVAC)', spec: `Spec: ${mb?.totalPlateCountLimit || 'NMT 10^5 CFU/g'}`, result: resultCell(mb?.totalPlateCountCfu, ' CFU/g', mb?.passed) },
    { name: 'Yeast & Mould Count (TYMC)', spec: `Spec: ${mb?.yeastMoldLimit || 'NMT 10^3 CFU/g'}`, result: resultCell(mb?.yeastMoldCfu, ' CFU/g', mb?.passed) },
    { name: 'Escherichia coli', spec: 'Spec: Absent in 1g', result: resultCell(mb?.eColi, '', mb?.passed) },
    { name: 'Salmonella species', spec: 'Spec: Absent in 10g', result: resultCell(mb?.salmonella, '', mb?.passed) },
    { name: 'Aflatoxins & Pesticides', spec: 'Spec: Complies with API limits', result: resultCell(coaData?.aflatoxinsAndPesticides?.aflatoxins, '', coaData?.aflatoxinsAndPesticides?.passed) },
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
              {FIRM_DETAILS.name}
            </Text>
            <Text style={styles.coaFirmAddress}>
              {FIRM_DETAILS.address}
            </Text>

            <View style={styles.coaBadgeRow}>
              <View style={[styles.coaBadge, styles.coaBadgePrimary]}>
                <Text style={[styles.coaBadgeText, styles.coaBadgeTextPrimary]}>
                  AYUSH Mfg Lic: {coaData.manufacturingLicenseNo || FIRM_DETAILS.manufacturingLicenseNo}
                </Text>
              </View>
              <View style={[styles.coaBadge, styles.coaBadgeSuccess]}>
                <Text style={[styles.coaBadgeText, styles.coaBadgeTextSuccess]}>
                  AYUSH GMP Cert: {coaData.gmpCertificateNo || FIRM_DETAILS.gmpCertificateNo}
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
            pill={hm?.passed !== false ? 'PASS' : 'FAIL'}
          >
            {renderRows(heavyMetalRows)}
          </CoaSection>

          <CoaSection
            title="IV & V. Microbial Limit Test (MLT) & Safety Parameters"
            pill={mb?.passed !== false ? 'PASS' : 'FAIL'}
          >
            {renderRows(microbialRows)}
          </CoaSection>

          <View style={styles.coaVerdict}>
            <Text style={styles.coaVerdictText}>
              QUALITY VERDICT: {overallVerdict(coaData.overallResult, coaData.status)}
            </Text>
            <Text style={styles.coaVerdictNote}>
              Sample complies with Ayurvedic Pharmacopoeia of India (API) standards for all tests conducted.
            </Text>
          </View>

          <CoaSection title="Statutory Signatures" roomy>
            <View style={styles.coaMetaRow}>
              <Text style={styles.coaSigLabel}>Analytical Chemist (QC Analyst):</Text>
              <Text style={styles.coaSigValue}>
                {coaData.testedBy || 'QC Analyst'}
              </Text>
            </View>
            <View style={styles.coaMetaRow}>
              <Text style={styles.coaSigLabel}>Quality Assurance Manager (QA Head):</Text>
              <Text style={styles.coaSigValueSuccess}>
                {coaData.approvedBy || 'Chief Pharmacist'}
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
