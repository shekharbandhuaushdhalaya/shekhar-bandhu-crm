import { formatDate, formatMoneyAuto, formatNumber } from '../../utils/format';
import { StatusPill, EmptyState } from './../../components/WorkspacePrimitives';
import { PressableOpacity as TouchableOpacity } from './../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../components/AppTextInput';
import { AppText as Text } from './../../components/AppText';
import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Pressable, StyleSheet, RefreshControl, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, LightColors, Typography, Shadows, Layout } from '../../constants/theme';
import { api, Vendor, Invoice } from '../../utils/api';
import { useAuth } from '../../utils/auth';
import { usePermission } from '../../utils/permissions';
import { useTheme, useStyles } from '../../utils/themeContext';
import { getAvatarColor } from '../../utils/avatar';
import { isCompleteIfsc, isCompletePincode, lookupIfsc, lookupPincode } from '../../utils/lookup';
import { createStyles } from '../../features/parties/vendors/vendorStyles';
import VendorDetailModal from '../../features/parties/vendors/modals/VendorDetailModal';
import AddEditVendorModal from '../../features/parties/vendors/modals/AddEditVendorModal';
import VendorLedgerModal from '../../features/parties/vendors/modals/VendorLedgerModal';

import { FIRM_DETAILS } from '../../constants/firm';
import { AddPaymentModal } from '../../features/payments/PaymentModals';
import { validateGstinWithState, formatPhoneWithCountryCode, toTitleCase } from '../../utils/gst';
import { useToast } from '../../utils/ToastContext';
import { useDebouncedValue } from '../../utils/useDebouncedValue';
import { DataTable, Column } from '../../components/DataTable';
import { ListToolbar } from '../../components/ListToolbar';
import { FormField } from '../../components/FormField';
import { AppModal } from '../../components/AppModal';
import { useListState } from '../../utils/useListState';
import { useLocalSearchParams, useRouter } from 'expo-router';

