import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import type { TaskFilter, TaskRecord, TaskStatus } from '../../utils/api';
import { AppText as Text } from '../../components/AppText';
import { AppModal } from '../../components/AppModal';
import { AppTextInput } from '../../components/AppTextInput';
import { DataTable, type Column } from '../../components/DataTable';
import { FilterChip } from '../../components/FilterChip';
import { FormField } from '../../components/FormField';
import { ListToolbar } from '../../components/ListToolbar';
import { PageHeader } from '../../components/PageHeader';
import { PressableOpacity } from '../../components/PressableOpacity';
import { Screen } from '../../components/Screen';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { EmptyState, StatusPill, WorkspaceError, WorkspaceTabs } from '../../components/WorkspacePrimitives';
import { formatDate } from '../../utils/format';
import { messageOf } from '../../utils/errorMessage';
import { useConfirm } from '../../utils/ConfirmContext';
import { usePermission } from '../../utils/permissions';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { useStyles, useTheme } from '../../utils/themeContext';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';

const FILTERS: { id: TaskFilter; label: string; icon: 'time-outline' | 'play-circle-outline' | 'alert-circle-outline' | 'checkmark-circle-outline' }[] = [
  { id: 'pending', label: 'Pending', icon: 'time-outline' },
  { id: 'in_progress', label: 'In progress', icon: 'play-circle-outline' },
  { id: 'overdue', label: 'Overdue', icon: 'alert-circle-outline' },
  { id: 'completed', label: 'Completed', icon: 'checkmark-circle-outline' },
];

const PRIORITY_TONE: Record<string, 'danger' | 'warning' | 'neutral'> = { high: 'danger', medium: 'warning', low: 'neutral' };

function assigneeName(task: TaskRecord): string {
  const party = task.assignedTo;
  if (!party) return 'Unassigned';
  if (typeof party === 'string') return party;
  return party.name || party.email || 'Unassigned';
}

function subjectLabel(task: TaskRecord): string {
  const shortId = task.subjectId ? String(task.subjectId).slice(-6) : '';
  if (task.subjectType) return shortId ? `${task.subjectType} · ${shortId}` : task.subjectType;
  if (task.leadId && typeof task.leadId !== 'string') return task.leadId.title || task.leadId.customerName || 'Lead';
  if (task.contactId && typeof task.contactId !== 'string') return task.contactId.name || task.contactId.company || 'Contact';
  return task.sourceRule || 'Manual';
}

