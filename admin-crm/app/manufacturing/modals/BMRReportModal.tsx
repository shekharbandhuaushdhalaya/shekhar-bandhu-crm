import { WorkspaceLoading } from './../../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import { Typography } from './../../../constants/theme';
import React from 'react';
import { View, Modal, ScrollView, Pressable, ActivityIndicator, Platform, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { FIRM_DETAILS } from '../../../constants/firm';
import { escapePrintHtml, getSafePrintImageUrl } from '../../../utils/printHtmlSecurity';
import { Radius, Spacing } from '../../../constants/theme';

interface Props {
  visible: boolean;
  loadingBmr: boolean;
  bmrReport: any;
  onClose: () => void;
  onPrint: () => void;
}

export default function BMRReportModal({ visible, loadingBmr, bmrReport, onClose, onPrint }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const fmtDate = (d: any) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');
  const fmtDateTime = (d: any) =>
    d ? new Date(d).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  const handlePrintPdf = () => {
    if (bmrReport) {
      const header = bmrReport.organizationDetails || bmrReport.ayushHeader || {};
      const manufacturingLineClearance = (bmrReport.lineClearance || []).find((record: any) => record.phase === 'manufacturing' && record.cleared === true);
      const qrImageDataUrl = getSafePrintImageUrl(bmrReport.batchVerificationQr?.qrImageDataUrl);
      const html = `
          <!DOCTYPE html>
          <html>
          <head>
            <title>INTERNAL_BMR_${escapePrintHtml(bmrReport.batchNo)}</title>
            <style>
              body { font-family: 'Arial', sans-serif; padding: 20px; color: #111; font-size: 12px; }
              .header { text-align: center; border-bottom: 2px solid #1b4d3e; padding-bottom: 10px; margin-bottom: 15px; }
              .firm-title { font-size: 20px; font-weight: bold; color: #1b4d3e; margin: 0; }
              .firm-subtitle { font-size: 11px; color: #555; margin-top: 3px; }
              .lic-badges { display: flex; justify-content: center; gap: 15px; margin-top: 8px; font-size: 11px; font-weight: bold; }
              .lic-badge { background: #e8f5e9; border: 1px solid #2e7d32; color: #1b5e20; padding: 3px 8px; border-radius: 4px; }
              .section-title { font-size: 13px; font-weight: bold; background: #f0f4f1; padding: 6px 10px; border-left: 4px solid #1b4d3e; margin-top: 15px; margin-bottom: 8px; }
              table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
              th, td { border: 1px solid #ccc; padding: 6px 8px; font-size: 11px; text-align: left; }
              th { background: #f8f9fa; font-weight: bold; }
              .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
              .sig-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 15px; margin-top: 30px; text-align: center; }
              .sig-box { border-top: 1px solid #333; padding-top: 6px; font-size: 11px; font-weight: bold; }
              .badge-e1 { background: #ffebee; color: #c62828; border: 1px solid #ef5350; padding: 1px 4px; border-radius: 3px; font-size: 9px; font-weight: bold; }
              .qr-label { display:flex; align-items:center; gap:16px; border:2px solid #1b4d3e; padding:12px; margin:18px 0; page-break-inside:avoid; }
              .qr-label img { width:120px; height:120px; object-fit:contain; }
              .qr-title { font-size:14px; font-weight:bold; color:#1b4d3e; margin-bottom:6px; }
              .qr-caption { font-size:10px; color:#555; }
            </style>
          </head>
          <body>
            <div class="header">
              <h1 class="firm-title">${escapePrintHtml(header.firmName || FIRM_DETAILS.name)}</h1>
              <div class="firm-subtitle">${escapePrintHtml(header.firmAddress || FIRM_DETAILS.address)}</div>
              <div class="lic-badges">
                <span class="lic-badge">AYUSH Mfg Lic No: ${escapePrintHtml(header.manufacturingLicenseNo || 'Not recorded')}</span>
                <span class="lic-badge">AYUSH GMP Cert: ${escapePrintHtml(header.gmpCertificateNo || 'Not recorded')}</span>
                <span class="lic-badge">Dosage Category: ${escapePrintHtml(bmrReport.productCategory || bmrReport.productDetails?.category || 'Not recorded')}</span>
              </div>
              <h3 style="margin-top:12px; margin-bottom:0; letter-spacing:1px; color:#333;">INTERNAL BATCH MANUFACTURING RECORD (BMR)</h3>
              <div style="font-size:10px; color:#666;">Internal record only — confirm applicable licence and Schedule T requirements with authorised QA.</div>
            </div>

            <div class="section-title">I. BATCH IDENTIFICATION & REGULATORY METADATA</div>
            <div class="grid-2">
              <div><strong>Batch No:</strong> ${escapePrintHtml(bmrReport.batchNo)}</div>
              <div><strong>Product Name:</strong> ${escapePrintHtml(bmrReport.productName)} (${escapePrintHtml(bmrReport.productSku)})</div>
              <div><strong>Planned Batch Qty:</strong> ${escapePrintHtml(bmrReport.plannedQty)} units</div>
              <div><strong>Actual Packaged Yield:</strong> ${escapePrintHtml(bmrReport.actualYieldQty)} units</div>
              <div><strong>Mfg Date:</strong> ${escapePrintHtml(fmtDate(bmrReport.mfgDate))}</div>
              <div><strong>Expiry Date:</strong> ${escapePrintHtml(fmtDate(bmrReport.expiryDate))} (${escapePrintHtml(bmrReport.shelfLifeMonths ? bmrReport.shelfLifeMonths + ' Months' : 'Not recorded')})</div>
              <div><strong>Pre-BMR Approval:</strong> ${escapePrintHtml(bmrReport.bmrApprovedByName ? `${bmrReport.bmrApprovedByName} (${fmtDateTime(bmrReport.bmrApprovedAt)})` : 'Pending')}</div>
              <div><strong>Line Clearance:</strong> ${escapePrintHtml(manufacturingLineClearance ? `${manufacturingLineClearance.clearedByName} (${fmtDateTime(manufacturingLineClearance.clearedAt)})` : 'Pending')}</div>
            </div>

            <div class="section-title">II. BOTANICAL RAW MATERIALS & MASTER RECIPE TRACEABILITY</div>
            <table>
              <thead>
                <tr>
                  <th>Ingredient Common Name</th>
                  <th>Botanical Binomial Name</th>
                  <th>Part Used</th>
                  <th>Inward Batch No</th>
                  <th>Qty Consumed</th>
                  <th>Standard</th>
                </tr>
              </thead>
              <tbody>
                ${(bmrReport.ingredients || []).map((ing: any) => `
                  <tr>
                    <td><strong>${escapePrintHtml(ing.name)}</strong> ${ing.isScheduleE1 ? '<span class="badge-e1"> E1 POISON</span>' : ''}</td>
                    <td><em>${escapePrintHtml(ing.botanicalName || '—')}</em></td>
                    <td>${escapePrintHtml(ing.partUsed || '—')}</td>
                    <td>${escapePrintHtml(ing.batchNo)}</td>
                    <td>${escapePrintHtml(ing.qtyConsumed)} ${escapePrintHtml(ing.unit)}</td>
                    <td>${escapePrintHtml(ing.pharmacopoeialStandard || 'API')} ${escapePrintHtml(ing.monographRef ? `(${ing.monographRef})` : '')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <div class="section-title">III. STAGE-BY-STAGE MANUFACTURING OPERATIONS LOG</div>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Stage Name</th>
                  <th>Status</th>
                  <th>Started At</th>
                  <th>Completed At</th>
                  <th>Operator / Chemist</th>
                </tr>
              </thead>
              <tbody>
                ${(bmrReport.stages || []).map((s: any, idx: number) => `
                  <tr>
                    <td>${escapePrintHtml(idx + 1)}</td>
                    <td><strong>${escapePrintHtml(s.name)}</strong></td>
                    <td>${escapePrintHtml((s.status || 'pending').toUpperCase())}</td>
                    <td>${escapePrintHtml(fmtDateTime(s.startedAt))}</td>
                    <td>${escapePrintHtml(fmtDateTime(s.completedAt))}</td>
                    <td>${escapePrintHtml(s.completedBy || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>

            <div class="section-title">IV. MATERIAL BALANCE & YIELD VARIANCE</div>
            <div class="grid-2">
              <div><strong>Theoretical Planned Yield:</strong> ${escapePrintHtml(bmrReport.plannedQty)} units</div>
              <div><strong>Actual Output Yield:</strong> ${escapePrintHtml(bmrReport.actualYieldQty)} units</div>
              <div><strong>Scrap / Process Waste:</strong> ${escapePrintHtml(bmrReport.wasteQty)} units</div>
              <div><strong>Yield Variance:</strong> ${escapePrintHtml(`${bmrReport.variancePercent}% ${bmrReport.wasteReason ? `(Reason: ${bmrReport.wasteReason})` : ''}`)}</div>
            </div>

            <div class="section-title">V. QC LABORATORY PHYSICOCHEMICAL TESTING & LIMITS</div>
            <table>
              <thead>
                <tr>
                  <th>Test Parameter</th>
                  <th>Pharmacopoeial Limit</th>
                  <th>Observed Test Result</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${(bmrReport.qcTests || []).length ? (bmrReport.qcTests || []).map((test: any) => `
                  <tr>
                    <td>${escapePrintHtml(test.name || test.code || 'Unnamed test')}</td>
                    <td>${escapePrintHtml(test.specification || 'Not recorded')}</td>
                    <td>${escapePrintHtml(test.result ?? test.numericResult ?? 'Not recorded')} ${escapePrintHtml(test.unit || '')}</td>
                    <td>${escapePrintHtml(String(test.status || 'not_tested').replace('_', ' ').toUpperCase())}</td>
                  </tr>
                `).join('') : '<tr><td colspan="4">No specification-linked QC test results are recorded. No pass is implied.</td></tr>'}
              </tbody>
            </table>

            <div class="qr-label">
              ${qrImageDataUrl ? '<img src="' + escapePrintHtml(qrImageDataUrl) + '" alt="Batch verification QR" />' : ''}
              <div><div class="qr-title">BATCH MEDICINE VERIFICATION</div><div><strong>Batch No:</strong> ${escapePrintHtml(bmrReport.batchNo)}</div><div class="qr-caption">${escapePrintHtml(bmrReport.batchVerificationQr?.verifyUrl ? 'Scan to verify medicine identity, batch dates and current release status. Recorded scans: ' + (bmrReport.batchVerificationQr.scanCount || 0) : 'QR label is generated after independent QC disposition approval; public verification remains NOT_RELEASED until separate market release.')}</div></div>
            </div>
            <div class="sig-grid">
              <div class="sig-box">
                <div>Manufacturing Chemist</div>
                <div style="font-size:10px; font-weight:normal; color:#555; margin-top:4px;">${escapePrintHtml(bmrReport.bmrApprovedByName || 'Not recorded')}</div>
              </div>
              <div class="sig-box">
                <div>Analytical Chemist (QC)</div>
                <div style="font-size:10px; font-weight:normal; color:#555; margin-top:4px;">${escapePrintHtml(bmrReport.qcPassedBy || 'Not recorded')}</div>
              </div>
              <div class="sig-box">
                <div>Quality Assurance (QA Releaser)</div>
                <div style="font-size:10px; font-weight:normal; color:#555; margin-top:4px;">${escapePrintHtml(bmrReport.releasedByName || 'Not recorded')}</div>
              </div>
            </div>
            <script>window.onload = function() { window.print(); };</script>
          </body>
          </html>
      `;
      if (Platform.OS === 'web') {
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          printWindow.document.write(html);
          printWindow.document.close();
        }
      } else {
        Print.printAsync({ html }).catch(() => onPrint());
      }
    } else {
      onPrint();
    }
  };

  const header = bmrReport?.organizationDetails || bmrReport?.ayushHeader || {};
  const manufacturingLineClearance = (bmrReport?.lineClearance || []).find((record: any) => record.phase === 'manufacturing' && record.cleared === true);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={[styles.modalContainer, { maxWidth: 880, width: '94%', height: '90%' }]}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Batch Manufacturing Record (BMR)</Text>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 2 }}>
                Internal batch record preview — not a statutory form or certificate
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={20} color={colors.text.primary} />
            </TouchableOpacity>
          </View>

          {loadingBmr ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <WorkspaceLoading />
            </View>
          ) : bmrReport ? (
            <ScrollView style={[styles.modalForm, { padding: Spacing.md }]} contentContainerStyle={{ gap: Spacing.md }}>
              {/* Organization details and configured licence references */}
              <Text style={{ ...Typography.caption, color: colors.warning }}>{bmrReport.notice || 'Internal system-generated record only; not an official statutory form or certificate.'} Status: {bmrReport.documentStatus || 'DRAFT_INCOMPLETE'}</Text>
              <View style={{ alignItems: 'center', borderBottomWidth: 2, borderBottomColor: colors.primary, paddingBottom: 12, marginBottom: Spacing.xs }}>
                <Text style={{ ...Typography.h2, fontWeight: '600', color: colors.primary }}>
                  {header.firmName || FIRM_DETAILS.name}
                </Text>
                <Text style={{ ...Typography.caption, color: colors.text.secondary, marginTop: 2 }}>
                  {header.firmAddress || FIRM_DETAILS.address}
                </Text>

                {/* Configured licence references only; missing values remain explicit. */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm, justifyContent: 'center' }}>
                  <View style={{ backgroundColor: colors.primary + '15', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.primary + '40' }}>
                    <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.primary }}>
                       AYUSH Mfg Lic No: {header.manufacturingLicenseNo || 'Not recorded'}
                    </Text>
                  </View>
                  <View style={{ backgroundColor: colors.success + '15', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.success + '40' }}>
                    <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.success }}>
                       AYUSH GMP Cert: {header.gmpCertificateNo || 'Not recorded'}
                    </Text>
                  </View>
                  <View style={{ backgroundColor: colors.bg.secondary, paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.border }}>
                    <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.text.secondary }}>
                       Dosage Category: {bmrReport.productCategory || bmrReport.productDetails?.category || 'Not recorded'}
                    </Text>
                  </View>
                </View>

                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: 10 }}>
                  INTERNAL BATCH MANUFACTURING RECORD (BMR)
                </Text>
                {bmrReport.bomSnapshot?.formulationStandardRef ? (
                  <Text style={{ ...Typography.caption, fontStyle: 'italic', color: colors.primary, marginTop: 2 }}>
                    Formulation Standard Reference: {bmrReport.bomSnapshot.formulationStandardRef}
                  </Text>
                ) : null}
              </View>

              {/* Section I: Batch Identification & Pre-Execution Approvals */}
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                    SECTION I: BATCH IDENTIFICATION, PRE-EXECUTION APPROVAL & LINE CLEARANCE
                  </Text>
                </View>
                <View style={{ padding: 12, gap: Spacing.sm }}>
                  {[
                    { label: 'Batch Reference No:', val: bmrReport.batchNo },
                    { label: 'Product Name & SKU:', val: `${bmrReport.productName} (${bmrReport.productSku})` },
                    { label: 'Theoretical Planned Batch Qty:', val: `${bmrReport.plannedQty} units` },
                    { label: 'Actual Packaged Yield Output:', val: `${bmrReport.actualYieldQty} units`, valColor: colors.success },
                    { label: 'Manufacturing & Expiry Dates:', val: `${fmtDate(bmrReport.mfgDate)}  ${fmtDate(bmrReport.expiryDate)} (${bmrReport.shelfLifeMonths || 'Not recorded'} Months Shelf-Life)` },
                    { label: 'Pre-Execution BMR Approval:', val: bmrReport.bmrApprovedByName ? `${bmrReport.bmrApprovedByName} (${fmtDateTime(bmrReport.bmrApprovedAt)})` : 'Pending Pre-Approval' },
                    { label: 'Line Clearance Verification:', val: manufacturingLineClearance ? `${manufacturingLineClearance.clearedByName} (${fmtDateTime(manufacturingLineClearance.clearedAt)}) — Prev Batch: ${manufacturingLineClearance.previousBatchNo || 'None'}` : 'Pending Line Clearance' },
                    { label: 'Manufacturing Timeline:', val: `${fmtDate(bmrReport.startDate)}  ${bmrReport.endDate ? fmtDate(bmrReport.endDate) : 'Ongoing'}` }
                  ].map(({ label, val, valColor }) => (
                    <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{label}</Text>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: valColor || colors.text.primary }}>{val}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={{ borderWidth: 1, borderColor: colors.primary, borderRadius: Radius.sm, padding: 12, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                {bmrReport.batchVerificationQr?.qrImageDataUrl ? (
                  <>
                    <Image source={{ uri: bmrReport.batchVerificationQr.qrImageDataUrl }} style={{ width: 112, height: 112 }} resizeMode="contain" />
                    <View style={{ flex: 1, gap: Spacing.xs }}>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>BATCH MEDICINE VERIFICATION LABEL</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.primary }}>Batch No: {bmrReport.batchNo}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Scan to verify medicine identity, manufacturing/expiry dates and current release status.</Text>
                      <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Recorded scans: {bmrReport.batchVerificationQr.scanCount || 0}</Text>
                    </View>
                  </>
                ) : (
                  <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Batch QR label is generated after independent QC disposition approval. Before separate market release, scans remain NOT_RELEASED; the same label becomes verifiable after independent release.</Text>
                )}
              </View>

              {/* Section II: Raw Material Master Recipe & Botanical Compliance */}
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                    SECTION II: BOTANICAL RAW MATERIALS & MASTER RECIPE TRACEABILITY
                  </Text>
                </View>
                <View style={{ padding: Spacing.sm }}>
                  <View style={{ flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: 6, backgroundColor: colors.bg.secondary + '60', paddingHorizontal: Spacing.xs }}>
                    <Text style={{ ...Typography.eyebrow, flex: 2, fontWeight: '600', color: colors.text.secondary }}>Ingredient & Botanical Name</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 1.2, fontWeight: '600', color: colors.text.secondary }}>Part Used</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 1.2, fontWeight: '600', color: colors.text.secondary }}>Inward Batch</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 1.2, fontWeight: '600', color: colors.text.secondary, textAlign: 'right' }}>Qty Consumed</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 1.2, fontWeight: '600', color: colors.text.secondary, textAlign: 'right' }}>Pharmacopoeia</Text>
                  </View>
                  {bmrReport.ingredients && bmrReport.ingredients.map((ing: any, idx: number) => (
                    <View key={idx} style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: colors.border, paddingHorizontal: Spacing.xs, alignItems: 'center' }}>
                      <View style={{ flex: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' }}>
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{ing.name}</Text>
                          {ing.isScheduleE1 && (
                            <View style={{ backgroundColor: colors.danger + '15', paddingHorizontal: Spacing.xs, paddingVertical: 1, borderRadius: Radius.xs, borderWidth: 0.5, borderColor: colors.danger }}>
                              <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.danger }}> E1 Poison</Text>
                            </View>
                          )}
                        </View>
                        {ing.botanicalName ? (
                          <Text style={{ ...Typography.eyebrow, fontStyle: 'italic', color: colors.text.secondary, marginTop: 1 }}>
                            {ing.botanicalName}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={{ ...Typography.caption, flex: 1.2, color: colors.text.primary }}>{ing.partUsed || '—'}</Text>
                      <Text style={{ ...Typography.caption, flex: 1.2, fontWeight: '600', color: colors.text.primary }}>{ing.batchNo}</Text>
                      <Text style={{ ...Typography.caption, flex: 1.2, fontWeight: '600', color: colors.text.primary, textAlign: 'right' }}>
                        {ing.qtyConsumed} {ing.unit}
                      </Text>
                      <View style={{ flex: 1.2, alignItems: 'flex-end' }}>
                        <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: colors.primary }}>
                          {ing.pharmacopoeialStandard || 'API'}
                        </Text>
                        {ing.monographRef ? (
                          <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{ing.monographRef}</Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              </View>

              {/* Section III: Manufacturing Stage Process Operations Log */}
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                    SECTION III: STAGE-BY-STAGE MANUFACTURING OPERATIONS LOG
                  </Text>
                </View>
                <View style={{ padding: Spacing.sm }}>
                  <View style={{ flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: 6, backgroundColor: colors.bg.secondary + '60', paddingHorizontal: Spacing.xs }}>
                    <Text style={{ ...Typography.eyebrow, width: 28, fontWeight: '600', color: colors.text.secondary }}>#</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 2, fontWeight: '600', color: colors.text.secondary }}>Stage Operation Name</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 1, fontWeight: '600', color: colors.text.secondary }}>Status</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 1.5, fontWeight: '600', color: colors.text.secondary }}>Completed At</Text>
                    <Text style={{ ...Typography.eyebrow, flex: 1.5, fontWeight: '600', color: colors.text.secondary }}>Operator / Chemist</Text>
                  </View>
                  {(bmrReport.stages || []).map((s: any, idx: number) => {
                    const isDone = s.status === 'completed';
                    return (
                      <View key={idx} style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: colors.border, paddingHorizontal: Spacing.xs, alignItems: 'center' }}>
                        <Text style={{ ...Typography.caption, width: 28, fontWeight: '600', color: colors.text.muted }}>{idx + 1}</Text>
                        <View style={{ flex: 2 }}>
                          <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.primary }}>{s.name}</Text>
                          {s.notes ? <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 }}>{s.notes}</Text> : null}
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{
                            backgroundColor: isDone ? colors.success + '15' : colors.warning + '15',
                            paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.xs, alignSelf: 'flex-start'
                          }}>
                            <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: isDone ? colors.success : colors.warning }}>
                              {(s.status || 'pending').toUpperCase()}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ ...Typography.eyebrow, flex: 1.5, color: colors.text.primary }}>{fmtDateTime(s.completedAt)}</Text>
                        <Text style={{ ...Typography.eyebrow, flex: 1.5, fontWeight: '600', color: colors.text.primary }}>{s.completedBy || '—'}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* Section IV: Material Balance & Yield Variance */}
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                    SECTION IV: MATERIAL BALANCE & YIELD VARIANCE LOG
                  </Text>
                </View>
                <View style={{ padding: 12, gap: Spacing.sm }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Theoretical Planned Yield:</Text>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{bmrReport.plannedQty} units</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Actual Packaged Output Yield:</Text>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>{bmrReport.actualYieldQty} units</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Process Waste / Scrap Qty:</Text>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: bmrReport.wasteQty > 0 ? colors.danger : colors.text.primary }}>{bmrReport.wasteQty} units</Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>Yield Variance %:</Text>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: Math.abs(bmrReport.variancePercent) > 5 ? colors.danger : colors.success }}>
                      {bmrReport.variancePercent}% {Math.abs(bmrReport.variancePercent) > 5 ? ' Out of Tolerance' : ' Within Tolerance'}
                    </Text>
                  </View>
                  {bmrReport.wasteReason ? (
                    <Text style={{ ...Typography.caption, color: colors.text.secondary, fontStyle: 'italic', marginTop: 2 }}>
                      Variance / Waste Note: {bmrReport.wasteReason}
                    </Text>
                  ) : null}
                </View>
              </View>

              {/* Section V: Printed Packaging & Label Reconciliation */}
              {bmrReport.labelReconciliation && bmrReport.labelReconciliation.length > 0 && (
                <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                  <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                    <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                      SECTION V: PRINTED PACKAGING & LABEL RECONCILIATION
                    </Text>
                  </View>
                  <View style={{ padding: Spacing.sm }}>
                    <View style={{ flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: 6 }}>
                      {['Printed Component', 'Issued', 'Used', 'Damaged', 'Returned', 'Status'].map((h, i) => (
                        <Text key={h} style={{ ...Typography.eyebrow, flex: i === 0 ? 2 : 1, fontWeight: '600', color: colors.text.secondary, textAlign: i > 0 && i < 5 ? 'right' : 'left' }}>{h}</Text>
                      ))}
                    </View>
                    {bmrReport.labelReconciliation.map((rec: any, idx: number) => (
                      <View key={idx} style={{ flexDirection: 'row', paddingVertical: Spacing.xs }}>
                        <Text style={{ ...Typography.caption, flex: 2, color: colors.text.primary }}>{rec.name}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, color: colors.text.primary, textAlign: 'right' }}>{rec.qtyIssued}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, color: colors.text.primary, textAlign: 'right' }}>{rec.qtyUsed}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, color: colors.danger, textAlign: 'right' }}>{rec.qtyDamaged}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, color: colors.success, textAlign: 'right' }}>{rec.qtyReturnedToStore}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, fontWeight: '600', color: rec.reconciled ? colors.success : colors.warning }}>
                          {rec.reconciled ? 'RECONCILED' : 'DISCREPANCY'}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Section VI: Retention / Reference Samples */}
              {bmrReport.retentionSamples && bmrReport.retentionSamples.length > 0 && (
                <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                  <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                    <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                      SECTION VI: RETENTION (REFERENCE) SAMPLES ROOM RECORD
                    </Text>
                  </View>
                  <View style={{ padding: Spacing.sm }}>
                    <View style={{ flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: 6 }}>
                      {['Product Name', 'Qty Retained', 'Storage Location', 'Mandatory Retention Until', 'Status'].map((h, i) => (
                        <Text key={h} style={{ ...Typography.eyebrow, flex: i === 0 || i === 2 ? 1.5 : 1, fontWeight: '600', color: colors.text.secondary }}>{h}</Text>
                      ))}
                    </View>
                    {bmrReport.retentionSamples.map((rs: any, idx: number) => (
                      <View key={idx} style={{ flexDirection: 'row', paddingVertical: Spacing.xs }}>
                        <Text style={{ ...Typography.caption, flex: 1.5, color: colors.text.primary }}>{rs.productName}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, color: colors.text.primary }}>{rs.qtyRetained} {rs.unit || 'units'}</Text>
                        <Text style={{ ...Typography.caption, flex: 1.5, color: colors.text.primary }}>{rs.storageLocation || 'QC Shelf'}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, fontWeight: '600', color: colors.primary }}>{fmtDate(rs.retentionUntil)}</Text>
                        <Text style={{ ...Typography.caption, flex: 1, fontWeight: '600', color: rs.status === 'stored' ? colors.success : colors.text.muted }}>
                          {rs.status.toUpperCase()}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Section VII: QC Specifications & Analytical Testing Limits */}
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                    SECTION VII: QC LABORATORY PHYSICOCHEMICAL TESTING & LIMITS
                  </Text>
                  <View style={{ backgroundColor: bmrReport.qcStatus === 'rejected' ? colors.danger : (bmrReport.qcStatus === 'approved' ? colors.success : colors.warning), paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.xs }}>
                    <Text style={{ ...Typography.eyebrow, fontWeight: '600', color: '#fff' }}>
                      {bmrReport.qcStatus === 'rejected' ? 'REJECTED' : (bmrReport.qcStatus === 'approved' ? 'APPROVED — REVIEW EVIDENCE' : 'PENDING / NOT RELEASED')}
                    </Text>
                  </View>
                </View>
                <View style={{ padding: 12, gap: Spacing.sm }}>
                  {(bmrReport.qcTests || []).length > 0 ? (
                    <View style={{ gap: 6 }}>
                      {(bmrReport.qcTests || []).map((test: any, idx: number) => (
                        <View key={test.code || idx} style={{ paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: colors.border }}>
                          <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.primary }}>{test.name || test.code || 'Unnamed test'}</Text>
                          <Text style={{ ...Typography.eyebrow, color: colors.text.secondary }}>Specification: {test.specification || 'Not recorded'} · Result: {test.result ?? test.numericResult ?? 'Not recorded'} {test.unit || ''}</Text>
                          <Text style={{ ...Typography.eyebrow, color: test.status === 'pass' ? colors.success : (test.status === 'fail' ? colors.danger : colors.warning) }}>Status: {String(test.status || 'not_tested').replace('_', ' ').toUpperCase()} · Analyst: {test.testedByName || 'Not recorded'} · Tested: {fmtDateTime(test.testedAt)}</Text>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text style={{ ...Typography.caption, color: colors.warning }}>No specification-linked QC test results are recorded. No test pass is implied.</Text>
                  )}
                  <Text style={{ ...Typography.caption, color: colors.text.primary }}>
                    <Text style={{ fontWeight: '600' }}>QC Inspector Remarks: </Text>{bmrReport.qcNotes}
                  </Text>
                </View>
              </View>

              {/* Section VIII: Statutory Maker-Checker Signatures */}
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, overflow: 'hidden' }}>
                <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.primary }}>
                    SECTION VIII: CONTROLLED REVIEW & MARKET RELEASE SIGNATURES
                  </Text>
                </View>
                <View style={{ padding: 12, gap: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 6, borderBottomWidth: 0.5, borderBottomColor: colors.border }}>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Manufacturing Chemist Sign-Off:</Text>
                    <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.primary }}>
                      {bmrReport.bmrApprovedByName || 'Not recorded'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 6, borderBottomWidth: 0.5, borderBottomColor: colors.border }}>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Analytical Chemist (QC Inspection):</Text>
                    <Text style={{ ...Typography.caption, fontWeight: '600', color: colors.text.primary }}>
                      {bmrReport.qcPassedBy || 'Not recorded'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Authorized QA Market Releaser:</Text>
                    <Text style={{ ...Typography.caption, fontWeight: '600', color: bmrReport.releasedByName ? colors.success : colors.warning }}>
                      {bmrReport.releasedByName ? `${bmrReport.releasedByName} (${fmtDateTime(bmrReport.releasedAt)})` : 'Pending Market Release'}
                    </Text>
                  </View>
                </View>
              </View>
            </ScrollView>
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <Text style={{ color: colors.text.secondary }}>Failed to display report details.</Text>
            </View>
          )}

          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </TouchableOpacity>
            {bmrReport && (
              <TouchableOpacity style={styles.submitBtn} onPress={handlePrintPdf}>
                <Ionicons name="print-outline" size={16} color="#fff" style={{ marginRight: 6 }} />
                <Text style={styles.submitBtnText}>Print Internal BMR Record</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}