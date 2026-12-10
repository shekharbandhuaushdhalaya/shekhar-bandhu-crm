import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { getApiBaseUrl } from '../utils/api';
import { useTheme } from '../utils/themeContext';
import { Typography, Spacing, Radius } from '../constants/theme';

export default function PublicPackVerificationScreen({ token }: { token: string }) {
  const { colors } = useTheme();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch(getApiBaseUrl() + '/public/pack-verification/' + encodeURIComponent(token), { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Pack verification record not found');
        return payload;
      })
      .then(payload => { if (active) setData(payload); })
      .catch(err => { if (active) setError(err?.message || 'Pack verification is unavailable'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);
  const verified = data?.verificationStatus === 'VERIFIED';
  const statusColor = verified ? colors.success : colors.danger;
  const line = (label: string, value: any) => value ? <View style={{ marginBottom: Spacing.sm, gap: 3 }}><Text style={{ ...Typography.caption, color: colors.text.secondary }}>{label}</Text><Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '600' }}>{String(value)}</Text></View> : null;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg.primary }} contentContainerStyle={{ flexGrow: 1, padding: Spacing.md, maxWidth: 760, width: '100%', alignSelf: 'center', gap: Spacing.md }}>
      <Text style={{ color: colors.text.primary, ...Typography.h1, fontWeight: '600', marginBottom: Spacing.xs }}>Medicine Pack Verification</Text>
      <Text style={{ color: colors.text.secondary, marginBottom: Spacing.xs }}>Public manufacturer verification record</Text>
      {loading ? <ActivityIndicator color={colors.primary} size="large" /> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text> : null}
      {data ? <>
        <View style={{ borderWidth: 1, borderColor: statusColor, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.xs, backgroundColor: statusColor + '10' }}>
          <Text style={{ color: statusColor, ...Typography.h3, fontWeight: '600' }}>{data.verificationStatus}</Text>
          <Text style={{ color: colors.text.primary, marginTop: 6, lineHeight: 21 }}>{data.message}</Text>
          {data.scanNotice ? <Text style={{ color: colors.warning, marginTop: Spacing.sm, lineHeight: 20 }}>{data.scanNotice}</Text> : null}
        </View>
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.xs, backgroundColor: colors.bg.card }}>
          <Text style={{ color: colors.text.primary, ...Typography.body, fontWeight: '600', marginBottom: 12 }}>Pack identity</Text>
          {line('Unique pack serial', data.pack?.serial)}
          {line('Batch number', data.pack?.batchNo)}
          {line('Recorded scans', data.pack?.scanCount)}
        </View>
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.lg, padding: Spacing.md, marginBottom: Spacing.xs, backgroundColor: colors.bg.card }}>
          <Text style={{ color: colors.text.primary, ...Typography.body, fontWeight: '600', marginBottom: 12 }}>Medicine</Text>
          {line('Name', data.medicine?.name)}
          {line('SKU', data.medicine?.sku)}
          {line('Category', data.medicine?.category)}
          {line('Pack size', data.medicine?.packSize)}
          {line('Ingredients', data.medicine?.ingredients)}
          {line('Indications', data.medicine?.indications)}
          {line('Suggested dosage', data.medicine?.suggestedDosage)}
          {line('MRP', data.medicine?.mrp == null ? null : '₹' + data.medicine.mrp)}
        </View>
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, padding: Spacing.md, marginBottom: 12 }}>
          <Text style={{ color: colors.text.primary, fontSize: 18, fontWeight: '600', marginBottom: 12 }}>Batch and manufacturer</Text>
          {line('Manufacturing date', data.batch?.manufacturingDate ? new Date(data.batch.manufacturingDate).toLocaleDateString('en-IN') : null)}
          {line('Expiry date', data.batch?.expiryDate ? new Date(data.batch.expiryDate).toLocaleDateString('en-IN') : null)}
          {line('Manufacturer', data.manufacturer?.name)}
          {line('Address', data.manufacturer?.address)}
          {line('Manufacturing licence', data.manufacturer?.manufacturingLicenseNo)}
        </View>
      </> : null}
      <Text style={{ color: colors.text.secondary, ...Typography.caption, lineHeight: 18, marginTop: Spacing.xs }}>This page confirms a registered pack serial and its batch release record. It does not replace medical advice or official regulatory documentation. If the status is not VERIFIED, do not rely on this label and contact the manufacturer.</Text>
    </ScrollView>
  );
}
