import { useState, useEffect, useCallback } from 'react';
import { api } from './api';
import { useAuth } from './auth';
import type { Permission } from './permissionKeys';

export type PermissionApi = ReturnType<typeof usePermission>;

export function usePermission() {
  const { user } = useAuth();
  // Rights are granted per person and per firm, so an answer is only good for the pair it
  // was read for: switching firm must not inherit the previous firm's rights, and signing
  // out must not leave the last user's rights on screen.
  const scope = user ? `${user.id}|${user.firmId ?? ''}` : '';
  const [loaded, setLoaded] = useState<{ scope: string; permissions: string[] } | null>(null);
  const permissions = loaded && loaded.scope === scope ? loaded.permissions : null;

  useEffect(() => {
    if (!scope) return;
    let active = true;
    api.getMyPermissions().then(res => {
      if (active) setLoaded({ scope, permissions: res.permissions });
    }).catch(() => {
      if (active) setLoaded({ scope, permissions: [] });
    });
    return () => { active = false; };
  }, [scope]);

  const can = useCallback((perm: Permission) => {
    if (!permissions) return false;
    if (permissions.includes('*')) return true;
    return permissions.includes(perm);
  }, [permissions]);

  const hasAny = useCallback((...perms: Permission[]) => {
    if (!permissions) return false;
    if (permissions.includes('*')) return true;
    return perms.some(p => permissions.includes(p));
  }, [permissions]);

  const hasAll = useCallback((...perms: Permission[]) => {
    if (!permissions) return false;
    if (permissions.includes('*')) return true;
    return perms.every(p => permissions.includes(p));
  }, [permissions]);

  return { permissions, can, hasAny, hasAll };
}
