import { formatDate } from '../utils/format';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Typography, Spacing, Radius } from '../constants/theme';
import { useTheme } from '../utils/themeContext';
import { useLocalSearchParams } from 'expo-router';
import { getApiBaseUrl } from '../utils/api';

type Verification = {
  verificationStatus: string; verified: boolean; message: string;
  medicine: { name?: string | null; sku?: string | null; category?: string | null; description?: string | null; indications?: string | null; benefits?: string | null; suggestedDosage?: string | null; ingredients?: string | null; packSize?: string | null; mrp?: number | null };
  batch: { batchNo: string; manufacturingDate?: string | null; expiryDate?: string | null };
  manufacturer: { name?: string | null; address?: string | null; manufacturingLicenseNo?: string | null };
};

export default function PublicBatchVerificationScreen({ token: suppliedToken }: { token?: string }) {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = suppliedToken || String(params.token || '');
  const [record, setRecord] = useState<Verification | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError('');
      try {
        if (!/^[a-f0-9]{64}$/i.test(token)) throw new Error('This batch verification link is invalid.');
        const response = await fetch(getApiBaseUrl() + '/public/batch-verification/' + encodeURIComponent(token), { headers: { Accept: 'application/json' } });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Unable to verify this batch.');
        if (active) setRecord(payload);
      } catch (err: any) {
        if (active) setError(err && err.message ? err.message : 'Batch verification is temporarily unavailable.');
      } finally { if (active) setLoading(false); }
    };
    load();
    return () => { active = false; };
  }, [token]);
  const statusColor = record && record.verificationStatus === 'VERIFIED' ? colors.success : colors.danger;
  const date = (value?: string | null) => value ? formatDate(value) : 'Not recorded';
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: Spacing.md, backgroundColor: colors.bg.primary }}>
      <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center', backgroundColor: colors.bg.card, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.md, borderWidth: 1, borderColor: colors.border }}>
        <View style={{ gap: Spacing.xs }}>
          <Text style={{ ...Typography.eyebrow, color: colors.primary, letterSpacing: 1 }}>SHEKHAR BANDHU AYUSHADHALAYA</Text>
          <Text style={{ ...Typography.h1, fontWeight: '600', color: colors.text.primary }}>Medicine & Batch Verification</Text>
          <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Public manufacturer verification record</Text>
        </View>
        {loading ? <ActivityIndicator size="large" color={colors.primary} /> : error ? (
          <View accessibilityRole="alert" style={{ padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.danger + '10' }}>
            <Text style={{ ...Typography.bodySm, color: colors.danger, fontWeight: '600' }}>{error}</Text>
          </View>
        ) : record ? (
          <>
            <View style={{ borderWidth: 1, borderColor: statusColor, backgroundColor: statusColor + '10', borderRadius: Radius.lg, padding: Spacing.md, gap: 6 }}>
              <Text style={{ ...Typography.h3, color: statusColor, fontWeight: '600' }}>{record.verificationStatus.replace('_', ' ')}</Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>{record.message}</Text>
            </View>
            <View style={{ gap: 6 }}>
              <Text style={{ ...Typography.h2, fontWeight: '600', color: colors.text.primary }}>{record.medicine?.name || 'Medicine details unavailable'}</Text>
              <Text style={{ ...Typography.caption, color: colors.text.secondary }}>SKU: {record.medicine?.sku || '—'} · {record.medicine?.category || 'Category not recorded'}</Text>
              {record.medicine?.description ? <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>{record.medicine.description}</Text> : null}
            </View>
            {record.medicine?.indications ? <View style={{ gap: Spacing.xs }}><Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Indications</Text><Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{record.medicine.indications}</Text></View> : null}
            {record.medicine?.benefits ? <View style={{ gap: Spacing.xs }}><Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Product benefits</Text><Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{record.medicine.benefits}</Text></View> : null}
            {record.medicine?.suggestedDosage ? <View style={{ gap: Spacing.xs }}><Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Suggested dosage (as recorded by manufacturer)</Text><Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{record.medicine.suggestedDosage}</Text></View> : null}
            <View style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.md, gap: Spacing.sm }}>
              <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>Batch details</Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>Batch number: {record.batch.batchNo}</Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>Manufacturing date: {date(record.batch.manufacturingDate)}</Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>Expiry date: {date(record.batch.expiryDate)}</Text>
              {record.medicine?.packSize ? <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>Pack size: {record.medicine.packSize}</Text> : null}
              {record.medicine?.mrp !== null && record.medicine?.mrp !== undefined ? <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>MRP: ₹{record.medicine.mrp}</Text> : null}
            </View>
            {record.medicine?.ingredients ? <View style={{ gap: Spacing.xs }}><Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Ingredients</Text><Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{record.medicine.ingredients}</Text></View> : null}
            <View style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.md, gap: Spacing.sm }}>
              <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>Manufacturer</Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary }}>{record.manufacturer?.name || 'Not recorded'}</Text>
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>{record.manufacturer?.address || 'Address not recorded'}</Text>
              <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Manufacturing licence: {record.manufacturer?.manufacturingLicenseNo || 'Not recorded'}</Text>
            </View>
            <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.xs }}>This page verifies the batch record held by the manufacturer. It does not authenticate an individual pack or replace statutory labelling.</Text>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}
