import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { AppTextInput } from '../components/AppTextInput';
import { FormField } from '../components/FormField';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Print from 'expo-print';
import { api, getApiBaseUrl } from '../utils/api';
import { useTheme } from '../utils/themeContext';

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
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [revokingId, setRevokingId] = useState('');

  const request = async (path: string, options: RequestInit = {}) => {
    const token = api.getAuthToken();
    const response = await fetch(getApiBaseUrl() + path, {
      ...options,
      headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(options.headers || {}) }
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Pack serialisation request failed');
    return payload;
  };

  const load = useCallback(async (nextPage = 1) => {
    if (!batchId) return;
    setLoading(true);
    setError('');
    try {
      const result = await request('/batch-productions/' + encodeURIComponent(String(batchId)) + '/pack-serialisation?page=' + nextPage + '&limit=50');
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
      const result = await request('/batch-productions/' + encodeURIComponent(String(batchId)) + '/pack-serialisation/generate', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'pack-serials-' + String(batchId) + '-' + Date.now() }
      });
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
      await request('/batch-productions/' + encodeURIComponent(String(batchId)) + '/pack-serialisation/' + encodeURIComponent(item.id) + '/revoke', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'pack-revoke-' + item.id + '-' + Date.now() },
        body: JSON.stringify({ reason })
      });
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

  const card: any = { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, marginBottom: 12, backgroundColor: colors.bg.card };
  const button = (disabled: boolean) => ({ backgroundColor: disabled ? colors.border : colors.primary, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center' as const, opacity: disabled ? 0.65 : 1 });

  if (!batchId) return <View style={{ flex: 1, padding: 24, backgroundColor: colors.bg.primary }}><Text style={{ color: colors.text.primary }}>A batch ID is required.</Text></View>;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg.primary }} contentContainerStyle={{ padding: 16, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text.primary, fontSize: 21, fontWeight: '800' }}>Retail Pack QR Serialisation</Text>
          <Text style={{ color: colors.text.secondary, marginTop: 4 }}>Batch {data?.batchNo || '—'} · Unique verification identity for each retail unit.</Text>
        </View>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 10 }}><Text style={{ color: colors.primary }}>Back</Text></TouchableOpacity>
      </View>
      <View style={card}>
        <Text style={{ color: colors.text.primary, fontWeight: '700', marginBottom: 6 }}>Controlled generation</Text>
        <Text style={{ color: colors.text.secondary, lineHeight: 20, marginBottom: 12 }}>
          Serials are created only from QC-approved, market-released inventory linked to this batch. Pack count equals boxes multiplied by units per box. Re-running generation preserves existing serial identities.
        </Text>
        <TouchableOpacity disabled={generating || loading} onPress={generate} style={button(generating || loading)}>
          {generating ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>Generate / Reconcile Pack Serials</Text>}
        </TouchableOpacity>
      </View>
      {notice ? <Text style={{ color: colors.success, marginBottom: 10 }}>{notice}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text> : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <Text style={{ color: colors.text.primary, fontWeight: '700' }}>{data ? data.total + ' serials · page ' + page + ' of ' + data.totalPages : 'Pack labels'}</Text>
        <TouchableOpacity disabled={printing || loading || !data?.items?.length} onPress={printLabels} style={button(printing || loading || !data?.items?.length)}>
          {printing ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>Print visible labels</Text>}
        </TouchableOpacity>
      </View>
      <View style={card}>
        <Text style={{ color: colors.text.primary, fontWeight: '700', marginBottom: 6 }}>QA serial revocation</Text>
        <Text style={{ color: colors.text.secondary, marginBottom: 8 }}>Use only for a documented QA decision. Revocation is permanent and the public scan will show the revoked status.</Text>
        <FormField label="QA revocation reason" description="Enter 10–500 characters documenting the QA decision.">
          <AppTextInput value={revokeReason} onChangeText={setRevokeReason} placeholder="Reason (10–500 characters)"
            multiline style={{ minHeight: 64, padding: 10, textAlignVertical: 'top' }} />
        </FormField>
      </View>
      {loading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {(data?.items || []).map((item: any) => (
          <View key={item.id} style={{ ...card, width: Platform.OS === 'web' ? '31%' as any : '47%' as any, alignItems: 'center' }}>
            {safeQrDataUrl(item.qrImageDataUrl) ? <Image source={{ uri: safeQrDataUrl(item.qrImageDataUrl) }} style={{ width: 150, height: 150 }} resizeMode="contain" /> : <Text style={{ color: colors.danger }}>QR unavailable</Text>}
            <Text style={{ color: colors.text.primary, fontWeight: '800', marginTop: 6 }}>{item.serial}</Text>
            <Text style={{ color: colors.text.secondary, fontSize: 12 }}>Batch {item.batchNo}</Text>
            <Text style={{ color: item.status === 'active' ? colors.success : colors.danger, fontWeight: '700', marginTop: 4 }}>{item.status.toUpperCase()}</Text>
            <Text style={{ color: colors.text.secondary, fontSize: 11 }}>Scans: {item.scanCount}</Text>
            {item.status === 'active' ? <TouchableOpacity disabled={revokingId === item.id} onPress={() => revokePack(item)}
              style={{ marginTop: 8, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 7, backgroundColor: colors.danger, opacity: revokingId === item.id ? 0.6 : 1 }}>
              {revokingId === item.id ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Revoke serial</Text>}
            </TouchableOpacity> : null}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginVertical: 18 }}>
        <TouchableOpacity disabled={loading || page <= 1} onPress={() => load(page - 1)} style={{ padding: 10, opacity: page <= 1 ? 0.4 : 1 }}><Text style={{ color: colors.primary }}>Previous</Text></TouchableOpacity>
        <TouchableOpacity disabled={loading || !data || page >= data.totalPages} onPress={() => load(page + 1)} style={{ padding: 10, opacity: !data || page >= data.totalPages ? 0.4 : 1 }}><Text style={{ color: colors.primary }}>Next</Text></TouchableOpacity>
      </View>
    </ScrollView>
  );
}
