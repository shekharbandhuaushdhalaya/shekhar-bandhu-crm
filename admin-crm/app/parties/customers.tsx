import { formatDate, formatMoneyAuto, formatNumber } from '../../utils/format';
import { StatusPill, EmptyState, WorkspaceError, WorkspaceButton } from './../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../components/AppTextInput';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Pressable, StyleSheet, RefreshControl, Platform, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, Shadows, LightColors, Typography, Layout } from '../../constants/theme';
import { api, Customer, Invoice } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { getAvatarColor } from '../../utils/avatar';
import { isCompletePincode, lookupPincode } from '../../utils/lookup';
import { createStyles } from '../../features/parties/customers/customerStyles';
import CustomerDetailModal from '../../features/parties/customers/modals/CustomerDetailModal';
import AddEditCustomerModal from '../../features/parties/customers/modals/AddEditCustomerModal';
import CustomerLedgerModal from '../../features/parties/customers/modals/CustomerLedgerModal';

import { FIRM_DETAILS } from '../../constants/firm';
import { AddPaymentModal } from '../../features/payments/PaymentModals';
import { validateGstinWithState, formatPhoneWithCountryCode, toTitleCase } from '../../utils/gst';
import { useToast } from '../../utils/ToastContext';
import { useConfirm } from '../../utils/ConfirmContext';
import { useListState } from '../../utils/useListState';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { AppModal } from '../../components/AppModal';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { FormField } from '../../components/FormField';
import { useLocalSearchParams, useRouter } from 'expo-router';

