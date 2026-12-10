import { useToast } from '../utils/ToastContext';
import { formatNumber } from '../utils/format';
import { DataTable } from '../components/DataTable';
import { PageHeader } from './../components/PageHeader';
import { StatusPill, EmptyState, WorkspaceError } from './../components/WorkspacePrimitives';
import { WorkspaceButton } from './../components/WorkspaceButton';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { AppText as Text } from './../components/AppText';
import { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, StyleSheet, Modal, KeyboardAvoidingView, Platform, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Shadows, STAGES, Stage, getStageColors, LightColors, Typography } from '../constants/theme';
import { api, Contact } from '../utils/api';
import { useAuth } from '../utils/auth';
import { usePermission } from '../utils/permissions';
import { useTheme, useStyles } from '../utils/themeContext';
import { ListToolbar } from '../components/ListToolbar';
import { AppModal } from '../components/AppModal';

export function ContactDetailModal({ contact, visible, onClose, onDeleted }: { contact: Contact | null; visible: boolean; onClose: () => void; onDeleted: () => void }) {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const styles = useStyles(createStyles);
  const stageColors = getStageColors(colors);

  const [logType, setLogType] = useState('Call');
  const [logNote, setLogNote] = useState('');
  const [logVisible, setLogVisible] = useState(false);
  const [currentContact, setCurrentContact] = useState<Contact | null>(contact);
  const { user } = useAuth();
  const perm = usePermission();

  useEffect(() => { setCurrentContact(contact); }, [contact]);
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
    } catch (err: any) {
      showToast(err.message || 'Failed to delete contact', 'error');
    }
  };

  const timeAgo = (d: string) => {
    const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  };

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={visible} onRequestClose={onClose}>
      <View style={styles.modalContainer}>
        <PageHeader
          title="Contact Profile"
          backButton={onClose}
          renderActions={() => (
            <WorkspaceButton label="Log interaction" icon="add-circle-outline" variant="ghost" onPress={() => setLogVisible(true)} />
          )}
          style={{ paddingHorizontal: Spacing.lg, paddingTop: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary }}
        />

        <ScrollView contentContainerStyle={{ padding: Spacing.lg }}>
          {/* Profile Header */}
          <View style={styles.profileHeader}>
            <View style={[styles.profileAvatar, { borderColor: stageColor }]}>
              <Text style={styles.profileAvatarText}>{currentContact.name.charAt(0)}</Text>
            </View>
            <Text style={styles.profileName}>{currentContact.name}</Text>
            <Text style={styles.profileCompany}>{currentContact.company}</Text>
            <StatusPill label={<>{currentContact.stage.charAt(0).toUpperCase() + currentContact.stage.slice(1)}</>} color={stageColor} />
          </View>

          {/* Info Grid */}
          <View style={styles.infoGrid}>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="mail" size={16} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.infoLabel}>Email</Text>
                <Text style={styles.infoValue}>{currentContact.email || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.successLight }]}>
                <Ionicons name="call" size={16} color={colors.success} />
              </View>
              <View>
                <Text style={styles.infoLabel}>Phone</Text>
                <Text style={styles.infoValue}>{currentContact.phone || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.warningLight }]}>
                <Ionicons name="location" size={16} color={colors.warning} />
              </View>
              <View>
                <Text style={styles.infoLabel}>City / Location</Text>
                <Text style={styles.infoValue}>{currentContact.city || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.purple + '20' }]}>
                <Ionicons name="cube" size={16} color={colors.purple} />
              </View>
              <View>
                <Text style={styles.infoLabel}>Product Interest</Text>
                <Text style={styles.infoValue}>{(currentContact.productInterest && currentContact.productInterest.length > 0) ? currentContact.productInterest.join(', ') : 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.infoLight }]}>
                <Ionicons name="podium" size={16} color={colors.info} />
              </View>
              <View>
                <Text style={styles.infoLabel}>Estimated Volume</Text>
                <Text style={styles.infoValue}>{currentContact.estimatedVolume || 'N/A'}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.dangerLight }]}>
                <Ionicons name="cash" size={16} color={colors.danger} />
              </View>
              <View>
                <Text style={styles.infoLabel}>Est. Deal Value</Text>
                <Text style={styles.infoValue}>₹{formatNumber(currentContact.dealValue)}</Text>
              </View>
            </View>
            <View style={styles.infoItem}>
              <View style={[styles.infoIcon, { backgroundColor: colors.text.muted + '20' }]}>
                <Ionicons name="megaphone" size={16} color={colors.text.secondary} />
              </View>
              <View>
                <Text style={styles.infoLabel}>Lead Source</Text>
                <Text style={styles.infoValue}>{currentContact.leadSource}</Text>
              </View>
            </View>
          </View>

          {/* Timeline */}
          <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Activity Timeline</Text>
          {currentContact.interactions.map((int, i) => (
            <View key={i} style={styles.timelineItem}>
              <View style={styles.timelineDot}>
                <Ionicons name={int.type === 'Call' ? 'call' : int.type === 'Email' ? 'mail' : int.type === 'Meeting' ? 'calendar' : 'information-circle'} size={14} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.timelineType}>{int.type}</Text>
                <Text style={styles.timelineNote}>{int.note}</Text>
                <Text style={styles.timelineTime}>{timeAgo(int.date)}</Text>
              </View>
            </View>
          ))}

          {perm.can('contact:delete') && (
            <TouchableOpacity style={styles.deleteContactBtn} onPress={handleDelete}>
              <Ionicons name="trash-outline" size={16} color={colors.onPrimary} />
              <Text style={styles.deleteContactBtnText}>Delete Contact</Text>
            </TouchableOpacity>
          )}
        </ScrollView>

        {/* Log interaction overlay */}
        {logVisible && (
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.logOverlay}>
            <View style={styles.logSheet}>
              <Text style={styles.logTitle}>Log Interaction</Text>
              <View style={styles.logTypes}>
                {['Call', 'Email', 'Meeting', 'Note'].map(t => (
                  <TouchableOpacity key={t} onPress={() => setLogType(t)} style={[styles.logTypeBtn, logType === t && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                    <Text style={[styles.logTypeBtnText, logType === t && { color: colors.onPrimary }]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput style={styles.logInput} placeholder="What happened?" placeholderTextColor={colors.text.muted} value={logNote} onChangeText={setLogNote} multiline />
              <View style={styles.logActions}>
                <TouchableOpacity style={styles.logCancel} onPress={() => setLogVisible(false)}>
                  <Text style={{ color: colors.text.secondary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.logSave} onPress={handleLog}>
                  <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </Modal>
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

  const handleSave = async () => {
    if (!name.trim()) return;
    await api.createContact({
      name, company, email, phone,
      dealValue: parseInt(dealValue) || 0,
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
      title="New Contact"
      size="lg"
      scrollable={false}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Save Contact', variant: 'primary', onPress: handleSave },
      ]}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalContainer}>
        <ScrollView contentContainerStyle={{ padding: Spacing.lg }}>
          {[
            { label: 'Full Name', value: name, set: setName, icon: 'person', ph: 'e.g. Bruce Wayne' },
            { label: 'Company', value: company, set: setCompany, icon: 'business', ph: 'e.g. Wayne Enterprises' },
            { label: 'Email', value: email, set: setEmail, icon: 'mail', ph: 'bruce@example.com' },
            { label: 'Phone', value: phone, set: setPhone, icon: 'call', ph: '+1 555 123 456' },
            { label: 'City / Location', value: city, set: setCity, icon: 'location', ph: 'e.g. Mumbai' },
            { label: 'Estimated Volume', value: estimatedVolume, set: setEstimatedVolume, icon: 'cube', ph: 'e.g. 50k pcs' },
            { label: 'Est. Deal Value (₹)', value: dealValue, set: setDealValue, icon: 'cash', ph: '50000' },
          ].map((f, i) => (
            <View key={i} style={styles.formGroup}>
              <Text style={styles.formLabel}>{f.label}</Text>
              <View style={styles.formInput}>
                <Ionicons name={f.icon as any} size={16} color={colors.text.muted} />
                <TextInput style={styles.formInputText} placeholder={f.ph} placeholderTextColor={colors.text.muted} value={f.value} onChangeText={f.set} keyboardType={f.label.includes('Value') ? 'numeric' : 'default'} />
              </View>
            </View>
          ))}

          <Text style={[styles.formLabel, { marginTop: Spacing.sm }]}>Product Interest</Text>
          <View style={styles.stageSelector}>
            {availableInterests.map(int => {
              const isSelected = productInterests.includes(int);
              return (
                <TouchableOpacity
                  key={int}
                  style={[styles.stageSelectorBtn, isSelected && { backgroundColor: colors.primary + '30', borderColor: colors.primary }]}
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

          <Text style={[styles.formLabel, { marginTop: Spacing.md }]}>Lead Source</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.md }}>
            {leadSources.map(s => (
              <TouchableOpacity key={s} style={[styles.stageSelectorBtn, leadSource === s && { backgroundColor: colors.success + '30', borderColor: colors.success }]} onPress={() => setLeadSource(s)}>
                <Text style={[styles.stageSelectorText, leadSource === s && { color: colors.success }]}>{s}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={[styles.formLabel, { marginTop: Spacing.sm }]}>Stage</Text>
          <View style={styles.stageSelector}>
            {STAGES.filter(s => s !== 'won' && s !== 'lost').map(s => (
              <TouchableOpacity key={s} style={[styles.stageSelectorBtn, stage === s && { backgroundColor: stageColors[s] + '30', borderColor: stageColors[s] }]} onPress={() => setStage(s)}>
                <Text style={[styles.stageSelectorText, stage === s && { color: stageColors[s] }]}>{s.charAt(0).toUpperCase() + s.slice(1)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AppModal>
  );
}

export default function ContactsScreen() {
  const perm = usePermission();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const [filterStage, setFilterStage] = useState('all');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);

  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const stageColors = getStageColors(colors);

  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const loadRequestRef = useRef(0);
  const refreshRequestRef = useRef(0);

  const load = useCallback(async (resetPage = true) => {
    const requestId = ++loadRequestRef.current;
    const targetPage = resetPage ? 1 : page;
    setLoadError('');
    setLoading(true);
    if (resetPage) setLoadingMore(false);
    try {
      const res = await api.getContacts(search, filterStage, targetPage, 25);
      if (requestId !== loadRequestRef.current) return;
      const list = Array.isArray(res) ? res : (res?.data || []);
      const totalP = res && !Array.isArray(res) && res.totalPages ? res.totalPages : 1;

      if (resetPage) {
        setContacts(list);
        setPage(1);
      } else {
        setContacts(prev => [...prev, ...list]);
      }
      setHasMore(targetPage < totalP || list.length === 25);
    } catch (err: any) {
      if (requestId === loadRequestRef.current) setLoadError(err?.message || 'Unable to load contacts. Please try again.');
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [search, filterStage, page]);

  useEffect(() => { load(true); }, [search, filterStage]);

  const handleLoadMore = async () => {
    if (loading || loadingMore || !hasMore) return;
    const requestId = loadRequestRef.current;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await api.getContacts(search, filterStage, nextPage, 25);
      if (requestId !== loadRequestRef.current) return;
      const list = Array.isArray(res) ? res : (res?.data || []);
      const totalP = res && !Array.isArray(res) && res.totalPages ? res.totalPages : 1;
      setContacts(prev => {
        const existingIds = new Set(prev.map(contact => contact._id));
        return [...prev, ...list.filter((contact: Contact) => !existingIds.has(contact._id))];
      });
      setPage(nextPage);
      setHasMore(nextPage < totalP || list.length === 25);
      setLoadError('');
    } catch (err: any) {
      if (requestId === loadRequestRef.current) setLoadError(err?.message || 'Unable to load more contacts. Please try again.');
    } finally {
      if (requestId === loadRequestRef.current) setLoadingMore(false);
    }
  };

  const onRefresh = useCallback(async () => {
    const refreshId = ++refreshRequestRef.current;
    setRefreshing(true);
    api.clearCache();
    try {
      await load(true);
    } finally {
      if (refreshId === refreshRequestRef.current) setRefreshing(false);
    }
  }, [load]);

  return (
    <View style={styles.screen}>

      <View style={styles.innerContainer}>
        {loadError && contacts.length === 0 ? (
          <WorkspaceError message={loadError} onRetry={() => load(true)} />
        ) : loadError ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, marginBottom: 10, borderRadius: Radius.md, backgroundColor: colors.dangerLight }}>
            <Text style={{ color: colors.danger, flex: 1 }}>{loadError}</Text>
            <WorkspaceButton label="Retry" variant="secondary" onPress={() => load(true)} />
          </View>
        ) : null}
        <View style={{ zIndex: 1100, position: 'relative' }}>
          {showFilterDropdown && (
            <Pressable
              style={[
                StyleSheet.absoluteFill,
                {
                  zIndex: 900,
                  ...(Platform.OS === 'web' ? { position: 'fixed' as any } : {})
                }
              ]}
              onPress={() => setShowFilterDropdown(false)}
            />
          )}
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search contacts..."
            itemCount={contacts ? contacts.length : 0}
            primaryAction={perm.can('contact:create') ? {
              label: 'Add Contact',
              icon: 'add',
              onPress: () => setAddVisible(true)
            } : undefined}
            renderFilters={() => (
              <View style={{ position: 'relative', zIndex: showFilterDropdown ? 1000 : 1 }}>
                <TouchableOpacity
                  style={[styles.filterDropdownButton, { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: Spacing.xs }]}
                  onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                >
                  <Text style={styles.filterDropdownButtonText}>
                    {filterStage === 'all' ? 'All Stages' : filterStage.charAt(0).toUpperCase() + filterStage.slice(1)}
                  </Text>
                  <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                </TouchableOpacity>

                {showFilterDropdown && (
                  <View style={[styles.filterDropdownPanel, { top: 40, right: 0 }]}>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 250 }}>
                      {['all', ...STAGES].map(s => (
                        <TouchableOpacity
                          key={s}
                          style={[styles.filterDropdownItem, filterStage === s && styles.filterDropdownItemActive]}
                          onPress={() => {
                            setFilterStage(s);
                            setShowFilterDropdown(false);
                          }}
                        >
                          <Text style={[styles.filterDropdownItemText, filterStage === s && { fontWeight: '600', color: colors.primary }]}>
                            {s === 'all' ? 'All Stages' : s.charAt(0).toUpperCase() + s.slice(1)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>
            )}
          />
        </View>

        {!loading && !loadError && contacts.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title={search.trim() ? 'No contacts match your search' : 'No contacts yet'}
            message={search.trim() ? 'Clear your search to see all contacts.' : 'Add a contact to start tracking relationships and activity.'}
            actionLabel={search.trim() ? 'Clear search' : perm.can('contact:create') ? 'Add contact' : undefined}
            onAction={search.trim() ? () => setSearch('') : perm.can('contact:create') ? () => setAddVisible(true) : undefined}
          />
        ) : null}
        <DataTable
            data={contacts || []}
            columns={[
              {
                key: 'name',
                title: 'Name',
                flex: 1.5,
                render: (item: any) => (
                  <View>
                    <Text style={styles.primaryText}>{item.name}</Text>
                    {item.company ? <Text style={styles.secondaryText}>{item.company}</Text> : null}
                  </View>
                )
              },
              {
                key: 'company',
                title: 'Company',
                flex: 1.2,
                render: (item: any) => (
                  <Text style={styles.tableCell} numberOfLines={1}>{item.company || 'N/A'}</Text>
                )
              },
              {
                key: 'stage',
                title: 'Stage',
                flex: 1,
                render: (item: any) => {
                  const stageColor = stageColors[item.stage as Stage] || colors.text.muted;
                  return <StatusPill label={<>{item.stage.charAt(0).toUpperCase() + item.stage.slice(1)}</>} color={stageColor} />;
                }
              },
              {
                key: 'dealValue',
                title: 'Deal Value',
                flex: 1,
                render: (item: any) => (
                  <Text style={[styles.tableCell, { fontWeight: '600' }]}>₹{formatNumber(item.dealValue)}</Text>
                )
              },
              {
                key: 'leadSource',
                title: 'Lead Source',
                flex: 1,
                render: (item: any) => (
                  <Text style={styles.tableCell} numberOfLines={1}>{item.leadSource}</Text>
                )
              },
              {
                key: 'contact',
                title: 'Phone / Email',
                flex: 1.5,
                render: (item: any) => (
                  <View>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary }} numberOfLines={1}>{item.phone || 'N/A'}</Text>
                    {item.email ? <Text style={styles.secondaryText} numberOfLines={1}>{item.email}</Text> : null}
                  </View>
                )
              },
              {
                key: 'action',
                title: 'Action',
                width: 80,
                align: 'center',
                render: (item: any) => (
                  <TouchableOpacity style={styles.actionIconButton} onPress={() => { setSelectedContact(item); setDetailVisible(true); }}>
                    <Ionicons name="eye" size={16} color={colors.primary} />
                  </TouchableOpacity>
                )
              }
            ]}
            keyExtractor={(item: any, index: number) => item._id || String(index)}
            minWidth={900}
            isLoading={loading}
            isRefreshing={refreshing}
            onRefresh={onRefresh}
            onLoadMore={hasMore ? handleLoadMore : undefined}
            hasMore={hasMore}
            isLoadingMore={loadingMore}
          />
      </View>

      <ContactDetailModal contact={selectedContact} visible={detailVisible} onClose={() => { setDetailVisible(false); load(); }} onDeleted={load} />
      <AddContactModal visible={addVisible} onClose={() => setAddVisible(false)} onSaved={load} />
    </View>
  );
}

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg.primary },
  innerContainer: { flex: 1, width: '100%', maxWidth: 1440, alignSelf: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.card, margin: Spacing.md, marginBottom: 0, paddingHorizontal: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, gap: 10 },
  searchInput: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  addBtn: { width: 36, height: 36, borderRadius: Radius.xl, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...Typography.bodySm, color: colors.text.muted, textAlign: 'center', marginTop: Spacing.xl },

  filterDropdownButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: 12, height: 36, gap: 6 },
  filterDropdownButtonText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  filterDropdownPanel: { position: 'absolute', backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, width: 220, zIndex: 9999, ...Shadows.floating },
  filterDropdownItem: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  filterDropdownItemActive: { backgroundColor: colors.primary + '08' },
  filterDropdownItemText: { ...Typography.bodySm, color: colors.text.primary },

  table: { flex: 1, backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start', marginVertical: Spacing.md, overflow: 'hidden' },
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg.secondary },
  tableHeaderCell: { ...Typography.caption, color: colors.text.muted },
  tableHeaderCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },
  tableBodyRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'center' },
  tableCell: { ...Typography.bodySm, color: colors.text.primary },
  tableCellContainer: { borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center' },
  primaryText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.primary },
  secondaryText: { ...Typography.eyebrow, color: colors.text.muted, marginTop: 1 },
  outstandingText: { ...Typography.bodySm, fontWeight: '600' },
  actionIconButton: { width: 30, height: 30, borderRadius: Radius.lg, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  emptyTableContainer: { padding: Spacing.xl, alignItems: 'center', justifyContent: 'center' },

  statusBadge: { paddingHorizontal: 10, paddingVertical: Spacing.xs, borderRadius: Radius.md, borderWidth: 1, alignSelf: 'flex-start' },
  statusText: { ...Typography.eyebrow },

  // Modal Styles
  modalContainer: { flex: 1, backgroundColor: colors.bg.primary, width: '100%', maxWidth: 650, alignSelf: 'center', borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  profileHeader: { alignItems: 'center', marginBottom: 20 },
  profileAvatar: { width: 72, height: 72, borderRadius: Radius.pill, borderWidth: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.04)', marginBottom: 10 },
  profileAvatarText: { ...Typography.display, fontWeight: '600', color: colors.text.primary },
  profileName: { ...Typography.h1, fontWeight: '600', color: colors.text.primary },
  profileCompany: { ...Typography.body, color: colors.text.secondary },
  infoGrid: { backgroundColor: colors.bg.card, borderRadius: Radius.lg, borderWidth: 1, borderColor: colors.border, padding: Spacing.lg, gap: Spacing.md },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoIcon: { width: 36, height: 36, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  infoLabel: { ...Typography.caption, color: colors.text.muted, fontWeight: '600' },
  infoValue: { ...Typography.body, color: colors.text.primary, fontWeight: '500' },
  sectionTitle: { ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginBottom: 12 },
  timelineItem: { flexDirection: 'row', gap: 12, marginBottom: Spacing.md, paddingLeft: Spacing.xs },
  timelineDot: { width: 28, height: 28, borderRadius: Radius.lg, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  timelineType: { ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginBottom: 2 },
  timelineNote: { ...Typography.bodySm, color: colors.text.secondary },
  timelineTime: { ...Typography.caption, color: colors.text.muted, marginTop: 2 },

  // Log interaction
  logOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', height: '100%' },
  logSheet: { backgroundColor: colors.bg.secondary, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.lg, paddingBottom: 32 },
  logTitle: { ...Typography.h2, fontWeight: '600', color: colors.text.primary, marginBottom: 14 },
  logTypes: { flexDirection: 'row', gap: Spacing.sm, marginBottom: 14 },
  logTypeBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.xl, borderWidth: 1, borderColor: colors.border },
  logTypeBtnText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  logInput: { ...Typography.body, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, color: colors.text.primary, minHeight: 80, textAlignVertical: 'top' },
  logActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 14 },
  logCancel: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  logSave: { paddingHorizontal: 22, paddingVertical: 10, borderRadius: Radius.md, backgroundColor: colors.primary },

  // Add Contact Form
  formGroup: { marginBottom: Spacing.md },
  formLabel: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary, marginBottom: 6 },
  formInput: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg.card, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  formInputText: { borderWidth: 0, backgroundColor: 'transparent', ...Typography.body, flex: 1, height: 46, color: colors.text.primary },
  stageSelector: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  stageSelectorBtn: { paddingHorizontal: 14, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border },
  stageSelectorText: { ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary },
  deleteContactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: colors.danger,
    borderRadius: Radius.md,
    paddingVertical: 12,
    marginTop: 24,
    marginBottom: Spacing.md,
  },
  deleteContactBtnText: { ...Typography.body, color: colors.onPrimary, fontWeight: '600' },
});
