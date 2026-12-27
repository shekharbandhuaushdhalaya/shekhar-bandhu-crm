import { AppModal } from '../../components/AppModal';
import { CustomDatePicker } from '../../components/CustomDatePicker';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { FilterDropdown, type FilterOption } from '../../components/FilterDropdown';
import { ListToolbar } from '../../components/ListToolbar';
import { PLATFORM_LABELS } from '../../features/campaigns/campaignHelpers';

const STATUS_OPTIONS: FilterOption[] = [
  { id: '', label: 'All statuses' },
  { id: 'draft', label: 'Draft' },
  { id: 'running', label: 'Running' },
  { id: 'paused', label: 'Paused' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];
import type { Campaign } from '../../utils/api';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { Spacing, withAlpha, Typography } from '../../constants/theme';
import { View, ScrollView, ActivityIndicator, RefreshControl, Platform, Switch, Image } from 'react-native';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from '../../components/WorkspacePrimitives';
import { useStyles } from '../../utils/themeContext';
import { createStyles } from '../../features/campaigns/campaignStyles';
import { CampaignPreviewPane } from '../../features/campaigns/CampaignPreviewPane';
import { SOCIAL_PLATFORMS, CONNECTED_SOCIAL_PLATFORMS } from '../../constants/socialBrand';
import type { SocialPlatformId } from '../../constants/socialBrand';
import { useCampaignsWorkspace } from '../../features/campaigns/useCampaignsWorkspace';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { Screen } from '../../components/Screen';

export default function CampaignsScreen() {
  const {
    colors,
    styles,
    perm,
    campaigns,
    loading,
    refreshing,
    loadingMore,
    totalCampaigns,
    loadError,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    isStatusDropdownOpen,
    setIsStatusDropdownOpen,
    actionLoading,
    isModalOpen,
    editingId,
    form,
    setForm,
    modalError,
    modalSubmitting,
    detailCampaign,
    setDetailCampaign,
    openDetail,
    campaignSpend,
    spendModalOpen,
    spendForm,
    setSpendForm,
    spendError,
    spendSubmitting,
    openSpendModal,
    closeSpendModal,
    handleRecordSpend,
    socialPosts,
    previewPlatform,
    setPreviewPlatform,
    publishSocialNow,
    setPublishSocialNow,
    campaignSelectedPlatforms,
    setCampaignSelectedPlatforms,
    campaignSocialImage,
    setCampaignSocialImage,
    fetchCampaigns,
    handleLoadMore,
    onRefresh,
    openCreateModal,
    openEditModal,
    handleCloseModal,
    handleSave,
    handleLaunch,
    handlePause,
    handleComplete,
    handleDelete,
    formatCurrency,
    formatDate,
    stats,
  } = useCampaignsWorkspace();

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <WorkspaceLoading />
        <Text style={styles.loadingText}>Loading campaigns...</Text>
      </View>
    );
  }

  return (
    <Screen>

      {loadError && campaigns.length === 0 ? <WorkspaceError message={loadError} onRetry={fetchCampaigns} /> : loadError ? <View style={styles.loadErrorBox}><Text accessibilityRole="alert" style={styles.dangerText}>{loadError}</Text><WorkspaceButton label="Retry" onPress={fetchCampaigns} variant="secondary" /></View> : null}
      {/* Stats Bar */}
      <View style={styles.statsRow}>
        {[
          { label: 'Total', value: stats.total, color: colors.text.primary },
          { label: 'Running', value: stats.running, color: colors.success },
          { label: 'Draft', value: stats.draft, color: colors.text.muted },
          { label: 'Completed', value: stats.completed, color: colors.success },
        ].map(s => (
          <View key={s.label} style={styles.statBox}>
            <Text style={[styles.statValue, { color: s.color }]}>{s.value}</Text>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      {/* Standardized Search & Title Topbar */}
      <View style={styles.statusFilterWrap}>
        <ListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          itemCount={campaigns.length}
          totalCount={totalCampaigns}
          searchPlaceholder="Search campaigns..."
          primaryAction={perm.can('campaign:create') ? {
            label: 'New campaign',
            icon: 'add',
            onPress: openCreateModal
          } : undefined}
          renderFilters={() => (
            <FilterDropdown
              label={statusFilter ? statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1) : 'All statuses'}
              open={isStatusDropdownOpen}
              onToggle={() => setIsStatusDropdownOpen(!isStatusDropdownOpen)}
              options={STATUS_OPTIONS}
              selectedId={statusFilter}
              onSelect={value => { setStatusFilter(value); setIsStatusDropdownOpen(false); }}
              accessibilityLabel="Filter by status"
              width={180}
            />
          )}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        scrollEventThrottle={300}
        onScroll={({ nativeEvent }) => { const { layoutMeasurement, contentOffset, contentSize } = nativeEvent; if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 220) handleLoadMore(); }}
      >

        {campaigns.map(c => (
          <TouchableOpacity key={c._id} style={styles.card} onPress={() => openDetail(c)} activeOpacity={0.8}>
            <View style={styles.cardTop}>
              <View style={styles.cardTitleRow}>
                <Text style={styles.cardTitle} numberOfLines={1}>{c.name}</Text>
                <StatusPill  label={<>{c.status.toUpperCase()}</>} status={c.status} />
              </View>
              <Text style={styles.cardPlatform}>{PLATFORM_LABELS[c.platform] || c.platform}</Text>
            </View>

            <View style={styles.cardMeta}>
              <View style={styles.metaItem}>
                <Ionicons name="calendar-outline" size={12} color={colors.text.muted} />
                <Text style={styles.metaText}>{formatDate(c.startDate)} — {formatDate(c.endDate)}</Text>
              </View>
              <View style={styles.metaItem}>
                <Ionicons name="cash-outline" size={12} color={colors.text.muted} />
                <Text style={styles.metaText}>{formatCurrency(c.budget)}</Text>
              </View>
            </View>

            {perm.can('campaign:analytics') && c.analytics ? (
              <View style={styles.cardAnalytics}>
                <View style={styles.analyticsItem}>
                  <Text style={styles.analyticsValue}>{c.analytics.impressions}</Text>
                  <Text style={styles.analyticsLabel}>Impressions</Text>
                </View>
                <View style={styles.analyticsItem}>
                  <Text style={styles.analyticsValue}>{c.analytics.clicks}</Text>
                  <Text style={styles.analyticsLabel}>Clicks</Text>
                </View>
                <View style={styles.analyticsItem}>
                  <Text style={styles.analyticsValue}>{c.analytics.leads}</Text>
                  <Text style={styles.analyticsLabel}>Leads</Text>
                </View>
                <View style={styles.analyticsItem}>
                  <Text style={[styles.analyticsValue, { color: colors.success }]}>{formatCurrency(c.analytics.revenue)}</Text>
                  <Text style={styles.analyticsLabel}>Revenue</Text>
                </View>
              </View>
            ) : null}

            {/* Action buttons */}
            {perm.can('campaign:publish') && (
              <View style={styles.cardActions}>
                {c.status === 'draft' && (
                  <WorkspaceButton label="Launch" onPress={() => handleLaunch(c._id)} variant="primary" color={colors.success} icon="play" disabled={actionLoading === c._id} />
                )}
                {c.status === 'running' && (
                  <>
                    <WorkspaceButton label="Pause" onPress={() => handlePause(c._id)} variant="primary" color={colors.warning} icon="pause" disabled={actionLoading === c._id} />
                    <WorkspaceButton label="Complete" onPress={() => handleComplete(c._id)} variant="primary" icon="checkmark" disabled={actionLoading === c._id} />
                  </>
                )}
                {c.status === 'paused' && (
                  <WorkspaceButton label="Resume" onPress={() => handleLaunch(c._id)} variant="primary" color={colors.success} icon="play" disabled={actionLoading === c._id} />
                )}
              </View>
            )}

            {actionLoading === c._id && (
              <View style={styles.rowOverlay}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            )}
          </TouchableOpacity>
        ))}

        {/* Active & Scheduled Social Promotions Feed */}
        <Text style={[styles.sectionTitle, { marginTop: Spacing.xl, paddingHorizontal: Spacing.sm }]}>Active & Scheduled Social Promotions Feed</Text>
        {socialPosts.length === 0 ? (
          <EmptyState title={<>No social promotions published yet.</>}  />
        ) : (
          socialPosts.map(post => (
            <View key={post.id} style={styles.socialFeedCard}>
              <View style={styles.feedCardHeader}>
                <View style={styles.feedCardHeaderMain}>
                  <Image source={{ uri: post.image }} style={styles.feedCardImageThumb} />
                  <View style={styles.feedCardContentTextCol}>
                    <Text style={styles.feedCardText} numberOfLines={1}>{post.text}</Text>
                    <Text style={styles.feedCardTime}>{formatDate(post.publishedAt)}</Text>
                  </View>
                </View>
                <StatusPill  label={<>{post.status.toUpperCase()}</>} tone={post.status === 'Published' ? 'success' : 'primary'} />
              </View>

              <View style={styles.feedCardPlatforms}>
                {post.platforms.map((p: string) => {
                  const details = SOCIAL_PLATFORMS[p as SocialPlatformId] || { name: p, icon: 'globe-outline' as const, color: colors.primary };

                  return (
                    <View key={p} style={[styles.feedPlatformBadge, { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(details.color, 0.082) }]}>
                      <Ionicons name={details.icon} size={12} color={details.color} />
                      <Text style={[styles.platformEyebrow, { color: details.color }]}>{details.name}</Text>
                    </View>
                  );
                })}
              </View>

              <View style={styles.feedCardMetrics}>
                <View style={styles.feedMetricItem}>
                  <Text style={styles.feedMetricValue}>{post.metrics.reach}</Text>
                  <Text style={styles.feedMetricLabel}>Est. reach</Text>
                </View>
                <View style={styles.feedMetricItem}>
                  <Text style={styles.feedMetricValue}>{post.metrics.clicks}</Text>
                  <Text style={styles.feedMetricLabel}>Clicks</Text>
                </View>
                <View style={styles.feedMetricItem}>
                  <Text style={styles.feedMetricValue}>{post.metrics.likes}</Text>
                  <Text style={styles.feedMetricLabel}>Likes</Text>
                </View>
                <View style={styles.feedMetricItem}>
                  <Text style={styles.feedMetricValue}>{post.metrics.comments}</Text>
                  <Text style={styles.feedMetricLabel}>Comments</Text>
                </View>
              </View>
            </View>
          ))
        )}

        {loadingMore ? <View style={styles.loadMoreBox}><ActivityIndicator size="small" color={colors.primary} /><Text style={styles.loadMoreText}>Loading more campaigns…</Text></View> : null}
        <View style={styles.scrollTail} />
      </ScrollView>

      {/* Create/Edit Modal */}
      <AppModal
        visible={isModalOpen}
        onClose={handleCloseModal}
        title={editingId ? 'Edit campaign' : 'New campaign'}
        size="xl"
        scrollable={false}
        bodyStyle={{ flex: 1 }}
        loading={modalSubmitting}
        toolbar={modalError ? (
          <View style={[styles.errorAlert, { marginHorizontal: Spacing.xxl }]}>
            <Ionicons name="alert-circle" size={16} color={colors.danger} />
            <Text style={styles.errorAlertText}>{modalError}</Text>
          </View>
        ) : undefined}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: handleCloseModal, disabled: modalSubmitting },
          { label: editingId ? 'Update campaign' : 'Create campaign', primary: true, onPress: handleSave, loading: modalSubmitting, disabled: modalSubmitting },
        ]}
      >
      
        <View style={styles.modalSplit}>
          <ScrollView style={[styles.modalForm, { flex: 1, borderRightWidth: Platform.OS === 'web' ? 1 : 0, borderRightColor: colors.border }]}>
            <FormField label="Campaign name" required>
              <TextInput placeholder="e.g. Monsoon Offer 2026" placeholderTextColor={colors.text.muted} value={form.name} onChangeText={v => setForm(p => ({ ...p, name: v }))} />
            </FormField>
            <Text style={styles.inputLabel}>Platform</Text>
            <View style={styles.platformRow}>
              {(Object.keys(PLATFORM_LABELS) as Campaign['platform'][]).map(key => (
                <TouchableOpacity key={key} style={[styles.platformChip, form.platform === key && { backgroundColor: colors.bg.secondary, borderColor: colors.primary }]} onPress={() => setForm(p => ({ ...p, platform: key }))}>
                  <Text style={[styles.platformChipText, form.platform === key && { color: colors.primary, ...Typography.bodyStrong }]}>{PLATFORM_LABELS[key]}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.formRow}>
              <View style={styles.flexFill}>
                <Text style={styles.inputLabel}>Start date</Text>
                <CustomDatePicker value={form.startDate} onChange={v => setForm(p => ({ ...p, startDate: v }))} placeholder="YYYY-MM-DD" />
              </View>
              <View style={styles.flexFill}>
                <Text style={styles.inputLabel}>End date</Text>
                <CustomDatePicker value={form.endDate} onChange={v => setForm(p => ({ ...p, endDate: v }))} placeholder="YYYY-MM-DD" />
              </View>
            </View>
            <FormField label="Budget (₹)">
              <TextInput placeholder="0" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={form.budget} onChangeText={v => setForm(p => ({ ...p, budget: v }))} />
            </FormField>
            <FormField label="Target audience">
              <TextInput placeholder="e.g. Doctors in Patna, age 30-50" placeholderTextColor={colors.text.muted} value={form.targetAudience} onChangeText={v => setForm(p => ({ ...p, targetAudience: v }))} />
            </FormField>
            <FormField label="Content / message">
              <TextInput style={styles.multilineInput}placeholder="Campaign message, offer details..." placeholderTextColor={colors.text.muted} multiline value={form.content} onChangeText={v => setForm(p => ({ ...p, content: v }))} />
            </FormField>
            <FormField label="Notes">
              <TextInput style={styles.multilineInput}placeholder="Internal notes..." placeholderTextColor={colors.text.muted} multiline value={form.notes} onChangeText={v => setForm(p => ({ ...p, notes: v }))} />
            </FormField>

            {form.platform === 'social_media' && (
              <View style={styles.publishPanel}>
                <View style={styles.publishRow}>
                  <Text style={styles.bodyStrong}>Publish directly to connected social pages?</Text>
                  <Switch
                    value={publishSocialNow}
                    onValueChange={setPublishSocialNow}
                    trackColor={{ false: colors.border, true: withAlpha(colors.primary, 0.502) }}
                    thumbColor={publishSocialNow ? colors.primary : colors.bg.cardHover}
                  />
                </View>
              
                {publishSocialNow && (
                  <>
                    <Text style={styles.inputLabel}>Social platforms</Text>
                    <View style={[styles.platformSelectorRow, { marginBottom: Spacing.md, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }]}>
                      {(['facebook', 'instagram', 'linkedin', 'whatsapp'] as const).map(id => {
                        const acc = { id, ...SOCIAL_PLATFORMS[id], connected: CONNECTED_SOCIAL_PLATFORMS[id] };
                        const isSelected = campaignSelectedPlatforms[acc.id];
                        const isDisabled = !acc.connected;
                        return (
                          <TouchableOpacity
                            key={acc.id}
                            disabled={isDisabled}
                            style={[
                              styles.platformSelectorChip,
                              isSelected && { borderColor: acc.color, backgroundColor: colors.bg.secondary },
                              isDisabled && { opacity: 0.4 }
                            ]}
                            onPress={() => setCampaignSelectedPlatforms(prev => ({ ...prev, [acc.id]: !prev[acc.id] }))}
                          >
                            <Ionicons name={acc.icon} size={14} color={isSelected ? acc.color : colors.text.muted} />
                            <Text style={[styles.platformSelectorText, isSelected && { color: acc.color, ...Typography.bodyStrong }]}>{acc.name}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <FormField label="Banner / graphic URL">
                      <TextInput 
                    
                        placeholder="Attach image URL..." 
                        placeholderTextColor={colors.text.muted} 
                        value={campaignSocialImage} 
                        onChangeText={setCampaignSocialImage} 
                      />
                    </FormField>
                  </>
                )}
              </View>
            )}
          </ScrollView>

          <CampaignPreviewPane
            content={form.content}
            imageUri={campaignSocialImage}
            platform={previewPlatform}
            onSelectPlatform={setPreviewPlatform}
          />
        </View>
      </AppModal>

      {/* Detail Modal */}
      <AppModal
        visible={!!detailCampaign}
        onClose={() => setDetailCampaign(null)}
        title={detailCampaign?.name || 'Campaign details'}
        size="md"
        scrollable={false}
      >
        {detailCampaign && (
          <>
            <ScrollView style={styles.modalForm}>
              <StatusPill label={<>{detailCampaign.status.toUpperCase()}</>} status={detailCampaign.status} />
              <DetailRow label="Platform" value={PLATFORM_LABELS[detailCampaign.platform] || detailCampaign.platform} />
              <DetailRow label="Period" value={`${formatDate(detailCampaign.startDate)} — ${formatDate(detailCampaign.endDate)}`} />
              <DetailRow label="Budget" value={formatCurrency(detailCampaign.budget)} />
              <DetailRow label="Spent" value={formatCurrency(detailCampaign.spent)} />
              {detailCampaign.targetAudience ? <DetailRow label="Target audience" value={detailCampaign.targetAudience} /> : null}
              {detailCampaign.content ? <DetailRow label="Content" value={detailCampaign.content} /> : null}
              {detailCampaign.notes ? <DetailRow label="Notes" value={detailCampaign.notes} /> : null}
              {detailCampaign.createdBy ? <DetailRow label="Created by" value={detailCampaign.createdBy.name} /> : null}
              {detailCampaign.launchedAt ? <DetailRow label="Launched at" value={formatDate(detailCampaign.launchedAt)} /> : null}

              {perm.can('campaign:analytics') && detailCampaign.analytics ? (
                <>
                  <Text style={styles.detailSectionTitle}>Analytics</Text>
                  <View style={styles.analyticsGrid}>
                    {[
                      { label: 'Impressions', value: detailCampaign.analytics.impressions },
                      { label: 'Clicks', value: detailCampaign.analytics.clicks },
                      { label: 'Leads', value: detailCampaign.analytics.leads },
                      { label: 'Conversions', value: detailCampaign.analytics.conversions },
                      { label: 'Revenue', value: formatCurrency(detailCampaign.analytics.revenue) },
                    ].map(a => (
                      <View key={a.label} style={styles.metricTile}>
                        <Text style={styles.metricValue}>{a.value}</Text>
                        <Text style={styles.metricLabel}>{a.label}</Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : null}

              <Text style={styles.detailSectionTitle}>Spend</Text>
              {campaignSpend.lines.length === 0 ? (
                <Text style={styles.detailRowLabel}>No spend recorded yet. Each payment recorded here posts to marketing expense.</Text>
              ) : campaignSpend.lines.map(line => (
                <View key={line._id}>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailRowLabel}>{formatDate(line.date)}{line.vendorName ? ` · ${line.vendorName}` : ''}</Text>
                    <Text style={[styles.detailRowValue, line.ledgerStatus === 'reversed' && { textDecorationLine: 'line-through' }]}>
                      {formatCurrency(line.amount)}{line.ledgerStatus === 'reversed' ? ' (reversed)' : ''}
                    </Text>
                  </View>
                  {line.posted ? null : (
                    <Text style={styles.spendNote}>Recorded. Not posted to the ledger yet.</Text>
                  )}
                </View>
              ))}
              <DetailRow label="Total recorded" value={formatCurrency(campaignSpend.totalSpent)} />
            </ScrollView>
            <View style={styles.modalFooter}>
              {perm.can('campaign:edit') && (
                <WorkspaceButton label="Edit" onPress={() => { const c = detailCampaign; setDetailCampaign(null); openEditModal(c); }} variant="primary" color={colors.warning} />
              )}
              {perm.can('campaign:edit') && (
                <WorkspaceButton label="Record spend" onPress={openSpendModal} variant="primary" />
              )}
              {perm.can('campaign:delete') && (
                <WorkspaceButton label="Delete" onPress={() => { handleDelete(detailCampaign._id, detailCampaign.name); setDetailCampaign(null); }} variant="danger" />
              )}
              <WorkspaceButton label="Close" onPress={() => setDetailCampaign(null)} variant="secondary" />
            </View>
          </>
        )}
      </AppModal>

      <AppModal
        visible={spendModalOpen}
        onClose={closeSpendModal}
        title="Record campaign spend"
        size="sm"
      >
        <ScrollView style={styles.modalForm}>
          <FormField label="Amount" required>
            <TextInput
              value={spendForm.amount}
              onChangeText={amount => setSpendForm(prev => ({ ...prev, amount }))}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={colors.text.muted}
            />
          </FormField>
          <FormField label="Vendor">
            <TextInput
              value={spendForm.vendorName}
              onChangeText={vendorName => setSpendForm(prev => ({ ...prev, vendorName }))}
              placeholder="Media house, printer, event agency"
              placeholderTextColor={colors.text.muted}
            />
          </FormField>
          <FormField label="Date">
            <TextInput
              value={spendForm.date}
              onChangeText={date => setSpendForm(prev => ({ ...prev, date }))}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.text.muted}
            />
          </FormField>
          <FormField label="Reference">
            <TextInput
              value={spendForm.reference}
              onChangeText={reference => setSpendForm(prev => ({ ...prev, reference }))}
              placeholder="Invoice or UTR"
              placeholderTextColor={colors.text.muted}
            />
          </FormField>
          <Text style={styles.spendNote}>
            The line counts against the campaign as soon as it is recorded. If posting to the ledger is switched off, it stays recorded and is not posted yet.
          </Text>
          {spendError ? <Text style={styles.errorAlertText}>{spendError}</Text> : null}
        </ScrollView>
        <View style={styles.modalFooter}>
          <WorkspaceButton label="Keep" onPress={closeSpendModal} variant="secondary" />
          <WorkspaceButton
            label={spendSubmitting ? 'Recording…' : 'Record and post'}
            onPress={handleRecordSpend}
            variant="primary"
            disabled={spendSubmitting}
          />
        </View>
      </AppModal>
    </Screen>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles(createStyles);
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailRowLabel}>{label}</Text>
      <Text style={styles.detailRowValue}>{value}</Text>
    </View>
  );
}
