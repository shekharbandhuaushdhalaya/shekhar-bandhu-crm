import type, { Dispatch, SetStateAction } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, useWindowDimensions, Platform, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../medicalRepStyles';
import { AppModal } from '../../../components/AppModal';
import { WorkspaceTabs, WorkspaceLoading, WorkspaceError, StatusPill, EmptyState, WorkspaceTransition } from '../../../components/WorkspacePrimitives';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { formatDate, formatMoneyAuto, formatNumber } from '../../../utils/format';
import { api, MedicalRepresentative, MrDailyLog, MrVisit, MrAssignment, Doctor, MrExpense, MrDashboardSummary, Product } from '../../../utils/api';
interface Props {
activityErrors: Partial<Record<'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>;
  activityLoadingMore: boolean;
  attendanceLogs: MrDailyLog[];
  checkInForm: {
    location: string;
    startKmReading: number;
    latitude?: number;
    longitude?: number;
  };
  checkInModal: boolean;
  checkOutForm: {
    location: string;
    endKmReading: number;
    latitude?: number;
    longitude?: number;
  };
  checkOutModal: boolean;
  fetchGpsLocation: () => Promise<{ latitude?: number; longitude?: number }>;
  handleCheckInSubmit: () => Promise<any>;
  handleCheckOutSubmit: () => Promise<any>;
  handleLoadMoreMrActivity: any;
  handleOpenCheckInModal: () => Promise<any>;
  handleOpenCheckOutModal: () => Promise<any>;
  loadAttendance: any;
  mrSelector: (onSelect: (id: string) => void, selectedId?: string) => React.ReactNode;
  onRefresh: any;
  perm: any;
  refreshing: boolean;
  selectedMrId: string;
  setCheckInForm: Dispatch<SetStateAction<{ location: string; startKmReading: number; latitude?: number; longitude?: number }>>;
  setCheckInModal: (value: boolean) => void;
  setCheckOutForm: Dispatch<SetStateAction<{ location: string; endKmReading: number; latitude?: number; longitude?: number }>>;
  setCheckOutModal: (value: boolean) => void;
  setSelectedMrId: (value: string) => void;
  showToast: any;
}

