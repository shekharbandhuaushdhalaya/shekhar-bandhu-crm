import React from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions, Platform, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import type { MedicalRepresentative, MrExpense } from '../../../utils/api';
import { createStyles } from '../medicalRepStyles';
import { AppModal } from '../../../components/AppModal';
import { WorkspaceTabs, WorkspaceLoading, WorkspaceError, StatusPill, EmptyState, WorkspaceTransition } from '../../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { formatDate, formatMoneyAuto, formatNumber } from '../../../utils/format';

interface Props {
  activityErrors: Partial<Record<'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>;
  activityLoadingMore: boolean;
  categoryIcons: any;
  expenseFilter: string;
  expenseForm: any;
  expenseModal: boolean;
  expenseRejectionId: string | null;
  expenseRejectionReason: string;
  expenseReversalId: string | null;
  expenseReversalReason: string;
  expenseReversalReference: string;
  expenses: MrExpense[];
  handleApproveExpense: (id: string, status: 'approved' | 'rejected') => Promise<any>;
  handleConfirmExpenseRejection: () => Promise<any>;
  handleConfirmExpenseReversal: () => Promise<any>;
  handleSaveExpense: () => Promise<any>;
  loadExpenses: any;
  loadMoreMrActivity: any;
  mrSelector: any;
  mrs: MedicalRepresentative[];
  onRefresh: any;
  perm: any;
  refreshing: boolean;
  selectedMrId: string;
  setExpenseFilter: (value: string) => void;
  setExpenseForm: (value: any) => void;
  setExpenseModal: (value: boolean) => void;
  setExpenseRejectionId: (value: string | null) => void;
  setExpenseRejectionReason: (value: string) => void;
  setExpenseReversalId: (value: string | null) => void;
  setExpenseReversalReason: (value: string) => void;
  setExpenseReversalReference: (value: string) => void;
  setSelectedMrId: (value: string) => void;}

