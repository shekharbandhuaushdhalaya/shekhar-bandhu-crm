import React, { useCallback, useState } from 'react';
import { buildPrintDocument } from '../../utils/printTheme';
import { ActivityIndicator, Image, ScrollView, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { usePermission } from '../../utils/permissions';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Print from 'expo-print';
import { api } from '../../utils/api';
import type { PackSerial, PackSerialPage } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { Spacing } from '../../constants/theme';
import { createPackSerialisationStyles } from '../../features/inventories/packSerialisationStyles';
import { messageOf } from '../../utils/errorMessage';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { Screen } from '../../components/Screen';

const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, character => {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return entities[character] || '';
});
const safeQrDataUrl = (value: unknown): string => {
  const candidate = String(value || '');
  return new RegExp('^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$').test(candidate) ? candidate : '';
};

export default function PackSerialisationScreen() {
  const perm = usePermission();
  const { batchId } = useLocalSearchParams<{ batchId?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles(createPackSerialisationStyles);
  const [generating, setGenerating] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [revokingId, setRevokingId] = useState('');

  const { data, loading, error: loadError, reload } = useRetainedQuery<PackSerialPage | null>(
    `pack-serials:${batchId ?? ''}:${page}`,
    async () => {
      if (!batchId) return null;
      return api.getPackSerialisation(String(batchId), page, 50);
    },
    'Unable to load pack serial labels',
  );
  const error = actionError || loadError;

  const load = useCallback((nextPage: number) => {
    if (nextPage === page) { void reload(); return; }
    setPage(nextPage);
  }, [page, reload]);

  const generate = async () => {
    if (!batchId) return;
    setGenerating(true);
    setActionError('');
    setNotice('');
    try {
      const result = await api.generatePackSerialisation(String(batchId));
      setNotice('Serialisation complete: ' + result.inserted + ' new serials; ' + result.total + ' total registered.');
      load(1);
    } catch (err) {
      setActionError(messageOf(err, 'Unable to generate pack serials'));
    } finally {
      setGenerating(false);
    }
  };

  const revokePack = async (item: PackSerial) => {
    const reason = revokeReason.trim();
    if (reason.length < 10 || reason.length > 500) {
      setActionError('Enter a QA revocation reason between 10 and 500 characters before revoking a pack.');
      return;
    }
    setRevokingId(item.id);
    setActionError('');
    setNotice('');
    try {
      await api.revokePackSerial(String(batchId), String(item.id), reason);
      setNotice('Pack serial ' + item.serial + ' was revoked.');
      setRevokeReason('');
      load(page);
    } catch (err) {
      setActionError(messageOf(err, 'Unable to revoke pack serial'));
    } finally {
      setRevokingId('');
    }
  };

  const printLabels = async () => {
    const items = (data?.items || []).filter(item => item.status === 'active' && item.qrImageDataUrl);
    if (!items.length) { setActionError('There are no active QR labels on this page to print.'); return; }
    setPrinting(true);
    try {
      const cards = items.map(item => {
        const qrDataUrl = safeQrDataUrl(item.qrImageDataUrl);
        if (!qrDataUrl) return '';
        return '<article class="label"><img src="' + qrDataUrl + '" /><div class="serial">' +
          escapeHtml(item.serial) + '</div><div>Batch: ' + escapeHtml(item.batchNo) +
          '</div><div class="hint">Scan to verify this pack</div></article>';
      }).join('');
      const html = buildPrintDocument({
        title: `Pack labels ${data?.batchNo || ''}`,
        css: 'body{margin:12px}.sheet{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}' +
          '.label{border:1px solid var(--ink-ghost);padding:8px;text-align:center;break-inside:avoid}' +
          '.label img{width:100px;height:100px}.serial{font-weight:700;font-size:12px;margin-top:4px}' +
          '.hint{font-size:9px;margin-top:4px}@media print{.label{border:1px dashed var(--ink-ghost)}}',
        body: '<div class="sheet">' + cards + '</div>'
      });
      await Print.printAsync({ html });
    } catch (err) {
      setActionError(messageOf(err, 'Unable to print labels on this device'));
    } finally {
      setPrinting(false);
    }
  };

  if (!batchId) return <View style={styles.screenCentered}><Text style={styles.primaryText}>A batch ID is required.</Text></View>;

  return (
    <Screen>
      <ScrollView style={styles.flexFill} contentContainerStyle={{ padding: Spacing.lg, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
      <View style={styles.header}>
        <View style={styles.flexFill}>
          <Text style={styles.title}>Retail pack QR serialisation</Text>
          <Text style={styles.subtitle}>Batch {data?.batchNo || '—'} · Unique verification identity for each retail unit.</Text>
        </View>
        <WorkspaceButton label="Back" variant="ghost" onPress={() => router.back()} />
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Controlled generation</Text>
        <Text style={styles.cardBody}>
          Serials are created only from QC-approved, market-released inventory linked to this batch. Pack count equals boxes multiplied by units per box. Re-running generation preserves existing serial identities.
        </Text>
        {perm.can('manufacturing:release') && (
          <WorkspaceButton label="Generate / reconcile pack serials" onPress={generate} loading={generating} disabled={loading} />
        )}
      </View>
      {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
      <View style={styles.toolbar}>
        <Text style={styles.strongPrimaryText}>{data ? data.total + ' serials · page ' + page + ' of ' + data.totalPages : 'Pack labels'}</Text>
        <WorkspaceButton label="Print visible labels" variant="secondary" onPress={printLabels} loading={printing} disabled={loading || !data?.items?.length} />
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>QA serial revocation</Text>
        <Text style={styles.mutedBody}>Use only for a documented QA decision. Revocation is permanent and the public scan will show the revoked status.</Text>
        <FormField label="QA revocation reason" description="Enter 10–500 characters documenting the QA decision.">
          <AppTextInput value={revokeReason} onChangeText={setRevokeReason} placeholder="Reason (10–500 characters)"
            multiline style={styles.reasonInput} />
        </FormField>
      </View>
      {loading ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : null}
      <View style={styles.cardGrid}>
        {(data?.items || []).map(item => (
          <View key={item.id} style={[styles.card, styles.cardWidth, styles.cardCentered]}>
            {safeQrDataUrl(item.qrImageDataUrl) ? <Image source={{ uri: safeQrDataUrl(item.qrImageDataUrl) }} accessibilityLabel={`QR code for pack serial ${item.serial}, batch ${item.batchNo}`} style={styles.qrImage} resizeMode="contain" /> : <Text style={styles.dangerText}>QR unavailable</Text>}
            <Text style={styles.serialText}>{item.serial}</Text>
            <Text style={styles.smallMutedText}>Batch {item.batchNo}</Text>
            <Text style={[styles.cardStatus, item.status === 'active' ? styles.cardStatusActive : styles.cardStatusInactive]}>{item.status.toUpperCase()}</Text>
            <Text style={styles.tinyMutedText}>Scans: {item.scanCount}</Text>
            {item.status === 'active' && perm.can('manufacturing:release') ? <WorkspaceButton label="Revoke serial" variant="secondary" color={colors.danger} onPress={() => revokePack(item)} loading={revokingId === item.id} style={styles.revokeButton} /> : null}
          </View>
        ))}
      </View>
      <View style={styles.pager}>
        <WorkspaceButton label="Previous" variant="ghost" disabled={loading || page <= 1} onPress={() => load(page - 1)} />
        <WorkspaceButton label="Next" variant="ghost" disabled={loading || !data || page >= data.totalPages} onPress={() => load(page + 1)} />
      </View>
    </ScrollView>
  </Screen>
  );
}