export default function CustomersScreen() {
  const perm = usePermission();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useListState('customers_search', '');
  const params = useLocalSearchParams<{ search?: string }>();
  
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<'gst' | 'cash'>('customers_tab', 'gst');
  const [customerSegmentFilter, setCustomerSegmentFilter] = useListState<'b2c' | 'b2b' | 'doctor'>('customers_segment', 'b2b');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Initial-load flag so DataTable shows its skeleton instead of an empty table.
  const [listLoading, setListLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedCust, setSelectedCust] = useState<Customer | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [ledgerVisible, setLedgerVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const { colors } = useTheme();
  const { user } = useAuth();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;

  // Lazy loading state
  const [page, setPage] = useListState('customers_page', 1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 50;

  const load = useCallback(async () => {
    if (page === 1) setListLoading(true);
    else setLoadingMore(true);
    setLoadError('');
    try {
      const res = await api.getCustomers(debouncedSearch, customerSegmentFilter === 'doctor' ? 'all' : customerSegmentFilter === 'b2c' ? 'cash' : activeTab, page, limit, customerSegmentFilter);
      if (res && res.data) {
        if (page === 1) setCustomers(res.data);
        else setCustomers(prev => {
          const existingIds = new Set(prev.map(c => c._id));
          return [...prev, ...res.data.filter((c: any) => !existingIds.has(c._id))];
        });
        setTotalPages(res.totalPages || 1);
      } else {
        setCustomers(Array.isArray(res) ? res : []);
        setTotalPages(1);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load customers. Please retry.');
    } finally {
      setListLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, [debouncedSearch, activeTab, page, customerSegmentFilter]);

  useEffect(() => { setPage(1); }, [debouncedSearch, activeTab, customerSegmentFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!canAccessCash && activeTab !== 'gst') {
      setActiveTab('gst');
    }
  }, [canAccessCash, activeTab]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    await load();
  }, [load]);
  const columns: Column<Customer>[] = [
    {
      key: 'name',
      title: 'Registered Name / Customer',
      width: 240,
      render: (c) => {
        const compName = toTitleCase(c.company || c.name) || 'N/A';
        const avatar = getAvatarColor(compName, colors);
        return (
          <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, flex: 1 }} onPress={() => { setSelectedCust(c); if (c.customerSegment === 'doctor') setDetailVisible(true); else setLedgerVisible(true); }}>
            <View style={[styles.avatarCircle, { backgroundColor: avatar.bg }]}>
              <Text style={[styles.avatarCircleText, { color: avatar.text }]}>
                {compName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.primaryText} numberOfLines={1}>{compName}</Text>
              {c.name && c.company ? <Text style={styles.secondaryText} numberOfLines={1}>{toTitleCase(c.name)}</Text> : null}
              <StatusPill
                tone={c.customerSegment === 'doctor' ? 'primary' : c.customerSegment === 'b2c' ? 'warning' : 'success'}
                label={c.customerSegment === 'doctor' ? 'Doctor / HCP' : c.customerSegment === 'b2c' ? 'B2C Individual' : 'B2B Account'}
              />
            </View>
          </Pressable>
        );
      }
    },
    {
      key: 'gstin',
      priority: 'secondary',
      title: 'GSTIN',
      width: 150,
      hideOnMobile: true,
      render: (c) => {
        const gstin = (c.gstin || '').trim();
        const isCash = c.customerType ? c.customerType === 'cash' : !gstin;
        return isCash ? (
          <View style={[styles.gstinBadge, { backgroundColor: colors.warning + '0c', borderColor: colors.warning + '20' }]}>
            <Ionicons name="cash" size={10} color={colors.warning} />
            <Text style={[styles.gstinText, { color: colors.warning }]}>Cash only</Text>
          </View>
        ) : gstin ? (
          <View style={styles.gstinBadge}>
            <Ionicons name="shield-checkmark" size={10} color={colors.primary} />
            <Text style={styles.gstinText} numberOfLines={1}>{gstin}</Text>
          </View>
        ) : (
          <View style={[styles.gstinBadge, { backgroundColor: colors.text.muted + '0c', borderColor: colors.text.muted + '20' }]}>
            <Ionicons name="alert-circle-outline" size={10} color={colors.text.muted} />
            <Text style={[styles.gstinText, { color: colors.text.muted }]}>GST · no number</Text>
          </View>
        );
      }
    },
    {
      key: 'contactPerson',
      priority: 'secondary',
      title: 'Contact Person',
      width: 160,
      hideOnMobile: true,
      render: (c) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
          <Ionicons name="person-outline" size={12} color={colors.text.muted} />
          <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' }} numberOfLines={1}>
            {toTitleCase(c.contactPerson || c.name) || '—'}
          </Text>
        </View>
      )
    },
    {
      key: 'phone',
      priority: 'secondary',
      title: 'Phone',
      width: 150,
      render: (c) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
          <Ionicons name="call-outline" size={12} color={colors.success} />
          <Text style={styles.monoText} numberOfLines={1}>{formatPhoneWithCountryCode(c.phone)}</Text>
        </View>
      )
    },
    {
      key: 'city',
      priority: 'secondary',
      title: 'City',
      width: 140,
      hideOnMobile: true,
      render: (c) => {
        const billing = c.billingAddress || { city: '', state: '', street: '' };
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
            <Ionicons name="location-outline" size={13} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' }} numberOfLines={1}>{toTitleCase(billing.city) || '—'}</Text>
              {c.state || billing.state ? <Text style={styles.secondaryText} numberOfLines={1}>{toTitleCase(c.state || billing.state)}</Text> : null}
            </View>
          </View>
        );
      }
    },
    {
      key: 'balance',
      title: 'Balance',
      width: 140,
      align: 'right',
      render: (c) => {
        const isCash = c.recordTracking === 'cash_ledger';
        const amount = isCash ? (c.cashBalance || 0) : (c.regularBalance || 0);
        const label = amount > 0 ? 'DR.' : amount < 0 ? 'CR.' : '';
        const color = amount > 0 ? (isCash ? colors.warning : colors.success) : amount < 0 ? colors.danger : colors.text.muted;
        const bg = amount > 0 ? (isCash ? colors.warning + '12' : colors.success + '12') : amount < 0 ? colors.danger + '12' : colors.bg.secondary;
        return (
          <StatusPill label={<>
            {label} {formatNumber(Math.abs(amount))}
          </>} tone={amount > 0 ? (isCash ? 'warning' : 'success') : amount < 0 ? 'danger' : 'neutral'} textStyle={[styles.balanceText, { ...Typography.bodySm, fontWeight: '600' }]} />
        );
      }
    },
    {
      key: 'action',
      title: 'Action',
      width: 100,
      align: 'center',
      render: (c) => (
        <TouchableOpacity style={styles.viewBtn} onPress={() => { setSelectedCust(c); setDetailVisible(true); }}>
          <Ionicons name="eye-outline" size={13} color={colors.primary} />
          <Text style={styles.viewBtnText}>View</Text>
        </TouchableOpacity>
      )
    }
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.innerContainer}>

        <View style={{ flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm }}>
          {([{ value: 'b2c', label: 'B2C' }, { value: 'b2b', label: 'B2B' }, { value: 'doctor', label: 'Doctors / HCPs' }] as const).map(item => (
            <TouchableOpacity key={item.value} onPress={() => { setCustomerSegmentFilter(item.value); setPage(1); }} style={{ paddingHorizontal: Spacing.airy, paddingVertical: Spacing.sm, borderRadius: Radius.md, borderWidth: 1, borderColor: customerSegmentFilter === item.value ? colors.primary : colors.border, backgroundColor: customerSegmentFilter === item.value ? colors.primary + '14' : colors.bg.card }}>
              <Text style={{ ...Typography.caption, color: customerSegmentFilter === item.value ? colors.primary : colors.text.secondary }}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ zIndex: 1100, position: 'relative' }}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={customers ? customers.length : 0}
            searchPlaceholder={isDesktop ? "Search customers..." : "Search..."}
            primaryAction={perm.can('customer:create') && customerSegmentFilter !== 'doctor' ? {
              label: 'New Customer',
              icon: 'add',
              onPress: () => { setSelectedCust(null); setIsEditing(false); setAddVisible(true); }
            } : undefined}
            renderFilters={() => customerSegmentFilter === 'doctor' ? null : (
              <View style={{ position: 'relative', zIndex: 1200 }}>
                <TouchableOpacity
                  style={[styles.filterDropdownButton, { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: Spacing.xs }]}
                  onPress={() => setShowFilterDropdown(!showFilterDropdown)}
                >
                  <Ionicons name={activeTab === 'gst' ? "business" : "cash"} size={14} color={activeTab === 'gst' ? colors.primary : colors.warning} />
                  <Text style={styles.filterDropdownButtonText}>
                    {activeTab === 'gst' ? (isDesktop ? 'GST Customers' : 'GST') : (isDesktop ? 'Cash / Unreg' : 'Cash')}
                  </Text>
                  <Ionicons name={showFilterDropdown ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.muted} />
                </TouchableOpacity>

                {showFilterDropdown && (
                  <View style={[styles.filterDropdownPanel, { top: 40, right: 0, width: isDesktop ? 220 : 160 }]}>
                    <ScrollView nestedScrollEnabled style={{ maxHeight: 200 }}>
                      <TouchableOpacity
                        style={[styles.filterDropdownItem, activeTab === 'gst' && { backgroundColor: colors.primary + '08' }]}
                        onPress={() => {
                          setActiveTab('gst');
                          setShowFilterDropdown(false);
                        }}
                      >
                        <Text style={[styles.filterDropdownItemText, activeTab === 'gst' && { fontWeight: '600', color: colors.primary }]}>
                          GST Customers
                        </Text>
                      </TouchableOpacity>
                      {canAccessCash && (
                        <TouchableOpacity
                          style={[styles.filterDropdownItem, activeTab === 'cash' && { backgroundColor: colors.primary + '08' }]}
                          onPress={() => {
                            setActiveTab('cash');
                            setShowFilterDropdown(false);
                          }}
                        >
                          <Text style={[styles.filterDropdownItemText, activeTab === 'cash' && { fontWeight: '600', color: colors.warning }]}>
                            Cash / Unregistered
                          </Text>
                        </TouchableOpacity>
                      )}
                    </ScrollView>
                  </View>
                )}
              </View>
            )}
          />
        </View>

        <View style={{ flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.md }}>
          {loadError && customers.length === 0 && !listLoading ? (
            <WorkspaceError message={loadError} onRetry={load} />
          ) : (
            <>
              {loadError && customers.length > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs }}>
                  <Text style={{ ...Typography.bodySm, color: colors.danger, flex: 1 }} numberOfLines={2}>{loadError}</Text>
                  <WorkspaceButton label="Retry" variant="secondary" onPress={load} />
                </View>
              ) : null}
              <DataTable
                data={customers}
                columns={columns}
                keyExtractor={item => item._id}
                isLoading={listLoading}
                isRefreshing={refreshing}
                onRefresh={onRefresh}
                onLoadMore={page < totalPages ? () => {
                  if (!loadingMore) setPage(p => p + 1);
                } : undefined}
                hasMore={page < totalPages}
                isLoadingMore={loadingMore}
                onRowPress={(c) => { setSelectedCust(c); if (c.customerSegment === 'doctor') setDetailVisible(true); else setLedgerVisible(true); }}
                ListEmptyComponent={
                  <EmptyState title={<>
                    {search.trim() ? 'No matching customers found' : `No ${customerSegmentFilter === 'b2c' ? 'B2C' : customerSegmentFilter === 'doctor' ? 'Doctor / HCP' : 'B2B'} records registered`}
                  </>} message={
                    search.trim()
                      ? 'Try another search or clear the current query.'
                      : customerSegmentFilter === 'doctor'
                        ? 'HCP profiles are created by medical representatives and appear here once onboarding is approved.'
                        : undefined
                  } actionLabel={search.trim() ? 'Clear Search' : undefined} onAction={search.trim() ? () => setSearch('') : undefined} />
                }
              />
            </>
          )}
        </View>
      </View>

      <CustomerDetailModal
        customer={selectedCust}
        visible={detailVisible}
        onClose={() => { setDetailVisible(false); load(); }}
        onDeleted={load}
        onEdit={() => {
          setDetailVisible(false);
          setIsEditing(true);
          setAddVisible(true);
        }}
      />

      <CustomerLedgerModal
        customer={selectedCust}
        visible={ledgerVisible}
        onClose={() => { setLedgerVisible(false); load(); }}
      />

      <AddEditCustomerModal
        visible={addVisible}
        onClose={() => { setAddVisible(false); setSelectedCust(null); setIsEditing(false); }}
        onSaved={load}
        customer={isEditing ? selectedCust : null}
      />
    </View>
  );
}
