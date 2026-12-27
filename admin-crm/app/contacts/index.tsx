import { useToast } from '../../utils/ToastContext';
import { useRetainedList } from '../../utils/useRetainedList';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { useNow } from '../../utils/useNow';
import { unwrapPage } from '../../utils/api/core';
import { DataTable } from '../../components/DataTable';
import { Screen } from '../../components/Screen';
import { StatusPill, EmptyState, WorkspaceError } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DetailItem } from '../../components/DetailItem';
import { createStyles } from '../../features/contacts/contactStyles';
import { Spacing, STAGES, Stage, getStageColors, Typography } from '../../constants/theme';
import { api, Contact } from '../../utils/api';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { ListToolbar } from '../../components/ListToolbar';
import { FilterDropdown } from '../../components/FilterDropdown';
import { AppModal } from '../../components/AppModal';
import { InputShell, type InputIcon } from '../../components/InputShell';
import { webFixedOverlay } from '../../utils/webOverlay';
import { messageOf } from '../../utils/errorMessage';
import { Money } from '../../components/Money';
import { FormField } from '../../components/FormField';
import { DetailText, useDetailTableStyles } from '../../components/DetailTable';
import { rowKey } from '../../utils/listKey';
import { EntityHeader } from '../../components/EntityHeader';

type ContactDetailProps = { contact: Contact | null; visible: boolean; onClose: () => void; onDeleted: () => void };

export function ContactDetailModal(props: ContactDetailProps) {
  // A different contact is a different record, so the log draft and the patched copy start over.
  return <ContactDetailBody key={props.contact?._id ?? 'none'} {...props} />;
}

