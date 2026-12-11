
export const getProductSelectorDisplayName = (item: { size?: string; shape?: string; colour?: string; weight?: string; name?: string }) => {
  const parts = [
    formatSize(item.size),
    toTitleCase(item.shape),
    toTitleCase(item.colour),
    formatWeight(item.weight)
  ];
  const combined = parts.filter(Boolean).join(' ');
  return combined || item.name || 'Unnamed Product';
};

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
