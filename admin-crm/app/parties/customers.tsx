import { formatNumber } from '../../utils/format';
import { StatusPill, EmptyState, WorkspaceError, WorkspaceButton } from './../../components/WorkspacePrimitives';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState } from 'react';
import { FilterChip } from '../../components/FilterChip';
import { View, Pressable, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography, withAlpha, Semibold, NumericText } from '../../constants/theme';
import { api, Customer } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { getAvatarColor } from '../../utils/avatar';
import { createStyles } from '../../features/parties/customers/customerStyles';
// Loaded on first open: the customer 360 is the heaviest dialog on the screen and
// nothing needs it until someone taps a row.
const CustomerDetailModal = React.lazy(() => import('../../features/parties/customers/modals/CustomerDetailModal'));
import AddEditCustomerModal from '../../features/parties/customers/modals/AddEditCustomerModal';
import CustomerLedgerModal from '../../features/parties/customers/modals/CustomerLedgerModal';

import { formatPhoneWithCountryCode, toTitleCase } from '../../utils/gst';
import { useListState } from '../../utils/useListState';
import { useRetainedList } from '../../utils/useRetainedList';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { FilterDropdown } from '../../components/FilterDropdown';
import { useLocalSearchParams } from 'expo-router';
import { unwrapPage } from '../../utils/api/core';
import { Screen } from '../../components/Screen';

