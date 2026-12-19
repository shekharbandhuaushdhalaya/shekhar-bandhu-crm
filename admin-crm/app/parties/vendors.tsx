import { formatNumber } from '../../utils/format';
import { EmptyState } from './../../components/WorkspacePrimitives';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Typography, withAlpha, Semibold, NumericText } from '../../constants/theme';
import { api, Vendor } from '../../utils/api';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { getAvatarColor } from '../../utils/avatar';
import { createStyles } from '../../features/parties/vendors/vendorStyles';
import VendorDetailModal from '../../features/parties/vendors/modals/VendorDetailModal';
import AddEditVendorModal from '../../features/parties/vendors/modals/AddEditVendorModal';
import VendorLedgerModal from '../../features/parties/vendors/modals/VendorLedgerModal';

import { formatPhoneWithCountryCode, toTitleCase } from '../../utils/gst';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { useRetainedList } from '../../utils/useRetainedList';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams } from 'expo-router';
import { unwrapPage } from '../../utils/api/core';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { Screen } from '../../components/Screen';
import { InlineAlert } from '../../components/InlineAlert';

export default function VendorsScreen() {

  const [search, setSearch] = useListState('vendors_search', '');

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search, search, setSearch]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [selectedVend, setSelectedVend] = useState<Vendor | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [ledgerVisible, setLedgerVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const { colors } = useTheme();
  const perm = usePermission();
  const styles = useStyles(createStyles);

  const limit = 50;

  const {
    rows: vendors,
    loading: listLoading,
    loadingMore,
    refreshing,
    error: loadError,
    hasMore,
    reload: load,
    refresh: onRefresh,
    loadMore,
  } = useRetainedList<Vendor>(
    `vendors:${debouncedSearch}`,
    async page => {
      const res = unwrapPage(await api.getVendors(debouncedSearch, page, limit), page, limit);
      return { data: res.data, page: res.page, totalPages: res.totalPages };
    },
    'Failed to load vendors. Please retry.',
  );

  if (perm.permissions && !perm.can('vendor:view')) {
    return (
      <View style={styles.stateScreen}>
        <Ionicons name="lock-closed" size={48} color={colors.danger} />
        <Text style={styles.vendorHeadingSpaced}>Access denied</Text>
        <Text style={styles.vendorHintCentered}>You do not have permission to access vendor data.</Text>
      </View>
    );
  }

  const columns: Column<Vendor>[] = [
    {
      key: 'name',
      title: 'Registered name',
      width: 240,
      render: (v) => {
        const compName = toTitleCase(v.company || v.registeredName || v.name) || 'N/A';
        const subName = (v.displayName && v.displayName !== compName) ? toTitleCase(v.displayName) : (v.name && v.name !== compName) ? toTitleCase(v.name) : '';
        const avatar = getAvatarColor(compName, colors);
        return (
          <Pressable style={styles.vendorListRow} onPress={() => { setSelectedVend(v); setLedgerVisible(true); }}>
            <View style={[styles.avatarCircle, { backgroundColor: avatar.bg }]}>
              <Text style={[styles.bodySmSemibold, { color: avatar.text }]}>
                {compName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.flexFill}>
              <Text style={styles.bodySmStrong} numberOfLines={1}>{compName}</Text>
              {subName ? <Text style={styles.secondaryText} numberOfLines={1}>{subName}</Text> : null}
            </View>
          </Pressable>
        );
      }
    },
    {
      key: 'gstin',
      priority: 'secondary',
      title: 'GSTIN',
      width: 160,
      hideOnMobile: true,
      render: (v) => {
        const isUnregistered = !v.gstin || !v.gstin.trim();
        return isUnregistered ? (
          <View style={[styles.gstinBadge, { backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.warning, 0.125) }]}>
            <Ionicons name="cash" size={10} color={colors.warning} />
            <Text style={[styles.captionPrimary, { color: colors.warning }]}>Unregistered</Text>
          </View>
        ) : (
          <View style={styles.gstinBadge}>
            <Ionicons name="shield-checkmark" size={10} color={colors.primary} />
            <Text style={styles.captionPrimary} numberOfLines={1}>{v.gstin}</Text>
          </View>
        );
      }
    },
    {
      key: 'contactPerson',
      priority: 'secondary',
      title: 'Contact person',
      width: 150,
      hideOnMobile: true,
      render: (v) => (
        <View style={styles.rowCenterTight}>
          <Ionicons name="person-outline" size={12} color={colors.text.muted} />
          <Text style={styles.bodySmPrimary} numberOfLines={1}>
            {toTitleCase(v.contactPerson) || '—'}
          </Text>
        </View>
      )
    },
    {
      key: 'phone',
      priority: 'secondary',
      title: 'Contact no.',
      width: 150,
      render: (v) => (
        <View style={styles.rowCenterTight}>
          <Ionicons name="call-outline" size={12} color={colors.success} />
          <Text style={styles.bodySmSecondary} numberOfLines={1}>{formatPhoneWithCountryCode(v.phone)}</Text>
        </View>
      )
    },
    {
      key: 'city',
      priority: 'secondary',
      title: 'City',
      width: 140,
      hideOnMobile: true,
      render: (v) => (
        <View style={styles.rowCenterTight}>
          <Ionicons name="location-outline" size={13} color={colors.danger} />
          <View style={styles.flexFill}>
            <Text style={styles.bodySmPrimary} numberOfLines={1}>{toTitleCase(v.addressCity) || '—'}</Text>
            {v.state ? <Text style={styles.secondaryText} numberOfLines={1}>{toTitleCase(v.state)}</Text> : null}
          </View>
        </View>
      )
    },
    {
      key: 'balance',
      title: 'Balance',
      width: 140,
      align: 'right',
      render: (v) => {
        const isCash = v.recordTracking === 'cash_ledger';
        const amount = isCash ? (v.cashBalance || 0) : (v.regularBalance || 0);
        const label = amount > 0 ? 'CR.' : amount < 0 ? 'DR.' : '';
        const color = amount > 0 ? colors.danger : amount < 0 ? colors.success : colors.text.muted;

        return (
          <Text style={[styles.balanceText, Typography.bodySm, NumericText, Semibold, { color }]}>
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
      render: (v) => (
        <WorkspaceButton label="View" onPress={() => { setSelectedVend(v); setDetailVisible(true); }} variant="secondary" icon="eye-outline" />
      )
    }
  ];

  return (
    <Screen>

        <ListToolbar
          searchValue={search}
          itemCount={vendors ? vendors.length : 0}
          onSearchChange={setSearch}
          searchPlaceholder="Search vendors..."
          primaryAction={perm.can('vendor:create') ? {
            label: 'New vendor',
            icon: 'add',
            onPress: () => { setSelectedVend(null); setIsEditing(false); setAddVisible(true); }
          } : undefined}
        />

        <View style={styles.flexFillGutter}>
          {loadError ? <InlineAlert message={loadError} onRetry={load} /> : null}
          <DataTable
            data={vendors}
            columns={columns}
            keyExtractor={item => item._id}
            isLoading={listLoading}
            isRefreshing={refreshing}
            onRefresh={onRefresh}
            onLoadMore={hasMore ? loadMore : undefined}
            hasMore={hasMore}
            isLoadingMore={loadingMore}
            onRowPress={(v) => { setSelectedVend(v); setLedgerVisible(true); }}
            ListEmptyComponent={
              <EmptyState 
                title={search ? <>No vendors found for "{search}"</> : <>No vendors registered</>} 
                message={!search ? <>Add your first vendor to manage purchases and accounts.</> : undefined}
                actionLabel={search ? 'Clear search' : perm.can('vendor:create') ? 'Create vendor' : undefined}
                onAction={search ? () => setSearch('') : perm.can('vendor:create') ? () => { setSelectedVend(null); setIsEditing(false); setAddVisible(true); } : undefined}
              />
            }
          />
        </View>

      <VendorLedgerModal
        vendor={selectedVend}
        visible={ledgerVisible}
        onClose={() => { setLedgerVisible(false); load(); }}
      />

      <VendorDetailModal
        vendor={selectedVend}
        visible={detailVisible}
        onClose={() => { setDetailVisible(false); load(); }}
        onDeleted={load}
        onEdit={() => {
          setDetailVisible(false);
          setIsEditing(true);
          setAddVisible(true);
        }}
      />

      <AddEditVendorModal
        visible={addVisible}
        onClose={() => { setAddVisible(false); setSelectedVend(null); setIsEditing(false); }}
        onSaved={load}
        vendor={isEditing ? selectedVend : null}
      />
    </Screen>
  );
}
