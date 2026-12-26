/**
 * Canonical route and navigation metadata for the CRM.
 *
 * Page titles, searchable destinations and the desktop sidebar/mobile drawer
 * are derived from this registry so labels, paths and permission guards stay aligned.
 */
import { MANUFACTURING_TABS } from './manufacturingTabs';
import type { WorkspaceProfile } from '../utils/workspaceProfile';
import type { Permission } from '../utils/permissionKeys';

export interface RouteMetadata {
  path: string;
  title: string;
  icon: string;
  activeIcon?: string;
  permission?: Permission;
  navigationGroup?: string;
  /** Query parameters to open this entry with (e.g. a workspace tab). */
  params?: Record<string, string>;
  /**
   * Workspaces that may open this route. Omit for office-only, which keeps
   * today's navigation unchanged while the workspace flag is off.
   */
  profiles?: WorkspaceProfile[];
}

export interface NavigationGroupMetadata {
  key: string;
  label: string;
  icon: string;
  defaultPath: string;
  routePaths: string[];
}

export const NAVIGATION_GROUPS: NavigationGroupMetadata[] = [
  { key: 'tasks', label: 'Tasks', icon: 'checkbox-outline', defaultPath: '/tasks', routePaths: ['/tasks'] },
  { key: 'approvals', label: 'Approvals', icon: 'checkmark-done-outline', defaultPath: '/approval-centre', routePaths: ['/approval-centre', '/approval-centre/decisions', '/approval-centre/write-offs', '/approval-centre/policies', '/automation'] },
  { key: 'sales', label: 'Sales', icon: 'cart-outline', defaultPath: '/sales-workspace', routePaths: ['/sales-workspace', '/quotations', '/orders', '/invoices/sale', '/sales-returns', '/recurring-invoices', '/sales-intelligence', '/parties/customers', '/leads', '/contacts', '/salescrm', '/pipeline'] },
  { key: 'field', label: 'Field', icon: 'briefcase-outline', defaultPath: '/medicalreps', routePaths: ['/medicalreps', '/mr-my-day', '/doctors', '/campaigns', '/queries', '/sample-conversions'] },
  { key: 'inventory', label: 'Inventory', icon: 'cube-outline', defaultPath: '/inventories', routePaths: ['/inventories', '/products', '/inventory-reconciliation', '/inventorydispatch', '/incoming-qc', '/stockmovements', '/stocktakes', '/manufacturing', '/compliance', '/compliance/sms-templates', '/licences'] },
  { key: 'purchasing', label: 'Purchasing', icon: 'bag-handle-outline', defaultPath: '/parties/vendors', routePaths: ['/parties/vendors', '/purchase-requisitions', '/purchase-orders', '/grn', '/invoices/purchase'] },
  { key: 'finance', label: 'Finance', icon: 'cash-outline', defaultPath: '/payments', routePaths: ['/payments', '/payments/runs', '/general-expenses', '/credit-notes', '/gst-returns', '/ageing', '/accounting'] },
  { key: 'insights', label: 'Insights', icon: 'bar-chart-outline', defaultPath: '/reports', routePaths: ['/reports', '/ai-analytics'] },
  { key: 'settings', label: 'Settings', icon: 'settings-outline', defaultPath: '/profile', routePaths: ['/profile', '/feedback', '/rbac', '/audit', '/pricing', '/privacy/erasure-requests'] },
];

