import { useAuth } from './auth';
import { normalizeWorkspaceProfile, type WorkspaceProfile } from './workspaceProfile';

export function useWorkspaceProfile(): { profile: WorkspaceProfile; enabled: boolean } {
  const { user } = useAuth();
  const enabled = user?.workspacesEnabled === true;
  return {
    profile: enabled ? normalizeWorkspaceProfile(user?.workspaceProfile) : 'office',
    enabled,
  };
}
