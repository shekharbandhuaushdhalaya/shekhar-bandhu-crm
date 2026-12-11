import type, { Dispatch, SetStateAction } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions, Platform, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, Radius, Typography, LightColors, Shadows, Layout } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../medicalRepStyles';
import { AppModal } from '../../../components/AppModal';
import { WorkspaceTabs, WorkspaceLoading, WorkspaceError, StatusPill, EmptyState, WorkspaceTransition } from '../../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { formatDate, formatMoneyAuto, formatNumber } from '../../../utils/format';
import { api, MedicalRepresentative, MrDailyLog, MrVisit, MrAssignment, Doctor, MrExpense, MrDashboardSummary, Product } from '../../../utils/api';
interface Props {
  activityErrors: Partial<Record<'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>;
  activityLoadingMore: boolean;
  doctorSuggestions: Doctor[];
  handleAddSampleProduct: () => void;
  handleDoctorNameChange: (text: string) => Promise<any>;
  handleLogVisitLocation: () => Promise<any>;
  handleRemoveSampleProduct: (prodId: string) => void;
  handleSaveVisit: () => Promise<any>;
  handleSelectDoctorSuggestion: (doc: Doctor) => void;
  handleUpdateSampleQty: (prodId: string, delta: number) => void;
  loadMoreMrActivity: any;
  loadVisits: any;
  mrSelector: (onSelect: (id: string) => void, selectedId?: string) => React.ReactNode;
  onRefresh: any;
  products: Product[];
  refreshing: boolean;
  sampleProdId: string;
  sampleQty: string;
  selectedMrId: string;
  setSampleProdId: (value: string) => void;
  setSampleQty: (value: string) => void;
  setSelectedMrId: (value: string) => void;
  setShowDoctorSuggestions: (value: boolean) => void;
  setVisitForm: (value: {
    doctorId?: string;
    doctorName: string;
    clinicName: string;
    specialization: string;
    city: string;
    purpose: string;
    orderTaken: boolean;
    orderAmount: number;
    sampleDetails: any[];
    feedback: string;
    notes: string;
    latitude?: number;
    longitude?: number;
  }) => void;
  setVisitModal: (value: boolean) => void;
  showDoctorSuggestions: boolean;
  visitForm: {
    doctorId?: string;
    doctorName: string;
    clinicName: string;
    specialization: string;
    city: string;
    purpose: string;
    orderTaken: boolean;
    orderAmount: number;
    sampleDetails: any[];
    feedback: string;
    notes: string;
    latitude?: number;
    longitude?: number;
  };
  visitModal: boolean;
  visits: MrVisit[];


}