/** Known application routes, with the longest/specific paths listed first. */
export const APP_ROUTES: RouteMetadata[] = [
  { path: '/tasks', title: 'Tasks', icon: 'checkbox-outline', activeIcon: 'checkbox', permission: 'task:view', navigationGroup: 'tasks' },
  { path: '/approval-centre', title: 'Approval centre', icon: 'checkmark-done-outline', activeIcon: 'checkmark-done', navigationGroup: 'approvals', profiles: ['accounts'] },
  { path: '/approval-centre/decisions', title: 'Decision inbox', icon: 'file-tray-full-outline', activeIcon: 'file-tray-full', navigationGroup: 'approvals', profiles: ['accounts'] },
  { path: '/approval-centre/write-offs', title: 'Stock write-offs', icon: 'trash-outline', activeIcon: 'trash', navigationGroup: 'approvals', profiles: ['accounts'] },
  { path: '/approval-centre/policies', title: 'Approval policies', icon: 'options-outline', activeIcon: 'options', permission: 'decision:view', navigationGroup: 'approvals', profiles: ['accounts'] },
  { path: '/compliance/sms-templates', title: 'SMS templates', icon: 'chatbox-ellipses-outline', activeIcon: 'chatbox-ellipses', permission: 'sms:view', navigationGroup: 'inventory' },
  { path: '/automation', title: 'Automation', icon: 'flash-outline', activeIcon: 'flash', permission: 'decision:view', navigationGroup: 'approvals' },
  // Sales & Orders
  { path: '/recurring-invoices', title: 'Recurring orders', icon: 'repeat-outline', activeIcon: 'repeat', permission: 'invoice:view', navigationGroup: 'sales', profiles: ['accounts'] },
  { path: '/sales-returns', title: 'Sales returns', icon: 'return-up-back-outline', activeIcon: 'return-up-back', permission: 'invoice:view', navigationGroup: 'sales', profiles: ['accounts'] },
  { path: '/invoices/sale', title: 'Sales invoices', icon: 'receipt-outline', activeIcon: 'receipt', permission: 'invoice:view', navigationGroup: 'sales', profiles: ['accounts'] },
  { path: '/orders', title: 'Orders', icon: 'globe-outline', activeIcon: 'globe', permission: 'order:view', navigationGroup: 'sales', profiles: ['accounts'] },
  { path: '/quotations', title: 'Quotations', icon: 'document-text-outline', activeIcon: 'document-text', permission: 'quotation:view', navigationGroup: 'sales', profiles: ['accounts'] },
  { path: '/sales-workspace', title: 'Sales', icon: 'options-outline', activeIcon: 'options', navigationGroup: 'sales' },
  { path: '/sales-intelligence', title: 'Sales intelligence', icon: 'flash-outline', activeIcon: 'flash', navigationGroup: 'sales' },

  // Customers & Field Team
  { path: '/parties/customers', title: 'Customers', icon: 'people-outline', activeIcon: 'people', permission: 'customer:view', navigationGroup: 'sales', profiles: ['accounts'] },
  { path: '/leads', title: 'Leads', icon: 'git-branch-outline', activeIcon: 'git-branch', permission: 'contact:view', navigationGroup: 'sales' },
  { path: '/contacts', title: 'Contacts', icon: 'people-circle-outline', activeIcon: 'people-circle', permission: 'contact:view', navigationGroup: 'sales' },
  { path: '/medicalreps', title: 'Medical representatives', icon: 'briefcase-outline', activeIcon: 'briefcase', permission: 'mr:view', navigationGroup: 'field' },
  { path: '/mr-my-day', title: 'My day', icon: 'today-outline', activeIcon: 'today', permission: 'mr:view', navigationGroup: 'field', profiles: ['mr'] },
  { path: '/mr/visits', title: 'MR visits', icon: 'walk-outline', activeIcon: 'walk', permission: 'mr:visits', navigationGroup: 'sales', profiles: ['mr'] },
  { path: '/doctors', title: 'Doctor directory', icon: 'medkit-outline', activeIcon: 'medkit', permission: 'mr:view', navigationGroup: 'field', profiles: ['mr'] },
  { path: '/factory', title: 'Factory tasks', icon: 'construct-outline', activeIcon: 'construct', permission: 'manufacturing:view', navigationGroup: 'inventory', profiles: ['factory'] },
  { path: '/sample-conversions', title: 'Samples', icon: 'flask-outline', activeIcon: 'flask', permission: 'mr:view', navigationGroup: 'field' },
  { path: '/campaigns', title: 'Campaigns', icon: 'megaphone-outline', activeIcon: 'megaphone', permission: 'campaign:view', navigationGroup: 'field' },
  { path: '/queries', title: 'Web queries', icon: 'mail-outline', activeIcon: 'mail', permission: 'contact:view', navigationGroup: 'field' },

  // Inventory & Manufacturing
  { path: '/inventory-reconciliation', title: 'Inventory reconciliation', icon: 'git-compare-outline', activeIcon: 'git-compare', permission: 'inventory:view', navigationGroup: 'inventory', profiles: ['accounts'] },
  { path: '/inventorydispatch', title: 'Inventory dispatch', icon: 'cube-outline', activeIcon: 'cube', permission: 'dispatch:view', navigationGroup: 'inventory' },
  { path: '/incoming-qc', title: 'Incoming material QC', icon: 'flask-outline', activeIcon: 'flask', permission: 'manufacturing:view', navigationGroup: 'inventory' },
  { path: '/stockmovements', title: 'Stock movements', icon: 'swap-horizontal-outline', activeIcon: 'swap-horizontal', permission: 'stockmovement:view', navigationGroup: 'inventory', profiles: ['accounts'] },
  { path: '/stocktakes', title: 'Stocktakes', icon: 'clipboard-outline', activeIcon: 'clipboard', permission: 'inventory:view', navigationGroup: 'inventory' },
  // Canonical page entry is shown once under Inventory Operations; its own tab bar handles Manufacturing navigation.
  { path: '/manufacturing', title: 'Manufacturing & BMR', icon: 'hammer-outline', activeIcon: 'hammer', permission: 'manufacturing:view', navigationGroup: 'inventory' },
  ...MANUFACTURING_TABS.map((tab): RouteMetadata => ({
    path: '/manufacturing',
    title: tab.label,
    icon: tab.icon,
    activeIcon: tab.activeIcon,
    permission: 'manufacturing:view',
    // Keep deep links and global search, but use the in-page tab bar for navigation.
    params: { tab: tab.id },
  })),
  { path: '/compliance', title: 'GMP & compliance', icon: 'shield-checkmark-outline', activeIcon: 'shield-checkmark', permission: 'quality:view', navigationGroup: 'inventory' },
  { path: '/licences', title: 'Licence register', icon: 'document-text-outline', activeIcon: 'document-text', permission: 'manufacturing:view', navigationGroup: 'inventory' },
  { path: '/inventories', title: 'Inventory', icon: 'home-outline', activeIcon: 'home', permission: 'inventory:view', navigationGroup: 'inventory', profiles: ['accounts'] },
  { path: '/products', title: 'Products', icon: 'pricetag-outline', activeIcon: 'pricetag', permission: 'product:view', navigationGroup: 'inventory', profiles: ['accounts'] },

  // Purchasing
  { path: '/invoices/purchase', title: 'Purchase invoices', icon: 'download-outline', activeIcon: 'download', permission: 'invoice:view', navigationGroup: 'purchasing', profiles: ['accounts'] },
  { path: '/purchase-requisitions', title: 'Purchase requisitions', icon: 'clipboard-outline', activeIcon: 'clipboard', permission: 'vendor:view', navigationGroup: 'purchasing' },
  { path: '/purchase-orders', title: 'Purchase orders', icon: 'cart-outline', activeIcon: 'cart', permission: 'vendor:view', navigationGroup: 'purchasing' },
  { path: '/grn', title: 'Goods received notes', icon: 'receipt-outline', activeIcon: 'receipt', permission: 'vendor:view', navigationGroup: 'purchasing' },
  { path: '/parties/vendors', title: 'Vendors', icon: 'storefront-outline', activeIcon: 'storefront', permission: 'vendor:view', navigationGroup: 'purchasing', profiles: ['accounts'] },

  // Finance
  { path: '/credit-notes', title: 'Credit / debit notes', icon: 'swap-horizontal-outline', activeIcon: 'swap-horizontal', permission: 'invoice:view', navigationGroup: 'finance', profiles: ['accounts'] },
  { path: '/accounting', title: 'Books', icon: 'book-outline', activeIcon: 'book', permission: 'accounting:view', navigationGroup: 'finance', profiles: ['accounts'] },
  { path: '/gst-returns', title: 'GST returns', icon: 'document-attach-outline', activeIcon: 'document-attach', permission: 'report:view', navigationGroup: 'finance', profiles: ['accounts'] },
  { path: '/accounts', title: 'Finance cockpit', icon: 'speedometer-outline', activeIcon: 'speedometer', permission: 'payment:view', navigationGroup: 'finance', profiles: ['accounts'] },
  { path: '/general-expenses', title: 'General expenses', icon: 'receipt-outline', activeIcon: 'receipt', permission: 'report:view', navigationGroup: 'finance', profiles: ['accounts'] },
  { path: '/ageing', title: 'Receivable ageing', icon: 'hourglass-outline', activeIcon: 'hourglass', permission: 'payment:view', navigationGroup: 'finance', profiles: ['accounts'] },
  { path: '/payments', title: 'Payments', icon: 'cash-outline', activeIcon: 'cash', permission: 'payment:view', navigationGroup: 'finance', profiles: ['accounts'] },
  { path: '/payments/runs', title: 'Payment runs', icon: 'albums-outline', activeIcon: 'albums', permission: 'payment:view', navigationGroup: 'finance', profiles: ['accounts'] },

  // Reports & Analytics
  { path: '/ai-analytics', title: 'AI business assistant', icon: 'sparkles-outline', activeIcon: 'sparkles', permission: 'analytics:query', navigationGroup: 'insights' },
  { path: '/reports', title: 'Reports', icon: 'bar-chart-outline', activeIcon: 'bar-chart', permission: 'report:view', navigationGroup: 'insights', profiles: ['accounts'] },

  // Administration
  { path: '/rbac', title: 'Access control', icon: 'shield-checkmark-outline', activeIcon: 'shield-checkmark', permission: 'user:view', navigationGroup: 'settings' },
  { path: '/audit', title: 'System audit logs', icon: 'shield-outline', activeIcon: 'shield', permission: 'audit:view', navigationGroup: 'settings' },
  { path: '/profile', title: 'My details', icon: 'person-outline', activeIcon: 'person', navigationGroup: 'settings', profiles: ['mr', 'factory', 'accounts'] },
  { path: '/feedback', title: 'Send feedback', icon: 'chatbubble-ellipses-outline', activeIcon: 'chatbubble-ellipses', navigationGroup: 'settings' },
  { path: '/pricing', title: 'Pricing', icon: 'pricetag-outline', activeIcon: 'pricetag', permission: 'pricing:view', navigationGroup: 'settings' },
  { path: '/privacy/erasure-requests', title: 'Erasure requests', icon: 'shield-checkmark-outline', activeIcon: 'shield-checkmark', permission: 'privacy:view', navigationGroup: 'settings' },
  { path: '/salescrm', title: 'Sales CRM', icon: 'briefcase-outline', activeIcon: 'briefcase', permission: 'contact:view', navigationGroup: 'sales' },
  { path: '/pipeline', title: 'Sales pipeline', icon: 'git-branch-outline', activeIcon: 'git-branch', permission: 'contact:view', navigationGroup: 'sales' },
];

