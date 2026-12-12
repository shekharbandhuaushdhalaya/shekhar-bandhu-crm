export interface VariantPackaging {
  rawMaterialId: string;
  qtyRequired: string;
  stageName?: string;
}

export interface ProductVariant {
  _id?: string;
  size: string;
  price: string;
  mrp: string;
  packaging: VariantPackaging[];
}

export interface BomIngredient {
  rawMaterialId: string;
  qtyRequired: string;
  itemType: 'formulation' | 'packaging';
  stageName?: string;
}

export interface BomStage {
  name: string;
  targetDurationDays: string;
}
