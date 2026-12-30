import type { PermissionStatus } from './permissions';

/**
 * A retained query re-runs when its key changes, and the dashboard's two queries read
 * `can*` permissions inside their loaders. Rendered before the permission answer lands,
 * they would ask for an empty book and keep it: the revenue tile reads ₹0 on the first
 * paint and only fills in after the screen is left and re-entered. The status is part of
 * the key so the answer starts a new question, once, when it arrives.
 */
export function dashboardQueryKeys(status: PermissionStatus): { overview: string; setup: string } {
  return {
    overview: `dashboard:overview:${status}`,
    setup: `dashboard:setup:${status}`,
  };
}