export default function VendorsScreen() {

  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [search, setSearch] = useListState('vendors_search', '');

  const params = useLocalSearchParams<{ search?: string }>();
  useEffect(() => {
    if (params.search && params.search !== search) {
      setSearch(params.search);
    }
  }, [params.search]);

  const debouncedSearch = useDebouncedValue(search, 300);
  const [activeTab, setActiveTab] = useListState<'gst' | 'cash'>('vendors_tab', 'gst');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Initial-load flag so DataTable shows its skeleton instead of an empty table.
  const [listLoading, setListLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedVend, setSelectedVend] = useState<Vendor | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [ledgerVisible, setLedgerVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const { colors } = useTheme();
  const { showToast } = useToast();
  const { user } = useAuth();
  const perm = usePermission();
  const styles = useStyles(createStyles);
  const canAccessCash = user?.canAccessCash ?? false;

  // Lazy loading state
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 50;

  const load = useCallback(async () => {
    if (page === 1) setListLoading(true);
    else setLoadingMore(true);
    try {
      const res = await api.getVendors(debouncedSearch, page, limit);
      if (res && res.data) {
        if (page === 1) setVendors(res.data);
        else setVendors(prev => {
          const existingIds = new Set(prev.map(v => v._id));
          return [...prev, ...res.data.filter((v: any) => !existingIds.has(v._id))];
        });
        setTotalPages(res.totalPages || 1);
      } else {
        setVendors(Array.isArray(res) ? res : []);
        setTotalPages(1);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to load vendors. Please retry.', 'error');
    } finally {
      setListLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, [debouncedSearch, page]);

  useEffect(() => { setPage(1); }, [debouncedSearch]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    api.clearCache();
    await load();
  }, [load]);

  if (perm.permissions && !perm.can('vendor:view')) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.primary, padding: Spacing.comfortable }}>
        <Ionicons name="lock-closed" size={48} color={colors.danger} />
        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.compact }}>Access Denied</Text>
        <Text style={{ ...Typography.bodySm, color: colors.text.muted, marginTop: Spacing.xs, textAlign: 'center' }}>You do not have permission to access vendor data.</Text>
      </View>
    );
  }

  const columns: Column<Vendor>[] = [
    {
      key: 'name',
      title: 'Registered Name',
      width: 240,
      render: (v) => {
        const compName = toTitleCase(v.company || v.registeredName || v.name) || 'N/A';
        const subName = (v.displayName && v.displayName !== compName) ? toTitleCase(v.displayName) : (v.name && v.name !== compName) ? toTitleCase(v.name) : '';
        const avatar = getAvatarColor(compName, colors);
        return (
          <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.snug, flex: 1 }} onPress={() => { setSelectedVend(v); setLedgerVisible(true); }}>
            <View style={[styles.avatarCircle, { backgroundColor: avatar.bg }]}>
              <Text style={[styles.avatarCircleText, { color: avatar.text }]}>
                {compName.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.primaryText} numberOfLines={1}>{compName}</Text>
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
          <View style={[styles.gstinBadge, { backgroundColor: colors.warning + '0c', borderColor: colors.warning + '20' }]}>
            <Ionicons name="cash" size={10} color={colors.warning} />
            <Text style={[styles.gstinText, { color: colors.warning }]}>Unregistered</Text>
          </View>
        ) : (
          <View style={styles.gstinBadge}>
            <Ionicons name="shield-checkmark" size={10} color={colors.primary} />
            <Text style={styles.gstinText} numberOfLines={1}>{v.gstin}</Text>
          </View>
        );
      }
    },
    {
      key: 'contactPerson',
      priority: 'secondary',
      title: 'Contact Person',
      width: 150,
      hideOnMobile: true,
      render: (v) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
          <Ionicons name="person-outline" size={12} color={colors.text.muted} />
          <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' }} numberOfLines={1}>
            {toTitleCase(v.contactPerson) || '—'}
          </Text>
        </View>
      )
    },
    {
      key: 'phone',
      priority: 'secondary',
      title: 'Contact No.',
      width: 150,
      render: (v) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
          <Ionicons name="call-outline" size={12} color={colors.success} />
          <Text style={styles.monoText} numberOfLines={1}>{formatPhoneWithCountryCode(v.phone)}</Text>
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
          <Ionicons name="location-outline" size={13} color={colors.danger} />
          <View style={{ flex: 1 }}>
            <Text style={{ ...Typography.bodySm, color: colors.text.primary, fontWeight: '500' }} numberOfLines={1}>{toTitleCase(v.addressCity) || '—'}</Text>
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
        const isCash = (v as any).recordTracking === 'cash_ledger';
        const amount = isCash ? (v.cashBalance || 0) : (v.regularBalance || 0);
        const label = amount > 0 ? 'CR.' : amount < 0 ? 'DR.' : '';
        const color = amount > 0 ? colors.danger : amount < 0 ? colors.success : colors.text.muted;
        const bg = amount > 0 ? colors.danger + '12' : amount < 0 ? colors.success + '12' : colors.bg.secondary;

        return (
          <StatusPill label={<>
            {label} {formatNumber(Math.abs(amount))}
          </>} textStyle={[styles.balanceText, { ...Typography.bodySm, color, fontWeight: '600' }]} />
        );
      }
    },
    {
      key: 'action',
      title: 'Action',
      width: 100,
      align: 'center',
      render: (v) => (
        <TouchableOpacity style={styles.viewBtn} onPress={() => { setSelectedVend(v); setDetailVisible(true); }}>
          <Ionicons name="eye-outline" size={13} color={colors.primary} />
          <Text style={styles.viewBtnText}>View</Text>
        </TouchableOpacity>
      )
    }
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.innerContainer}>

        <ListToolbar
          searchValue={search}
          itemCount={vendors ? vendors.length : 0}
          onSearchChange={setSearch}
          searchPlaceholder="Search vendors..."
          primaryAction={perm.can('vendor:create') ? {
            label: 'New Vendor',
            icon: 'add',
            onPress: () => { setSelectedVend(null); setIsEditing(false); setAddVisible(true); }
          } : undefined}
        />

        <View style={{ flex: 1, marginHorizontal: Spacing.lg, marginBottom: Spacing.md }}>
          <DataTable
            data={vendors}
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
            onRowPress={(v) => { setSelectedVend(v); setLedgerVisible(true); }}
            ListEmptyComponent={
              <EmptyState 
                title={search ? <>No vendors found for "{search}"</> : <>No vendors registered</>} 
                message={!search ? <>Add your first vendor to manage purchases and accounts.</> : undefined}
                actionLabel={search ? 'Clear Search' : perm.can('vendor:create') ? 'Create Vendor' : undefined}
                onAction={search ? () => setSearch('') : perm.can('vendor:create') ? () => { setSelectedVend(null); setIsEditing(false); setAddVisible(true); } : undefined}
              />
            }
          />
        </View>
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
    </View>
  );
}