export function TasksScreen() {
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const { confirm } = useConfirm();
  const { colors } = useTheme();
  const canCreate = can('task:create');
  const canEdit = can('task:edit');
  const canDelete = can('task:delete');

  const [filter, setFilter] = useState<TaskFilter>('pending');
  const [mineOnly, setMineOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState({ title: '', description: '', dueDate: '', priority: 'medium' as 'low' | 'medium' | 'high' });

  const query = useRetainedQuery<TaskRecord[]>(
    `tasks:${filter}:${mineOnly ? 'me' : 'all'}`,
    async () => (await api.getTasks({ filter, assignedTo: mineOnly ? 'me' : undefined })).items,
    'Tasks could not be loaded.',
  );

  const rows = useMemo(() => {
    const all = query.data || [];
    const needle = search.trim().toLowerCase();
    if (!needle) return all;
    return all.filter(task => [task.title, task.description, subjectLabel(task), assigneeName(task)]
      .some(value => String(value || '').toLowerCase().includes(needle)));
  }, [query.data, search]);

  const changeStatus = useCallback(async (task: TaskRecord, status: TaskStatus) => {
    if (busyId) return;
    setBusyId(task._id);
    setActionError('');
    try {
      const updated = await api.setTaskStatus(task._id, status);
      query.patch((query.data || []).map(row => (row._id === task._id ? { ...row, ...updated } : row)));
    } catch (err) {
      setActionError(messageOf(err, 'The task could not be updated.'));
    } finally {
      setBusyId('');
    }
  }, [busyId, query]);

  const createTask = async () => {
    if (busyId || !draft.title.trim()) return;
    setBusyId('new');
    setActionError('');
    try {
      await api.createTask({
        title: draft.title.trim(),
        description: draft.description.trim(),
        priority: draft.priority,
        dueDate: new Date(draft.dueDate || Date.now()).toISOString(),
      });
      setComposerOpen(false);
      setDraft({ title: '', description: '', dueDate: '', priority: 'medium' });
      await query.reload();
    } catch (err) {
      setActionError(messageOf(err, 'The task could not be created.'));
    } finally {
      setBusyId('');
    }
  };

  const removeTask = useCallback((task: TaskRecord) => {
    confirm({
      title: 'Delete this task?',
      description: `"${task.title}" leaves the list for everyone. A task the automation raised comes back if its rule fires again.`,
      confirmLabel: 'Delete task',
      destructive: true,
      iconName: 'trash-outline',
      onConfirm: async () => {
        if (busyId) return;
        setBusyId(task._id);
        setActionError('');
        try {
          await api.deleteTask(task._id);
          query.patch((query.data || []).filter(row => row._id !== task._id));
        } catch (err) {
          setActionError(messageOf(err, 'The task could not be deleted.'));
        } finally {
          setBusyId('');
        }
      },
    });
  }, [busyId, confirm, query]);

  const columns = useMemo<Column<TaskRecord>[]>(() => [
    {
      key: 'title',
      title: 'Task',
      flex: 1,
      render: task => (
        <View style={styles.stacked}>
          <Text style={styles.strong} numberOfLines={1}>{task.title}</Text>
          <Text style={styles.muted} numberOfLines={1}>{subjectLabel(task)}</Text>
        </View>
      ),
    },
    {
      key: 'dueDate',
      title: 'Due',
      width: 130,
      render: task => (
        <View style={styles.stacked}>
          <Text style={styles.text}>{task.dueDate ? formatDate(task.dueDate) : '—'}</Text>
          {task.isOverdue ? <Text style={styles.overdue}>Overdue</Text> : null}
        </View>
      ),
    },
    {
      key: 'priority',
      title: 'Priority',
      width: 110,
      hideOnMobile: true,
      priority: 'secondary',
      render: task => <StatusPill label={task.priority} tone={PRIORITY_TONE[task.priority] || 'neutral'} />,
    },
    {
      key: 'status',
      title: 'Status',
      width: 130,
      render: task => <StatusPill label={task.status.replace('_', ' ')} status={task.status} />,
    },
    {
      key: 'assignee',
      title: 'Assigned to',
      width: 170,
      hideOnMobile: true,
      priority: 'secondary',
      render: task => <Text style={styles.text} numberOfLines={1}>{assigneeName(task)}</Text>,
    },
    ...(canEdit || canDelete ? [{
      key: 'actions',
      title: '',
      width: canDelete ? 184 : 130,
      align: 'right' as const,
      render: (task: TaskRecord) => (
        <View style={styles.rowActions}>
          {canEdit ? (
            <WorkspaceButton
              label={task.status === 'completed' ? 'Reopen' : 'Complete'}
              variant="secondary"
              size="sm"
              loading={busyId === task._id}
              disabled={Boolean(busyId)}
              accessibilityLabel={`${task.status === 'completed' ? 'Reopen' : 'Complete'} ${task.title}`}
              onPress={() => changeStatus(task, task.status === 'completed' ? 'pending' : 'completed')}
            />
          ) : null}
          {canDelete ? (
            <PressableOpacity
              style={styles.iconBtn}
              onPress={() => removeTask(task)}
              disabled={Boolean(busyId)}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${task.title}`}
            >
              <Ionicons name="trash-outline" size={15} color={colors.danger} />
            </PressableOpacity>
          ) : null}
        </View>
      ),
    }] : []),
  ], [busyId, canDelete, canEdit, changeStatus, colors.danger, removeTask, styles]);

  return (
    <Screen
      sectionNav={false}
      header={<PageHeader title="Tasks" showTitle subtitle="Every follow-up the system raised on its own — licence renewals, overdue payments, stock decisions — plus the ones your team adds by hand." />}
    >
      <WorkspaceTabs
        tabs={FILTERS.map(entry => ({ id: entry.id, label: entry.label, icon: entry.icon }))}
        value={filter}
        onChange={id => setFilter(id as TaskFilter)}
      />
      <ListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        itemCount={rows.length}
        searchPlaceholder="Search title, subject or assignee"
        renderFilters={() => (
          <FilterChip label="Assigned to me" selected={mineOnly} onPress={() => setMineOnly(value => !value)} icon="person-outline" />
        )}
        primaryAction={canCreate ? { label: 'New task', icon: 'add', onPress: () => setComposerOpen(true) } : undefined}
      />

      {actionError ? <View style={styles.errorWrap}><WorkspaceError message={actionError} onRetry={query.reload} /></View> : null}
      {query.error ? <View style={styles.errorWrap}><WorkspaceError message={query.error} onRetry={query.reload} /></View> : null}

      {!query.error ? (
        <View style={styles.tableWrap}>
          <DataTable
            data={rows}
            columns={columns}
            keyExtractor={task => task._id}
            isLoading={query.loading}
            onRefresh={query.reload}
            emptyStateActionLabel={canCreate ? 'Add the first task' : undefined}
            onEmptyStateAction={canCreate ? () => setComposerOpen(true) : undefined}
            ListEmptyComponent={(
              <EmptyState
                icon="checkmark-done-outline"
                title={filter === 'overdue' ? 'Nothing is overdue' : 'No tasks here'}
                message={search.trim() ? 'No task matches that search.' : 'Work raised by automation and by hand lands in this list.'}
              />
            )}
          />
        </View>
      ) : null}

      <AppModal
        visible={composerOpen}
        onClose={() => setComposerOpen(false)}
        title="New task"
        subtitle="A due date is required; the rest can follow."
        size="sm"
        keyboardAvoiding
        bodyPadding="normal"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setComposerOpen(false) },
          { label: 'Create task', primary: true, onPress: createTask, disabled: !draft.title.trim(), loading: busyId === 'new' },
        ]}
      >
        <FormField label="Title" tight>
          <AppTextInput
            value={draft.title}
            onChangeText={title => setDraft(current => ({ ...current, title }))}
            placeholder="What needs doing"
            accessibilityLabel="Task title"
          />
        </FormField>
        <FormField label="Detail" tight>
          <AppTextInput
            value={draft.description}
            onChangeText={description => setDraft(current => ({ ...current, description }))}
            placeholder="Optional context"
            multiline
            accessibilityLabel="Task detail"
          />
        </FormField>
        <FormField label="Due date (YYYY-MM-DD)" tight>
          <AppTextInput
            value={draft.dueDate}
            onChangeText={dueDate => setDraft(current => ({ ...current, dueDate }))}
            placeholder="2026-12-31"
            accessibilityLabel="Task due date"
          />
        </FormField>
        <View style={styles.priorityRow}>
          {(['low', 'medium', 'high'] as const).map(level => (
            <FilterChip
              key={level}
              label={level}
              selected={draft.priority === level}
              onPress={() => setDraft(current => ({ ...current, priority: level }))}
            />
          ))}
        </View>
      </AppModal>
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  tableWrap: { flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.lg },
  errorWrap: { paddingHorizontal: Spacing.xxl },
  stacked: { gap: 2 },
  strong: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  text: { ...Typography.body, color: colors.text.secondary },
  muted: { ...Typography.caption, color: colors.text.muted },
  overdue: { ...Typography.caption, color: colors.danger },
  priorityRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  rowActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: Spacing.sm },
  iconBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm },
});