function ContactDetailBody({ contact, visible, onClose, onDeleted }: ContactDetailProps) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const stageColors = getStageColors(colors);
  const now = useNow();

  const [logType, setLogType] = useState('Call');
  const [logNote, setLogNote] = useState('');
  const [logVisible, setLogVisible] = useState(false);
  const [currentContact, setCurrentContact] = useState<Contact | null>(contact);
  const perm = usePermission();

  if (!currentContact) return null;

  const stageColor = stageColors[currentContact.stage as Stage] || colors.text.muted;

  const handleLog = async () => {
    if (!logNote.trim()) return;
    const updated = await api.logInteraction(currentContact._id, logType, logNote);
    if (updated) setCurrentContact(updated);
    setLogNote('');
    setLogVisible(false);
  };

  const handleDelete = async () => {
    try {
      const success = await api.deleteContact(currentContact._id);
      if (success) {
        onDeleted();
        onClose();
      }
    } catch (err: unknown) {
      showToast(messageOf(err, 'Failed to delete contact'), 'error');
    }
  };

  const timeAgo = (d: string) => {
    const s = Math.floor((now - new Date(d).getTime()) / 1000);
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Contact profile"
      size="full"
      bodyPadding="normal"
      toolbar={(
        <View style={styles.rowEnd}>
          {perm.can('contact:edit') && (
            <WorkspaceButton
              label={logVisible ? 'Hide log form' : 'Log interaction'}
              icon={logVisible ? 'close-outline' : 'add-circle-outline'}
              variant="ghost"
              onPress={() => setLogVisible((prev: boolean) => !prev)}
            />
          )}
        </View>
      )}
    >
      {logVisible && (
        <View style={[styles.logSheet, { marginBottom: Spacing.lg }]}>
          <Text style={styles.logTitle}>Log interaction</Text>
          <View style={styles.logTypes}>
            {['Call', 'Email', 'Meeting', 'Note'].map(t => (
              <TouchableOpacity key={t} onPress={() => setLogType(t)} style={[styles.logTypeBtn, logType === t && { backgroundColor: colors.primary }]}>
                <Text style={[styles.logTypeBtnText, logType === t && { color: colors.onPrimary }]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput style={styles.logInput} placeholder="What happened?" placeholderTextColor={colors.text.muted} value={logNote} onChangeText={setLogNote} />
          <View style={styles.logActions}>
            <WorkspaceButton label="Cancel" onPress={() => setLogVisible(false)} variant="secondary" />
            <WorkspaceButton label="Save" onPress={handleLog} variant="primary" />
          </View>
        </View>
      )}

      {/* Profile Header */}
          <EntityHeader initial={currentContact.name} title={currentContact.name} subtitle={currentContact.company}>
            <StatusPill label={<>{currentContact.stage.charAt(0).toUpperCase() + currentContact.stage.slice(1)}</>} color={stageColor} />
          </EntityHeader>

          {/* Info Grid */}
          <View style={styles.infoGrid}>
            <DetailItem icon="mail" label="Email">{currentContact.email || 'N/A'}</DetailItem>
            <DetailItem icon="call" label="Phone">{currentContact.phone || 'N/A'}</DetailItem>
            <DetailItem icon="location" label="City / location">{currentContact.city || 'N/A'}</DetailItem>
            <DetailItem icon="cube" label="Product interest">{(currentContact.productInterest && currentContact.productInterest.length > 0) ? currentContact.productInterest.join(', ') : 'N/A'}</DetailItem>
            <DetailItem icon="podium" label="Estimated volume">{currentContact.estimatedVolume || 'N/A'}</DetailItem>
            <DetailItem icon="cash" label="Est. deal value"><Money value={currentContact.dealValue} compact /></DetailItem>
            <DetailItem icon="megaphone" label="Lead source">{currentContact.leadSource}</DetailItem>
          </View>

          {/* Timeline */}
          <Text style={[styles.sectionTitle, { marginTop: Spacing.xl }]}>Activity timeline</Text>
          {currentContact.interactions.map((int, i) => (
            <View key={rowKey(int, i)} style={styles.timelineItem}>
              <View style={styles.timelineDot}>
                <Ionicons name={int.type === 'Call' ? 'call' : int.type === 'Email' ? 'mail' : int.type === 'Meeting' ? 'calendar' : 'information-circle'} size={14} color={colors.primary} />
              </View>
              <View style={styles.flexFill}>
                <Text style={styles.timelineType}>{int.type}</Text>
                <Text style={styles.timelineNote}>{int.note}</Text>
                <Text style={styles.timelineTime}>{timeAgo(int.date)}</Text>
              </View>
            </View>
          ))}

          {perm.can('contact:delete') && (
            <WorkspaceButton label="Delete contact" onPress={handleDelete} variant="danger" icon="trash-outline" />
          )}
    </AppModal>
  );
}

export function AddContactModal({ visible, onClose, onSaved }: { visible: boolean; onClose: () => void; onSaved: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const stageColors = getStageColors(colors);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dealValue, setDealValue] = useState('');
  const [city, setCity] = useState('');
  const [estimatedVolume, setEstimatedVolume] = useState('');
  const [leadSource, setLeadSource] = useState('Direct Walk-in');
  const [productInterests, setProductInterests] = useState<string[]>([]);
  const [stage, setStage] = useState<string>('lead');

  const availableInterests = ['PET Bottles', 'Glass Bottles', 'Caps / Closures', 'Holograms', 'Custom Molds'];
  const leadSources = ['IndiaMart', 'JustDial', 'TradeIndia', 'WhatsApp', 'Reference', 'Website', 'Direct Walk-in', 'Cold Call'];

  const contactFields: {
    label: string; value: string; set: (v: string) => void; icon: InputIcon; ph: string;
  }[] = [
    { label: 'Full name', value: name, set: setName, icon: 'person', ph: 'e.g. Bruce Wayne' },
    { label: 'Company', value: company, set: setCompany, icon: 'business', ph: 'e.g. Wayne Enterprises' },
    { label: 'Email', value: email, set: setEmail, icon: 'mail', ph: 'bruce@example.com' },
    { label: 'Phone', value: phone, set: setPhone, icon: 'call', ph: '+1 555 123 456' },
    { label: 'City / location', value: city, set: setCity, icon: 'location', ph: 'e.g. Mumbai' },
    { label: 'Estimated volume', value: estimatedVolume, set: setEstimatedVolume, icon: 'cube', ph: 'e.g. 50k pcs' },
    { label: 'Est. deal value (₹)', value: dealValue, set: setDealValue, icon: 'cash', ph: '50000' },
  ];

  const handleSave = async () => {
    if (!name.trim()) return;
    await api.createContact({
      name, company, email, phone,
      dealValue: parseInt(dealValue, 10) || 0,
      stage,
      city,
      estimatedVolume,
      leadSource,
      productInterest: productInterests
    });
    setName(''); setCompany(''); setEmail(''); setPhone(''); setDealValue(''); setCity(''); setEstimatedVolume(''); setLeadSource('Direct Walk-in'); setProductInterests([]); setStage('lead');
    onSaved();
    onClose();
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="New contact"
      size="lg"
      keyboardAvoiding
      bodyPadding="normal"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save contact', variant: 'primary', onPress: handleSave },
      ]}
    >
      {contactFields.map((f, i) => (
        <FormField key={rowKey(f, i)} label={f.label}>
          <InputShell icon={f.icon} placeholder={f.ph} placeholderTextColor={colors.text.muted} value={f.value} onChangeText={f.set} keyboardType={f.label.includes('Value') ? 'numeric' : 'default'} />
        </FormField>
      ))}

          <Text style={[styles.groupLabel, { marginTop: Spacing.sm }]}>Product interest</Text>
          <View style={styles.stageSelector}>
        {availableInterests.map(int => {
          const isSelected = productInterests.includes(int);
          return (
            <TouchableOpacity
              key={int}
              style={[styles.stageSelectorBtn, isSelected && { backgroundColor: colors.bg.secondary, borderColor: colors.primary }]}
              onPress={() => {
                if (isSelected) setProductInterests(productInterests.filter(i => i !== int));
                else setProductInterests([...productInterests, int]);
              }}
            >
              <Text style={[styles.stageSelectorText, isSelected && { color: colors.primary }]}>{int}</Text>
            </TouchableOpacity>
          )
        })}
          </View>

          <Text style={[styles.groupLabel, { marginTop: Spacing.lg }]}>Lead source</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noShrink} contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.lg }}>
        {leadSources.map(s => (
          <TouchableOpacity key={s} style={[styles.stageSelectorBtn, leadSource === s && { backgroundColor: colors.bg.secondary, borderColor: colors.success }]} onPress={() => setLeadSource(s)}>
            <Text style={[styles.stageSelectorText, leadSource === s && { color: colors.success }]}>{s}</Text>
          </TouchableOpacity>
        ))}
          </ScrollView>

          <Text style={[styles.groupLabel, { marginTop: Spacing.sm }]}>Stage</Text>
          <View style={styles.stageSelector}>
        {STAGES.filter(s => s !== 'won' && s !== 'lost').map(s => (
          <TouchableOpacity key={s} style={[styles.stageSelectorBtn, stage === s && { backgroundColor: colors.bg.secondary, borderColor: stageColors[s] }]} onPress={() => setStage(s)}>
            <Text style={[styles.stageSelectorText, stage === s && { color: stageColors[s] }]}>{s.charAt(0).toUpperCase() + s.slice(1)}</Text>
          </TouchableOpacity>
        ))}
          </View>
    </AppModal>
  );
}

