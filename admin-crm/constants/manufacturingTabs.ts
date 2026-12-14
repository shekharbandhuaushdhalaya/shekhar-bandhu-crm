import type { Ionicons } from '@expo/vector-icons';

/**
 * Single source of truth for the Manufacturing workspace tabs. The sidebar,
 * the in-page tab bar and global search all read from here so names, icons and
 * URLs (/manufacturing?tab=<id>) can never drift apart.
 */
export type ManufacturingTab = 'materials' | 'batches' | 'scheduler' | 'mrp' | 'units';

export const DEFAULT_MANUFACTURING_TAB: ManufacturingTab = 'materials';

export const MANUFACTURING_TABS: ReadonlyArray<{
  id: ManufacturingTab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: 'materials', label: 'Raw Materials & Batches', icon: 'leaf-outline', activeIcon: 'leaf' },
  { id: 'batches', label: 'Production Runs (BMR)', icon: 'hammer-outline', activeIcon: 'hammer' },
  { id: 'scheduler', label: 'Production Timeline', icon: 'calendar-outline', activeIcon: 'calendar' },
  { id: 'mrp', label: 'MRP Planning', icon: 'cart-outline', activeIcon: 'cart' },
  { id: 'units', label: 'Manufacturing Units', icon: 'business-outline', activeIcon: 'business' },
];

/** Accepts anything a URL parameter can be and always returns a valid tab. */
export function parseManufacturingTab(value: unknown): ManufacturingTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return MANUFACTURING_TABS.some(tab => tab.id === raw) ? (raw as ManufacturingTab) : DEFAULT_MANUFACTURING_TAB;
}
