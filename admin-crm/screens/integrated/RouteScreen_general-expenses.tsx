import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { InlineAlert } from '../../components/InlineAlert';
import { InputShell } from '../../components/InputShell';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { Skeleton } from '../../components/Skeleton';
import { Surface } from '../../components/Surface';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { Money } from '../../components/Money';
import { FilterChipGroup } from '../../components/FilterChip';
import { formatDate, formatMoney } from '../../utils/format';
import { usePermission } from '../../utils/permissions';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useStyles, useTheme } from '../../utils/themeContext';
import { api } from '../../utils/api';
import type { GeneralExpenseCategory } from '../../utils/api/domains/finance';
import RecordExpenseModal from '../../features/generalExpenses/RecordExpenseModal';
import {
  categoryBreakdown,
  describeExpense,
  EXPENSE_CATEGORIES,
  headline,
} from '../../features/generalExpenses/expenseCopy';

function GeneralExpenses() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { can } = usePermission();

  const [category, setCategory] = useState<GeneralExpenseCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { data, error, loading, reload } = useRetainedQuery(
    `general-expenses:${category}:${search}`,
    useCallback(
      () => api.getGeneralExpenses({ category, search: search.trim() || undefined }),
      [category, search],
    ),
    'Unable to load expenses. Please retry.',
  );

  const expenses = data?.expenses ?? [];
  const breakdown = categoryBreakdown(data ?? null);
  const canRecord = can('payment:create');

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      api.clearCache();
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  return (
    <Screen
      header={(
        <PageHeader
          title="General expenses"
          subtitle={loading && !expenses.length ? 'Loading expenses…' : headline(data ?? null, (value) => formatMoney(value))}
          actions={canRecord ? [{ label: 'Record expense', icon: 'add', variant: 'primary', onPress: () => setModalVisible(true) }] : []}
        />
      )}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        <InputShell
          placeholder="Search by number, title or payee"
          placeholderTextColor={colors.text.muted}
          icon="search"
          value={search}
          onChangeText={setSearch}
          accessibilityLabel="Search expenses"
        />

        <FilterChipGroup
          options={[{ id: 'all', label: 'All' }, ...EXPENSE_CATEGORIES.map((row) => ({ id: row.value, label: row.label }))]}
          selectedIds={[category]}
          onSelect={(id) => setCategory(id as GeneralExpenseCategory | 'all')}
          accessibilityLabel="Expense category filter"
        />

        {breakdown.length ? (
          <Surface tone="card" padded="lg" style={styles.breakdown}>
            <Text style={styles.breakdownHeading}>Where the money went</Text>
            {breakdown.map((row) => (
              <View key={row.category} style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel} numberOfLines={1}>{row.label}</Text>
                <View style={styles.breakdownBarTrack}>
                  <View style={[styles.breakdownBar, { width: `${Math.max(row.share * 100, 2)}%` }]} />
                </View>
                <Money value={row.amount} compact tone="muted" style={styles.breakdownAmount} />
              </View>
            ))}
          </Surface>
        ) : null}

        {loading && !expenses.length ? (
          <View style={styles.stack}>
            {[0, 1, 2].map((row) => <Skeleton key={row} height={72} borderRadius={Radius.md} />)}
          </View>
        ) : null}

        {!loading && !error && expenses.length === 0 ? (
          <Surface tone="card" padded="lg" style={styles.empty}>
            <Ionicons name="receipt-outline" size={22} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>Nothing recorded yet</Text>
            <Text style={styles.emptyBody}>
              Rent, electricity, salaries and the rest of the running costs go here. An expense
              is posted to the ledger when it is saved, so the books stay current without a
              second step.
            </Text>
            {canRecord ? <WorkspaceButton label="Record expense" onPress={() => setModalVisible(true)} /> : null}
          </Surface>
        ) : null}

        <View style={styles.stack}>
          {expenses.map((expense) => (
            <Surface key={expense._id} tone="card" padded="lg" style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.cardTitles}>
                  <Text style={styles.cardTitle} numberOfLines={1}>{expense.title}</Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>{describeExpense(expense)}</Text>
                </View>
                <Money value={expense.amount} style={styles.cardAmount} />
              </View>
              <Text style={styles.cardNote}>
                {expense.expenseNo} · {formatDate(expense.date, 'numeric')}
              </Text>
            </Surface>
          ))}
        </View>
      </ScrollView>

      <RecordExpenseModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onSaved={reload}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md },
  stack: { gap: Spacing.sm },
  breakdown: { gap: Spacing.sm },
  breakdownHeading: { ...Typography.caption, color: colors.text.muted, ...Typography.bodyStrong, textTransform: 'uppercase' },
  breakdownRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  breakdownLabel: { ...Typography.body, color: colors.text.secondary, width: 110 },
  breakdownBarTrack: { flex: 1, height: 6, borderRadius: Radius.pill, backgroundColor: colors.bg.primary, overflow: 'hidden' },
  breakdownBar: { height: 6, borderRadius: Radius.pill, backgroundColor: colors.primary },
  breakdownAmount: { ...Typography.body, color: colors.text.primary, minWidth: 76, textAlign: 'right' },
  card: { gap: 2 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  cardTitles: { flex: 1, gap: 2 },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardMeta: { ...Typography.caption, color: colors.text.muted },
  cardAmount: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardNote: { ...Typography.caption, color: colors.text.muted },
  empty: { alignItems: 'center', gap: Spacing.sm },
  emptyTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  emptyBody: { ...Typography.body, color: colors.text.secondary, textAlign: 'center' },
});

export default GeneralExpenses;
