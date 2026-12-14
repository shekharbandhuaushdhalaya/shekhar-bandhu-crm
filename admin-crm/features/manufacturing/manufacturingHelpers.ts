type PackagingMaterialShape = { materialType?: string; category?: string };

export const isPackagingMaterial = (m: PackagingMaterialShape | null | undefined) =>
  m?.materialType === 'packaging' || ['Packaging', 'Packaging Material'].includes(m?.category || '');
export const isIntegerQty = (unit?: string, category?: string, materialType?: string) => {
  const u = (unit || '').toLowerCase().trim();
  const c = (category || '').toLowerCase().trim();
  return u === 'pcs' && (materialType === 'packaging' || c === 'packing' || c === 'packaging');
};
