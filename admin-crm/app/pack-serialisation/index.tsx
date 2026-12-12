import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, ScrollView, Text, View } from 'react-native';
import { AppTextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Print from 'expo-print';
import { api } from '../../utils/api';
import { useTheme, useStyles } from '../../utils/themeContext';
import { Radius, Spacing } from '../../constants/theme';
import { createPackSerialisationStyles } from '../../features/inventories/packSerialisationStyles';

const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, character => {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return entities[character] || '';
});
const safeQrDataUrl = (value: unknown): string => {
  const candidate = String(value || '');
  return new RegExp('^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$').test(candidate) ? candidate : '';
};

export default function PackSerialisationScreen() {
  const { batchId } = useLocalSearchParams<{ batchId?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useStyles(createPackSerialisationStyles);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [revokingId, setRevokingId] = useState('');

  const load = useCallback(async (nextPage = 1) => {
    if (!batchId) return;
    setLoading(true);
    setError('');
    try {
      const result = await api.getPackSerialisation(String(batchId), nextPage, 50);
      setData(result);
      setPage(nextPage);
    } catch (err: any) {
      setError(err?.message || 'Unable to load pack serial labels');
    } finally {
      setLoading(false);
    }
  }, [batchId]);

  useEffect(() => { load(1); }, [load]);

  const generate = async () => {
    if (!batchId) return;
    setGenerating(true);
    setError('');
    setNotice('');
    try {
      const result = await api.generatePackSerialisation(String(batchId));
      setNotice('Serialisation complete: ' + result.inserted + ' new serials; ' + result.total + ' total registered.');
      await load(1);
    } catch (err: any) {
      setError(err?.message || 'Unable to generate pack serials');
    } finally {
      setGenerating(false);
    }
  };

  const revokePack = async (item: any) => {
    const reason = revokeReason.trim();
    if (reason.length < 10 || reason.length > 500) {
      setError('Enter a QA revocation reason between 10 and 500 characters before revoking a pack.');
      return;
    }
    setRevokingId(item.id);
    setError('');
    setNotice('');
    try {
      await api.revokePackSerial(String(batchId), String(item.id), reason);
      setNotice('Pack serial ' + item.serial + ' was revoked.');
      setRevokeReason('');
      await load(page);
    } catch (err: any) {
      setError(err?.message || 'Unable to revoke pack serial');
    } finally {
      setRevokingId('');
    }
  };

  const printLabels = async () => {
    const items = (data?.items || []).filter((item: any) => item.status === 'active' && item.qrImageDataUrl);
    if (!items.length) { setError('There are no active QR labels on this page to print.'); return; }
    setPrinting(true);
    try {
      const cards = items.map((item: any) => {
        const qrDataUrl = safeQrDataUrl(item.qrImageDataUrl);
        if (!qrDataUrl) return '';
        return '<article class="label"><img src="' + qrDataUrl + '" /><div class="serial">' +
          escapeHtml(item.serial) + '</div><div>Batch: ' + escapeHtml(item.batchNo) +
          '</div><div class="hint">Scan to verify this pack</div></article>';
      }).join('');
      const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1" /><style>' +
        'body{font-family:Arial,sans-serif;margin:12px}.sheet{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.label{border:1px solid #777;padding:8px;text-align:center;break-inside:avoid}.label img{width:100px;height:100px}.serial{font-weight:700;font-size:12px;margin-top:4px}.hint{font-size:9px;margin-top:4px}@media print{.label{border:1px dashed #777}}</style></head><body><div class="sheet">' + cards + '</div></body></html>';
      await Print.printAsync({ html });
    } catch (err: any) {
      setError(err?.message || 'Unable to print labels on this device');
    } finally {
      setPrinting(false);
    }
  };

  const card: any = { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.airy, marginBottom: Spacing.compact, backgroundColor: colors.bg.card };

  if (!batchId) return <View style={styles.screenCentered}><Text style={styles.primaryText}>A batch ID is required.</Text></View>;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: Spacing.md, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
      <View style={styles.header}>
        <View style={styles.flexFill}>
          <Text style={styles.title}>Retail Pack QR Serialisation</Text>
          <Text style={styles.subtitle}>Batch {data?.batchNo || '—'} · Unique verification identity for each retail unit.</Text>
        </View>
        <WorkspaceButton label="Back" variant="ghost" onPress={() => router.back()} />
      </View>
      <View style={card}>
        <Text style={styles.cardTitle}>Controlled generation</Text>
        <Text style={styles.cardBody}>
          Serials are created only from QC-approved, market-released inventory linked to this batch. Pack count equals boxes multiplied by units per box. Re-running generation preserves existing serial identities.
        </Text>
        <WorkspaceButton label="Generate / Reconcile Pack Serials" onPress={generate} loading={generating} disabled={loading} />
      </View>
      {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
      <View style={styles.toolbar}>
        <Text style={styles.strongPrimaryText}>{data ? data.total + ' serials · page ' + page + ' of ' + data.totalPages : 'Pack labels'}</Text>
        <WorkspaceButton label="Print visible labels" variant="secondary" onPress={printLabels} loading={printing} disabled={loading || !data?.items?.length} />
      </View>
      <View style={card}>
        <Text style={styles.cardTitle}>QA serial revocation</Text>
        <Text style={styles.mutedBody}>Use only for a documented QA decision. Revocation is permanent and the public scan will show the revoked status.</Text>
        <FormField label="QA revocation reason" description="Enter 10–500 characters documenting the QA decision.">
          <AppTextInput value={revokeReason} onChangeText={setRevokeReason} placeholder="Reason (10–500 characters)"
            multiline style={styles.reasonInput} />
        </FormField>
      </View>
      {loading ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : null}
      <View style={styles.cardGrid}>
        {(data?.items || []).map((item: any) => (
          <View key={item.id} style={{ ...card, width: Platform.OS === 'web' ? '31%' as any : '47%' as any, alignItems: 'center' }}>
            {safeQrDataUrl(item.qrImageDataUrl) ? <Image source={{ uri: safeQrDataUrl(item.qrImageDataUrl) }} accessibilityLabel={`QR code for pack serial ${item.serial}, batch ${item.batchNo}`} style={styles.qrImage} resizeMode="contain" /> : <Text style={styles.dangerText}>QR unavailable</Text>}
            <Text style={styles.serialText}>{item.serial}</Text>
            <Text style={styles.smallMutedText}>Batch {item.batchNo}</Text>
            <Text style={{ color: item.status === 'active' ? colors.success : colors.danger, fontWeight: '600', marginTop: Spacing.xs }}>{item.status.toUpperCase()}</Text>
            <Text style={styles.tinyMutedText}>Scans: {item.scanCount}</Text>
            {item.status === 'active' ? <WorkspaceButton label="Revoke serial" variant="secondary" color={colors.danger} onPress={() => revokePack(item)} loading={revokingId === item.id} style={styles.revokeButton} /> : null}
          </View>
        ))}
      </View>
      <View style={styles.pager}>
        <WorkspaceButton label="Previous" variant="ghost" disabled={loading || page <= 1} onPress={() => load(page - 1)} />
        <WorkspaceButton label="Next" variant="ghost" disabled={loading || !data || page >= data.totalPages} onPress={() => load(page + 1)} />
      </View>
    </ScrollView>
  );
}