export default function CustomersScreen() {
  const perm = usePermission();
  const [search, setSearch] = useListState('customers_search', '');
  const params = useLocalSearchParams<{ search?: string }>();
  
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search, search, setSearch]);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<'gst' | 'cash'>('customers_tab', 'gst');
  const [customerSegmentFilter, setCustomerSegmentFilter] = useListState<'b2c' | 'b2b' | 'doctor'>('customers_segment', 'b2b');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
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

  const limit = 50;
  const segmentParam = customerSegmentFilter === 'doctor' ? 'all' : customerSegmentFilter === 'b2c' ? 'cash' : activeTab;

  const {
    rows: customers,
    loading: listLoading,
    loadingMore,
    refreshing,
    error: loadError,
    hasMore,
    reload: load,
    refresh: onRefresh,
    loadMore,
  } = useRetainedList<Customer>(
    `customers:${debouncedSearch}:${segmentParam}:${customerSegmentFilter}`,
    async page => {
      const res = unwrapPage(
        await api.getCustomers(debouncedSearch, segmentParam, page, limit, customerSegmentFilter),
        page,
        limit,
      );
      return { data: res.data, page: res.page, totalPages: res.totalPages };
    },
    'Failed to load customers. Please retry.',
  );

  useEffect(() => {
    if (!canAccessCash && activeTab !== 'gst') {
      setActiveTab('gst');
    }
  }, [canAccessCash, activeTab, setActiveTab]);

  const columns: Column<Customer>[] = [
    {
      key: 'name',
      title: 'Registered name / customer',
      width: 240,
      render: (c) => {
        const compName = toTitleCase(c.company || c.name) || 'N/A';
        const avatar = getAvatarColor(compName, colors);
        return (
          <Pressable style={styles.customerListRow} onPress={() => { setSelectedCust(c); if (c.customerSegment === 'doctor') setDetailVisible(true); else setLedgerVisible(true); }}>
            <View style={[styles.avatarCircle, { backgroundColor: avatar.bg }]}>
              <Text style={[styles.bodySemibold, { color: avatar.text }]}>
                {compName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.flexFill}>
              <Text style={styles.bodyStrong} numberOfLines={1}>{compName}</Text>
              {c.name && c.company ? <Text style={styles.secondaryText} numberOfLines={1}>{toTitleCase(c.name)}</Text> : null}
              <StatusPill
                tone={c.customerSegment === 'doctor' ? 'primary' : c.customerSegment === 'b2c' ? 'warning' : 'success'}
                label={c.customerSegment === 'doctor' ? 'Doctor / HCP' : c.customerSegment === 'b2c' ? 'B2C individual' : 'B2B account'}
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
          <View style={[styles.gstinBadge, { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.warning, 0.125) }]}>
            <Ionicons name="cash" size={10} color={colors.warning} />
            <Text style={[styles.captionPrimary, { color: colors.warning }]}>Cash only</Text>
          </View>
        ) : gstin ? (
          <View style={styles.gstinBadge}>
            <Ionicons name="shield-checkmark" size={10} color={colors.primary} />
            <Text style={styles.captionPrimary} numberOfLines={1}>{gstin}</Text>
          </View>
        ) : (
          <View style={[styles.gstinBadge, { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.text.muted, 0.125) }]}>
            <Ionicons name="alert-circle-outline" size={10} color={colors.text.muted} />
            <Text style={[styles.captionPrimary, { color: colors.text.muted }]}>GST · no number</Text>
          </View>
        );
      }
    },
    {
      key: 'contactPerson',
      priority: 'secondary',
      title: 'Contact person',
      width: 160,
      hideOnMobile: true,
      render: (c) => (
        <View style={styles.rowCenterTight}>
          <Ionicons name="person-outline" size={12} color={colors.text.muted} />
          <Text style={styles.bodyPrimary} numberOfLines={1}>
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
        <View style={styles.rowCenterTight}>
          <Ionicons name="call-outline" size={12} color={colors.success} />
          <Text style={styles.bodySecondary} numberOfLines={1}>{formatPhoneWithCountryCode(c.phone)}</Text>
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
          <View style={styles.rowCenterTight}>
            <Ionicons name="location-outline" size={13} color={colors.danger} />
            <View style={styles.flexFill}>
              <Text style={styles.bodyPrimary} numberOfLines={1}>{toTitleCase(billing.city) || '—'}</Text>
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
        return (
          <Text style={[styles.bodySemibold, Typography.body, NumericText, Semibold, { color }]}>
            {label ? `${label} ${formatNumber(Math.abs(amount))}` : formatNumber(0)}
          </Text>
        );
      }
    },
    {
      key: 'action',
      title: 'Action',
      width: 100,
      align: 'center',
      render: (c) => (
        <WorkspaceButton label="View" onPress={() => { setSelectedCust(c); setDetailVisible(true); }} variant="secondary" icon="eye-outline" />
      )
    }
  ];

  return (
    <Screen>

        <View style={styles.customerTabRow}>
          {([{ value: 'b2c', label: 'B2C' }, { value: 'b2b', label: 'B2B' }, { value: 'doctor', label: 'Doctors / HCPs' }] as const).map(item => (
            <FilterChip
              key={item.value}
              label={item.label}
              selected={customerSegmentFilter === item.value}
              onPress={() => { setCustomerSegmentFilter(item.value); }}
              accessibilityLabel={`Filter customers by ${item.label}`}
              tone="tint"
            />
          ))}
        </View>
        <View style={styles.aboveOverlay}>
          <ListToolbar
            searchValue={search}
            onSearchChange={setSearch}
            itemCount={customers ? customers.length : 0}
            searchPlaceholder={isDesktop ? "Search customers..." : "Search..."}
            primaryAction={perm.can('customer:create') && customerSegmentFilter !== 'doctor' ? {
              label: 'New customer',
              icon: 'add',
              onPress: () => { setSelectedCust(null); setIsEditing(false); setAddVisible(true); }
            } : undefined}
            renderFilters={() => customerSegmentFilter === 'doctor' ? null : (
              <FilterDropdown
                icon={activeTab === 'gst' ? 'business' : 'cash'}
                iconColor={activeTab === 'gst' ? colors.primary : colors.warning}
                label={activeTab === 'gst' ? (isDesktop ? 'GST customers' : 'GST') : (isDesktop ? 'Cash / Unreg' : 'Cash')}
                accessibilityLabel="Filter customers by registration type"
                open={showFilterDropdown}
                onToggle={() => setShowFilterDropdown(!showFilterDropdown)}
                selectedId={activeTab}
                onSelect={id => {
                  setActiveTab(id);
                  setShowFilterDropdown(false);
                }}
                width={isDesktop ? 220 : 160}
                maxHeight={200}
                options={[
                  { id: 'gst', label: 'GST customers' },
                  ...(canAccessCash ? [{ id: 'cash' as const, label: 'Cash / unregistered' }] : []),
                ]}
              />
            )}
          />
        </View>

        <View style={styles.flexFillGutter}>
          {loadError && customers.length === 0 && !listLoading ? (
            <WorkspaceError message={loadError} onRetry={load} />
          ) : (
            <>
              {loadError && customers.length > 0 ? (
                <View style={styles.customerSummaryRow}>
                  <Text style={styles.bodyColorDangerFill} numberOfLines={2}>{loadError}</Text>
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
                onLoadMore={hasMore ? loadMore : undefined}
                hasMore={hasMore}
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
                  } actionLabel={search.trim() ? 'Clear search' : undefined} onAction={search.trim() ? () => setSearch('') : undefined} />
                }
              />
            </>
          )}
        </View>

      {detailVisible && (
        <React.Suspense fallback={null}>
          <CustomerDetailModal
            customer={selectedCust}
            visible={detailVisible}
            onClose={() => { setDetailVisible(false); void load(); }}
            onDeleted={load}
            onEdit={() => {
              setDetailVisible(false);
              setIsEditing(true);
              setAddVisible(true);
            }}
          />
        </React.Suspense>
      )}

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
    </Screen>
  );
}
