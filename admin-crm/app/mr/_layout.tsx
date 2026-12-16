import { Typography, Spacing, Semibold } from '../../constants/theme';
import { Tabs, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useWorkspaceProfile } from '../../utils/useWorkspaceProfile';
import { usePermission } from '../../utils/permissions';
import { resolveHomePath } from '../../utils/workspaceProfile';
import { useTheme } from '../../utils/themeContext';
import UnauthorizedScreen from '../../components/UnauthorizedScreen';

export default function MrLayout() {
  const { profile, enabled } = useWorkspaceProfile();
  const { can } = usePermission();
  const { colors } = useTheme();

  if (!enabled || profile !== 'mr') return <Redirect href={resolveHomePath(profile)} />;
  if (!can('mr:view')) return <UnauthorizedScreen requiredPermission="mr:view" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.text.secondary,
        tabBarStyle: {
          backgroundColor: colors.bg.card,
          borderTopColor: colors.border,
          height: 64,
          paddingBottom: Spacing.sm,
          paddingTop: Spacing.sm,
        },
        tabBarLabelStyle: { ...Typography.caption, ...Semibold },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'My Day',
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'today' : 'today-outline'} size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="visits"
        options={{
          title: 'Visits',
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'walk' : 'walk-outline'} size={size} color={color} />,
        }}
      />
      <Tabs.Screen name="visits/new" options={{ href: null }} />
      <Tabs.Screen
        name="doctors"
        options={{
          title: 'Doctors',
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'medkit' : 'medkit-outline'} size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'ellipsis-horizontal-circle' : 'ellipsis-horizontal-circle-outline'} size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
