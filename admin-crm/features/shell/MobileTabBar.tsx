import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { AppText as Text } from '../../components/AppText';
import { useTheme, useStyles } from '../../utils/themeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createStyles } from './shellStyles';

export type MobileTabConfig = { name: string; label: string; outline: string; filled: string; permission?: string };

export const MOBILE_TAB_CONFIG: readonly MobileTabConfig[] = [
  { name: 'index', label: 'Dashboard', outline: 'grid-outline', filled: 'grid' },
  { name: 'orders', label: 'Orders', outline: 'cart-outline', filled: 'cart' },
  { name: 'sales-workspace', label: 'Sales', outline: 'options-outline', filled: 'options' },
  { name: 'mr-my-day', label: 'My Day', outline: 'today-outline', filled: 'today', permission: 'mr:view' },
] as const;

export function MobileTabBar({ state, navigation, onMore, permissions }: BottomTabBarProps & {
  onMore: () => void;
  permissions?: string[] | null;
}) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const insets = useSafeAreaInsets();
  const can = (permission?: string) => !permission || (permissions && (permissions.includes('*') || permissions.includes(permission)));
  const visibleTabs = MOBILE_TAB_CONFIG.filter((tab) => can(tab.permission));

  return (
    <View style={[styles.mobileTabBar, { height: 56 + insets.bottom, paddingBottom: insets.bottom }]}> 
      {visibleTabs.map((tab) => {
        const routeIndex = state.routes.findIndex(route => route.name === tab.name);
        if (routeIndex < 0) return null;
        const route = state.routes[routeIndex];
        const focused = state.index === routeIndex;
        const descriptor = state.routes[routeIndex] ? state.routes[routeIndex].key : route.key;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: descriptor, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
        };
        return (
          <TouchableOpacity
            key={tab.name}
            style={styles.mobileTabItem}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: focused }}
          >
            <Ionicons name={(focused ? tab.filled : tab.outline) as keyof typeof Ionicons.glyphMap} size={21} color={focused ? colors.primary : colors.text.secondary} />
            <Text style={[styles.mobileTabLabel, { color: focused ? colors.primary : colors.text.secondary }]}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity
        style={styles.mobileTabItem}
        onPress={onMore}
        accessibilityRole="button"
        accessibilityLabel="More navigation"
      >
        <Ionicons name="ellipsis-horizontal-outline" size={21} color={colors.text.secondary} />
        <Text style={[styles.mobileTabLabel, { color: colors.text.secondary }]}>More</Text>
      </TouchableOpacity>
    </View>
  );
}