export default function MrVisitsTab({
activityErrors, activityLoadingMore, doctorSuggestions, handleAddSampleProduct, handleDoctorNameChange, handleLogVisitLocation, handleRemoveSampleProduct, handleSaveVisit, handleSelectDoctorSuggestion, handleUpdateSampleQty, loadMoreMrActivity, loadVisits, mrSelector, onRefresh, products, refreshing, sampleProdId, sampleQty, selectedMrId, setSampleProdId, setSampleQty, setSelectedMrId, setShowDoctorSuggestions, setVisitForm, setVisitModal, showDoctorSuggestions, visitForm, visitModal, visits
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
          <View style={{ gap: Spacing.snug }}>
            {activityErrors.visits ? <WorkspaceError message={activityErrors.visits} onRetry={() => loadVisits(selectedMrId)} /> : null}
            {visits.map(v => (
              <View key={v._id} style={styles.visitCard}>
                <View style={styles.visitCardHeader}>
                  <View style={[styles.avatarLarge, { backgroundColor: colors.success + '15', borderColor: colors.success }]}>
                    <Ionicons name="person-outline" size={18} color={colors.success} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>{v.doctorName}</Text>
                    <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>
                      {v.clinicName} {v.specialization ? `(${v.specialization})` : ''} {v.city ? `• ${v.city}` : ''}
                    </Text>
                  </View>

                  <StatusPill  label={<>
                      {v.purpose.toUpperCase()}
                    </>} color={v.purpose === 'promotion' ? colors.primary : colors.warning} />
                </View>

                <View style={styles.visitCardMetaRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                    <Ionicons name="calendar-outline" size={13} color={colors.text.muted} />
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>{formatDate(v.date)}</Text>
                  </View>

                  {v.checkIn?.time ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                      <Ionicons name="time-outline" size={13} color={colors.text.muted} />
                      <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>
                        {formatDate(v.checkIn.time, 'time')}
                      </Text>
                    </View>
                  ) : null}

                  {v.orderTaken ? (
                    <StatusPill tone="success" label={`Order: ₹${formatNumber((v.orderAmount || 0))}`} />
                  ) : (
                    <StatusPill  label={<>No Order Taken</>} textStyle={{ ...Typography.caption, color: colors.text.muted }} />
                  )}
                </View>

                {v.sampleDetails && v.sampleDetails.length > 0 && (
                  <View style={{ marginTop: Spacing.sm, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.sm, borderWidth: 1, borderColor: colors.border }}>
                    <Text style={{ ...Typography.eyebrow, color: colors.primary, marginBottom: Spacing.xs }}>
                      Free samples distributed
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.tight }}>
                      {v.sampleDetails.map((s: any, idx: number) => (
                        <View key={idx} style={{ backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.sm }}>
                          <Text style={{ ...Typography.caption, color: colors.text.primary }}>
                            {s.productId?.name || s.name || 'Sample Product'} × {s.qty || 1}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {v.feedback ? (
                  <View style={styles.feedbackBox}>
                    <Text style={{ ...Typography.caption, color: colors.primary }}>Doctor feedback</Text>
                    <Text style={{ ...Typography.bodySm, color: colors.text.primary, marginTop: Spacing.xxs }}>{v.feedback}</Text>
                  </View>
                ) : null}
              </View>
            ))}

            {visits.length === 0 && !activityErrors.visits && (
              <EmptyState title={<>No Doctor Visits Recorded</>} message={<>No doctor calls or clinic visits logged for this Medical Representative.</>} />
            )}
          </View>
          {activityLoadingMore ? <WorkspaceLoading title="Loading more visits…" /> : null}
        </ScrollView>
      ) : (
        <EmptyState title={<>Select a Medical Representative</>} message={<>Choose an MR from above to view their recorded clinic visits.</>} />
      )}

      {/* Modal: Add Visit */}
      <AppModal
        visible={visitModal}
        onClose={() => setVisitModal(false)}
        title="Record Doctor Visit"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setVisitModal(false) },
          { label: 'Save Visit', variant: 'primary', onPress: handleSaveVisit },
        ]}
      >
        <View style={{ padding: Spacing.lg }}>
          {/* Mandatory GPS Location Capture Section */}
          <View style={{ backgroundColor: (visitForm.latitude && visitForm.longitude) ? colors.success + '10' : colors.primary + '10', padding: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: (visitForm.latitude && visitForm.longitude) ? colors.success + '30' : colors.primary + '30', marginBottom: Spacing.md }}>
            <Text style={{ ...Typography.caption, color: (visitForm.latitude && visitForm.longitude) ? colors.success : colors.primary, marginBottom: Spacing.xs }}>
              CLINIC GPS LOCATION *
            </Text>
            <Text style={{ ...Typography.eyebrow, color: colors.text.secondary, marginBottom: Spacing.snug }}>
              Doctor visit records cannot be saved without logging physical GPS coordinates.
            </Text>

            <TouchableOpacity
              style={{
                height: 40,
                borderRadius: Radius.md,
                backgroundColor: (visitForm.latitude && visitForm.longitude) ? colors.success : colors.primary,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: Spacing.tight
              }}
              onPress={handleLogVisitLocation}
              activeOpacity={0.8}
            >
              <Ionicons
                name={(visitForm.latitude && visitForm.longitude) ? "checkmark-circle" : "location-outline"}
                size={18}
                color={colors.onPrimary}
              />
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.onPrimary }}>
                {(visitForm.latitude && visitForm.longitude)
                  ? `GPS logged: ${visitForm.latitude.toFixed(4)}, ${visitForm.longitude.toFixed(4)}`
                  : 'Log GPS clinic location *'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.formField, { zIndex: 10 }]}>
            <Text style={styles.fieldLabelText}>Doctor Name *</Text>
            <TextInput
              style={styles.fieldInput}
              value={visitForm.doctorName}
              onChangeText={handleDoctorNameChange}
              placeholder="e.g. Dr. A. K. Sharma"
              placeholderTextColor={colors.text.muted}
              onFocus={() => { if (doctorSuggestions.length > 0) setShowDoctorSuggestions(true); }}
            />
            {showDoctorSuggestions && doctorSuggestions.length > 0 && (
              <View style={{
                backgroundColor: colors.bg.card,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: Radius.md,
                marginTop: Spacing.xs,
                maxHeight: 180,
                ...Shadows.card, 
              }}>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {doctorSuggestions.map((doc) => (
                    <TouchableOpacity
                      key={doc._id}
                      style={{
                        paddingHorizontal: Spacing.compact,
                        paddingVertical: Spacing.sm,
                        borderBottomWidth: 1,
                        borderBottomColor: colors.border,
                      }}
                      onPress={() => handleSelectDoctorSuggestion(doc)}
                    >
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{doc.name}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                        {[doc.clinicName, doc.specialization, doc.city].filter(Boolean).join(' • ')}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Clinic / Hospital Name</Text>
            <TextInput style={styles.fieldInput} value={visitForm.clinicName} onChangeText={v => setVisitForm({ ...visitForm, clinicName: v })} placeholder="e.g. City Health Clinic" placeholderTextColor={colors.text.muted} />
          </View>

          <View style={{ flexDirection: 'row', gap: Spacing.snug }}>
            <View style={[styles.formField, { flex: 1 }]}>
              <Text style={styles.fieldLabelText}>Specialization</Text>
              <TextInput style={styles.fieldInput} value={visitForm.specialization} onChangeText={v => setVisitForm({ ...visitForm, specialization: v })} placeholder="e.g. Physician" placeholderTextColor={colors.text.muted} />
            </View>
            <View style={[styles.formField, { flex: 1 }]}>
              <Text style={styles.fieldLabelText}>City</Text>
              <TextInput style={styles.fieldInput} value={visitForm.city} onChangeText={v => setVisitForm({ ...visitForm, city: v })} placeholder="e.g. Varanasi" placeholderTextColor={colors.text.muted} />
            </View>
          </View>

          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Visit Purpose</Text>
            <View style={{ flexDirection: 'row', gap: Spacing.tight, flexWrap: 'wrap' }}>
              {['promotion', 'sampling', 'collection', 'followup', 'meeting'].map(p => (
                <TouchableOpacity key={p} style={[styles.chipPill, visitForm.purpose === p && styles.chipPillActive]} onPress={() => setVisitForm({ ...visitForm, purpose: p })}>
                  <Text style={[styles.chipPillText, visitForm.purpose === p && styles.chipPillTextActive]}>{p.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Free Samples Distribution Dropdown Selector */}
          <View style={[styles.formField, { backgroundColor: colors.bg.secondary, padding: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border }]}>
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, marginBottom: Spacing.sm }}>
              Add free samples (creates sample challan & deducts inventory)
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' }}>
              {Platform.OS === 'web' ? (
                <select
                  style={{ ...Typography.bodySm, flex: 1, minWidth: 180, height: 38, borderRadius: Radius.md, borderColor: colors.border, borderWidth: 1, backgroundColor: colors.bg.card, color: colors.text.primary, paddingLeft: Spacing.snug, outline: 'none' }}
                  value={sampleProdId}
                  onChange={(e) => setSampleProdId(e.target.value)}
                >
                  <option value="">-- Select Sample Product --</option>
                  {products.map(prod => (
                    <option key={prod._id} value={prod._id}>
                      {prod.name} (Stock: {prod.stockLevel || 0})
                    </option>
                  ))}
                </select>
              ) : (
                <View style={{ flex: 1, minWidth: 180 }}>
                  <TextInput
                    style={styles.fieldInput}
                    value={sampleProdId}
                    onChangeText={setSampleProdId}
                    placeholder="Product ID or select..."
                    placeholderTextColor={colors.text.muted}
                  />
                </View>
              )}
              <TextInput
                style={[styles.fieldInput, { width: 75, height: 38, textAlign: 'center' }]}
                value={sampleQty}
                onChangeText={v => setSampleQty(v)}
                keyboardType="numeric"
                placeholder="Qty"
              />
              <WorkspaceButton label="Add Sample" icon="add-circle-outline" onPress={handleAddSampleProduct} />
            </View>

            {visitForm.sampleDetails.length > 0 && (
              <View style={{ gap: Spacing.tight, marginTop: Spacing.compact }}>
                <Text style={{ ...Typography.caption, color: colors.text.muted }}>ADDED SAMPLES LIST:</Text>
                {visitForm.sampleDetails.map((s, idx) => (
                  <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bg.card, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.snug, paddingVertical: Spacing.tight, borderRadius: Radius.sm }}>
                    <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, flex: 1 }}>{s.name}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                      <TouchableOpacity style={{ width: 24, height: 24, borderRadius: Radius.md, backgroundColor: colors.bg.secondary, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }} onPress={() => handleUpdateSampleQty(s.productId, -1)}>
                        <Ionicons name="remove" size={14} color={colors.text.primary} />
                      </TouchableOpacity>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary, minWidth: 20, textAlign: 'center' }}>{s.qty}</Text>
                      <TouchableOpacity
                        style={{ width: 24, height: 24, borderRadius: Radius.md, backgroundColor: colors.bg.secondary, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}
                        onPress={() => handleUpdateSampleQty(s.productId, 1)}
                        accessibilityRole="button"
                        accessibilityLabel={`Increase sample quantity for ${s.name}`}
                        accessibilityHint="Adds one sample unit"
                      >
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>+</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleRemoveSampleProduct(s.productId)} style={{ marginLeft: Spacing.tight }}>
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={[styles.formField, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bg.secondary, padding: Spacing.snug, borderRadius: Radius.md }]}>
            <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Was an order booked during this call?</Text>
            <TouchableOpacity style={[styles.chipPill, visitForm.orderTaken && { backgroundColor: colors.success }]} onPress={() => setVisitForm({ ...visitForm, orderTaken: !visitForm.orderTaken })}>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: visitForm.orderTaken ? colors.onPrimary : colors.text.primary }}>
                {visitForm.orderTaken ? ' YES, ORDER BOOKED' : 'NO ORDER'}
              </Text>
            </TouchableOpacity>
          </View>

          {visitForm.orderTaken && (
            <View style={styles.formField}>
              <Text style={styles.fieldLabelText}>Booked Order Amount (₹)</Text>
              <TextInput style={styles.fieldInput} value={visitForm.orderAmount.toString()} onChangeText={v => setVisitForm({ ...visitForm, orderAmount: Number(v) || 0 })} keyboardType="numeric" placeholder="0" placeholderTextColor={colors.text.muted} />
            </View>
          )}

          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Doctor Feedback</Text>
            <TextInput style={[styles.fieldInput, { height: 60, textAlignVertical: 'top', paddingTop: Spacing.sm }]} value={visitForm.feedback} onChangeText={v => setVisitForm({ ...visitForm, feedback: v })} placeholder="Doctor response / product feedback..." placeholderTextColor={colors.text.muted} multiline />
          </View>
        </View>
      </AppModal>
    </View>
  
  );
}
