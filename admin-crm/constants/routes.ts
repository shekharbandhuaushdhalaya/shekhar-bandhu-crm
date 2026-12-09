/**
 * Canonical route and navigation metadata for the CRM.
 *
 * Page titles, searchable destinations and the desktop sidebar/mobile drawer
 * are derived from this registry so labels, paths and permission guards stay aligned.
 */
import { MANUFACTURING_TABS } from './manufacturingTabs';

export interface RouteMetadata {
  path: string;
  title: string;
  icon: string;
  activeIcon?: string;
  permission?: string;
  navigationGroup?: string;
  /** Query parameters to open this entry with (e.g. a workspace tab). */
  params?: Record<string, string>;
}

export interface NavigationGroupMetadata {
  key: string;
  label: string;
  icon: string;
  defaultPath: string;
  routePaths: string[];
}

export const NAVIGATION_GROUPS: NavigationGroupMetadata[] = [
  { key: 'approvals', label: 'Approval Centre', icon: 'checkmark-done-outline', defaultPath: '/approval-centre', routePaths: ['/approval-centre'] },
  { key: 'sales', label: 'Sales & Orders', icon: 'cart-outline', defaultPath: '/sales-workspace', routePaths: ['/sales-workspace', '/quotations', '/orders', '/invoices/sale', '/sales-returns', '/sales-intelligence'] },
  { key: 'field-team', label: 'CRM & Field Operations', icon: 'people-outline', defaultPath: '/parties/customers', routePaths: ['/parties/customers', '/leads', '/contacts', '/doctors', '/medicalreps', '/mr-my-day', '/campaigns', '/queries', '/salescrm', '/pipeline'] },
  { key: 'inventory', label: 'Inventory Operations', icon: 'cube-outline', defaultPath: '/inventories', routePaths: ['/inventories', '/products', '/inventory-reconciliation', '/inventorydispatch', '/incoming-qc', '/stockmovements', '/manufacturing'] },
  { key: 'purchasing', label: 'Procurement', icon: 'bag-handle-outline', defaultPath: '/parties/vendors', routePaths: ['/parties/vendors', '/purchase-requisitions', '/purchase-orders', '/grn', '/invoices/purchase'] },
  { key: 'finance', label: 'Finance & GST', icon: 'cash-outline', defaultPath: '/payments', routePaths: ['/payments', '/credit-notes', '/gst-returns', '/ageing'] },
  { key: 'quality', label: 'GMP & Compliance', icon: 'shield-checkmark-outline', defaultPath: '/compliance', routePaths: ['/compliance'] },
  { key: 'reports', label: 'Reports & Analytics', icon: 'bar-chart-outline', defaultPath: '/reports', routePaths: ['/reports', '/ai-analytics'] },
  { key: 'administration', label: 'Settings & Users', icon: 'settings-outline', defaultPath: '/profile', routePaths: ['/profile', '/rbac', '/audit', '/pricing'] },
];

