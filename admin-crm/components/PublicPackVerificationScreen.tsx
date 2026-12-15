import { formatDate, formatMoneyAuto } from '../utils/format';
import React, { useEffect, useState } from 'react';
import { useTheme } from '../utils/themeContext';
import {
  PublicVerificationShell,
  VerificationField,
  VerificationFootnote,
  VerificationSection,
  VerificationStatus,
} from './PublicVerificationShell';
import { getApiBaseUrl } from '../utils/api';

type PackVerificationRecord = {
  verificationStatus: string;
  verified: boolean;
  message: string;
  scanNotice?: string | null;
  pack: { serial: string; batchNo: string; scanCount: number };
  medicine: {
    name?: string | null;
    sku?: string | null;
    category?: string | null;
    description?: string | null;
    indications?: string | null;
    benefits?: string | null;
    suggestedDosage?: string | null;
    ingredients?: string | null;
    packSize?: string | null;
    mrp?: number | null;
  };
  batch: { batchNo: string; manufacturingDate?: string | null; expiryDate?: string | null };
  manufacturer: { name?: string | null; address?: string | null; manufacturingLicenseNo?: string | null };
};

export default function PublicPackVerificationScreen({ token }: { token: string }) {
  const { colors } = useTheme();
  const [data, setData] = useState<PackVerificationRecord | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(getApiBaseUrl() + '/public/pack-verification/' + encodeURIComponent(token), { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then(async response => {
        // Success and failure bodies share one parse site, so the failure key is optional here.
        const payload: PackVerificationRecord & { error?: string } = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Pack verification record not found');
        return payload;
      })
      .then(payload => { if (active) setData(payload); })
      .catch(err => { if (active) setError(err?.message || 'Pack verification is unavailable'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const verified = data?.verificationStatus === 'VERIFIED';

  return (
    <PublicVerificationShell
      brand="Shekhar Bandhu Ayushadhalaya"
      title="Medicine pack verification"
      subtitle="Public manufacturer verification record"
      loading={loading}
      error={error}
    >
      {data ? (
        <>
          <VerificationStatus
            label={data.verificationStatus}
            message={data.message}
            note={data.scanNotice}
            color={verified ? colors.success : colors.danger}
          />

          <VerificationSection title="Pack identity">
            <VerificationField label="Unique pack serial" value={data.pack?.serial} />
            <VerificationField label="Batch number" value={data.pack?.batchNo} />
            <VerificationField label="Recorded scans" value={data.pack?.scanCount} />
          </VerificationSection>

          <VerificationSection title="Medicine">
            <VerificationField label="Name" value={data.medicine?.name} />
            <VerificationField label="SKU" value={data.medicine?.sku} />
            <VerificationField label="Category" value={data.medicine?.category} />
            <VerificationField label="Pack size" value={data.medicine?.packSize} />
            <VerificationField label="Ingredients" value={data.medicine?.ingredients} strong={false} />
            <VerificationField label="Indications" value={data.medicine?.indications} strong={false} />
            <VerificationField label="Suggested dosage" value={data.medicine?.suggestedDosage} strong={false} />
            <VerificationField label="MRP" value={data.medicine?.mrp == null ? null : `${formatMoneyAuto(data.medicine.mrp)}`} />
          </VerificationSection>

          <VerificationSection title="Batch and manufacturer">
            <VerificationField label="Manufacturing date" value={data.batch?.manufacturingDate ? formatDate(data.batch.manufacturingDate) : null} />
            <VerificationField label="Expiry date" value={data.batch?.expiryDate ? formatDate(data.batch.expiryDate) : null} />
            <VerificationField label="Manufacturer" value={data.manufacturer?.name} />
            <VerificationField label="Address" value={data.manufacturer?.address} strong={false} />
            <VerificationField label="Manufacturing licence" value={data.manufacturer?.manufacturingLicenseNo} />
          </VerificationSection>

          <VerificationFootnote text="This page confirms a registered pack serial and its batch release record. It does not replace medical advice or official regulatory documentation. If the status is not VERIFIED, do not rely on this label and contact the manufacturer." />
        </>
      ) : null}
    </PublicVerificationShell>
  );
}
