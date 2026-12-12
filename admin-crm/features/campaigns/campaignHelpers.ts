import { Campaign } from '../../utils/api';

export const toSocialPosts = (items: Campaign[]) => items
  .filter((campaign: any) => campaign.platform === 'social_media' || campaign.content)
  .map((campaign: any) => ({
    id: campaign._id || campaign.id,
    text: campaign.content || campaign.notes || campaign.name || 'Ayurvedic Wellness Campaign',
    image: campaign.imageUrl || 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=600&q=80',
    platforms: campaign.selectedPlatforms ? Object.keys(campaign.selectedPlatforms).filter(key => campaign.selectedPlatforms[key]) : ['facebook', 'instagram'],
    status: campaign.status ? campaign.status.charAt(0).toUpperCase() + campaign.status.slice(1) : 'Active',
    publishedAt: campaign.startDate || campaign.createdAt || new Date().toISOString(),
    metrics: campaign.metrics || { reach: '0', clicks: '0', likes: 0, comments: 0 },
  }));
export const PLATFORM_LABELS: Record<string, string> = {
  social_media: 'Social Media',
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  google: 'Google Ads',
  other: 'Other',
};
