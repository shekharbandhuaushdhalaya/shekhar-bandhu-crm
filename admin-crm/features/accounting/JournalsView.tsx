import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { Money } from '../../components/Money';
import { AppModal } from '../../components/AppModal';
import { FormField } from '../../components/FormField';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { FilterChip } from '../../components/FilterChip';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { DataTable, Column } from '../../components/DataTable';
import { useDetailTableStyles } from '../../components/DetailTable';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { api, JournalEntry, LedgerAccount } from '../../utils/api';
import { formatDate, fromMinor, formatMoney } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createAccountingStyles } from './accountingStyles';
import { messageOf } from '../../utils/errorMessage';

const SOURCE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'manual', label: 'Manual' },
  { id: 'sale_invoice', label: 'Sales' },
  { id: 'purchase_invoice', label: 'Purchases' },
  { id: 'payment', label: 'Payments' },
  { id: 'sales_return', label: 'Returns' },
  { id: 'year_close', label: 'Year close' },
];

type DraftLine = { accountCode: string; amount: string; side: 'debit' | 'credit' };

const emptyDraftLine = (): DraftLine => ({ accountCode: '', amount: '', side: 'debit' });

export function JournalsView({ from, to }: { from?: string; to?: string }) {
  const styles = useStyles(createAccountingStyles);
  const detail = useDetailTableStyles();
  const { colors } = useTheme();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const canPost = usePermission().can('accounting:post');
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sourceType, setSourceType] = useState('all');
  const [selected, setSelected] = useState<JournalEntry | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [accounts, setAccounts] = useState<LedgerAccount[]>([]);
  const [draftDate, setDraftDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [draftNarration, setDraftNarration] = useState('');
  const [draftReference, setDraftReference] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([emptyDraftLine(), emptyDraftLine()]);
  const [saving, setSaving] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.getJournalEntries({
        from,
        to,
        sourceType: sourceType === 'all' ? undefined : sourceType,
        limit: 200,
      });
      if (requestId === requestRef.current) setEntries(result);
    } catch (err) {
      if (requestId === requestRef.current) setError(messageOf(err, 'Unable to load journal entries'));
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [from, to, sourceType]);

  // Refreshing on focus keeps the books current when the user returns from
  // posting a document in another tab.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const openComposer = async () => {
    setComposerOpen(true);
    if (accounts.length) return;
    try {
      setAccounts(await api.getLedgerAccounts());
    } catch (err) {
      showToast(messageOf(err, 'Unable to load the chart of accounts'), 'error');
    }
  };

  const draftTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const line of draftLines) {
      const amount = Math.round(Number(line.amount || 0) * 100);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      if (line.side === 'debit') debit += amount;
      else credit += amount;
    }
    return { debit, credit, balanced: debit > 0 && debit === credit };
  }, [draftLines]);

  const postableAccounts = useMemo(() => accounts.filter(account => !account.isGroup && account.isActive), [accounts]);

  const submitDraft = async () => {
    const lines = draftLines
      .map(line => ({
        accountCode: line.accountCode,
        debitMinor: line.side === 'debit' ? Math.round(Number(line.amount || 0) * 100) : 0,
        creditMinor: line.side === 'credit' ? Math.round(Number(line.amount || 0) * 100) : 0,
      }))
      .filter(line => line.accountCode && (line.debitMinor > 0 || line.creditMinor > 0));

    if (!draftNarration.trim()) return showToast('Add a narration so the entry explains itself', 'error');
    if (lines.length < 2) return showToast('A journal entry needs at least two lines', 'error');
    if (!draftTotals.balanced) return showToast('Debits and credits must match before you post', 'error');

    setSaving(true);
    try {
      await api.postJournalEntry({
        date: draftDate,
        narration: draftNarration.trim(),
        reference: draftReference.trim() || undefined,
        lines,
      });
      showToast('Journal entry posted', 'success');
      setComposerOpen(false);
      setDraftNarration('');
      setDraftReference('');
      setDraftLines([emptyDraftLine(), emptyDraftLine()]);
      await load();
    } catch (err) {
      showToast(messageOf(err, 'The entry could not be posted'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const reverseEntry = (entry: JournalEntry) => {
    confirm({
      title: `Reverse ${entry.entryNo}?`,
      description: 'A reversing entry is posted against this one. Nothing is deleted, so the trail stays intact.',
      confirmLabel: 'Reverse entry',
      destructive: true,
      onConfirm: async () => {
        try {
          await api.reverseJournalEntry(entry._id, 'Reversed from the books screen');
          showToast(`${entry.entryNo} reversed`, 'success');
          setSelected(null);
          await load();
        } catch (err) {
          showToast(messageOf(err, 'The entry could not be reversed'), 'error');
        }
      },
    });
  };

  const columns: Column<JournalEntry>[] = [
    {
      key: 'entryNo',
      title: 'Entry',
      width: 150,
      render: entry => (
        <View style={styles.cellWrap}>
          <Text style={styles.cellStrong}>{entry.entryNo}</Text>
          <Text style={styles.cellCode}>{formatDate(entry.date)}</Text>
        </View>
      ),
    },
    {
      key: 'narration',
      title: 'Narration',
      flex: 3,
      render: entry => (
        <View style={styles.cellWrap}>
          <Text style={detail.cellText} numberOfLines={1}>{entry.narration}</Text>
          <Text style={styles.cellCode}>{entry.sourceType.replace(/_/g, ' ')}</Text>
        </View>
      ),
    },
    {
      key: 'amount',
      title: 'Amount (₹)',
      width: 140,
      align: 'right',
      render: entry => (
        <View style={[styles.cellWrap, { alignItems: 'flex-end' }]}>
          <Money value={fromMinor(entry.totalMinor)} compact style={detail.cellText} />
        </View>
      ),
    },
    {
      key: 'status',
      title: 'Status',
      width: 110,
      render: entry => (
        <View style={styles.cellWrap}>
          <Text style={styles.cellCode}>{entry.status === 'reversed' ? 'Reversed' : 'Posted'}</Text>
        </View>
      ),
    },
  ];

  const detailLines = selected?.lines || [];

  return (
    <View style={styles.stack}>
      <View style={styles.rangeRow}>
        {SOURCE_FILTERS.map(filter => (
          <FilterChip
            key={filter.id}
            label={filter.label}
            selected={sourceType === filter.id}
            onPress={() => setSourceType(filter.id)}
            accessibilityLabel={`Show ${filter.label.toLowerCase()} journal entries`}
            tone="tint"
          />
        ))}
        <View style={styles.flexFill} />
        {canPost ? <WorkspaceButton label="New entry" icon="add" onPress={openComposer} /> : null}
      </View>

      {error ? <WorkspaceError message={error} onRetry={load} /> : null}

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Journal entries</Text>
          <Text style={styles.cardCaption}>Every posting the system has made, newest first. Open one to read its lines.</Text>
        </View>
        <DataTable
          data={error ? [] : entries}
          columns={columns}
          keyExtractor={entry => entry._id}
          isLoading={loading}
          onRowPress={setSelected}
          ListEmptyComponent={
            <EmptyState
              icon="book-outline"
              title="No entries yet"
              message="Finalising an invoice, recording a payment or posting a manual entry writes the first one."
            />
          }
        />
      </View>

      <AppModal visible={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.entryNo || 'Journal entry'} size="lg">
        {selected ? (
          <View>
            <Text style={styles.cardCaption}>{formatDate(selected.date)} · {selected.sourceType.replace(/_/g, ' ')}</Text>
            <Text style={styles.cardTitle}>{selected.narration}</Text>
            <View style={styles.topSm}>
              {detailLines.map((line, index) => (
                <View key={`${line.accountCode}-${index}`} style={styles.lineRow}>
                  <View style={styles.flexFill}>
                    <Text style={styles.lineName}>{line.accountName || line.accountCode}</Text>
                    <Text style={styles.lineCode}>{line.accountCode}{line.memo ? ` · ${line.memo}` : ''}</Text>
                  </View>
                  <View style={styles.alignEnd}>
                    {line.debitMinor > 0 ? <Money value={fromMinor(line.debitMinor)} style={styles.lineAmount} /> : null}
                    {line.creditMinor > 0 ? <Money value={fromMinor(line.creditMinor)} style={styles.lineAmount} /> : null}
                    <Text style={styles.lineCode}>{line.debitMinor > 0 ? 'Dr' : 'Cr'}</Text>
                  </View>
                </View>
              ))}
            </View>
            {selected.status === 'posted' && canPost ? (
              <View style={styles.topMd}>
                <WorkspaceButton label="Reverse this entry" variant="secondary" onPress={() => reverseEntry(selected)} />
              </View>
            ) : (
              <Text style={[styles.note, { marginTop: 16 }]}>Reversed{selected.voidReason ? `: ${selected.voidReason}` : ''}.</Text>
            )}
          </View>
        ) : null}
      </AppModal>

      <AppModal visible={composerOpen} onClose={() => setComposerOpen(false)} title="New journal entry" size="lg">
        <ScrollView style={styles.composerScroll}>
          <FormField label="Date">
            <CustomDatePicker value={draftDate} onChange={setDraftDate} />
          </FormField>
          <FormField label="Narration">
            <TextInput value={draftNarration} onChangeText={setDraftNarration} placeholder="What this entry records" />
          </FormField>
          <FormField label="Reference (optional)">
            <TextInput value={draftReference} onChangeText={setDraftReference} placeholder="Voucher or document number" />
          </FormField>

          <Text style={[styles.cardTitle, { marginTop: 8 }]}>Lines</Text>
          {draftLines.map((line, index) => (
            <View key={index} style={styles.lineEditorRow}>
              <View style={styles.flexDouble}>
                <FormField label={`Account ${index + 1}`}>
                  <ResponsiveSelect
                    value={line.accountCode || null}
                    onChange={code => setDraftLines(lines => lines.map((item, i) => i === index ? { ...item, accountCode: code } : item))}
                    options={postableAccounts.map(account => ({ value: account.code, label: account.name, description: account.code }))}
                    placeholder="Choose an account"
                    searchable
                    searchPlaceholder="Search the chart of accounts"
                    accessibilityLabel={`Account for line ${index + 1}`}
                  />
                </FormField>
              </View>
              <View style={styles.amountField}>
                <FormField label="Amount">
                  <TextInput
                    value={line.amount}
                    onChangeText={value => setDraftLines(lines => lines.map((item, i) => i === index ? { ...item, amount: value.replace(/[^0-9.]/g, '') } : item))}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                  />
                </FormField>
              </View>
              <View style={styles.amountField}>
                <FormField label="Side">
                  <View style={styles.gapXxs}>
                    <FilterChip
                      label="Dr"
                      selected={line.side === 'debit'}
                      onPress={() => setDraftLines(lines => lines.map((item, i) => i === index ? { ...item, side: 'debit' } : item))}
                      accessibilityLabel={`Line ${index + 1} debit`}
                    />
                    <FilterChip
                      label="Cr"
                      selected={line.side === 'credit'}
                      onPress={() => setDraftLines(lines => lines.map((item, i) => i === index ? { ...item, side: 'credit' } : item))}
                      accessibilityLabel={`Line ${index + 1} credit`}
                    />
                  </View>
                </FormField>
              </View>
            </View>
          ))}

          <WorkspaceButton label="Add line" variant="secondary" onPress={() => setDraftLines(lines => [...lines, emptyDraftLine()])} />

          <View style={[styles.totalRow, { borderTopWidth: 0 }]}>
            <Text style={styles.totalLabel}>Dr {formatMoney(fromMinor(draftTotals.debit))} · Cr {formatMoney(fromMinor(draftTotals.credit))}</Text>
            <Ionicons
              name={draftTotals.balanced ? 'checkmark-circle-outline' : 'alert-circle-outline'}
              size={16}
              color={draftTotals.balanced ? colors.success : colors.text.muted}
            />
          </View>

          <View style={styles.actionsRow}>
            <WorkspaceButton label="Cancel" variant="secondary" onPress={() => setComposerOpen(false)} />
            <WorkspaceButton
              label={saving ? 'Posting…' : 'Post entry'}
              onPress={submitDraft}
              disabled={saving || !draftTotals.balanced}
            />
          </View>
        </ScrollView>
      </AppModal>
    </View>
  );
}
