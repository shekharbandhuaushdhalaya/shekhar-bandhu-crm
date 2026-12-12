import { PressableOpacity as TouchableOpacity } from './PressableOpacity';
import { AppText as Text } from './AppText';
import React from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useTheme, useStyles } from '../utils/themeContext';
import { Radius, Shadows, Spacing, Typography, LightColors, withAlpha } from '../constants/theme';

interface Props {
  title?: string;
  description?: string;
  requiredPermission?: string;
}

export default function UnauthorizedScreen({
  title = "Sacred Chamber Restricted",
  description = "Your account role does not hold the required permissions to enter this section.",
  requiredPermission,
}: Props) {
  const { colors } = useTheme();
  const themed = useStyles(createThemedStyles);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isDesktop = width > 768;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg.primary }]}>
      <View style={[styles.cardContainer, { backgroundColor: colors.bg.card, borderColor: colors.border }]}>
        
        {/* Sacred Shield Lock SVG */}
        <Svg width={100} height={100} viewBox="0 0 100 100" fill="none">
          <Defs>
            <LinearGradient id="shieldGrad" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor={colors.danger} />
              <Stop offset="100%" stopColor={withAlpha(colors.danger, 0.702)} />
            </LinearGradient>
            <LinearGradient id="goldLockGrad" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor={colors.warning} />
              <Stop offset="100%" stopColor={withAlpha(colors.warning, 0.702)} />
            </LinearGradient>
          </Defs>

          <Circle cx="50" cy="50" r="46" fill={withAlpha(colors.danger, 0.071)} />
          <Path d="M50 20L75 30V50C75 66.5 64.3 81.3 50 86C35.7 81.3 25 66.5 25 50V30L50 20Z" fill="url(#shieldGrad)" />
          
          {/* Gold Lock Icon */}
          <Rect x="42" y="50" width="16" height="14" rx="2" fill="url(#goldLockGrad)" />
          <Path d="M45 50V43C45 40.2386 47.2386 38 50 38C52.7614 38 55 40.2386 55 43V50" stroke="url(#goldLockGrad)" strokeWidth="2.5" strokeLinecap="round" />
          <Circle cx="50" cy="56" r="1.5" fill="#ffffff" />
        </Svg>

        {/* Status Badge */}
        <View style={[styles.badge, { backgroundColor: withAlpha(colors.danger, 0.082), borderColor: withAlpha(colors.danger, 0.251) }]}>
          <Ionicons name="shield-outline" size={14} color={colors.danger} />
          <Text style={[styles.badgeText, { color: colors.danger }]}>401 — ELEVATED ACCESS REQUIRED</Text>
        </View>

        {/* Title & Description */}
        <Text style={[styles.title, { color: colors.text.primary }]}>{title}</Text>
        <Text style={[styles.description, { color: colors.text.secondary }]}>{description}</Text>

        {requiredPermission && (
          <View style={[styles.permPill, { backgroundColor: colors.bg.secondary, borderColor: colors.border }]}>
            <Text style={themed.permLabel}>Required Permission Badge:</Text>
            <Text style={themed.permValue}>{requiredPermission}</Text>
          </View>
        )}

        {/* Action Buttons */}
        <View style={[styles.btnRow, { flexDirection: isDesktop ? 'row' : 'column' }]}>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.replace('/')}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-back" size={18} color={colors.onPrimary} />
            <Text style={styles.primaryBtnText}>Return to Safe Sanctuary</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.secondaryBtn, { borderColor: colors.border }]}
            onPress={() => router.push('/profile')}
            activeOpacity={0.8}
          >
            <Ionicons name="person-outline" size={18} color={colors.text.primary} />
            <Text style={[styles.secondaryBtnText, { color: colors.text.primary }]}>View My Profile</Text>
          </TouchableOpacity>
        </View>

      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xxl,
  },
  cardContainer: {
    width: '100%',
    maxWidth: 520,
    borderRadius: Radius.xl || 24,
    borderWidth: 1,
    padding: Spacing.xxxl || 24,
    alignItems: 'center',
    ...Shadows.card, 
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.xl,
    borderWidth: 1,
    marginTop: Spacing.lg,
    marginBottom: 10,
  },
  badgeText: { ...Typography.caption },
  title: { ...Typography.h1, fontWeight: '600', textAlign: 'center', marginBottom: Spacing.sm },
  description: { ...Typography.bodySm, textAlign: 'center', maxWidth: 420, marginBottom: Spacing.lg },
  permPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
    marginBottom: 20,
  },
  btnRow: {
    width: '100%',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: Radius.md || 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  primaryBtnText: { ...Typography.bodySm, color: '#ffffff', fontWeight: '600' },
  secondaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: Radius.md || 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  secondaryBtnText: { ...Typography.bodySm, fontWeight: '600' },
});

const createThemedStyles = (colors: typeof LightColors) => StyleSheet.create({
  permLabel: { ...Typography.caption, color: colors.text.muted },
  permValue: { ...Typography.caption, color: colors.primary },
});
