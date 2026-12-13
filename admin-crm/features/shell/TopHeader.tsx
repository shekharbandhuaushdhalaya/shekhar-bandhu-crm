import { memo } from 'react';
import { View, Image, DeviceEventEmitter, useWindowDimensions } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { StatusPill } from '../../components/WorkspacePrimitives';
import { Spacing } from '../../constants/theme';
import { useTheme, useStyles } from '../../utils/themeContext';
import type { UserProfile } from '../../utils/auth';
import { getRouteTitle } from '../../constants/routes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WorkspaceSwitcher from '../../components/WorkspaceSwitcher';
import { createStyles } from './shellStyles';

export const TopHeader = memo(function TopHeader({ user, toggleSidebar }: { user: UserProfile; toggleSidebar?: () => void }) {
  const { colors } = useTheme();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const styles = useStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();

  const pageName = getRouteTitle(pathname);

  const roleColors: { [key: string]: string } = {
    admin: colors.danger,
    manager: colors.warning,
    agent: colors.success
  };

  return (
    <View style={[
      styles.topHeader, 
      { 
        paddingLeft: Spacing.xxl,
        paddingTop: isDesktop ? 0 : insets.top,
        height: isDesktop ? 64 : 64 + insets.top
      }
    ]}>
      {/* Left section: Logo & Page Name */}
      <View style={styles.rowCenterHeight100Fill}>
        {!isDesktop && (
        <View style={[
          styles.headerBrand,
          {
            width: isDesktop ? 240 : 'auto',
            justifyContent: isDesktop ? 'center' : 'flex-start',
            paddingHorizontal: isDesktop ? 16 : 0,
            height: '100%',
          }
        ]}>
          {!isDesktop && toggleSidebar && (
            <TouchableOpacity onPress={toggleSidebar} style={styles.hamburgerBtn} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Open navigation menu">
              <Ionicons name="menu-outline" size={24} color={colors.text.primary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            onPress={() => router.push('/')} 
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Go to dashboard"
            style={styles.rowCenterSm}
          >
            <Image 
              source={require('../../assets/logo.png')} 
              style={styles.width36Height36BorderRadiusXs}
              resizeMode="contain"
            />
          </TouchableOpacity>
          {!isDesktop && pageName ? (
            <View style={styles.maxWidth190}>
              <WorkspaceSwitcher />
            </View>
          ) : null}
        </View>
        )}

        {isDesktop && pageName ? (
          <View style={styles.paddingHorizontalComfortable}>
            <WorkspaceSwitcher />
          </View>
        ) : null}
      </View>

      {/* Right Controls */}
      <View style={styles.headerControls}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => DeviceEventEmitter.emit('open_global_search')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Global search">
          <Ionicons name="search" size={18} color={colors.text.secondary} />
        </TouchableOpacity>

        {/* User Card */}
        <TouchableOpacity style={styles.headerUser} onPress={() => router.push('/profile')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`Open profile for ${user.name}`}>
          <View style={[styles.headerAvatar, { borderColor: roleColors[user.role] || colors.text.muted }]}>
            <Text style={styles.headerAvatarText}>{user.name.charAt(0)}</Text>
          </View>
          {isDesktop && (
            <View style={styles.headerUserInfo}>
              <Text style={styles.headerUserName} numberOfLines={1}>{user.name}</Text>
              <StatusPill  label={<>
                  {user.role.toUpperCase()}
                </>} textStyle={[styles.roleText, { color: roleColors[user.role] || colors.text.muted }]} accessibilityLabel={`Role: ${user.role}`} />
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
});

// Sidebar extracted to components/Sidebar.tsx
