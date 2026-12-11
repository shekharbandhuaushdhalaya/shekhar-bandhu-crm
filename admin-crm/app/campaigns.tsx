import { AppModal } from '../components/AppModal';
import { AppText as Text } from './../components/AppText';
import { AppTextInput as TextInput } from './../components/AppTextInput';
import { Campaign } from '../utils/api';
import { FormField } from '../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import { ListToolbar } from '../components/ListToolbar';
import { PLATFORM_LABELS } from '../features/campaigns/campaignHelpers';
import { PressableOpacity as TouchableOpacity } from './../components/PressableOpacity';
import { Spacing, Radius, Shadows, Typography } from '../constants/theme';
import { View, ScrollView, ActivityIndicator, RefreshControl, Pressable, Platform, Switch, Image } from 'react-native';
import { WorkspaceLoading, WorkspaceError, StatusPill, EmptyState } from './../components/WorkspacePrimitives';
import { useTheme } from '../utils/themeContext';
import { useCampaignsWorkspace } from '../features/campaigns/useCampaignsWorkspace';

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
    socialPosts,
    previewPlatform,
    setPreviewPlatform,
    imageLoadError,
    setImageLoadError,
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
        <Text style={styles.loadingText}>Loading Campaigns...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>

      {loadError && campaigns.length === 0 ? <WorkspaceError message={loadError} onRetry={fetchCampaigns} /> : loadError ? <View style={{ padding: Spacing.md }}><Text accessibilityRole="alert" style={{ color: colors.danger }}>{loadError}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry loading campaigns" onPress={fetchCampaigns}><Text style={{ color: colors.primary, fontWeight: '600', marginTop: Spacing.xs }}>Retry</Text></TouchableOpacity></View> : null}
      {/* Stats Bar */}
      <View style={styles.statsRow}>
        {[
          { label: 'Total', value: stats.total, color: colors.text.primary },
          { label: 'Running', value: stats.running, color: colors.success },
          { label: 'Draft', value: stats.draft, color: colors.text.muted },
          { label: 'Completed', value: stats.completed, color: colors.purple },
        ].map(s => (
          <View key={s.label} style={styles.statBox}>
            <Text style={[styles.statValue, { color: s.color }]}>{s.value}</Text>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>

      {/* Standardized Search & Title Topbar */}
      <View style={{ zIndex: 1100, position: 'relative', marginBottom: Spacing.xs }}>
        <ListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          itemCount={campaigns.length}
          totalCount={totalCampaigns}
          searchPlaceholder="Search campaigns..."
          primaryAction={perm.can('campaign:create') ? {
            label: 'New Campaign',
            icon: 'add',
            onPress: openCreateModal
          } : undefined}
          renderFilters={() => (
            <View style={{ position: 'relative', zIndex: 100 }}>
              <Pressable
                onPress={() => setIsStatusDropdownOpen(!isStatusDropdownOpen)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: Spacing.compact,
                  paddingVertical: Spacing.tight,
                  borderRadius: Radius.sm,
                  backgroundColor: colors.bg.secondary,
                  borderWidth: 1,
                  borderColor: colors.border,
                  gap: Spacing.tight,
                }}
              >
                <Text style={{ ...Typography.caption, color: colors.text.secondary }}>
                  {statusFilter ? statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1) : 'All Statuses'}
                </Text>
                <Ionicons name={isStatusDropdownOpen ? 'chevron-up' : 'chevron-down'} size={14} color={colors.text.secondary} />
              </Pressable>

              {isStatusDropdownOpen && (
                <View style={{
                  position: 'absolute',
                  top: 38,
                  right: 0,
                  backgroundColor: colors.bg.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: Radius.md,
                  width: 130,
                  zIndex: 9999,
                  ...Shadows.floating,
                  overflow: 'hidden',
                }}>
                  {[
                    { label: 'All Statuses', val: '' },
                    { label: 'Draft', val: 'draft' },
                    { label: 'Running', val: 'running' },
                    { label: 'Paused', val: 'paused' },
                    { label: 'Completed', val: 'completed' },
                    { label: 'Cancelled', val: 'cancelled' },
                  ].map(item => (
                    <Pressable
                      key={item.val}
                      onPress={() => {
                        setStatusFilter(item.val);
                        setIsStatusDropdownOpen(false);
                      }}
                      style={({ pressed }) => ({
                        paddingHorizontal: Spacing.compact,
                        paddingVertical: Spacing.sm,
                        backgroundColor: statusFilter === item.val
                          ? colors.primaryLight
                          : (pressed ? colors.bg.secondary : colors.bg.card),
                        borderBottomWidth: 1,
                        borderBottomColor: colors.border + '40',
                      })}
                    >
                      <Text style={{ ...Typography.caption, fontWeight: statusFilter === item.val ? '700' : '600', color: statusFilter === item.val ? colors.primary : colors.text.secondary }}>
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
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
          <TouchableOpacity key={c._id} style={styles.card} onPress={() => setDetailCampaign(c)} activeOpacity={0.8}>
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

            {/* Action buttons */}
            {perm.can('campaign:publish') && (
              <View style={styles.cardActions}>
                {c.status === 'draft' && (
                  <TouchableOpacity style={styles.actionBtnLaunch} onPress={() => handleLaunch(c._id)} disabled={actionLoading === c._id}>
                    <Ionicons name="play" size={14} color={colors.onPrimary} />
                    <Text style={styles.actionBtnText}>Launch</Text>
                  </TouchableOpacity>
                )}
                {c.status === 'running' && (
                  <>
                    <TouchableOpacity style={styles.actionBtnPause} onPress={() => handlePause(c._id)} disabled={actionLoading === c._id}>
                      <Ionicons name="pause" size={14} color={colors.onPrimary} />
                      <Text style={styles.actionBtnText}>Pause</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtnComplete} onPress={() => handleComplete(c._id)} disabled={actionLoading === c._id}>
                      <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
                      <Text style={styles.actionBtnText}>Complete</Text>
                    </TouchableOpacity>
                  </>
                )}
                {c.status === 'paused' && (
                  <TouchableOpacity style={styles.actionBtnLaunch} onPress={() => handleLaunch(c._id)} disabled={actionLoading === c._id}>
                    <Ionicons name="play" size={14} color={colors.onPrimary} />
                    <Text style={styles.actionBtnText}>Resume</Text>
                  </TouchableOpacity>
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
        <Text style={[styles.sectionTitle, { marginTop: Spacing.loose, paddingHorizontal: Spacing.sm }]}>Active & Scheduled Social Promotions Feed</Text>
        {socialPosts.length === 0 ? (
          <EmptyState title={<>No social promotions published yet.</>}  />
        ) : (
          socialPosts.map(post => (
            <View key={post.id} style={styles.socialFeedCard}>
              <View style={styles.feedCardHeader}>
                <View style={{ flexDirection: 'row', gap: Spacing.snug, alignItems: 'center', flex: 1 }}>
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
                  const platformDetails: Record<string, { name: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string }> = {
                    facebook: { name: 'Facebook', icon: 'logo-facebook' as const, color: '#1877f2' },
                    instagram: { name: 'Instagram', icon: 'logo-instagram' as const, color: '#e1306c' },
                    linkedin: { name: 'LinkedIn', icon: 'logo-linkedin' as const, color: '#0a66c2' },
                    whatsapp: { name: 'WhatsApp', icon: 'logo-whatsapp' as const, color: '#25d366' },
                  };
                  const details = platformDetails[p] || { name: p, icon: 'globe-outline' as const, color: colors.primary };

                  return (
                    <View key={p} style={[styles.feedPlatformBadge, { backgroundColor: details.color + '15' }]}>
                      <Ionicons name={details.icon} size={12} color={details.color} />
                      <Text style={{ ...Typography.eyebrow, color: details.color }}>{details.name}</Text>
                    </View>
                  );
                })}
              </View>

              <View style={styles.feedCardMetrics}>
                <View style={styles.feedMetricItem}>
                  <Text style={styles.feedMetricValue}>{post.metrics.reach}</Text>
                  <Text style={styles.feedMetricLabel}>Est. Reach</Text>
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

        {loadingMore ? <View style={{ padding: Spacing.airy, alignItems: 'center' }}><ActivityIndicator size="small" color={colors.primary} /><Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: Spacing.tight }}>Loading more campaigns…</Text></View> : null}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Create/Edit Modal */}
      <AppModal
        visible={isModalOpen}
        onClose={handleCloseModal}
        title={editingId ? 'Edit Campaign' : 'New Campaign'}
        size="xl"
        scrollable={false}
        bodyStyle={{ flex: 1, padding: 0 }}
        loading={modalSubmitting}
        toolbar={modalError ? (
          <View style={[styles.errorAlert, { marginHorizontal: Spacing.lg }]}>
            <Ionicons name="alert-circle" size={16} color={colors.danger} />
            <Text style={styles.errorAlertText}>{modalError}</Text>
          </View>
        ) : undefined}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: handleCloseModal, disabled: modalSubmitting },
          { label: editingId ? 'Update campaign' : 'Create campaign', primary: true, onPress: handleSave, loading: modalSubmitting, disabled: modalSubmitting },
        ]}
      >
      
        <View style={{ flexDirection: Platform.OS === 'web' ? 'row' : 'column', flex: 1, maxHeight: 600 }}>
          <ScrollView style={[styles.modalForm, { flex: 1, borderRightWidth: Platform.OS === 'web' ? 1 : 0, borderRightColor: colors.border }]}>
            <FormField label="Campaign Name" required>
              <TextInput placeholder="e.g. Monsoon Offer 2026" placeholderTextColor={colors.text.muted} value={form.name} onChangeText={v => setForm(p => ({ ...p, name: v }))} />
            </FormField>
            <Text style={styles.inputLabel}>Platform</Text>
            <View style={styles.platformRow}>
              {Object.entries(PLATFORM_LABELS).map(([key, label]) => (
                <TouchableOpacity key={key} style={[styles.platformChip, form.platform === key && { backgroundColor: colors.primary + '15', borderColor: colors.primary }]} onPress={() => setForm(p => ({ ...p, platform: key }))}>
                  <Text style={[styles.platformChipText, form.platform === key && { color: colors.primary, fontWeight: '600' }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: Spacing.compact }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Start Date</Text>
                {Platform.OS === 'web' ? (
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e: any) => setForm(p => ({ ...p, startDate: e.target.value }))}
                    style={{ ...Typography.bodySm, padding: '8px 10px', borderRadius: Radius.md, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.primary, color: colors.text.primary, height: 40, width: '100%', outline: 'none', boxSizing: 'border-box', marginBottom: Spacing.airy } as any}
                  />
                ) : (
                  <TextInput style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={form.startDate} onChangeText={v => setForm(p => ({ ...p, startDate: v }))} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>End Date</Text>
                {Platform.OS === 'web' ? (
                  <input
                    type="date"
                    value={form.endDate}
                    onChange={(e: any) => setForm(p => ({ ...p, endDate: e.target.value }))}
                    style={{ ...Typography.bodySm, padding: '8px 10px', borderRadius: Radius.md, border: `1px solid ${colors.border}`, backgroundColor: colors.bg.primary, color: colors.text.primary, height: 40, width: '100%', outline: 'none', boxSizing: 'border-box', marginBottom: Spacing.airy } as any}
                  />
                ) : (
                  <TextInput style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={form.endDate} onChangeText={v => setForm(p => ({ ...p, endDate: v }))} />
                )}
              </View>
            </View>
            <FormField label="Budget (₹)">
              <TextInput placeholder="0" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={form.budget} onChangeText={v => setForm(p => ({ ...p, budget: v }))} />
            </FormField>
            <FormField label="Target Audience">
              <TextInput placeholder="e.g. Doctors in Patna, age 30-50" placeholderTextColor={colors.text.muted} value={form.targetAudience} onChangeText={v => setForm(p => ({ ...p, targetAudience: v }))} />
            </FormField>
            <FormField label="Content / Message">
              <TextInput style={{ minHeight: 60 }}placeholder="Campaign message, offer details..." placeholderTextColor={colors.text.muted} multiline value={form.content} onChangeText={v => setForm(p => ({ ...p, content: v }))} />
            </FormField>
            <FormField label="Notes">
              <TextInput style={{ minHeight: 60 }}placeholder="Internal notes..." placeholderTextColor={colors.text.muted} multiline value={form.notes} onChangeText={v => setForm(p => ({ ...p, notes: v }))} />
            </FormField>

            {form.platform === 'social_media' && (
              <View style={{ backgroundColor: colors.bg.secondary, padding: Spacing.compact, borderRadius: Radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: Spacing.airy }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.snug }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>Publish directly to connected social pages?</Text>
                  <Switch
                    value={publishSocialNow}
                    onValueChange={setPublishSocialNow}
                    trackColor={{ false: colors.border, true: colors.primary + '80' }}
                    thumbColor={publishSocialNow ? colors.primary : colors.bg.cardHover}
                  />
                </View>
              
                {publishSocialNow && (
                  <>
                    <Text style={styles.inputLabel}>Social Platforms</Text>
                    <View style={[styles.platformSelectorRow, { marginBottom: Spacing.compact, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }]}>
                      {[
                        { id: 'facebook', name: 'Facebook', icon: 'logo-facebook' as const, color: '#1877f2', connected: true },
                        { id: 'instagram', name: 'Instagram', icon: 'logo-instagram' as const, color: '#e1306c', connected: true },
                        { id: 'linkedin', name: 'LinkedIn', icon: 'logo-linkedin' as const, color: '#0a66c2', connected: false },
                        { id: 'whatsapp', name: 'WhatsApp', icon: 'logo-whatsapp' as const, color: '#25d366', connected: true },
                      ].map(acc => {
                        const isSelected = campaignSelectedPlatforms[acc.id];
                        const isDisabled = !acc.connected;
                        return (
                          <TouchableOpacity
                            key={acc.id}
                            disabled={isDisabled}
                            style={[
                              styles.platformSelectorChip,
                              isSelected && { borderColor: acc.color, backgroundColor: acc.color + '10' },
                              isDisabled && { opacity: 0.4 }
                            ]}
                            onPress={() => setCampaignSelectedPlatforms(prev => ({ ...prev, [acc.id]: !prev[acc.id] }))}
                          >
                            <Ionicons name={acc.icon} size={14} color={isSelected ? acc.color : colors.text.muted} />
                            <Text style={[styles.platformSelectorText, isSelected && { color: acc.color, fontWeight: '600' }]}>{acc.name}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <FormField label="Banner / Graphic URL">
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

          {/* Live Preview Side Panel */}
          <ScrollView style={{ flex: 1, padding: Spacing.lg, backgroundColor: colors.bg.secondary }} contentContainerStyle={{ gap: Spacing.compact }}>
            <View style={styles.previewToggleRow}>
              <Text style={styles.previewTitle}>Live Platform Preview</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={styles.previewPills}>
                <TouchableOpacity 
                  style={[styles.previewPill, previewPlatform === 'facebook' && styles.previewPillActive]}
                  onPress={() => setPreviewPlatform('facebook')}
                >
                  <Ionicons name="logo-facebook" size={12} color={previewPlatform === 'facebook' ? '#1877f2' : colors.text.secondary} />
                  <Text style={[styles.previewPillText, previewPlatform === 'facebook' && { color: '#1877f2' }]}>Facebook</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.previewPill, previewPlatform === 'instagram' && styles.previewPillActive]}
                  onPress={() => setPreviewPlatform('instagram')}
                >
                  <Ionicons name="logo-instagram" size={12} color={previewPlatform === 'instagram' ? '#e1306c' : colors.text.secondary} />
                  <Text style={[styles.previewPillText, previewPlatform === 'instagram' && { color: '#e1306c' }]}>Instagram</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.previewPill, previewPlatform === 'google' && styles.previewPillActive]}
                  onPress={() => setPreviewPlatform('google')}
                >
                  <Ionicons name="logo-google" size={12} color={previewPlatform === 'google' ? '#ea4335' : colors.text.secondary} />
                  <Text style={[styles.previewPillText, previewPlatform === 'google' && { color: '#ea4335' }]}>Google Ad</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.previewPill, previewPlatform === 'email' && styles.previewPillActive]}
                  onPress={() => setPreviewPlatform('email')}
                >
                  <Ionicons name="mail" size={12} color={previewPlatform === 'email' ? colors.primary : colors.text.secondary} />
                  <Text style={[styles.previewPillText, previewPlatform === 'email' && { color: colors.primary }]}>Email</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.previewPill, previewPlatform === 'sms' && styles.previewPillActive]}
                  onPress={() => setPreviewPlatform('sms')}
                >
                  <Ionicons name="chatbox-ellipses" size={12} color={previewPlatform === 'sms' ? '#25d366' : colors.text.secondary} />
                  <Text style={[styles.previewPillText, previewPlatform === 'sms' && { color: '#25d366' }]}>SMS</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>

            {previewPlatform === 'facebook' && (
              <View style={styles.fbMockCard}>
                <View style={styles.mockHeader}>
                  <Image source={require('../assets/logo.png')} style={styles.mockAvatar} />
                  <View style={styles.mockUserInfo}>
                    <Text style={styles.mockProfileName}>Shekhar Bandhu Aushadhalaya</Text>
                    <View style={styles.mockTimeRow}>
                      <Text style={styles.mockTime}>Just now</Text>
                      <Ionicons name="earth" size={12} color="#8f9296" />
                    </View>
                  </View>
                  <Ionicons name="ellipsis-horizontal" size={16} color="#65676b" />
                </View>
                <Text style={styles.mockText}>
                  {form.content || 'Write your campaign content message to preview here...'}
                </Text>
                {campaignSocialImage ? (
                  imageLoadError ? (
                    <View style={{ padding: Spacing.compact, backgroundColor: '#f0f2f5', borderRadius: Radius.xs, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.sm, gap: Spacing.xs }}>
                      <Ionicons name="warning-outline" size={20} color={colors.warning} />
                      <Text style={{ ...Typography.caption, color: colors.text.secondary, textAlign: 'center' }}>Not a direct image URL</Text>
                    </View>
                  ) : (
                    <Image source={{ uri: campaignSocialImage }} style={styles.mockImage} resizeMode="cover" onError={() => setImageLoadError(true)} />
                  )
                ) : null}
                <View style={styles.mockStatsRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                    <View style={{ backgroundColor: '#1877f2', borderRadius: Radius.sm, width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="thumbs-up" size={10} color={colors.onPrimary} />
                    </View>
                    <Text style={styles.mockStatsText}>1</Text>
                  </View>
                  <Text style={styles.mockStatsText}>0 comments • 0 shares</Text>
                </View>
                <View style={styles.mockActionsRow}>
                  <View style={styles.mockActionBtn}>
                    <Ionicons name="thumbs-up-outline" size={16} color="#65676b" />
                    <Text style={styles.mockActionText}>Like</Text>
                  </View>
                  <View style={styles.mockActionBtn}>
                    <Ionicons name="chatbubble-outline" size={16} color="#65676b" />
                    <Text style={styles.mockActionText}>Comment</Text>
                  </View>
                  <View style={styles.mockActionBtn}>
                    <Ionicons name="share-social-outline" size={16} color="#65676b" />
                    <Text style={styles.mockActionText}>Share</Text>
                  </View>
                </View>
              </View>
            )}

            {previewPlatform === 'instagram' && (
              <View style={styles.igMockCard}>
                <View style={styles.mockHeader}>
                  <Image source={require('../assets/logo.png')} style={styles.mockAvatar} />
                  <View style={styles.mockUserInfo}>
                    <Text style={styles.mockProfileName}>shekhar_bandhu_official</Text>
                    <Text style={styles.mockLocation}>Sponsored</Text>
                  </View>
                  <Ionicons name="ellipsis-horizontal" size={16} color="#262626" />
                </View>
                {campaignSocialImage ? (
                  imageLoadError ? (
                    <View style={[styles.mockImagePlaceholderIg, { gap: Spacing.tight }]}>
                      <Ionicons name="warning-outline" size={24} color={colors.warning} />
                      <Text style={{ ...Typography.caption, color: colors.text.muted, paddingHorizontal: Spacing.md, textAlign: 'center' }}>Not a direct image URL</Text>
                    </View>
                  ) : (
                    <Image source={{ uri: campaignSocialImage }} style={styles.mockImageIg} resizeMode="cover" onError={() => setImageLoadError(true)} />
                  )
                ) : (
                  <View style={styles.mockImagePlaceholderIg}>
                    <Ionicons name="image-outline" size={40} color={colors.text.muted} />
                  </View>
                )}
                <View style={styles.mockActionsIg}>
                  <View style={{ flexDirection: 'row', gap: Spacing.airy }}>
                    <Ionicons name="heart-outline" size={22} color="#262626" />
                    <Ionicons name="chatbubble-outline" size={22} color="#262626" />
                    <Ionicons name="paper-plane-outline" size={22} color="#262626" />
                  </View>
                  <Ionicons name="bookmark-outline" size={22} color="#262626" />
                </View>
                <Text style={styles.mockLikesIg}>1 like</Text>
                <Text style={styles.mockCaptionIg} numberOfLines={3}>
                  <Text style={{ fontWeight: '600' }}>shekhar_bandhu_official </Text>
                  {form.content || 'Write your campaign content message to preview here...'}
                </Text>
              </View>
            )}

            {previewPlatform === 'google' && (
              <View style={styles.googleMockCard}>
                <View style={styles.googleMockHeader}>
                  <StatusPill  label={<>Sponsored</>} textStyle={styles.googleAdBadgeText} />
                  <Text style={styles.googleMockUrl} numberOfLines={1}>https://www.shekharbandhu.com/products</Text>
                </View>
                <Text style={styles.googleMockTitle} numberOfLines={1}>
                  Shekhar Bandhu Aushadhalaya - Ayurvedic Medicine
                </Text>
                <Text style={styles.googleMockDesc} numberOfLines={3}>
                  {form.content || 'Experience the purity of traditional wellness formulas. Certified natural ingredients, direct shipping nationwide. Order online now.'}
                </Text>
              </View>
            )}

            {previewPlatform === 'email' && (
              <View style={styles.emailMockCard}>
                <View style={styles.emailMockHeader}>
                  <Text style={styles.emailMockLabel} numberOfLines={1}>From: Shekhar Bandhu &lt;info@shekharbandhu.com&gt;</Text>
                  <Text style={styles.emailMockLabel} numberOfLines={1}>Subject: Monsoon Wellness Special - 15% Off</Text>
                </View>
                <ScrollView style={styles.emailMockBody} nestedScrollEnabled>
                  <Text style={styles.emailMockLogo}>SHEKHAR BANDHU</Text>
                  {campaignSocialImage ? (
                    imageLoadError ? (
                      <View style={[styles.emailMockImage, { backgroundColor: '#f5f5f5', alignItems: 'center', justifyContent: 'center', gap: Spacing.tight }]}>
                        <Ionicons name="warning-outline" size={20} color={colors.warning} />
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted, textAlign: 'center', paddingHorizontal: Spacing.compact }}>Not a direct image URL</Text>
                      </View>
                    ) : (
                      <Image source={{ uri: campaignSocialImage }} style={styles.emailMockImage} resizeMode="cover" onError={() => setImageLoadError(true)} />
                    )
                  ) : null}
                  <Text style={styles.emailMockContentText}>
                    {form.content || 'Experience the purity of traditional wellness formulas. Certified natural ingredients, direct shipping nationwide. Order online now.'}
                  </Text>
                  <View style={styles.emailMockBtn}>
                    <Text style={styles.emailMockBtnText}>Shop Now</Text>
                  </View>
                </ScrollView>
              </View>
            )}

            {previewPlatform === 'sms' && (
              <View style={styles.smsMockCard}>
                <View style={styles.smsHeader}>
                  <View style={styles.smsAvatar}>
                    <Ionicons name="person" size={14} color="#8e8e93" />
                  </View>
                  <Text style={styles.smsSender}>Shekhar Bandhu</Text>
                </View>
                <View style={styles.smsBubble}>
                  <Text style={styles.smsText}>
                    {form.content || 'Experience the purity of traditional wellness formulas. Certified natural ingredients, direct shipping nationwide. Order online now.'}
                  </Text>
                  <Text style={styles.smsTime}>Just now</Text>
                </View>
              </View>
            )}
          </ScrollView>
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
              {detailCampaign.targetAudience ? <DetailRow label="Target Audience" value={detailCampaign.targetAudience} /> : null}
              {detailCampaign.content ? <DetailRow label="Content" value={detailCampaign.content} /> : null}
              {detailCampaign.notes ? <DetailRow label="Notes" value={detailCampaign.notes} /> : null}
              {detailCampaign.createdBy ? <DetailRow label="Created By" value={detailCampaign.createdBy.name} /> : null}
              {detailCampaign.launchedAt ? <DetailRow label="Launched At" value={formatDate(detailCampaign.launchedAt)} /> : null}

              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginTop: Spacing.md, marginBottom: Spacing.sm }}>Analytics</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                {[
                  { label: 'Impressions', value: detailCampaign.analytics.impressions },
                  { label: 'Clicks', value: detailCampaign.analytics.clicks },
                  { label: 'Leads', value: detailCampaign.analytics.leads },
                  { label: 'Conversions', value: detailCampaign.analytics.conversions },
                  { label: 'Revenue', value: formatCurrency(detailCampaign.analytics.revenue) },
                ].map(a => (
                  <View key={a.label} style={{ backgroundColor: colors.bg.secondary, borderRadius: Radius.md, padding: Spacing.compact, minWidth: 100, flex: 1 }}>
                    <Text style={{ ...Typography.h3, fontWeight: '600', color: colors.text.primary }}>{a.value}</Text>
                    <Text style={{ ...Typography.eyebrow, color: colors.text.muted, fontWeight: '600' }}>{a.label}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>
            <View style={styles.modalFooter}>
              {perm.can('campaign:edit') && (
                <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.warning }]} onPress={() => { const c = detailCampaign; setDetailCampaign(null); openEditModal(c); }}>
                  <Text style={styles.submitBtnText}>Edit</Text>
                </TouchableOpacity>
              )}
              {perm.can('campaign:delete') && (
                <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.danger }]} onPress={() => { handleDelete(detailCampaign._id, detailCampaign.name); setDetailCampaign(null); }}>
                  <Text style={styles.submitBtnText}>Delete</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setDetailCampaign(null)}>
                <Text style={styles.cancelBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </AppModal>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', paddingVertical: Spacing.tight, borderBottomWidth: 1, borderBottomColor: colors.border + '50' }}>
      <Text style={{ ...Typography.bodySm, flex: 0.35, fontWeight: '600', color: colors.text.secondary }}>{label}</Text>
      <Text style={{ ...Typography.bodySm, flex: 0.65, color: colors.text.primary }}>{value}</Text>
    </View>
  );
}
