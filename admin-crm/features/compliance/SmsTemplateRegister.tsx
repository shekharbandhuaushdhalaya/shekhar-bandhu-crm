import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { InlineAlert } from '../../components/InlineAlert';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { Skeleton } from '../../components/Skeleton';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { Surface } from '../../components/Surface';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { useStyles, useTheme } from '../../utils/themeContext';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { usePermission } from '../../utils/permissions';
import { useToast } from '../../utils/ToastContext';
import { api, type SmsTemplate, type SmsTemplateStatus } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import SmsTemplateModal from './SmsTemplateModal';

const CATEGORY_LABEL: Record<string, string> = {
  transactional: 'Transactional',
  service: 'Service',
  promotional: 'Promotional',
  otp: 'One-time password',
};

const STATUS_TONE: Record<SmsTemplateStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  approved: 'success',
  submitted: 'warning',
  rejected: 'danger',
  draft: 'neutral',
};

const STATUS_LABEL: Record<SmsTemplateStatus, string> = {
  approved: 'Approved',
  submitted: 'Submitted',
  rejected: 'Rejected',
  draft: 'Draft',
};

/**
 * The DLT register. A template is a draft until it is submitted, and it can carry a message
 * only once the operator has approved it. Approval is recorded here, not assumed.
 */
function SmsTemplateRegister() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const { showToast } = useToast();
  const [modalVisible, setModalVisible] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const { data, error, loading, reload } = useRetainedQuery(
    'sms-templates',
    useCallback(async () => api.getSmsTemplates(), []),
    'Unable to load the SMS template register. Please retry.',
  );

  const templates = data ?? [];
  const canManage = can('sms:manage');
  const canApprove = can('sms:approve');
  const approved = templates.filter(template => template.status === 'approved').length;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      api.clearCache();
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const record = async (template: SmsTemplate, status: SmsTemplateStatus) => {
    if (busy) return;
    setBusy(template._id);
    try {
      await api.setSmsTemplateStatus(template.name, status);
      await reload();
      showToast(status === 'approved' ? 'Template approved' : `Template marked ${STATUS_LABEL[status].toLowerCase()}`, 'success');
    } catch (err) {
      showToast(messageOf(err, 'Unable to record the template decision'), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      header={(
        <PageHeader
          title="SMS templates"
          subtitle={loading && !templates.length
            ? 'Loading the DLT register…'
            : `${approved} of ${templates.length} approved for sending`}
          actions={canManage ? [{ label: 'Register template', icon: 'add', variant: 'primary', onPress: () => setModalVisible(true) }] : []}
        />
      )}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        {loading && !templates.length ? (
          <View style={styles.stack}>
            {[0, 1, 2].map(row => <Skeleton key={row} height={88} borderRadius={Radius.md} />)}
          </View>
        ) : null}

        {!loading && !error && templates.length === 0 ? (
          <Surface tone="card" padded="lg" style={styles.empty}>
            <Ionicons name="chatbox-ellipses-outline" size={22} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No templates registered yet</Text>
            <Text style={styles.emptyBody}>
              Every SMS in India must go out on a template the operator has approved. Register the
              message here, submit it, and record the operator&apos;s answer when it arrives.
            </Text>
            {canManage ? <WorkspaceButton label="Register template" onPress={() => setModalVisible(true)} /> : null}
          </Surface>
        ) : null}

        <View style={styles.stack}>
          {templates.map(template => (
            <Surface key={template._id} tone="card" padded="lg" style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.cardTitles}>
                  <Text style={styles.cardTitle} numberOfLines={1}>{template.name}</Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {CATEGORY_LABEL[template.category] || template.category}
                    {template.templateId ? ` · ${template.templateId}` : ''}
                  </Text>
                </View>
                <StatusPill label={STATUS_LABEL[template.status] || template.status} tone={STATUS_TONE[template.status] || 'neutral'} />
              </View>

              <Text style={styles.body} numberOfLines={3}>{template.body}</Text>

              {template.status === 'rejected' && template.rejectedReason ? (
                <Text style={styles.rejection}>Rejected: {template.rejectedReason}</Text>
              ) : null}

              {canApprove && template.status !== 'approved' ? (
                <View style={styles.actions}>
                  <WorkspaceButton
                    size="sm"
                    variant="tint"
                    label="Mark approved"
                    onPress={() => record(template, 'approved')}
                    loading={busy === template._id}
                    disabled={Boolean(busy)}
                  />
                  <WorkspaceButton
                    size="sm"
                    variant="ghost"
                    label="Mark rejected"
                    onPress={() => record(template, 'rejected')}
                    disabled={Boolean(busy)}
                  />
                </View>
              ) : null}
            </Surface>
          ))}
        </View>

        {templates.length > 0 ? (
          <Text style={styles.footnote}>
            {canApprove
              ? 'Record what the operator decided. A template carries messages only while it is approved.'
              : 'You can read the register but not change it. Ask an owner or admin to record a decision.'}
          </Text>
        ) : null}
      </ScrollView>

      <SmsTemplateModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onSaved={() => { reload(); }}
      />
    </Screen>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  content: { padding: Spacing.xxl, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  stack: { gap: Spacing.md },
  card: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.md },
  cardTitles: { flex: 1, gap: 2 },
  cardTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  cardMeta: { ...Typography.caption, color: colors.text.muted },
  body: { ...Typography.caption, color: colors.text.secondary },
  rejection: { ...Typography.caption, color: colors.danger },
  actions: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  empty: { alignItems: 'flex-start', gap: Spacing.sm },
  emptyTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  emptyBody: { ...Typography.caption, color: colors.text.muted, maxWidth: 560 },
  footnote: { ...Typography.caption, color: colors.text.muted, maxWidth: 720 },
});

export default SmsTemplateRegister;
