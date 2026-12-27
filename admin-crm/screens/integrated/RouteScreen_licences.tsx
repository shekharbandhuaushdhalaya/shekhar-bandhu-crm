import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { InlineAlert } from '../../components/InlineAlert';
import { PageHeader } from '../../components/PageHeader';
import { Screen } from '../../components/Screen';
import { Skeleton } from '../../components/Skeleton';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { Surface } from '../../components/Surface';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { formatDate } from '../../utils/format';
import { licenceTypeLabel, standingLabel, standingSentence, summarise } from '../../constants/licences';
import { useStyles, useTheme } from '../../utils/themeContext';
import { useRetainedQuery } from '../../utils/useRetainedQuery';
import { usePermission } from '../../utils/permissions';
import { api, type DrugLicence } from '../../utils/api';
import LicenceModal from '../../features/licences/LicenceModal';

function LicenceRegister() {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { can } = usePermission();
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<DrugLicence | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const { data, error, loading, reload } = useRetainedQuery(
    'drug-licences',
    useCallback(async () => api.getDrugLicences(), []),
    'Unable to load the licence register. Please retry.',
  );

  const licences = data ?? [];
  const summary = summarise(licences);
  const canEdit = can('manufacturing:create');

  const openNew = () => { setEditing(null); setModalVisible(true); };
  const openRenew = (licence: DrugLicence) => { setEditing(licence); setModalVisible(true); };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      api.clearCache();
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const attention = summary.expired + summary.expiringSoon;

  return (
    <Screen
      header={(
        <PageHeader
          title="Licence register"
          subtitle={loading && !licences.length
            ? 'Loading the firm’s licences…'
            : attention === 0
              ? `${summary.total} ${summary.total === 1 ? 'licence' : 'licences'}, none needing attention`
              : `${summary.expired} expired, ${summary.expiringSoon} expiring soon`}
          actions={canEdit ? [{ label: 'Register licence', icon: 'add', variant: 'primary', onPress: openNew }] : []}
        />
      )}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        {loading && !licences.length ? (
          <View style={styles.stack}>
            {[0, 1, 2].map((row) => <Skeleton key={row} height={72} borderRadius={Radius.md} />)}
          </View>
        ) : null}

        {!loading && !error && licences.length === 0 ? (
          <Surface tone="card" padded="lg" style={styles.empty}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.text.muted} />
            <Text style={styles.emptyTitle}>No licences registered yet</Text>
            <Text style={styles.emptyBody}>
              Add the manufacturing licence first: the expiry date on it is what the register
              warns about, and what an inspection asks for.
            </Text>
            {canEdit ? <WorkspaceButton label="Register licence" onPress={openNew} /> : null}
          </Surface>
        ) : null}

        <View style={styles.stack}>
          {summary.ordered.map((licence) => {
            const tone = licence.status === 'expired' ? 'danger' : licence.status === 'expiring_soon' ? 'warning' : 'success';
            return (
              <TouchableOpacity
                key={licence._id}
                onPress={canEdit ? () => openRenew(licence) : undefined}
                disabled={!canEdit}
                accessibilityRole={canEdit ? 'button' : undefined}
                accessibilityLabel={canEdit ? `Renew or correct ${licence.title}` : undefined}
              >
                <Surface tone="card" padded="lg" style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.cardTitles}>
                      <Text style={styles.cardTitle} numberOfLines={1}>{licence.title}</Text>
                      <Text style={styles.cardMeta} numberOfLines={1}>
                        {licenceTypeLabel(licence.licenseType)} · {licence.licenseNo}
                      </Text>
                    </View>
                    <StatusPill label={standingLabel(licence.status)} tone={tone} />
                  </View>
                  <View style={styles.cardBottom}>
                    <Text style={styles.cardNote}>{standingSentence(licence.status, licence.expiryDate)}</Text>
                    <Text style={styles.cardNote}>
                      Expires {formatDate(licence.expiryDate, 'numeric')}
                      {licence.renewalAppliedDate ? ` · renewal applied ${formatDate(licence.renewalAppliedDate, 'numeric')}` : ''}
                    </Text>
                  </View>
                </Surface>
              </TouchableOpacity>
            );
          })}
        </View>

        {licences.length > 0 ? (
          <Text style={styles.footnote}>
            {canEdit
              ? 'Tap a licence to renew it or correct a detail. Standing is read from the expiry date, so a renewal is simply a later date.'
              : 'You can read the register but not change it. Ask an owner or admin to renew a licence.'}
          </Text>
        ) : null}
      </ScrollView>

      <LicenceModal
        visible={modalVisible}
        licence={editing}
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
  cardBottom: { gap: 2 },
  cardNote: { ...Typography.caption, color: colors.text.secondary },
  empty: { alignItems: 'flex-start', gap: Spacing.sm },
  emptyTitle: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.primary },
  emptyBody: { ...Typography.caption, color: colors.text.muted, maxWidth: 560 },
  footnote: { ...Typography.caption, color: colors.text.muted, maxWidth: 720 },
});

export default LicenceRegister;
