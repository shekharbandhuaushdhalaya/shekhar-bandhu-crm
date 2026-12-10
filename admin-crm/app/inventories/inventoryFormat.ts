import { Product } from '../../utils/api';
export const toTitleCase = (str?: string) => {
  if (!str) return '';
  return str
    .split(' ')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
};

export const formatSize = (size?: string) => {
  if (!size) return '';
  // Remove all spaces and dots to normalize, convert to uppercase
  const cleaned = size.replace(/[\s.]+/g, '').toUpperCase();
  return cleaned ? `${cleaned}.` : '';
};

export const formatWeight = (weight?: string) => {
  if (!weight) return '';
  let w = weight.replace(/\s+/g, '').toLowerCase();
  if (w.endsWith('gms')) {
    w = w.slice(0, -3) + 'g';
  } else if (w.endsWith('gm')) {
    w = w.slice(0, -2) + 'g';
  } else if (!w.endsWith('g')) {
    if (/^\d+(\.\d+)?$/.test(w)) {
      w += 'g';
    }
  }
  return w;
};

export const compareSizes = (aSize?: string, bSize?: string) => {
  if (!aSize && !bSize) return 0;
  if (!aSize) return 1; // Put empty/missing sizes at the end
  if (!bSize) return -1;

  // Extract numeric parts to compare them as numbers (natural sort)
  // E.g. "19MM" -> 19, "25MM" -> 25, "9.5" -> 9.5
  const aNum = parseFloat(aSize.replace(/[^\d.]/g, ''));
  const bNum = parseFloat(bSize.replace(/[^\d.]/g, ''));

  if (!isNaN(aNum) && !isNaN(bNum)) {
    if (aNum !== bNum) {
      return aNum - bNum;
    }
  }

  // Fallback to alphabetical comparison
  return aSize.localeCompare(bSize, undefined, { numeric: true, sensitivity: 'base' });
};

export const getDisplayName = (item: { productType?: string; size?: string; colour?: string; shape?: string; weight?: string; name?: string; itemName?: string; productId?: string }, products: Product[] = []) => {
  const p = products.find(prod => prod._id === item.productId);
  if (p && p.name) {
    const sizeStr = (p.size && !p.name.toLowerCase().includes(p.size.toLowerCase())) ? ` (${p.size})` : '';
    return `${p.name}${sizeStr}`;
  }
  const name = item.name || item.itemName;
  if (name) {
    const sizeStr = (item.size && !name.toLowerCase().includes(item.size.toLowerCase())) ? ` (${item.size})` : '';
    return `${name}${sizeStr}`;
  }
  const parts = [
    item.size,
    item.shape,
    item.colour,
    item.weight
  ];
  const combined = parts.filter(Boolean).join(' ');
  return combined || item.productType || 'Unnamed Product';
};

export const getProductSelectorDisplayName = (item: { size?: string; shape?: string; colour?: string; weight?: string; name?: string }) => {
  if (item.name) {
    const sizeStr = (item.size && !item.name.toLowerCase().includes(item.size.toLowerCase())) ? ` (${item.size})` : '';
    return `${item.name}${sizeStr}`;
  }
  const parts = [
    item.size,
    item.shape,
    item.colour,
    item.weight
  ];
  const combined = parts.filter(Boolean).join(' ');
  return combined || 'Unnamed Product';
};

export const formatVendorDisplay = (vName?: string) => {
  if (!vName || vName.trim() === '') return 'Self (In-House)';
  const lower = vName.toLowerCase();
  if (lower.includes('in-house') || lower.includes('self') || lower.includes('shekhar bandhu')) {
    return 'Self (In-House)';
  }
  return toTitleCase(vName);
};

export const formatStock = (qtyBoxes: number, packing: number = 1, showSign: boolean = false, compact: boolean = false) => {
  const totalPcs = Math.round(Math.abs(qtyBoxes) * packing);
  const isNegative = qtyBoxes < 0;
  const sign = isNegative ? '-' : (showSign ? '+' : '');
  if (compact) {
    return `${sign}${totalPcs}p`;
  }
  return `${sign}${totalPcs} Pc${totalPcs !== 1 ? 's' : ''}`;
};
