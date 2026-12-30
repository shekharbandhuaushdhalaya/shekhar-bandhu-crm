import { View, ScrollView, RefreshControl } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../medicalRepStyles';
const VISIT_PURPOSES = ['promotion', 'sampling', 'collection', 'followup', 'meeting']
  .map(id => ({ id, label: id.toUpperCase() }));
const VISIT_SCOPES = [
  { id: 'mr', label: 'This representative' },
  { id: 'all', label: 'Whole field team' },
];
import { AppModal } from '../../../components/AppModal';
import { FilterChipGroup } from '../../../components/FilterChip';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from '../../../components/WorkspacePrimitives';
import { ListRow } from '../../../components/ListRow';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { ResponsiveSelect } from '../../../components/ResponsiveSelect';
import { formatCoordinate, formatDate, formatMoneyAuto } from '../../../utils/format';
import { rowKey } from '../../../utils/listKey';
import type { useMrWorkspace } from '../useMrWorkspace';
type Workspace = ReturnType<typeof useMrWorkspace>;

/** Everything but the selector comes from the workspace; the selector is built by MrTabViews. */
interface Props extends Pick<Workspace,
  | 'activityErrors' | 'activityLoadingMore' | 'doctorSuggestions'
  | 'handleAddSampleProduct' | 'handleDoctorNameChange' | 'handleLogVisitLocation'
  | 'handleRemoveSampleProduct' | 'handleSaveVisit' | 'handleSelectDoctorSuggestion'
  | 'handleUpdateSampleQty' | 'loadMoreMrActivity' | 'loadVisits' | 'onRefresh'
  | 'products' | 'refreshing' | 'sampleProdId' | 'sampleQty' | 'selectedMrId'
  | 'setSampleProdId' | 'setSampleQty' | 'setSelectedMrId' | 'setShowDoctorSuggestions'
  | 'setVisitForm' | 'setVisitModal' | 'showDoctorSuggestions' | 'visitForm'
  | 'visitModal' | 'visits'
  | 'visitsScope' | 'setVisitsScope' | 'openVisitCancellation' | 'closeVisitCancellation'
  | 'confirmVisitCancellation' | 'visitCancellationId' | 'visitCancellationReason'
  | 'setVisitCancellationReason' | 'cancellingVisit' | 'perm'> {
  mrSelector: (onSelect: (id: string) => void, selectedId?: string) => React.ReactNode;
}

