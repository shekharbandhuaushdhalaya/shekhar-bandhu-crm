import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { getApiBaseUrl } from '../utils/api';

type Verification = {
  verificationStatus: string; verified: boolean; message: string;
  medicine: { name?: string | null; sku?: string | null; category?: string | null; description?: string | null; indications?: string | null; benefits?: string | null; suggestedDosage?: string | null; ingredients?: string | null; packSize?: string | null; mrp?: number | null };
  batch: { batchNo: string; manufacturingDate?: string | null; expiryDate?: string | null };
  manufacturer: { name?: string | null; address?: string | null; manufacturingLicenseNo?: string | null };
};

export default function PublicBatchVerificationScreen({ token: suppliedToken }: { token?: string }) {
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
  const statusColor = record && record.verificationStatus === 'VERIFIED' ? '#176b3a' : '#a33b25';
  const date = (value?: string | null) => value ? new Date(value).toLocaleDateString('en-IN') : 'Not recorded';
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 22, backgroundColor: '#f5f7f6' }}>
      <View style={{ width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 22, gap: 14 }}>
        <Text style={{ fontSize: 13, fontWeight: '800', color: '#176b3a', letterSpacing: 1 }}>SHEKHAR BANDHU AYUSHADHALAYA</Text>
        <Text style={{ fontSize: 25, fontWeight: '800', color: '#17231d' }}>Medicine & Batch Verification</Text>
        {loading ? <ActivityIndicator size="large" color="#176b3a" /> : error ? (
          <Text accessibilityRole="alert" style={{ color: '#a33b25', fontSize: 15 }}>{error}</Text>
        ) : record ? (
          <>
            <View style={{ borderWidth: 1, borderColor: statusColor, borderRadius: 10, padding: 14, gap: 5 }}>
              <Text style={{ color: statusColor, fontSize: 17, fontWeight: '800' }}>{record.verificationStatus.replace('_', ' ')}</Text>
              <Text style={{ color: '#27332c' }}>{record.message}</Text>
            </View>
            <Text style={{ fontSize: 19, fontWeight: '800', color: '#17231d' }}>{record.medicine?.name || 'Medicine details unavailable'}</Text>
            <Text style={{ color: '#4b5750' }}>SKU: {record.medicine?.sku || '—'} · {record.medicine?.category || 'Category not recorded'}</Text>
            {record.medicine?.description ? <Text style={{ color: '#27332c' }}>{record.medicine.description}</Text> : null}
            {record.medicine?.indications ? <><Text style={{ fontSize: 15, fontWeight: '800', color: '#17231d' }}>Indications</Text><Text style={{ color: '#27332c' }}>{record.medicine.indications}</Text></> : null}
            {record.medicine?.benefits ? <><Text style={{ fontSize: 15, fontWeight: '800', color: '#17231d' }}>Product benefits</Text><Text style={{ color: '#27332c' }}>{record.medicine.benefits}</Text></> : null}
            {record.medicine?.suggestedDosage ? <><Text style={{ fontSize: 15, fontWeight: '800', color: '#17231d' }}>Suggested dosage (as recorded by manufacturer)</Text><Text style={{ color: '#27332c' }}>{record.medicine.suggestedDosage}</Text></> : null}
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#17231d' }}>Batch details</Text>
            <Text style={{ color: '#27332c' }}>Batch number: {record.batch.batchNo}</Text>
            <Text style={{ color: '#27332c' }}>Manufacturing date: {date(record.batch.manufacturingDate)}</Text>
            <Text style={{ color: '#27332c' }}>Expiry date: {date(record.batch.expiryDate)}</Text>
            {record.medicine?.packSize ? <Text style={{ color: '#27332c' }}>Pack size: {record.medicine.packSize}</Text> : null}
            {record.medicine?.ingredients ? <><Text style={{ fontSize: 15, fontWeight: '800', color: '#17231d' }}>Ingredients</Text><Text style={{ color: '#27332c' }}>{record.medicine.ingredients}</Text></> : null}
            {record.medicine?.mrp !== null && record.medicine?.mrp !== undefined ? <Text style={{ color: '#27332c' }}>MRP: ₹{record.medicine.mrp}</Text> : null}
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#17231d' }}>Manufacturer</Text>
            <Text style={{ color: '#27332c' }}>{record.manufacturer?.name || 'Not recorded'}</Text>
            <Text style={{ color: '#27332c' }}>{record.manufacturer?.address || 'Address not recorded'}</Text>
            <Text style={{ color: '#27332c' }}>Manufacturing licence: {record.manufacturer?.manufacturingLicenseNo || 'Not recorded'}</Text>
            <Text style={{ marginTop: 8, color: '#68746c', fontSize: 12 }}>This page verifies the batch record held by the manufacturer. It does not authenticate an individual pack or replace statutory labelling.</Text>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}
