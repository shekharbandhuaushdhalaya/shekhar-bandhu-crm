import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { FilterChipGroup } from '../../components/FilterChip';
import { InlineAlert } from '../../components/InlineAlert';
import { InputShell } from '../../components/InputShell';
import { Money } from '../../components/Money';
import { PageHeader } from '../../components/PageHeader';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { Screen } from '../../components/Screen';
import { Skeleton } from '../../components/Skeleton';
import { Surface } from '../../components/Surface';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { formatDate } from '../../utils/format';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useStyles, useTheme } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import { api } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import type { RecurringInvoiceTemplate, RecurringStatus } from '../../utils/api/domains/sales';
import StartRecurringTemplateModal from '../../features/recurringInvoices/StartRecurringTemplateModal';
import {
  describeTemplate,
  headline,
  nextRunLabel,
  runOrder,
  STATUSES,
  statusLabel,
  statusTone,
} from '../../features/recurringInvoices/recurringCopy';

function RecurringInvoices() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const { confirm } = useConfirm();
  const { showToast } = useToast();

  const [status, setStatus] = useState<RecurringStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, error, loading, reload } = useRetainedQuery(
    `recurring-invoices:${status}:${search}`,
    useCallback(
      () => api.getRecurringInvoices({
        status: status === 'all' ? undefined : status,
        search: search.trim() || undefined,
      }),
      [status, search],
    ),
    'Unable to load recurring templates. Please retry.',
  );

  const templates = runOrder(data ?? []);
  const canCreate = can('invoice:create');
  const canGenerate = can('order:create');
  const canChangeStatus = can('invoice:edit');

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      api.clearCache();
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const runGeneration = async (template: RecurringInvoiceTemplate) => {
    setBusyId(template._id);
    try {
      const result = await api.generateRecurringNow(template._id);
      showToast(result.message || `Order ${result.order?.orderNo} raised`, 'success');
      await reload();
    } catch (generateError) {
      showToast(messageOf(generateError, 'The order could not be raised.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const generateNow = (template: RecurringInvoiceTemplate) => {
    confirm({
      title: `Raise an order from ${template.templateName}?`,
      description: 'This creates a sales order and moves the next run date on. Goods still move only when a sale challan is finalised.',
      confirmLabel: 'Raise order',
      onConfirm: () => runGeneration(template),
    });
  };

  const runStatusChange = async (template: RecurringInvoiceTemplate, next: RecurringStatus) => {
    setBusyId(template._id);
    try {
      await api.setRecurringInvoiceStatus(template._id, next);
      showToast(`${template.templateName} is now ${statusLabel(next).toLowerCase()}`, 'success');
      await reload();
    } catch (statusError) {
      showToast(messageOf(statusError, 'The status could not be changed.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const changeStatus = (template: RecurringInvoiceTemplate, next: RecurringStatus) => {
    if (next !== 'cancelled') {
      void runStatusChange(template, next);
      return;
    }
    confirm({
      title: `Cancel ${template.templateName}?`,
      description: 'The server keeps a cancelled template cancelled: it stopped raising orders and there is no route to resume it.',
      confirmLabel: 'Cancel template',
      destructive: true,
      onConfirm: () => runStatusChange(template, next),
    });
  };

  return (
    <Screen
      header={(
        <PageHeader
          title="Recurring orders"
          subtitle={loading && !templates.length ? 'Loading templates…' : headline(templates)}
          actions={canCreate ? [{ label: 'New template', icon: 'add', variant: 'primary', onPress: () => setModalVisible(true) }] : []}
        />
      )}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        <InputShell
          placeholder="Search template or customer"
          placeholderTextColor={colors.text.muted}
          icon="search"
          value={search}
          onChangeText={setSearch}
          accessibilityLabel="Search recurring templates"
        />

        <FilterChipGroup
          options={[{ id: 'all', label: 'All' }, ...STATUSES.map((row) => ({ id: row.value, label: row.label }))]}
          selectedIds={[status]}
          onSelect={(id) => setStatus(id as RecurringStatus | 'all')}
          accessibilityLabel="Template status filter"
        />

        {loading && !templates.length ? (
          <View style={styles.stack}>
            {[0, 1, 2].map((row) => <Skeleton key={row} height={88} borderRadius={Radius.md} />)}
          </View>
        ) : null}

        {!loading && !error && templates.length === 0 ? (
          <Surface tone="card" padded="lg" style={styles.empty}>
            <Ionicons name="repeat-outline" size={22} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No recurring templates yet</Text>
            <Text style={styles.emptyBody}>
              A template repeats the same order on a schedule. Each run raises a sales order;
              the goods still move when a sale challan is finalised.
            </Text>
            {canCreate ? <WorkspaceButton label="New template" onPress={() => setModalVisible(true)} /> : null}
          </Surface>
        ) : null}

        <View style={styles.stack}>
          {templates.map((template) => (
            <Surface key={template._id} tone="card" padded="lg" style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.cardTitles}>
                  <Text style={styles.cardTitle} numberOfLines={1}>{template.templateName}</Text>
                  <Text style={styles.cardMeta} numberOfLines={2}>{describeTemplate(template)}</Text>
                </View>
                <Money value={template.totalAmount} style={styles.cardAmount} />
              </View>

              <View style={styles.cardFoot}>
                <StatusPill label={statusLabel(template.status)} tone={statusTone(template.status)} />
                <Text style={styles.cardNote} numberOfLines={1}>
                  {nextRunLabel(template)}
                  {template.status !== 'cancelled' ? ` · ${formatDate(template.nextRunDate, 'numeric')}` : ''}
                </Text>
              </View>

              {canGenerate || canChangeStatus ? (
                <View style={styles.actions}>
                  {canGenerate && template.status === 'active' ? (
                    <WorkspaceButton
                      label="Generate now"
                      size="sm"
                      loading={busyId === template._id}
                      onPress={() => generateNow(template)}
                    />
                  ) : null}
                  {canChangeStatus && template.status !== 'cancelled' ? (
                    <WorkspaceButton
                      label={template.status === 'active' ? 'Pause' : 'Resume'}
                      size="sm"
                      variant="secondary"
                      disabled={busyId === template._id}
                      onPress={() => changeStatus(template, template.status === 'active' ? 'paused' : 'active')}
                    />
                  ) : null}
                  {canChangeStatus && template.status !== 'cancelled' ? (
                    <WorkspaceButton
                      label="Cancel"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === template._id}
                      onPress={() => changeStatus(template, 'cancelled')}
                    />
                  ) : null}
                </View>
              ) : null}
            </Surface>
          ))}
        </View>
      </ScrollView>

      <StartRecurringTemplateModal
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
  card: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  cardTitles: { flex: 1, gap: 2 },
  cardTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardMeta: { ...Typography.caption, color: colors.text.muted },
  cardAmount: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardNote: { ...Typography.caption, color: colors.text.secondary, flex: 1 },
  actions: { flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap' },
  empty: { alignItems: 'center', gap: Spacing.sm },
  emptyTitle: { ...Typography.body, color: colors.text.primary, ...Typography.bodyStrong },
  emptyBody: { ...Typography.body, color: colors.text.secondary, textAlign: 'center' },
});

export default RecurringInvoices;