/** Navigation groups with routes, derived from the canonical route registry. */
export const APP_NAV_GROUPS = NAVIGATION_GROUPS.map(group => ({
  ...group,
  // Sidebar order follows routePaths, not the definition order in APP_ROUTES,
  // so each workspace lists its pages by importance.
  items: APP_ROUTES
    .filter(route => route.navigationGroup === group.key)
    .sort((a, b) => {
      const rank = (path: string) => {
        const index = group.routePaths.indexOf(path);
        return index === -1 ? Number.MAX_SAFE_INTEGER : index;
      };
      return rank(a.path) - rank(b.path);
    }),
}));

/**
 * The workspace a path belongs to. Longest match wins, so `/invoices/purchase`
 * resolves to Purchasing while `/invoices/sale` stays in Sales.
 */
export function findNavigationGroup(pathname: string): (typeof APP_NAV_GROUPS)[number] | undefined {
  const path = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const ranked = APP_NAV_GROUPS
    .map(group => ({
      group,
      length: group.routePaths
        .filter(route => path === route || path.startsWith(`${route}/`))
        .reduce((longest, route) => Math.max(longest, route.length), -1),
    }))
    .filter(entry => entry.length >= 0)
    .sort((a, b) => b.length - a.length);
  return ranked[0]?.group;
}

export function getRouteTitle(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'Dashboard';
  const match = APP_ROUTES
    .filter(route => !route.params)
    .filter(route => pathname === route.path || pathname.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return match?.title || '';
}
