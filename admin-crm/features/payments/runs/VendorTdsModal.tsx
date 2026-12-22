import React, { useCallback, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from '../../../components/AppText';
import { InlineAlert } from '../../../components/InlineAlert';
import { Money } from '../../../components/Money';
import { EmptyState, StatusPill } from '../../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { api } from '../../../utils/api';
import { useRetainedQuery } from '../../../utils/useRetainedQuery';
import { useStyles } from '../../../utils/themeContext';
import { createStyles } from './paymentRunStyles';
import { financialYearLabel, shiftFinancialYear } from './paymentRunView';

const percent = (rate: number) => `${Number((rate * 100).toFixed(3))}%`;

export function VendorTdsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  if (!visible) return null;
  return <VendorTdsBody onClose={onClose} />;
}

function VendorTdsBody({ onClose }: { onClose: () => void }) {
  const styles = useStyles(createStyles);
  const [financialYear, setFinancialYear] = useState(financialYearLabel);

  const { data, error, loading } = useRetainedQuery(
    `vendor-tds:${financialYear}`,
    useCallback(() => api.getVendorTds({ financialYear }), [financialYear]),
    'Unable to read the TDS schedule.',
  );
  const rows = data?.rows ?? [];
  const due = rows.filter(row => row.applicable);

  return (
    <AppModal
      visible
      onClose={onClose}
      title="Vendor TDS"
      subtitle={`${financialYear} · what the year owes, vendor by vendor`}
      size="lg"
      bodyPadding="normal"
      footer={[{ label: 'Close', variant: 'secondary', onPress: onClose }]}
    >
      <View style={styles.headerActions}>
        <WorkspaceButton label="‹" variant="ghost" onPress={() => setFinancialYear(shiftFinancialYear(financialYear, -1))} />
        <Text style={styles.bodyStrong}>{financialYear}</Text>
        <WorkspaceButton label="›" variant="ghost" onPress={() => setFinancialYear(shiftFinancialYear(financialYear, 1))} />
      </View>

      {error ? <InlineAlert message={error} /> : null}
      {data && !data.enabled ? (
        <Text style={styles.warningCaption}>
          TDS is switched off for this firm. The schedule still reads the ledger, so you can see what
          turning it on would deduct.
        </Text>
      ) : null}
      {data && data.withheld === false && rows.length > 0 ? (
        <Text style={styles.intro}>
          Nothing is withheld yet: posting a payment does not deduct TDS. Every figure below is what a
          run would withhold, not money already held.
        </Text>
      ) : null}

      <View style={styles.totalsCard}>
        <View>
          <Text style={styles.totalsLabel}>Vendors over a floor</Text>
          <Text style={styles.totalsValue}>{data?.totals.vendors ?? 0}</Text>
        </View>
        <View>
          <Text style={styles.totalsLabel}>On what</Text>
          <Text style={styles.totalsValue}><Money value={data?.totals.taxableAmount ?? 0} /></Text>
        </View>
        <View>
          <Text style={styles.totalsLabel}>Deduction</Text>
          <Text style={styles.totalsValue}><Money value={data?.totals.deduction ?? 0} /></Text>
        </View>
      </View>

      {loading ? (
        <Text style={styles.mutedCaption}>Reading the year…</Text>
      ) : rows.length === 0 ? (
        <EmptyState
          compact
          title="No vendor carries a TDS section"
          message="Set the section on the vendor record, and the payments made to it appear here."
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          {rows.map(row => (
            <View key={String(row.vendorId)} style={styles.vendorBlock}>
              <View style={styles.vendorRow}>
                <Text style={styles.vendorName}>{row.vendorName}</Text>
                <StatusPill status={row.applicable ? 'approved' : 'draft'} label={row.label} />
                <Text style={styles.vendorAmount}><Money value={row.deduction} /></Text>
              </View>
              <View style={styles.headerActions}>
                <Text style={styles.mutedCaption}>{row.pan || 'No PAN'}</Text>
                <Text style={styles.mutedCaption}>{percent(row.rate)}</Text>
                <Text style={styles.mutedCaption}>{row.section === '194Q' ? 'Purchases' : 'Paid'}</Text>
                <Money style={styles.mutedCaption} compact value={row.section === '194Q' ? row.purchased : row.paid} />
                {row.taxableAmount ? <Text style={styles.mutedCaption}>on</Text> : null}
                {row.taxableAmount ? <Money style={styles.mutedCaption} compact value={row.taxableAmount} /> : null}
              </View>
              <Text style={row.applicable ? styles.secondaryText : styles.mutedCaption}>{row.reason}</Text>
            </View>
          ))}
        </ScrollView>
      )}

      {due.length > 0 ? (
        <Text style={styles.mutedCaption}>
          {due.length} {due.length === 1 ? 'vendor is' : 'vendors are'} over a floor this year.
        </Text>
      ) : null}
    </AppModal>
  );
}