export default function MrExpensesTab({
activityErrors, activityLoadingMore, categoryIcons, expenseFilter, expenseForm, expenseModal, expenseRejectionId, expenseRejectionReason, expenseReversalId, expenseReversalReason, expenseReversalReference, expenses, handleApproveExpense, handleConfirmExpenseRejection, handleConfirmExpenseReversal, handleSaveExpense, loadExpenses, loadMoreMrActivity, mrSelector, mrs, onRefresh, perm, refreshing, selectedMrId, setExpenseFilter, setExpenseForm, setExpenseModal, setExpenseRejectionId, setExpenseRejectionReason, setExpenseReversalId, setExpenseReversalReason, setExpenseReversalReference, setSelectedMrId
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (

    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.tight }}>
        <View style={{ flex: 1 }}>
          {mrSelector(setSelectedMrId, selectedMrId)}
        </View>
      </View>

      {selectedMrId ? (
        <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          onScroll={(event: any) => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 280) loadMoreMrActivity();
          }}
          scrollEventThrottle={300}>
          {activityErrors.expenses ? <WorkspaceError message={activityErrors.expenses} onRetry={() => loadExpenses(selectedMrId)} /> : null}
          {/* Expense Summary Metric Cards */}
          {(() => {
            const total = expenses.reduce((a, b) => a + (b.amount || 0), 0);
            const approved = expenses.filter(e => e.status === 'approved').reduce((a, b) => a + (b.amount || 0), 0);
            const pending = expenses.filter(e => e.status === 'pending').reduce((a, b) => a + (b.amount || 0), 0);
            return (
              <View style={{ flexDirection: 'row', gap: Spacing.snug, marginBottom: Spacing.compact }}>
                <View style={[styles.kpiCard, { flex: 1, padding: Spacing.compact, backgroundColor: colors.bg.card }]}>
                  <Text style={styles.kpiLabel}>Total claimed</Text>
                  <Text style={[styles.kpiValue, { ...Typography.h3, color: colors.primary }]}>₹{formatNumber(total)}</Text>
                </View>
                <View style={[styles.kpiCard, { flex: 1, padding: Spacing.compact, backgroundColor: colors.bg.card }]}>
                  <Text style={styles.kpiLabel}>Approved</Text>
                  <Text style={[styles.kpiValue, { ...Typography.h3, color: colors.success }]}>₹{formatNumber(approved)}</Text>
                </View>
                <View style={[styles.kpiCard, { flex: 1, padding: Spacing.compact, backgroundColor: colors.bg.card }]}>
                  <Text style={styles.kpiLabel}>Pending approval</Text>
                  <Text style={[styles.kpiValue, { ...Typography.h3, color: colors.warning }]}>₹{formatNumber(pending)}</Text>
                </View>
              </View>
            );
          })()}

          {/* Status Filters */}
          <View style={styles.filterChipRow}>
            {['all', 'pending', 'approved', 'rejected', 'cancelled', 'reversed'].map(s => {
              const isActive = expenseFilter === s;
              const count = expenses.filter(e => s === 'all' || e.status === s).length;
              return (
                <TouchableOpacity key={s} style={[styles.filterChipItem, isActive && styles.filterChipItemActive]} onPress={() => setExpenseFilter(s)}>
                  <Text style={[styles.filterChipItemText, isActive && styles.filterChipItemTextActive]}>
                    {s.toUpperCase()} ({count})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={{ gap: Spacing.snug }}>
            {expenses.filter(e => expenseFilter === 'all' || e.status === expenseFilter).map(e => {
              const iconName = categoryIcons[e.category] || 'cash-outline';
              const statusFg = e.status === 'approved' ? colors.success : e.status === 'rejected' ? colors.danger : (e.status === 'cancelled' || e.status === 'reversed') ? colors.text.muted : colors.warning;

              // Resolve MR name for display
              const mrName = typeof e.mrId === 'object' && e.mrId?.name
                ? e.mrId.name
                : mrs.find(m => m._id === (typeof e.mrId === 'string' ? e.mrId : e.mrId?._id))?.name || '';

              return (
                <View key={e._id} style={styles.expenseCard}>
                  <View style={styles.expenseCardHeader}>
                    <View style={[styles.avatarLarge, { backgroundColor: colors.primary + '15', borderColor: colors.primary }]}>
                      <Ionicons name={iconName} size={18} color={colors.primary} />
                    </View>

                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary, textTransform: 'capitalize' }}>{e.category} Claim</Text>
                        <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.primary }}>₹{formatNumber(e.amount)}</Text>
                      </View>
                      {mrName ? (
                        <Text style={{ ...Typography.caption, color: colors.primary, marginTop: Spacing.xxs }}>
                          {mrName}
                        </Text>
                      ) : null}
                      <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginTop: Spacing.xxs }}>
                        Submitted on {formatDate(e.date)} {e.description ? `• ${e.description}` : ''}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.expenseCardFooter}>
                    <StatusPill label={e.status.toUpperCase()} color={statusFg} />

                    {e.status === 'approved' && perm.can('mr:approveExpenses') && (
                      <TouchableOpacity
                        style={[styles.miniApproveBtn, { backgroundColor: colors.text.muted }]}
                        onPress={() => {
                          setExpenseReversalId(e._id);
                          setExpenseReversalReason('');
                          setExpenseReversalReference('');
                        }}
                      >
                        <Ionicons name="repeat" size={14} color={colors.onPrimary} />
                        <Text style={{ ...Typography.caption, color: colors.onPrimary, fontWeight: '600' }}>Reverse</Text>
                      </TouchableOpacity>
                    )}
                    {e.status === 'pending' && perm.can('mr:approveExpenses') && (
                      <View style={{ flexDirection: 'row', gap: Spacing.tight }}>
                        <TouchableOpacity style={[styles.miniApproveBtn, { backgroundColor: colors.success }]} onPress={() => handleApproveExpense(e._id, 'approved')}>
                          <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
                          <Text style={{ ...Typography.caption, color: colors.onPrimary, fontWeight: '600' }}>Approve</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.miniApproveBtn, { backgroundColor: colors.danger }]} onPress={() => handleApproveExpense(e._id, 'rejected')}>
                          <Ionicons name="close" size={14} color={colors.onPrimary} />
                          <Text style={{ ...Typography.caption, color: colors.onPrimary, fontWeight: '600' }}>Reject</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}

            {expenses.length === 0 && (
              <EmptyState title={<>No Expense Claims</>} message={<>No travel or field expenses logged for this Medical Representative.</>} />
            )}
          </View>
          {activityLoadingMore ? <WorkspaceLoading title="Loading more expenses…" /> : null}
        </ScrollView>
      ) : (
        <EmptyState title={<>Select a Medical Representative</>} message={<>Choose an MR from above to inspect their submitted expense claims.</>} />
      )}

      {/* Modal: Add Expense */}
      <AppModal
        visible={expenseModal}
        onClose={() => setExpenseModal(false)}
        title="Submit Expense Claim"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setExpenseModal(false) },
          { label: 'Submit Claim', variant: 'primary', onPress: handleSaveExpense },
        ]}
      >
        <View style={{ padding: Spacing.lg }}>
          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Expense Category *</Text>
            <View style={{ flexDirection: 'row', gap: Spacing.tight, flexWrap: 'wrap' }}>
              {['travel', 'food', 'stay', 'conveyance', 'stationery', 'mobile', 'misc'].map(c => (
                <TouchableOpacity key={c} style={[styles.chipPill, expenseForm.category === c && styles.chipPillActive]} onPress={() => setExpenseForm({ ...expenseForm, category: c })}>
                  <Text style={[styles.chipPillText, expenseForm.category === c && styles.chipPillTextActive]}>{c.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Amount (₹) *</Text>
            <TextInput style={styles.fieldInput} value={expenseForm.amount > 0 ? expenseForm.amount.toString() : ''} onChangeText={v => setExpenseForm({ ...expenseForm, amount: Number(v) || 0 })} keyboardType="numeric" placeholder="0" placeholderTextColor={colors.text.muted} />
          </View>

          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Description / Purpose</Text>
            <TextInput style={[styles.fieldInput, { height: 60, textAlignVertical: 'top', paddingTop: Spacing.sm }]} value={expenseForm.description} onChangeText={v => setExpenseForm({ ...expenseForm, description: v })} placeholder="Details of expense..." placeholderTextColor={colors.text.muted} multiline />
          </View>
        </View>
      </AppModal>

      <AppModal
        visible={!!expenseRejectionId}
        onClose={() => { setExpenseRejectionId(null); setExpenseRejectionReason(''); }}
        title="Reject Expense Claim"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => { setExpenseRejectionId(null); setExpenseRejectionReason(''); } },
          { label: 'Reject Claim', variant: 'danger', onPress: handleConfirmExpenseRejection },
        ]}
      >
        <View style={{ padding: Spacing.lg }}>
          <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginBottom: Spacing.sm }}>
            Record a clear reason. The claim and its review history will be retained.
          </Text>
          <TextInput
            style={[styles.fieldInput, { minHeight: 96, textAlignVertical: 'top', paddingTop: Spacing.sm }]}
            value={expenseRejectionReason}
            onChangeText={setExpenseRejectionReason}
            placeholder="Explain why this claim is rejected (at least 10 characters)…"
            placeholderTextColor={colors.text.muted}
            multiline
            accessibilityLabel="Expense rejection reason"
          />
        </View>
      </AppModal>

      <AppModal
        visible={!!expenseReversalId}
        onClose={() => {
          setExpenseReversalId(null);
          setExpenseReversalReason('');
          setExpenseReversalReference('');
        }}
        title="Reverse Approved Expense Claim"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => {
            setExpenseReversalId(null);
            setExpenseReversalReason('');
            setExpenseReversalReference('');
          } },
          { label: 'Record Reversal', variant: 'danger', onPress: handleConfirmExpenseReversal },
        ]}
      >
        <View style={{ padding: Spacing.lg }}>
          <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginBottom: Spacing.sm }}>
            Use this only after the matching finance journal or settlement adjustment has been posted. This records the claim reversal and audit reference; it does not move money automatically.
          </Text>
          <Text style={styles.fieldLabelText}>Finance journal / settlement reference *</Text>
          <TextInput
            style={styles.fieldInput}
            value={expenseReversalReference}
            onChangeText={setExpenseReversalReference}
            placeholder="e.g. JOURNAL-ADJ-2026-0194"
            placeholderTextColor={colors.text.muted}
            accessibilityLabel="Finance reversal reference"
          />
          <Text style={[styles.fieldLabelText, { marginTop: Spacing.md }]}>Reversal reason *</Text>
          <TextInput
            style={[styles.fieldInput, { minHeight: 96, textAlignVertical: 'top', paddingTop: Spacing.sm }]}
            value={expenseReversalReason}
            onChangeText={setExpenseReversalReason}
            placeholder="Explain why the approved claim is being reversed (at least 10 characters)…"
            placeholderTextColor={colors.text.muted}
            multiline
            accessibilityLabel="Expense reversal reason"
          />
        </View>
      </AppModal>
    </View>
  
  );
}
