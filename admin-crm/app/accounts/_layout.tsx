import { Stack, Redirect } from 'expo-router';
import { useWorkspaceProfile } from '../../utils/useWorkspaceProfile';
import { usePermission } from '../../utils/permissions';
import { resolveHomePath } from '../../utils/workspaceProfile';
import UnauthorizedScreen from '../../components/UnauthorizedScreen';

export default function AccountsLayout() {
  const { profile, enabled } = useWorkspaceProfile();
  const { can } = usePermission();

  if (!enabled || profile !== 'accounts') return <Redirect href={resolveHomePath(profile)} />;
  if (!can('payment:view') && !can('report:view')) return <UnauthorizedScreen requiredPermission="payment:view" />;

  return <Stack screenOptions={{ headerShown: false }} />;
}
