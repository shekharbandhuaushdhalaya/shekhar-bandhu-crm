import { memo } from 'react';
import { View, Image, useWindowDimensions } from 'react-native';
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
import { createStyles } from './shellStyles';
import * as appEvents from '../../utils/appEvents';

// The palette answers to Command-K on a Mac and Control-K everywhere else, and the
// keycap has to say which one this desk uses.
const SEARCH_SHORTCUT_LABEL = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || '') ? '⌘K' : 'Ctrl K';

export const TopHeader = memo(function TopHeader({ user, toggleSidebar }: { user: UserProfile; toggleSidebar?: () => void }) {
  const { colors } = useTheme();
  const { width: winWidth } = useWindowDimensions();
  const isDesktop = winWidth > 768;
  const styles = useStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();

  // The title is a label, not a menu: the pages of the workspace are the pill row
  // under this header, so a caret here would be a second way to do one thing.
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
      <View style={styles.headerInner}>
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
            style={styles.rowCenterTight}
          >
            <Image 
              source={require('../../assets/logo.png')} 
              style={styles.brandLogo}
              resizeMode="contain"
            />
          </TouchableOpacity>
          {!isDesktop && pageName ? (
            <View style={styles.maxWidth190}>
              <Text style={styles.pageTitle} numberOfLines={1}>{pageName}</Text>
            </View>
          ) : null}
        </View>
        )}

        {isDesktop && pageName ? (
          <View style={styles.paddingHorizontalComfortable}>
            <Text style={styles.pageTitle} numberOfLines={1}>{pageName}</Text>
          </View>
        ) : null}
      </View>

      {/* Search holds the middle of the bar, whatever the title or the user card measure. */}
      {isDesktop ? (
        <View style={styles.headerSearchCenter} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.searchTrigger}
            onPress={() => appEvents.emit('open_global_search')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Search everything, Command K"
          >
            <Ionicons name="search" size={16} color={colors.text.muted} />
            <Text style={styles.searchTriggerText}>Search</Text>
            <View style={styles.searchKeycap}><Text style={styles.searchKeycapText}>{SEARCH_SHORTCUT_LABEL}</Text></View>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Right Controls */}
      <View style={styles.headerControls}>
        {isDesktop ? null : (
          <TouchableOpacity style={styles.headerBtn} onPress={() => appEvents.emit('open_global_search')} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Global search">
            <Ionicons name="search" size={18} color={colors.text.secondary} />
          </TouchableOpacity>
        )}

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
