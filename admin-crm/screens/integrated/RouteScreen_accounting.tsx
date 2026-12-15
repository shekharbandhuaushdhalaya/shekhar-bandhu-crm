import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { FilterChip } from '../../components/FilterChip';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { AppText as Text } from '../../components/AppText';
import UnauthorizedScreen from '../../components/UnauthorizedScreen';
import { usePermission } from '../../utils/permissions';
import { useStyles } from '../../utils/themeContext';
import { BOOKS_RANGE_PRESETS, BooksRangePreset, resolveBooksRange } from '../../features/accounting/accountingRange';
import { createAccountingStyles } from '../../features/accounting/accountingStyles';
import { TrialBalanceView } from '../../features/accounting/TrialBalanceView';
import { ProfitAndLossView } from '../../features/accounting/ProfitAndLossView';
import { BalanceSheetView } from '../../features/accounting/BalanceSheetView';
import { GstBooksView } from '../../features/accounting/GstBooksView';
import { JournalsView } from '../../features/accounting/JournalsView';
import { PeriodView } from '../../features/accounting/PeriodView';
import { ReconciliationView } from '../../features/accounting/ReconciliationView';
import { OpeningBalancesView } from '../../features/accounting/OpeningBalancesView';

type BooksTab = 'trialBalance' | 'profitAndLoss' | 'balanceSheet' | 'gst' | 'journals' | 'reconciliation' | 'opening' | 'period';

const TABS: { id: BooksTab; label: string; icon: 'list-outline' | 'trending-up-outline' | 'business-outline' | 'receipt-outline' | 'book-outline' | 'git-compare-outline' | 'open-outline' | 'lock-closed-outline' }[] = [
  { id: 'trialBalance', label: 'Trial balance', icon: 'list-outline' },
  { id: 'profitAndLoss', label: 'Profit & loss', icon: 'trending-up-outline' },
  { id: 'balanceSheet', label: 'Balance sheet', icon: 'business-outline' },
  { id: 'gst', label: 'GST', icon: 'receipt-outline' },
  { id: 'journals', label: 'Journals', icon: 'book-outline' },
  { id: 'reconciliation', label: 'Reconciliation', icon: 'git-compare-outline' },
  { id: 'opening', label: 'Opening', icon: 'open-outline' },
  { id: 'period', label: 'Period', icon: 'lock-closed-outline' },
];

const isTab = (value: unknown): value is BooksTab => TABS.some(tab => tab.id === value);
const today = () => new Date().toISOString().slice(0, 10);

export default function AccountingPage() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const canView = usePermission().can('accounting:view');
  const styles = useStyles(createAccountingStyles);
  const [tab, setTab] = useState<BooksTab>(isTab(params.tab) ? params.tab : 'trialBalance');
  const [preset, setPreset] = useState<BooksRangePreset>('fiscalYear');
  const [asOf, setAsOf] = useState(today);
  const range = resolveBooksRange(preset);
  const usesRange = tab === 'trialBalance' || tab === 'profitAndLoss' || tab === 'gst' || tab === 'journals' || tab === 'reconciliation';

  if (!canView) return <UnauthorizedScreen requiredPermission="accounting:view" />;

  return (
    <Screen
      header={<PageHeader title="Books" showTitle subtitle="The ledger every invoice, payment and return is written into." />}
      toolbar={
        <View style={styles.toolbarStack}>
          <WorkspaceTabs tabs={TABS} value={tab} onChange={setTab} accessibilityLabel="Books sections" />
          <View style={styles.rangeRow}>
            {usesRange ? (
              <>
                {BOOKS_RANGE_PRESETS.map(option => (
                  <FilterChip
                    key={option.id}
                    label={option.label}
                    selected={preset === option.id}
                    onPress={() => setPreset(option.id)}
                    accessibilityLabel={`Read the books for ${option.label.toLowerCase()}`}
                    tone="tint"
                  />
                ))}
                <Text style={styles.rangeCaption}>
                  {range.from && range.to ? `${range.from} to ${range.to}` : 'Every posted entry'}
                </Text>
              </>
            ) : null}
            {tab === 'balanceSheet' ? (
              <>
                <Text style={styles.rangeCaption}>As at</Text>
                <CustomDatePicker value={asOf} onChange={setAsOf} compact />
              </>
            ) : null}
          </View>
        </View>
      }
    >
      <ScrollView contentContainerStyle={{ paddingBottom: 64 }}>
        {tab === 'trialBalance' ? <TrialBalanceView from={range.from} to={range.to} /> : null}
        {tab === 'profitAndLoss' ? <ProfitAndLossView from={range.from} to={range.to} /> : null}
        {tab === 'balanceSheet' ? <BalanceSheetView asOf={asOf} /> : null}
        {tab === 'gst' ? <GstBooksView from={range.from} to={range.to} /> : null}
        {tab === 'journals' ? <JournalsView from={range.from} to={range.to} /> : null}
        {tab === 'reconciliation' ? <ReconciliationView from={range.from} to={range.to} /> : null}
        {tab === 'opening' ? <OpeningBalancesView /> : null}
        {tab === 'period' ? <PeriodView /> : null}
      </ScrollView>
    </Screen>
  );
}