export default function MrAttendanceTab({
activityErrors, activityLoadingMore, attendanceLogs, checkInForm, checkInModal, checkOutForm, checkOutModal, fetchGpsLocation, handleCheckInSubmit, handleCheckOutSubmit, handleLoadMoreMrActivity, handleOpenCheckInModal, handleOpenCheckOutModal, loadAttendance, mrSelector, onRefresh, perm, refreshing, selectedMrId, setCheckInForm, setCheckInModal, setCheckOutForm, setCheckOutModal, setSelectedMrId, showToast
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  return (

    <View style={{ flex: 1 }}>
      {mrSelector(setSelectedMrId, selectedMrId)}
      {selectedMrId ? (
        <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          onScroll={(event: any) => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 280) handleLoadMoreMrActivity();
          }}
          scrollEventThrottle={300}>
          {/* Action Header for Field Attendance */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.compact, backgroundColor: colors.bg.card, padding: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border }}>
            <View>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Field attendance & odometer</Text>
              <Text style={{ ...Typography.caption, color: colors.text.secondary }}>Track daily check-in, check-out times & travel KM</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              {perm.can('mr:attendance') && (
                <>
                  <TouchableOpacity
                    style={[styles.primaryCtaBtn, { height: 32, paddingHorizontal: Spacing.snug, backgroundColor: colors.success }]}
                    onPress={handleOpenCheckInModal}
                  >
                    <Ionicons name="enter-outline" size={15} color={colors.onPrimary} />
                    <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' }}>Check-In</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryCtaBtn, { height: 32, paddingHorizontal: Spacing.snug, backgroundColor: colors.warning }]}
                    onPress={handleOpenCheckOutModal}
                  >
                    <Ionicons name="exit-outline" size={15} color={colors.onPrimary} />
                    <Text style={{ ...Typography.bodySm, color: colors.onPrimary, fontWeight: '600' }}>Check-Out</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          <View style={{ gap: Spacing.snug }}>
            {activityErrors.attendance ? <WorkspaceError message={activityErrors.attendance} onRetry={() => loadAttendance(selectedMrId)} /> : null}
            {attendanceLogs.map(log => {
              const isCheckedIn = log.status === 'checked_in';
              return (
                <View key={log._id} style={styles.attendanceCard}>
                  <View style={styles.attendanceCardHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                      <Ionicons name="calendar-outline" size={16} color={colors.primary} />
                      <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>
                        {formatDate(log.date, 'weekday')}
                      </Text>
                    </View>
                    <StatusPill tone={isCheckedIn ? 'success' : 'primary'} label={isCheckedIn ? 'ON FIELD (CHECKED IN)' : 'CHECKED OUT'} />
                  </View>

                  <View style={styles.timeTimelineGrid}>
                    <View style={styles.timeTimelineBox}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                        <Ionicons name="enter-outline" size={14} color={colors.success} />
                        <Text style={styles.timeBoxLabel}>Check-in time</Text>
                      </View>
                      <Text style={styles.timeBoxValue}>
                        {log.checkIn?.time ? formatDate(log.checkIn.time, 'time') : '—'}
                      </Text>
                      {log.checkIn?.location ? <Text style={styles.timeBoxSub}>{log.checkIn.location}</Text> : null}
                      {log.checkIn?.latitude && log.checkIn?.longitude ? (
                        <TouchableOpacity
                          style={{ marginTop: Spacing.xs, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}
                          onPress={() => Platform.OS === 'web' && window.open(`https://www.google.com/maps?q=${log.checkIn?.latitude},${log.checkIn?.longitude}`, '_blank')}
                        >
                          <Ionicons name="location" size={12} color={colors.primary} />
                          <Text style={{ ...Typography.eyebrow, color: colors.primary }}>
                            GPS: {log.checkIn.latitude.toFixed(4)}, {log.checkIn.longitude.toFixed(4)} (Open Map)
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <View style={styles.timeTimelineBox}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
                        <Ionicons name="exit-outline" size={14} color={colors.warning} />
                        <Text style={styles.timeBoxLabel}>Check-out time</Text>
                      </View>
                      <Text style={styles.timeBoxValue}>
                        {log.checkOut?.time ? formatDate(log.checkOut.time, 'time') : '—'}
                      </Text>
                      {log.checkOut?.location ? <Text style={styles.timeBoxSub}>{log.checkOut.location}</Text> : null}
                      {log.checkOut?.latitude && log.checkOut?.longitude ? (
                        <TouchableOpacity
                          style={{ marginTop: Spacing.xs, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}
                          onPress={() => Platform.OS === 'web' && window.open(`https://www.google.com/maps?q=${log.checkOut?.latitude},${log.checkOut?.longitude}`, '_blank')}
                        >
                          <Ionicons name="location" size={12} color={colors.warning} />
                          <Text style={{ ...Typography.eyebrow, color: colors.warning }}>
                            GPS: {log.checkOut.latitude.toFixed(4)}, {log.checkOut.longitude.toFixed(4)} (Open Map)
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>

                  {/* Odometer & GPS Distance Panel */}
                  {(log.startKmReading || log.endKmReading || log.totalDistance || log.gpsDistance) ? (
                    <View style={{ marginTop: Spacing.snug, paddingTop: Spacing.snug, borderTopWidth: 1, borderTopColor: colors.border }}>
                      {/* Odometer Row */}
                      {(log.startKmReading || log.endKmReading) ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.tight }}>
                          <Ionicons name="speedometer-outline" size={14} color={colors.text.primary} />
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                            Odometer: <Text style={{ color: colors.text.muted }}>{log.startKmReading || 0} km</Text>
                            <Text style={{ color: colors.text.muted }}> → </Text>
                            <Text style={{ color: colors.text.muted }}>{log.endKmReading || '—'} km</Text>
                            {log.totalDistance ? (
                              <Text style={{ color: colors.info, fontWeight: '600' }}> = {log.totalDistance} km</Text>
                            ) : null}
                          </Text>
                        </View>
                      ) : null}
                      {/* GPS Distance Row */}
                      {log.gpsDistance ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.tight }}>
                          <Ionicons name="navigate-outline" size={14} color={colors.success} />
                          <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>
                            GPS Distance (straight line): <Text style={{ color: colors.success, fontWeight: '600' }}>{log.gpsDistance} km</Text>
                          </Text>
                        </View>
                      ) : null}
                      {/* Discrepancy Warning */}
                      {log.totalDistance && log.gpsDistance && log.totalDistance > 0 && log.gpsDistance > 0 ? (() => {
                        const diff = Math.abs(log.totalDistance - log.gpsDistance);
                        const pct = (diff / Math.max(log.totalDistance, log.gpsDistance)) * 100;
                        if (pct > 30) {
                          return (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, backgroundColor: colors.warningLight, paddingVertical: Spacing.xs, paddingHorizontal: Spacing.sm, borderRadius: Radius.sm }}>
                              <Ionicons name="warning-outline" size={13} color={colors.warning} />
                              <Text style={{ ...Typography.eyebrow, color: colors.warning }}>
                                Odometer vs GPS differs by {pct.toFixed(0)}% — please verify
                              </Text>
                            </View>
                          );
                        }
                        return null;
                      })() : null}
                    </View>
                  ) : null}
                </View>
              );
            })}

            {attendanceLogs.length === 0 && !activityErrors.attendance && (
              <EmptyState title={<>No Attendance Records</>} message={<>Selected MR has not submitted any field check-ins yet.</>} />
            )}
          </View>
          {activityLoadingMore ? <WorkspaceLoading title="Loading more attendance…" /> : null}
        </ScrollView>
      ) : (
        <EmptyState title={<>Select a Medical Representative</>} message={<>Choose an MR from the chips above to inspect field attendance.</>} />
      )}

      {/* Modal: Field Check-In */}
      <AppModal
        visible={checkInModal}
        onClose={() => setCheckInModal(false)}
        title="Record Field Check-In"
        size="md"
        bodyStyle={{ padding: Spacing.lg }}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setCheckInModal(false) },
          { label: 'Check in', primary: true, onPress: handleCheckInSubmit },
        ]}
      >
          {/* Auto GPS Status Badge */}
          <View style={{ backgroundColor: (checkInForm.latitude && checkInForm.longitude) ? colors.success + '15' : colors.primary + '15', padding: Spacing.snug, borderRadius: Radius.md, borderWidth: 1, borderColor: (checkInForm.latitude && checkInForm.longitude) ? colors.success + '30' : colors.primary + '30', marginBottom: Spacing.compact, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
              <Ionicons name="location" size={16} color={(checkInForm.latitude && checkInForm.longitude) ? colors.success : colors.primary} />
              <Text style={{ ...Typography.caption, color: (checkInForm.latitude && checkInForm.longitude) ? colors.success : colors.primary }}>
                {(checkInForm.latitude && checkInForm.longitude)
                  ? `GPS acquired: ${checkInForm.latitude.toFixed(4)}, ${checkInForm.longitude.toFixed(4)}`
                  : 'Acquiring device GPS location...'}
              </Text>
            </View>
            <TouchableOpacity onPress={async () => {
              const coords = await fetchGpsLocation();
              if (coords.latitude && coords.longitude) {
                setCheckInForm(prev => ({ ...prev, latitude: coords.latitude, longitude: coords.longitude }));
                showToast('GPS re-acquired!', 'success');
              }
            }}>
              <Ionicons name="refresh" size={14} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Start Location / HQ Area</Text>
            <TextInput style={styles.fieldInput} value={checkInForm.location} onChangeText={v => setCheckInForm({ ...checkInForm, location: v })} placeholder="e.g. Varanasi HQ" placeholderTextColor={colors.text.muted} />
          </View>
          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>Start Odometer Reading (KM)</Text>
            <TextInput style={styles.fieldInput} value={checkInForm.startKmReading ? checkInForm.startKmReading.toString() : ''} onChangeText={v => setCheckInForm({ ...checkInForm, startKmReading: Number(v) || 0 })} keyboardType="numeric" placeholder="e.g. 14200" placeholderTextColor={colors.text.muted} />
          </View>
      </AppModal>

      {/* Modal: Field Check-Out */}
      <AppModal
        visible={checkOutModal}
        onClose={() => setCheckOutModal(false)}
        title="Record Field Check-Out"
        size="md"
        bodyStyle={{ padding: Spacing.lg }}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: () => setCheckOutModal(false) },
          { label: 'Check out', primary: true, onPress: handleCheckOutSubmit },
        ]}
      >
          {/* Auto GPS Status Badge */}
          <View style={{ backgroundColor: (checkOutForm.latitude && checkOutForm.longitude) ? colors.success + '15' : colors.warning + '15', padding: Spacing.snug, borderRadius: Radius.md, borderWidth: 1, borderColor: (checkOutForm.latitude && checkOutForm.longitude) ? colors.success + '30' : colors.warning + '30', marginBottom: Spacing.compact, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight }}>
              <Ionicons name="location" size={16} color={(checkOutForm.latitude && checkOutForm.longitude) ? colors.success : colors.warning} />
              <Text style={{ ...Typography.caption, color: (checkOutForm.latitude && checkOutForm.longitude) ? colors.success : colors.warning }}>
                {(checkOutForm.latitude && checkOutForm.longitude)
                  ? `GPS acquired: ${checkOutForm.latitude.toFixed(4)}, ${checkOutForm.longitude.toFixed(4)}`
                  : 'Acquiring device GPS location...'}
              </Text>
            </View>
            <TouchableOpacity onPress={async () => {
              const coords = await fetchGpsLocation();
              if (coords.latitude && coords.longitude) {
                setCheckOutForm(prev => ({ ...prev, latitude: coords.latitude, longitude: coords.longitude }));
                showToast('GPS re-acquired!', 'success');
              }
            }}>
              <Ionicons name="refresh" size={14} color={colors.primary} />
            </TouchableOpacity>
          </View>

          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>End Location</Text>
            <TextInput style={styles.fieldInput} value={checkOutForm.location} onChangeText={v => setCheckOutForm({ ...checkOutForm, location: v })} placeholder="e.g. Home Base" placeholderTextColor={colors.text.muted} />
          </View>
          <View style={styles.formField}>
            <Text style={styles.fieldLabelText}>End Odometer Reading (KM)</Text>
            <TextInput style={styles.fieldInput} value={checkOutForm.endKmReading ? checkOutForm.endKmReading.toString() : ''} onChangeText={v => setCheckOutForm({ ...checkOutForm, endKmReading: Number(v) || 0 })} keyboardType="numeric" placeholder="e.g. 14265" placeholderTextColor={colors.text.muted} />
            {/* GPS distance hint: estimate end KM from today's check-in GPS */}
            {(() => {
              const todayLog = attendanceLogs.find(l => l.status === 'checked_in');
              if (todayLog?.startKmReading && todayLog.startKmReading > 0 && checkOutForm.latitude && checkOutForm.longitude && todayLog.checkIn?.latitude && todayLog.checkIn?.longitude) {
                const R = 6371;
                const dLat = ((checkOutForm.latitude - todayLog.checkIn.latitude) * Math.PI) / 180;
                const dLon = ((checkOutForm.longitude - todayLog.checkIn.longitude) * Math.PI) / 180;
                const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos((todayLog.checkIn.latitude * Math.PI)/180) * Math.cos((checkOutForm.latitude * Math.PI)/180) * Math.sin(dLon/2) * Math.sin(dLon/2);
                const gpsDist = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
                if (gpsDist > 0) {
                  const suggestedEnd = todayLog.startKmReading + gpsDist;
                  return (
                    <Text style={{ ...Typography.eyebrow, color: colors.info, marginTop: Spacing.xs }}>
                       GPS suggests ~{gpsDist} km travelled. Estimated end: {suggestedEnd} km
                    </Text>
                  );
                }
              }
              return null;
            })()}
          </View>
      </AppModal>
    </View>
  
  );
}
