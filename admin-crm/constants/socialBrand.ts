import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Third-party brand colours. They are deliberately outside the app palette:
// a Facebook chip has to look like Facebook in every theme.
export type SocialPlatformId = 'facebook' | 'instagram' | 'linkedin' | 'whatsapp' | 'google' | 'email' | 'sms';

export const SOCIAL_PLATFORMS: Record<SocialPlatformId, { name: string; icon: IconName; color: string }> = {
  facebook: { name: 'Facebook', icon: 'logo-facebook', color: '#1877F2' },
  instagram: { name: 'Instagram', icon: 'logo-instagram', color: '#E1306C' },
  linkedin: { name: 'LinkedIn', icon: 'logo-linkedin', color: '#0A66C2' },
  whatsapp: { name: 'WhatsApp', icon: 'logo-whatsapp', color: '#25D366' },
  google: { name: 'Google', icon: 'logo-google', color: '#EA4335' },
  email: { name: 'Email', icon: 'mail-outline', color: '#5A544D' },
  sms: { name: 'SMS', icon: 'chatbox-ellipses', color: '#25D366' },
};

// Accent used for a campaign platform in charts and row markers. `social_media`
// covers every social network the analytics endpoint groups together.
export const PLATFORM_ACCENT: Record<string, string> = {
  social_media: SOCIAL_PLATFORMS.facebook.color,
  facebook: SOCIAL_PLATFORMS.facebook.color,
  instagram: SOCIAL_PLATFORMS.instagram.color,
  google: SOCIAL_PLATFORMS.google.color,
  whatsapp: SOCIAL_PLATFORMS.whatsapp.color,
  linkedin: SOCIAL_PLATFORMS.linkedin.color,
  email: SOCIAL_PLATFORMS.email.color,
  sms: SOCIAL_PLATFORMS.sms.color,
  other: '#8A8178',
};

// Which accounts the firm has linked. Replace with the settings payload once
// social accounts are connected per firm instead of per install.
export const CONNECTED_SOCIAL_PLATFORMS: Record<string, boolean> = {
  facebook: true,
  instagram: true,
  linkedin: false,
  whatsapp: true,
};

// Chrome of the platform mockups in the campaign preview. These copy each
// platform's own UI on purpose and must not follow the app theme.
export const PLATFORM_PREVIEW = {
  facebook: { surface: '#FFFFFF', border: '#E4E6EB', text: '#050505', muted: '#65676B', subtle: '#8F9296', canvas: '#F0F2F5', divider: '#CED0D4' },
  instagram: { surface: '#FFFFFF', border: '#DBDBDB', text: '#262626', placeholder: '#FAFAFA' },
  google: { surface: '#FFFFFF', border: '#DADCE0', text: '#202124', link: '#1A0DAB', body: '#4D5156', chip: '#F1F3F4' },
  email: { surface: '#FFFFFF', border: '#E0E0E0', header: '#F5F5F5', label: '#444444', body: '#333333' },
  sms: { surface: '#F4F4F7', border: '#D1D1D6', bubble: '#E5E5EA', text: '#000000', muted: '#8E8E93' },
} as const;