export default function MrVisitsTab({
activityErrors, activityLoadingMore, doctorSuggestions, handleAddSampleProduct, handleDoctorNameChange, handleLogVisitLocation, handleRemoveSampleProduct, handleSaveVisit, handleSelectDoctorSuggestion, handleUpdateSampleQty, loadMoreMrActivity, loadVisits, mrSelector, onRefresh, products, refreshing, sampleProdId, sampleQty, selectedMrId, setSampleProdId, setSampleQty, setSelectedMrId, setShowDoctorSuggestions, setVisitForm, setVisitModal, showDoctorSuggestions, visitForm, visitModal, visits,
visitsScope, setVisitsScope, openVisitCancellation, closeVisitCancellation, confirmVisitCancellation, visitCancellationId, visitCancellationReason, setVisitCancellationReason, cancellingVisit, perm
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (

    <View style={styles.fill}>
      <View style={styles.headerRow}>
        <View style={styles.fill}>
          {visitsScope === 'mr' ? mrSelector(setSelectedMrId, selectedMrId) : null}
        </View>
      </View>

      <View style={styles.heroFilterBar}>
        <Text style={styles.bodyStrong}>Visit log</Text>
        <FilterChipGroup
          options={VISIT_SCOPES}
          selectedIds={[visitsScope]}
          onSelect={id => setVisitsScope(id as 'mr' | 'all')}
          tone="solid"
          size="sm"
          accessibilityLabel="Visit log scope"
        />
      </View>

      {(visitsScope === 'all' || selectedMrId) ? (
        <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 280) loadMoreMrActivity();
          }}
          scrollEventThrottle={300}>
          <View style={styles.visitList}>
            {activityErrors.visits ? <WorkspaceError message={activityErrors.visits} onRetry={() => loadVisits(selectedMrId)} /> : null}
            {visits.map(v => (
              <View key={v._id} style={styles.visitCard}>
                <View style={styles.visitCardHeader}>
                  <View style={[styles.avatarLarge, { backgroundColor: colors.bg.secondary, borderColor: colors.success }]}>
                    <Ionicons name="person-outline" size={18} color={colors.success} />
                  </View>
                  <View style={styles.fill}>
                    <Text style={styles.bodyStrong}>{v.doctorName}</Text>
                    <Text style={styles.doctorMeta}>
                      {v.clinicName} {v.specialization ? `(${v.specialization})` : ''} {v.city ? `• ${v.city}` : ''}
                    </Text>
                  </View>

                  <StatusPill  label={<>
                      {v.purpose.toUpperCase()}
                    </>} color={v.purpose === 'promotion' ? colors.primary : colors.warning} />
                </View>

                <View style={styles.visitCardMetaRow}>
                  <View style={styles.metaRow}>
                    <Ionicons name="calendar-outline" size={13} color={colors.text.muted} />
                    <Text style={styles.metaText}>{formatDate(v.date)}</Text>
                  </View>

                  {v.checkIn?.time ? (
                    <View style={styles.metaRow}>
                      <Ionicons name="time-outline" size={13} color={colors.text.muted} />
                      <Text style={styles.metaText}>
                        {formatDate(v.checkIn.time, 'time')}
                      </Text>
                    </View>
                  ) : null}

                  {v.orderTaken ? (
                    <StatusPill tone="success" label={`Order: ${formatMoneyAuto((v.orderAmount || 0))}`} />
                  ) : (
                    <StatusPill  label={<>No order taken</>} textStyle={{ ...Typography.caption, color: colors.text.muted }} />
                  )}
                </View>

                {v.sampleDetails && v.sampleDetails.length > 0 && (
                  <View style={styles.samplePanel}>
                    <Text style={styles.samplePanelTitle}>
                      Free samples distributed
                    </Text>
                    <View style={styles.sampleChips}>
                      {v.sampleDetails.map((s, idx) => (
                        <View key={rowKey(s, idx)} style={styles.sampleChip}>
                          <Text style={styles.chipText}>
                            {(typeof s.productId === 'object' ? s.productId?.name : undefined) || s.name || 'Sample Product'} × {s.qty || 1}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {v.feedback ? (
                  <View style={styles.feedbackBox}>
                    <Text style={styles.feedbackLabel}>Doctor feedback</Text>
                    <Text style={styles.feedbackBody}>{v.feedback}</Text>
                  </View>
                ) : null}

                {v.status === 'cancelled' ? (
                  <StatusPill label="Cancelled" textStyle={{ ...Typography.caption, color: colors.text.muted }} />
                ) : perm.can('mr:delete') ? (
                  <WorkspaceButton label="Cancel visit" icon="close-circle-outline" variant="secondary" onPress={() => openVisitCancellation(v._id)} />
                ) : null}
              </View>
            ))}

            {visits.length === 0 && !activityErrors.visits && (
              <EmptyState
                title={<>No doctor visits recorded</>}
                message={<>{visitsScope === 'all'
                  ? 'No doctor calls or clinic visits logged by the field team in this window.'
                  : 'No doctor calls or clinic visits logged for this Medical representative.'}</>}
              />
            )}
          </View>
          {activityLoadingMore ? <WorkspaceLoading title="Loading more visits…" /> : null}
        </ScrollView>
      ) : (
        <EmptyState title={<>Select a Medical representative</>} message={<>Choose an MR from above to view their recorded clinic visits.</>} />
      )}

      {/* Modal: Add Visit */}
      <AppModal
        visible={visitModal}
        onClose={() => setVisitModal(false)}
        title="Record doctor visit"
        size="md"
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setVisitModal(false) },
          { label: 'Save visit', variant: 'primary', onPress: handleSaveVisit },
        ]}
      >
        <View style={styles.formBody}>
          {/* Mandatory GPS Location Capture Section */}
          <View style={[styles.gpsNotice, (visitForm.latitude && visitForm.longitude) ? styles.gpsNoticeReady : styles.gpsNoticePending]}>
            <Text style={[styles.gpsNoticeTitle, (visitForm.latitude && visitForm.longitude) ? styles.gpsNoticeTitleReady : styles.gpsNoticeTitlePending]}>
              CLINIC GPS LOCATION *
            </Text>
            <Text style={styles.gpsHint}>
              Doctor visit records cannot be saved without logging physical GPS coordinates.
            </Text>

            <TouchableOpacity
              style={[styles.gpsButton, (visitForm.latitude && visitForm.longitude) ? styles.gpsButtonReady : null]}
              onPress={handleLogVisitLocation}
              activeOpacity={0.8}
            >
              <Ionicons
                name={(visitForm.latitude && visitForm.longitude) ? "checkmark-circle" : "location-outline"}
                size={18}
                color={colors.onPrimary}
              />
              <Text style={styles.onPrimaryStrong}>
                {(visitForm.latitude && visitForm.longitude)
                  ? `GPS logged: ${formatCoordinate(visitForm.latitude)}, ${formatCoordinate(visitForm.longitude)}`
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
              <View style={styles.doctorSuggestions}>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {doctorSuggestions.map((doc, optionIndex) => (
                    <ListRow
                      key={doc._id}
                      last={optionIndex === doctorSuggestions.length - 1}
                      title={doc.name}
                      meta={[doc.clinicName, doc.specialization, doc.city].filter(Boolean).join(' • ')}
                      onPress={() => handleSelectDoctorSuggestion(doc)}
                      accessibilityLabel={`Select ${doc.name}`}
                    />
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Clinic / Hospital Name</Text>
            <TextInput style={styles.fieldInput} value={visitForm.clinicName} onChangeText={v => setVisitForm({ ...visitForm, clinicName: v })} placeholder="e.g. City Health Clinic" placeholderTextColor={colors.text.muted} />
          </View>

          <View style={styles.formRow}>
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
            <Text style={styles.fieldLabelText}>Visit purpose</Text>
            <FilterChipGroup
              options={VISIT_PURPOSES}
              selectedIds={[visitForm.purpose]}
              onSelect={purpose => setVisitForm({ ...visitForm, purpose })}
              tone="solid"
              accessibilityLabel="Visit purpose"
            />
          </View>

          {/* Free Samples Distribution Dropdown Selector */}
          <View style={[styles.formField, { backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border }]}>
            <Text style={styles.samplesLabel}>
              Add free samples (creates sample challan & deducts inventory)
            </Text>
            <View style={styles.samplePickerRow}>
              <View style={styles.notesColumn}>
                <ResponsiveSelect
                  value={sampleProdId}
                  onChange={setSampleProdId}
                  options={products.map(prod => ({ value: prod._id, label: `${prod.name} (Stock: ${prod.stockLevel || 0})` }))}
                  placeholder="Select sample product"
                  searchable
                />
              </View>
              <TextInput
                style={[styles.fieldInput, { width: 75, height: 38, textAlign: 'center' }]}
                value={sampleQty}
                onChangeText={v => setSampleQty(v)}
                keyboardType="numeric"
                placeholder="Qty"
              />
              <WorkspaceButton label="Add sample" icon="add-circle-outline" onPress={handleAddSampleProduct} />
            </View>

            {visitForm.sampleDetails.length > 0 && (
              <View style={styles.addedSamples}>
                <Text style={styles.mutedCaptionSm}>ADDED SAMPLES LIST:</Text>
                {visitForm.sampleDetails.map((s, idx) => (
                  <View key={rowKey(s, idx)} style={styles.addedSampleRow}>
                    <Text style={styles.addedSampleName}>{s.name}</Text>
                    <View style={styles.qtyControls}>
                      <TouchableOpacity style={styles.qtyButton} hitSlop={10} onPress={() => handleUpdateSampleQty(s.productId, -1)} accessibilityRole="button" accessibilityLabel={`Reduce sample quantity for ${s.name}`}>
                        <Ionicons name="remove" size={14} color={colors.text.primary} />
                      </TouchableOpacity>
                      <Text style={styles.qtyValue}>{s.qty}</Text>
                      <TouchableOpacity
                        style={styles.qtyButton}
                        hitSlop={10}
                        onPress={() => handleUpdateSampleQty(s.productId, 1)}
                        accessibilityRole="button"
                        accessibilityLabel={`Increase sample quantity for ${s.name}`}
                        accessibilityHint="Adds one sample unit"
                      >
                        <Text style={styles.bodyStrong}>+</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleRemoveSampleProduct(s.productId)} style={styles.removeButton} accessibilityRole="button" accessibilityLabel={`Remove ${s.name} from samples`}>
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={[styles.formField, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bg.secondary, padding: Spacing.md, borderRadius: Radius.md }]}>
            <Text style={styles.bodyStrong}>Was an order booked during this call?</Text>
            <TouchableOpacity style={[styles.chipPill, visitForm.orderTaken && { backgroundColor: colors.success }]} onPress={() => setVisitForm({ ...visitForm, orderTaken: !visitForm.orderTaken })}>
              <Text style={[styles.orderTakenLabel, visitForm.orderTaken && styles.orderTakenLabelOn]}>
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
            <Text style={styles.fieldLabelText}>Doctor feedback</Text>
            <TextInput style={[styles.fieldInput, { height: 60, textAlignVertical: 'top', paddingTop: Spacing.sm }]} value={visitForm.feedback} onChangeText={v => setVisitForm({ ...visitForm, feedback: v })} placeholder="Doctor response / product feedback..." placeholderTextColor={colors.text.muted} multiline />
          </View>
        </View>
      </AppModal>

      <AppModal
        visible={Boolean(visitCancellationId)}
        onClose={closeVisitCancellation}
        title="Cancel doctor visit"
        size="sm"
        footer={[
          { label: 'Keep visit', variant: 'secondary', onPress: closeVisitCancellation },
          { label: 'Cancel visit', variant: 'danger', onPress: confirmVisitCancellation, loading: cancellingVisit },
        ]}
      >
        <View style={styles.formBody}>
          <Text style={styles.body}>
            The visit stays on record as cancelled and its journey-plan check-off is released.
            A reason of at least ten characters is required.
          </Text>
          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Reason *</Text>
            <TextInput
              style={[styles.fieldInput, { height: 60, textAlignVertical: 'top', paddingTop: Spacing.sm }]}
              value={visitCancellationReason}
              onChangeText={setVisitCancellationReason}
              placeholder="e.g. Recorded against the wrong doctor"
              placeholderTextColor={colors.text.muted}
              multiline
            />
          </View>
        </View>
      </AppModal>
    </View>
  
  );
}