export default function ContactsScreen() {
  const perm = usePermission();
  const [search, setSearch] = useState('');
  const [filterStage, setFilterStage] = useState('all');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);

  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const detail = useDetailTableStyles();
  const stageColors = getStageColors(colors);

  const debouncedSearch = useDebouncedValue(search, 300);
  const {
    rows: contacts,
    extras,
    loading,
    loadingMore,
    hasMore,
    error: loadError,
    refreshing,
    reload: load,
    refresh: onRefresh,
    loadMore: handleLoadMore,
  } = useRetainedList<Contact, { total: number }>(
    `contacts:${debouncedSearch}:${filterStage}`,
    async page => {
      const res = unwrapPage(await api.getContacts(debouncedSearch, filterStage, page, 25), page, 25);
      return { data: res.data, page: res.page, totalPages: res.totalPages, extras: { total: res.total } };
    },
    'Unable to load contacts. Please try again.',
  );

  return (
    <Screen>
        {loadError && contacts.length === 0 ? (
          <WorkspaceError message={loadError} onRetry={load} />
        ) : loadError ? (
          <View style={styles.alertRow}>
            <Text style={styles.colorDangerFill}>{loadError}</Text>
            <WorkspaceButton label="Retry" variant="secondary" onPress={load} />
          </View>
        ) : null}
        <View style={styles.aboveOverlay}>
          {showFilterDropdown && (
            <Pressable
              style={[
                StyleSheet.absoluteFill,
                webFixedOverlay(900)
              ]}
              onPress={() => setShowFilterDropdown(false)}
            />
          )}
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search contacts..."
            itemCount={contacts ? contacts.length : 0}
            totalCount={hasMore ? extras.total : undefined}
            primaryAction={perm.can('contact:create') ? {
              label: 'Add contact',
              icon: 'add',
              onPress: () => setAddVisible(true)
            } : undefined}
            renderFilters={() => (
              <FilterDropdown
                label={filterStage === 'all' ? 'All stages' : filterStage.charAt(0).toUpperCase() + filterStage.slice(1)}
                accessibilityLabel="Filter contacts by stage"
                open={showFilterDropdown}
                onToggle={() => setShowFilterDropdown(!showFilterDropdown)}
                selectedId={filterStage}
                onSelect={id => {
                  setFilterStage(id);
                  setShowFilterDropdown(false);
                }}
                options={['all', ...STAGES].map(stage => ({
                  id: stage,
                  label: stage === 'all' ? 'All stages' : stage.charAt(0).toUpperCase() + stage.slice(1),
                }))}
              />
            )}
          />
        </View>

        <DataTable
            data={contacts || []}
            ListEmptyComponent={
              loadError ? null : (
                <EmptyState
                  icon="people-outline"
                  title={search.trim() ? 'No contacts match your search' : 'No contacts yet'}
                  message={search.trim() ? 'Clear your search to see all contacts.' : 'Add a contact to start tracking relationships and activity.'}
                  actionLabel={search.trim() ? 'Clear search' : perm.can('contact:create') ? 'Add contact' : undefined}
                  onAction={search.trim() ? () => setSearch('') : perm.can('contact:create') ? () => setAddVisible(true) : undefined}
                />
              )
            }
            columns={[
              {
                key: 'name',
                title: 'Name',
                flex: 1.5,
                render: (item) => (
                  <View>
                    <Text style={styles.bodyStrong}>{item.name}</Text>
                    {item.company ? <Text style={styles.secondaryText}>{item.company}</Text> : null}
                  </View>
                )
              },
              {
                key: 'company',
                title: 'Company',
                flex: 1.2,
                render: (item) => (
                  <DetailText numberOfLines={1}>{item.company || 'N/A'}</DetailText>
                )
              },
              {
                key: 'stage',
                title: 'Stage',
                flex: 1,
                render: (item) => {
                  const stageColor = stageColors[item.stage as Stage] || colors.text.muted;
                  return <StatusPill label={<>{item.stage.charAt(0).toUpperCase() + item.stage.slice(1)}</>} color={stageColor} />;
                }
              },
              {
                key: 'dealValue',
                title: 'Deal value',
                flex: 1,
                render: (item) => (
                  <Money value={item.dealValue} compact style={[detail.cellText, { ...Typography.bodyStrong }]} />
                )
              },
              {
                key: 'leadSource',
                title: 'Lead source',
                flex: 1,
                render: (item) => (
                  <DetailText numberOfLines={1}>{item.leadSource}</DetailText>
                )
              },
              {
                key: 'contact',
                title: 'Phone / email',
                flex: 1.5,
                render: (item) => (
                  <View>
                    <Text style={styles.bodyPrimary} numberOfLines={1}>{item.phone || 'N/A'}</Text>
                    {item.email ? <Text style={styles.secondaryText} numberOfLines={1}>{item.email}</Text> : null}
                  </View>
                )
              },
              {
                key: 'action',
                title: 'Action',
                width: 80,
                align: 'center',
                render: (item) => (
                  <TouchableOpacity style={styles.actionIconButton} onPress={() => { setSelectedContact(item); setDetailVisible(true); }} accessibilityRole="button" accessibilityLabel="Open contact details">
                    <Ionicons name="eye" size={16} color={colors.primary} />
                  </TouchableOpacity>
                )
              }
            ]}
            keyExtractor={(item, index) => item._id || String(index)}
            minWidth={900}
            isLoading={loading}
            isRefreshing={refreshing}
            onRefresh={onRefresh}
            onLoadMore={hasMore ? handleLoadMore : undefined}
            hasMore={hasMore}
            isLoadingMore={loadingMore}
          />
      <ContactDetailModal contact={selectedContact} visible={detailVisible} onClose={() => { setDetailVisible(false); load(); }} onDeleted={load} />
      <AddContactModal visible={addVisible} onClose={() => setAddVisible(false)} onSaved={load} />
    </Screen>
  );
}
