import React, { useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { Spacing } from '../../constants/theme';
import { PLATFORM_PREVIEW, SOCIAL_PLATFORMS } from '../../constants/socialBrand';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createStyles } from './campaignPreviewStyles';

export type PreviewPlatform = 'facebook' | 'instagram' | 'google' | 'email' | 'sms';

/** The platform mock-up shown beside the campaign form while it is being written. */
export function CampaignPreviewPane({
  content,
  imageUri,
  platform,
  onSelectPlatform,
}: {
  content: string;
  imageUri: string;
  platform: PreviewPlatform;
  onSelectPlatform: (platform: PreviewPlatform) => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  // The flag belongs to the image it failed on, so a new uri clears it without an
  // effect: it is derived, not synchronised.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const imageLoadError = failedUri === imageUri;

  return (
    <ScrollView style={styles.previewPane} contentContainerStyle={{ gap: Spacing.md }}>
      <View style={styles.previewToggleRow}>
        <Text style={styles.bodySmStrong}>Live platform preview</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previewPillsStrip} contentContainerStyle={styles.previewPills}>
          <TouchableOpacity 
            style={[styles.previewPill, platform === 'facebook' && styles.previewPillActive]}
            onPress={() => onSelectPlatform('facebook')}
          >
            <Ionicons name="logo-facebook" size={12} color={platform === 'facebook' ? SOCIAL_PLATFORMS.facebook.color : colors.text.secondary} />
            <Text style={[styles.previewPillText, platform === 'facebook' && { color: SOCIAL_PLATFORMS.facebook.color }]}>Facebook</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.previewPill, platform === 'instagram' && styles.previewPillActive]}
            onPress={() => onSelectPlatform('instagram')}
          >
            <Ionicons name="logo-instagram" size={12} color={platform === 'instagram' ? SOCIAL_PLATFORMS.instagram.color : colors.text.secondary} />
            <Text style={[styles.previewPillText, platform === 'instagram' && { color: SOCIAL_PLATFORMS.instagram.color }]}>Instagram</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.previewPill, platform === 'google' && styles.previewPillActive]}
            onPress={() => onSelectPlatform('google')}
          >
            <Ionicons name="logo-google" size={12} color={platform === 'google' ? SOCIAL_PLATFORMS.google.color : colors.text.secondary} />
            <Text style={[styles.previewPillText, platform === 'google' && { color: SOCIAL_PLATFORMS.google.color }]}>Google ad</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.previewPill, platform === 'email' && styles.previewPillActive]}
            onPress={() => onSelectPlatform('email')}
          >
            <Ionicons name="mail" size={12} color={platform === 'email' ? colors.primary : colors.text.secondary} />
            <Text style={[styles.previewPillText, platform === 'email' && { color: colors.primary }]}>Email</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.previewPill, platform === 'sms' && styles.previewPillActive]}
            onPress={() => onSelectPlatform('sms')}
          >
            <Ionicons name="chatbox-ellipses" size={12} color={platform === 'sms' ? SOCIAL_PLATFORMS.sms.color : colors.text.secondary} />
            <Text style={[styles.previewPillText, platform === 'sms' && { color: SOCIAL_PLATFORMS.sms.color }]}>SMS</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {platform === 'facebook' && (
        <View style={styles.fbMockCard}>
          <View style={styles.mockHeader}>
            <Image source={require('../../assets/logo.png')} style={styles.mockAvatar} />
            <View style={styles.mockUserInfo}>
              <Text style={styles.mockProfileName}>Shekhar Bandhu Aushadhalaya</Text>
              <View style={styles.mockTimeRow}>
                <Text style={styles.mockTime}>Just now</Text>
                <Ionicons name="earth" size={12} color={PLATFORM_PREVIEW.facebook.subtle} />
              </View>
            </View>
            <Ionicons name="ellipsis-horizontal" size={16} color={PLATFORM_PREVIEW.facebook.muted} />
          </View>
          <Text style={styles.mockText}>
            {content || 'Write your campaign content message to preview here...'}
          </Text>
          {imageUri ? (
            imageLoadError ? (
              <View style={[styles.previewCanvas, { backgroundColor: PLATFORM_PREVIEW.facebook.canvas }]}>
                <Ionicons name="warning-outline" size={20} color={colors.warning} />
                <Text style={styles.centeredCaption}>Not a direct image URL</Text>
              </View>
            ) : (
              <Image source={{ uri: imageUri }} style={styles.mockImage} resizeMode="cover" onError={() => setFailedUri(imageUri)} />
            )
          ) : null}
          <View style={styles.mockStatsRow}>
            <View style={styles.inlineRow}>
              <View style={[styles.platformDot, { backgroundColor: SOCIAL_PLATFORMS.facebook.color }]}>
                <Ionicons name="thumbs-up" size={10} color={colors.onPrimary} />
              </View>
              <Text style={styles.mockStatsText}>1</Text>
            </View>
            <Text style={styles.mockStatsText}>0 comments • 0 shares</Text>
          </View>
          <View style={styles.mockActionsRow}>
            <View style={styles.mockActionBtn}>
              <Ionicons name="thumbs-up-outline" size={16} color={PLATFORM_PREVIEW.facebook.muted} />
              <Text style={styles.mockActionText}>Like</Text>
            </View>
            <View style={styles.mockActionBtn}>
              <Ionicons name="chatbubble-outline" size={16} color={PLATFORM_PREVIEW.facebook.muted} />
              <Text style={styles.mockActionText}>Comment</Text>
            </View>
            <View style={styles.mockActionBtn}>
              <Ionicons name="share-social-outline" size={16} color={PLATFORM_PREVIEW.facebook.muted} />
              <Text style={styles.mockActionText}>Share</Text>
            </View>
          </View>
        </View>
      )}

      {platform === 'instagram' && (
        <View style={styles.igMockCard}>
          <View style={styles.mockHeader}>
            <Image source={require('../../assets/logo.png')} style={styles.mockAvatar} />
            <View style={styles.mockUserInfo}>
              <Text style={styles.mockProfileName}>shekhar_bandhu_official</Text>
              <Text style={styles.mockLocation}>Sponsored</Text>
            </View>
            <Ionicons name="ellipsis-horizontal" size={16} color={PLATFORM_PREVIEW.instagram.text} />
          </View>
          {imageUri ? (
            imageLoadError ? (
              <View style={[styles.mockImagePlaceholderIg, { gap: Spacing.sm }]}>
                <Ionicons name="warning-outline" size={24} color={colors.warning} />
                <Text style={styles.previewNotice}>Not a direct image URL</Text>
              </View>
            ) : (
              <Image source={{ uri: imageUri }} style={styles.mockImageIg} resizeMode="cover" onError={() => setFailedUri(imageUri)} />
            )
          ) : (
            <View style={styles.mockImagePlaceholderIg}>
              <Ionicons name="image-outline" size={40} color={colors.text.muted} />
            </View>
          )}
          <View style={styles.mockActionsIg}>
            <View style={styles.mockActionRow}>
              <Ionicons name="heart-outline" size={22} color={PLATFORM_PREVIEW.instagram.text} />
              <Ionicons name="chatbubble-outline" size={22} color={PLATFORM_PREVIEW.instagram.text} />
              <Ionicons name="paper-plane-outline" size={22} color={PLATFORM_PREVIEW.instagram.text} />
            </View>
            <Ionicons name="bookmark-outline" size={22} color={PLATFORM_PREVIEW.instagram.text} />
          </View>
          <Text style={styles.mockLikesIg}>1 like</Text>
          <Text style={styles.mockCaptionIg} numberOfLines={3}>
            <Text style={styles.boldInline}>shekhar_bandhu_official </Text>
            {content || 'Write your campaign content message to preview here...'}
          </Text>
        </View>
      )}

      {platform === 'google' && (
        <View style={styles.googleMockCard}>
          <View style={styles.googleMockHeader}>
            <StatusPill  label={<>Sponsored</>} textStyle={styles.googleAdBadgeText} />
            <Text style={styles.googleMockUrl} numberOfLines={1}>https://www.shekharbandhu.com/products</Text>
          </View>
          <Text style={styles.googleMockTitle} numberOfLines={1}>
            Shekhar Bandhu Aushadhalaya - Ayurvedic Medicine
          </Text>
          <Text style={styles.googleMockDesc} numberOfLines={3}>
            {content || 'Experience the purity of traditional wellness formulas. Certified natural ingredients, direct shipping nationwide. Order online now.'}
          </Text>
        </View>
      )}

      {platform === 'email' && (
        <View style={styles.emailMockCard}>
          <View style={styles.emailMockHeader}>
            <Text style={styles.emailMockLabel} numberOfLines={1}>From: Shekhar Bandhu &lt;info@shekharbandhu.com&gt;</Text>
            <Text style={styles.emailMockLabel} numberOfLines={1}>Subject: Monsoon Wellness Special - 15% Off</Text>
          </View>
          <ScrollView style={styles.emailMockBody} nestedScrollEnabled>
            <Text style={styles.emailMockLogo}>SHEKHAR BANDHU</Text>
            {imageUri ? (
              imageLoadError ? (
                <View style={[styles.emailMockImage, { backgroundColor: PLATFORM_PREVIEW.email.header, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm }]}>
                  <Ionicons name="warning-outline" size={20} color={colors.warning} />
                  <Text style={styles.mockImageNotice}>Not a direct image URL</Text>
                </View>
              ) : (
                <Image source={{ uri: imageUri }} style={styles.emailMockImage} resizeMode="cover" onError={() => setFailedUri(imageUri)} />
              )
            ) : null}
            <Text style={styles.emailMockContentText}>
              {content || 'Experience the purity of traditional wellness formulas. Certified natural ingredients, direct shipping nationwide. Order online now.'}
            </Text>
            <View style={styles.emailMockBtn}>
              <Text style={styles.emailMockBtnText}>Shop now</Text>
            </View>
          </ScrollView>
        </View>
      )}

      {platform === 'sms' && (
        <View style={styles.smsMockCard}>
          <View style={styles.smsHeader}>
            <View style={styles.smsAvatar}>
              <Ionicons name="person" size={14} color={PLATFORM_PREVIEW.sms.muted} />
            </View>
            <Text style={styles.smsSender}>Shekhar Bandhu</Text>
          </View>
          <View style={styles.smsBubble}>
            <Text style={styles.smsText}>
              {content || 'Experience the purity of traditional wellness formulas. Certified natural ingredients, direct shipping nationwide. Order online now.'}
            </Text>
            <Text style={styles.smsTime}>Just now</Text>
          </View>
        </View>
      )}
    </ScrollView>
  );
}
