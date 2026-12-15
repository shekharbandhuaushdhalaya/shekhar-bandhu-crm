import { formatDate, formatMoneyAuto } from '../utils/format';
import React, { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useStyles, useTheme } from '../utils/themeContext';
import { createStyles } from './publicVerificationStyles';
import {
  PublicVerificationShell,
  VerificationField,
  VerificationFootnote,
  VerificationParagraph,
  VerificationSection,
  VerificationStatus,
} from './PublicVerificationShell';
import { getApiBaseUrl } from '../utils/api';
import { AppText as Text } from './AppText';
import { messageOf } from '../utils/errorMessage';

type Verification = {
  verificationStatus: string; verified: boolean; message: string;
  medicine: { name?: string | null; sku?: string | null; category?: string | null; description?: string | null; indications?: string | null; benefits?: string | null; suggestedDosage?: string | null; ingredients?: string | null; packSize?: string | null; mrp?: number | null };
  batch: { batchNo: string; manufacturingDate?: string | null; expiryDate?: string | null };
  manufacturer: { name?: string | null; address?: string | null; manufacturingLicenseNo?: string | null };
};

const NOT_RECORDED = 'Not recorded';

export default function PublicBatchVerificationScreen({ token: suppliedToken }: { token?: string }) {
  const styles = useStyles(createStyles);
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
      } catch (err) {
        if (active) setError(messageOf(err, 'Batch verification is temporarily unavailable.'));
      } finally { if (active) setLoading(false); }
    };
    load();
    return () => { active = false; };
  }, [token]);

  const verified = record?.verificationStatus === 'VERIFIED';
  const date = (value?: string | null) => value ? formatDate(value) : NOT_RECORDED;
  const medicine = record?.medicine;

  return (
    <PublicVerificationShell
      brand="Shekhar Bandhu Ayushadhalaya"
      title="Medicine & batch verification"
      subtitle="Public manufacturer verification record"
      loading={loading}
      error={error}
    >
      {record ? (
        <>
          <VerificationStatus
            label={record.verificationStatus.replace('_', ' ')}
            message={record.message}
            color={verified ? colors.success : colors.danger}
          />

          <VerificationSection title="Medicine">
            <Text style={styles.medicineName}>{medicine?.name || 'Medicine details unavailable'}</Text>
            <Text style={styles.medicineMeta}>
              SKU: {medicine?.sku || '—'} · {medicine?.category || 'Category not recorded'}
            </Text>
            {medicine?.description ? <VerificationParagraph text={medicine.description} /> : null}
            <VerificationField label="Indications" value={medicine?.indications} strong={false} />
            <VerificationField label="Product benefits" value={medicine?.benefits} strong={false} />
            <VerificationField label="Suggested dosage (as recorded by manufacturer)" value={medicine?.suggestedDosage} strong={false} />
            <VerificationField label="Ingredients" value={medicine?.ingredients} strong={false} />
          </VerificationSection>

          <VerificationSection title="Batch details">
            <VerificationField label="Batch number" value={record.batch.batchNo} />
            <VerificationField label="Manufacturing date" value={date(record.batch.manufacturingDate)} />
            <VerificationField label="Expiry date" value={date(record.batch.expiryDate)} />
            <VerificationField label="Pack size" value={medicine?.packSize} />
            <VerificationField label="MRP" value={medicine?.mrp == null ? null : `${formatMoneyAuto(medicine.mrp)}`} />
          </VerificationSection>

          <VerificationSection title="Manufacturer">
            <VerificationField label="Name" value={record.manufacturer?.name || NOT_RECORDED} />
            <VerificationField label="Address" value={record.manufacturer?.address || NOT_RECORDED} strong={false} />
            <VerificationField label="Manufacturing licence" value={record.manufacturer?.manufacturingLicenseNo || NOT_RECORDED} />
          </VerificationSection>

          <VerificationFootnote text="This page verifies the batch record held by the manufacturer. It does not authenticate an individual pack or replace statutory labelling." />
        </>
      ) : null}
    </PublicVerificationShell>
  );
}
