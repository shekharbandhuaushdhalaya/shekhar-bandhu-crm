import { Campaign } from '../../utils/api';

const FALLBACK_POST_IMAGE = 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=600&q=80';
const EMPTY_METRICS = { reach: '0', clicks: '0', likes: 0, comments: 0 };

/**
 * `models/Campaign.js` stores no image, per-platform selection or engagement
 * metrics, so every field below that is not derived from the campaign itself is
 * a display placeholder.
 */
export const toSocialPosts = (items: Campaign[]) => items
  .filter(campaign => campaign.platform === 'social_media' || campaign.content)
  .map(campaign => ({
    id: campaign._id,
    text: campaign.content || campaign.notes || campaign.name || 'Ayurvedic Wellness Campaign',
    image: FALLBACK_POST_IMAGE,
    platforms: ['facebook', 'instagram'],
    status: campaign.status ? campaign.status.charAt(0).toUpperCase() + campaign.status.slice(1) : 'Active',
    publishedAt: campaign.startDate || campaign.createdAt || new Date().toISOString(),
    metrics: EMPTY_METRICS,
  }));

export type SocialPost = ReturnType<typeof toSocialPosts>[number];
export const PLATFORM_LABELS: Record<Campaign['platform'], string> = {
  social_media: 'Social Media',
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  google: 'Google Ads',
  other: 'Other',
};
