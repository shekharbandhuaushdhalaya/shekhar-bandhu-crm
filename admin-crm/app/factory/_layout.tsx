import { Typography, Spacing, Semibold } from '../../constants/theme';
import { Tabs, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useWorkspaceProfile } from '../../utils/useWorkspaceProfile';
import { usePermission } from '../../utils/permissions';
import { resolveHomePath } from '../../utils/workspaceProfile';
import { useTheme } from '../../utils/themeContext';
import UnauthorizedScreen from '../../components/UnauthorizedScreen';

export default function FactoryLayout() {
  const { profile, enabled } = useWorkspaceProfile();
  const { can } = usePermission();
  const { colors } = useTheme();

  if (!enabled || profile !== 'factory') return <Redirect href={resolveHomePath(profile)} />;
  if (!can('manufacturing:view')) return <UnauthorizedScreen requiredPermission="manufacturing:view" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.text.secondary,
        tabBarStyle: {
          backgroundColor: colors.bg.card,
          borderTopColor: colors.border,
          height: 72,
          paddingBottom: Spacing.md,
          paddingTop: Spacing.sm,
        },
        tabBarLabelStyle: { ...Typography.bodySm, ...Semibold },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'My tasks',
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'clipboard' : 'clipboard-outline'} size={size + 2} color={color} />,
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scan',
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'scan' : 'scan-outline'} size={size + 2} color={color} />,
        }}
      />
      <Tabs.Screen name="batch/[id]" options={{ href: null }} />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? 'ellipsis-horizontal-circle' : 'ellipsis-horizontal-circle-outline'} size={size + 2} color={color} />,
        }}
      />
    </Tabs>
  );
}
