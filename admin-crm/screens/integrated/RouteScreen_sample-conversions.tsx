import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { FilterChipGroup } from '../../components/FilterChip';
import { InlineAlert } from '../../components/InlineAlert';
import { Money } from '../../components/Money';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { Skeleton } from '../../components/Skeleton';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { Surface } from '../../components/Surface';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { LightColors, Radius, Semibold, Spacing, Typography } from '../../constants/theme';
import { formatDate, formatMoney } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useRetainedList } from '../../utils/useRetainedList';
import { useStyles, useTheme } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { api } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import type { SampleConversionList, SampleConversionRecord, SampleConversionStatus } from '../../utils/api/domains/fieldforce';
import RecordSampleModal from '../../features/sampleConversions/RecordSampleModal';
import ConvertSampleModal from '../../features/sampleConversions/ConvertSampleModal';
import {
  CONVERSION_STATUSES,
  describeRecord,
  headline,
  statusLabel,
  statusTone,
} from '../../features/sampleConversions/sampleCopy';

function SampleConversions() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const { showToast } = useToast();

  const [status, setStatus] = useState<SampleConversionStatus | 'all'>('all');
  const [recordOpen, setRecordOpen] = useState(false);
  const [converting, setConverting] = useState<SampleConversionRecord | null>(null);

  // The summary comes from the server's $group over the whole filter, so a page of
  // records never changes the rate it is judged against.
  const {
    rows: records,
    extras,
    error,
    loading,
    reload,
    refresh: onRefresh,
    refreshing,
    loadMoreOnScroll,
  } = useRetainedList<SampleConversionRecord, Omit<SampleConversionList, 'records'>>(
    `sample-conversions:${status}`,
    useCallback(async (page: number) => {
      const result = await api.getSampleConversions(
        { status: status === 'all' ? undefined : status },
        page,
      );
      return {
        data: result.records,
        page: result.page,
        totalPages: Math.max(1, Math.ceil(result.total / result.limit)),
        extras: {
          total: result.total,
          totalSamplesGiven: result.totalSamplesGiven,
          totalConverted: result.totalConverted,
          conversionRatePercent: result.conversionRatePercent,
          totalPrescriptionRevenue: result.totalPrescriptionRevenue,
        },
      };
    }, [status]),
    'Unable to load sample conversions. Please retry.',
  );

  const listed = useMemo<SampleConversionList>(
    () => ({
      records,
      total: extras.total ?? records.length,
      totalSamplesGiven: extras.totalSamplesGiven ?? 0,
      totalConverted: extras.totalConverted ?? 0,
      conversionRatePercent: extras.conversionRatePercent ?? 0,
      totalPrescriptionRevenue: extras.totalPrescriptionRevenue ?? 0,
    }),
    [records, extras],
  );
  const canCreate = can('mr:create');
  const canConvert = can('mr:edit');

  const reminder = useCallback(async (record: SampleConversionRecord) => {
    try {
      await api.createSampleConversion({
        mrId: record.mrId,
        mrName: record.mrName,
        doctorId: record.doctorId,
        doctorName: record.doctorName,
        productId: record.productId,
        productName: record.productName,
        samplesQtyGiven: record.samplesQtyGiven,
      });
      showToast(`Another ${record.samplesQtyGiven} samples recorded for ${record.doctorName}`, 'success');
      await reload();
    } catch (reminderError) {
      showToast(messageOf(reminderError, 'The samples could not be recorded again.'), 'error');
    }
  }, [reload, showToast]);

  return (
    <Screen
      header={(
        <PageHeader
          title="Samples"
          subtitle={loading && !records.length ? 'Loading sample records…' : headline(listed, formatMoney)}
          actions={canCreate ? [{ label: 'Record samples', icon: 'add', variant: 'primary', onPress: () => setRecordOpen(true) }] : []}
        />
      )}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        onScroll={loadMoreOnScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        <FilterChipGroup
          options={[{ id: 'all', label: 'All' }, ...CONVERSION_STATUSES.map((row) => ({ id: row.value, label: row.label }))]}
          selectedIds={[status]}
          onSelect={(id) => setStatus(id as SampleConversionStatus | 'all')}
          accessibilityLabel="Conversion status filter"
        />

        {records.length ? (
          <Surface tone="card" padded="lg" style={styles.summary}>
            <View style={styles.summaryCell}>
              <Text style={styles.summaryValue}>{listed.totalSamplesGiven}</Text>
              <Text style={styles.summaryLabel}>samples given</Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={styles.summaryValue}>{listed.conversionRatePercent.toFixed(1)}%</Text>
              <Text style={styles.summaryLabel}>converted</Text>
            </View>
            <View style={styles.summaryCell}>
              <Money value={listed.totalPrescriptionRevenue} style={styles.summaryValue} />
              <Text style={styles.summaryLabel}>prescriptions</Text>
            </View>
          </Surface>
        ) : null}

        {loading && !records.length ? (
          <View style={styles.stack}>
            {[0, 1, 2, 3].map((row) => <Skeleton key={row} height={80} borderRadius={Radius.md} />)}
          </View>
        ) : null}

        {!loading && !error && records.length === 0 ? (
          <Surface tone="card" padded="lg" style={styles.empty}>
            <Ionicons name="flask-outline" size={22} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No samples recorded for this filter</Text>
            <Text style={styles.emptyBody}>
              A record starts as pending. When the doctor prescribes, mark it converted and enter
              what the prescription was worth.
            </Text>
            {canCreate ? <WorkspaceButton label="Record samples" onPress={() => setRecordOpen(true)} /> : null}
          </Surface>
        ) : null}

        <View style={styles.stack}>
          {records.map((record) => (
            <Surface key={record._id} tone="card" padded="lg" style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.cardTitles}>
                  <Text style={styles.cardTitle} numberOfLines={1}>{record.doctorName}</Text>
                  <Text style={styles.cardMeta} numberOfLines={2}>{describeRecord(record)}</Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>Given by {record.mrName}</Text>
                </View>
                <View style={styles.cardRight}>
                  <StatusPill label={statusLabel(record.conversionStatus)} tone={statusTone(record.conversionStatus)} />
                  {record.conversionStatus === 'converted' ? (
                    <Money value={record.prescriptionOrderAmount} style={styles.amount} />
                  ) : null}
                </View>
              </View>

              <View style={styles.cardFoot}>
                <Text style={styles.cardNote} numberOfLines={1}>
                  {record.conversionStatus === 'converted' && record.convertedAt
                    ? `Converted ${formatDate(record.convertedAt, 'numeric')}`
                    : `Given ${formatDate(record.givenDate, 'numeric')}`}
                </Text>
                {canConvert && record.conversionStatus !== 'converted' ? (
                  <WorkspaceButton
                    label="Mark converted"
                    size="sm"
                    onPress={() => setConverting(record)}
                  />
                ) : null}
                {canCreate ? (
                  <WorkspaceButton
                    label="Record again"
                    size="sm"
                    variant="ghost"
                    accessibilityLabel={`Record the same samples again for ${record.doctorName}`}
                    onPress={() => reminder(record)}
                  />
                ) : null}
              </View>
            </Surface>
          ))}
        </View>
      </ScrollView>

      <RecordSampleModal visible={recordOpen} onClose={() => setRecordOpen(false)} onSaved={reload} />
      <ConvertSampleModal record={converting} onClose={() => setConverting(null)} onSaved={reload} />
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md },
  stack: { gap: Spacing.sm },
  summary: { flexDirection: 'row', gap: Spacing.md },
  summaryCell: { flex: 1, gap: 2 },
  summaryValue: { ...Typography.h3, color: colors.text.primary, ...Semibold },
  summaryLabel: { ...Typography.caption, color: colors.text.muted },
  card: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  cardTitles: { flex: 1, gap: 2 },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardMeta: { ...Typography.caption, color: colors.text.muted },
  cardRight: { alignItems: 'flex-end', gap: Spacing.xs },
  amount: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardNote: { ...Typography.caption, color: colors.text.secondary, flex: 1 },
  empty: { alignItems: 'center', gap: Spacing.sm },
  emptyTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  emptyBody: { ...Typography.body, color: colors.text.secondary, textAlign: 'center' },
});

export default SampleConversions;