/** Known application routes, with the longest/specific paths listed first. */
export const APP_ROUTES: RouteMetadata[] = [
  { path: '/approval-centre', title: 'Approval Centre', icon: 'checkmark-done-outline', activeIcon: 'checkmark-done', navigationGroup: 'approvals' },
  // Sales & Orders
  { path: '/sales-returns', title: 'Sales Returns', icon: 'return-up-back-outline', activeIcon: 'return-up-back', permission: 'invoice:view', navigationGroup: 'sales' },
  { path: '/invoices/sale', title: 'Sales Invoices', icon: 'receipt-outline', activeIcon: 'receipt', permission: 'invoice:view', navigationGroup: 'sales' },
  { path: '/orders', title: 'Orders', icon: 'globe-outline', activeIcon: 'globe', permission: 'order:view', navigationGroup: 'sales' },
  { path: '/quotations', title: 'Quotations', icon: 'document-text-outline', activeIcon: 'document-text', permission: 'quotation:view', navigationGroup: 'sales' },
  { path: '/sales-workspace', title: 'Sales Workspace', icon: 'options-outline', activeIcon: 'options', navigationGroup: 'sales' },
  { path: '/sales-intelligence', title: 'Sales Intelligence', icon: 'flash-outline', activeIcon: 'flash', navigationGroup: 'sales' },

  // Customers & Field Team
  { path: '/parties/customers', title: 'Customers', icon: 'people-outline', activeIcon: 'people', permission: 'customer:view', navigationGroup: 'field-team' },
  { path: '/leads', title: 'Leads', icon: 'git-branch-outline', activeIcon: 'git-branch', permission: 'contact:view', navigationGroup: 'field-team' },
  { path: '/contacts', title: 'Contacts', icon: 'people-circle-outline', activeIcon: 'people-circle', permission: 'contact:view', navigationGroup: 'field-team' },
  { path: '/medicalreps', title: 'Medical Representatives', icon: 'briefcase-outline', activeIcon: 'briefcase', permission: 'mr:view', navigationGroup: 'field-team' },
  { path: '/mr-my-day', title: 'MR My Day', icon: 'today-outline', activeIcon: 'today', permission: 'mr:view', navigationGroup: 'field-team' },
  { path: '/doctors', title: 'Doctor Directory', icon: 'medkit-outline', activeIcon: 'medkit', permission: 'mr:view', navigationGroup: 'field-team' },
  { path: '/campaigns', title: 'Campaigns', icon: 'megaphone-outline', activeIcon: 'megaphone', permission: 'campaign:view', navigationGroup: 'field-team' },
  { path: '/queries', title: 'Web Queries', icon: 'mail-outline', activeIcon: 'mail', permission: 'contact:view', navigationGroup: 'field-team' },

  // Inventory & Manufacturing
  { path: '/inventory-reconciliation', title: 'Inventory Reconciliation', icon: 'git-compare-outline', activeIcon: 'git-compare', permission: 'inventory:view', navigationGroup: 'inventory' },
  { path: '/inventorydispatch', title: 'Inventory Dispatch', icon: 'cube-outline', activeIcon: 'cube', permission: 'dispatch:view', navigationGroup: 'inventory' },
  { path: '/incoming-qc', title: 'Incoming Material QC', icon: 'flask-outline', activeIcon: 'flask', permission: 'manufacturing:view', navigationGroup: 'inventory' },
  { path: '/stockmovements', title: 'Delivery Challans', icon: 'swap-horizontal-outline', activeIcon: 'swap-horizontal', permission: 'stockmovement:view', navigationGroup: 'inventory' },
  // Canonical page entry is shown once under Inventory Operations; its own tab bar handles Manufacturing navigation.
  { path: '/manufacturing', title: 'Manufacturing & BMR', icon: 'hammer-outline', activeIcon: 'hammer', permission: 'manufacturing:view', navigationGroup: 'inventory' },
  ...MANUFACTURING_TABS.map(tab => ({
    path: '/manufacturing',
    title: tab.label,
    icon: tab.icon,
    activeIcon: tab.activeIcon,
    permission: 'manufacturing:view',
    // Keep deep links and global search, but use the in-page tab bar for navigation.
    params: { tab: tab.id },
  })),
  { path: '/compliance', title: 'GMP & Compliance', icon: 'shield-checkmark-outline', activeIcon: 'shield-checkmark', permission: 'quality:view', navigationGroup: 'quality' },
  { path: '/inventories', title: 'Inventories & Warehouses', icon: 'home-outline', activeIcon: 'home', permission: 'inventory:view', navigationGroup: 'inventory' },
  { path: '/products', title: 'Products', icon: 'pricetag-outline', activeIcon: 'pricetag', permission: 'product:view', navigationGroup: 'inventory' },

  // Purchasing
  { path: '/invoices/purchase', title: 'Purchase Invoices', icon: 'download-outline', activeIcon: 'download', permission: 'invoice:view', navigationGroup: 'purchasing' },
  { path: '/purchase-requisitions', title: 'Purchase Requisitions', icon: 'clipboard-outline', activeIcon: 'clipboard', permission: 'vendor:view', navigationGroup: 'purchasing' },
  { path: '/purchase-orders', title: 'Purchase Orders', icon: 'cart-outline', activeIcon: 'cart', permission: 'vendor:view', navigationGroup: 'purchasing' },
  { path: '/grn', title: 'Goods Received Notes', icon: 'receipt-outline', activeIcon: 'receipt', permission: 'vendor:view', navigationGroup: 'purchasing' },
  { path: '/parties/vendors', title: 'Vendors', icon: 'storefront-outline', activeIcon: 'storefront', permission: 'vendor:view', navigationGroup: 'purchasing' },

  // Finance
  { path: '/credit-notes', title: 'Credit / Debit Notes', icon: 'swap-horizontal-outline', activeIcon: 'swap-horizontal', permission: 'invoice:view', navigationGroup: 'finance' },
  { path: '/gst-returns', title: 'GST Returns', icon: 'document-attach-outline', activeIcon: 'document-attach', permission: 'report:view', navigationGroup: 'finance' },
  { path: '/ageing', title: 'Receivable Ageing', icon: 'hourglass-outline', activeIcon: 'hourglass', permission: 'payment:view', navigationGroup: 'finance' },
  { path: '/payments', title: 'Payments', icon: 'cash-outline', activeIcon: 'cash', permission: 'payment:view', navigationGroup: 'finance' },

  // Reports & Analytics
  { path: '/ai-analytics', title: 'AI Business Assistant', icon: 'sparkles-outline', activeIcon: 'sparkles', permission: 'analytics:query', navigationGroup: 'reports' },
  { path: '/reports', title: 'Reports', icon: 'bar-chart-outline', activeIcon: 'bar-chart', permission: 'report:view', navigationGroup: 'reports' },

  // Administration
  { path: '/rbac', title: 'Access Control', icon: 'shield-checkmark-outline', activeIcon: 'shield-checkmark', permission: 'rbac:manage', navigationGroup: 'administration' },
  { path: '/audit', title: 'System Audit Logs', icon: 'shield-outline', activeIcon: 'shield', permission: 'audit:view', navigationGroup: 'administration' },
  { path: '/profile', title: 'My Details', icon: 'person-outline', activeIcon: 'person', navigationGroup: 'administration' },
  { path: '/pricing', title: 'Pricing', icon: 'pricetag-outline', activeIcon: 'pricetag', permission: 'pricing:view', navigationGroup: 'administration' },
  { path: '/salescrm', title: 'Sales CRM', icon: 'briefcase-outline', activeIcon: 'briefcase', permission: 'contact:view', navigationGroup: 'field-team' },
  { path: '/pipeline', title: 'Sales Pipeline', icon: 'git-branch-outline', activeIcon: 'git-branch', permission: 'contact:view', navigationGroup: 'field-team' },
];

/** Navigation groups with routes, derived from the canonical route registry. */
export const APP_NAV_GROUPS = NAVIGATION_GROUPS.map(group => ({
  ...group,
  items: APP_ROUTES.filter(route => route.navigationGroup === group.key),
}));

export function getRouteTitle(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'Dashboard';
  const match = APP_ROUTES
    .filter(route => !route.params)
    .filter(route => pathname === route.path || pathname.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return match?.title || '';
}
