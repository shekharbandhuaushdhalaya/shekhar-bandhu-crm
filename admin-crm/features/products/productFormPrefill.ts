import { api, Product } from '../../utils/api';
import { unwrapList } from '../../utils/api/core';
import { normalizeTitleCase } from './productFormUtils';
import {
  bomFormFromBom,
  splitBomIngredients,
  variantSizeWithoutUnit,
  type BomBomLike,
  type MaterialLike,
  type ProductVariantRow,
} from './productFormPayload';

export interface ProductFormPrefill {
  materials: MaterialLike[];
  vendors: unknown[];
  name: string;
  sku: string;
  stock: string;
  minReorder: string;
  hsnCode: string;
  gstRate: string;
  productType: string;
  colour: string;
  shape: string;
  weight: string;
  description: string;
  disease: string;
  ingredients: string;
  suggestedDosage: string;
  benefits: string;
  images: string[];
  variants: ProductVariantRow[];
  bom: {
    yieldSize: string;
    overhead: string;
    notes: string;
    isActive: boolean;
    productionType: 'in_house' | 'job_work';
    jobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
    packagingMode: 'packed_by_vendor' | 'self_packed';
    jobWorkerId: string;
    stages: { name: string; targetDurationDays: string }[];
    formulationBasis: string;
    formulation: { rawMaterialId: string; qtyRequired: string; itemType: 'formulation' | 'packaging'; stageName?: string }[];
  };
  /** Types and shapes already on the product but missing from the picker lists. */
  discoveredType?: string;
  discoveredShape?: string;
}

const toStringOr = (value: unknown, fallback: string) =>
  value === undefined || value === null ? fallback : String(value);

const emptyPrefill = (materials: MaterialLike[], vendors: unknown[]): ProductFormPrefill => {
  const form = bomFormFromBom(null, '');
  return {
    materials,
    vendors,
    name: '',
    sku: '',
    stock: '',
    minReorder: '5',
    hsnCode: '',
    gstRate: '18',
    productType: '',
    colour: '',
    shape: '',
    weight: '',
    description: '',
    disease: '',
    ingredients: '',
    suggestedDosage: '',
    benefits: '',
    images: [],
    variants: [{ size: '', price: '', mrp: '', packaging: [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }] }],
    bom: {
      yieldSize: form.bomYield,
      overhead: form.bomOverhead,
      notes: form.bomNotes,
      isActive: form.bomIsActive,
      productionType: form.bomDefaultProductionType,
      jobWorkMode: form.bomDefaultJobWorkMode,
      packagingMode: form.bomDefaultPackagingMode,
      jobWorkerId: form.bomDefaultJobWorkerId,
      stages: form.bomStages,
      formulationBasis: form.formulationBasis,
      formulation: [{ rawMaterialId: '', qtyRequired: '', itemType: 'formulation' }],
    },
  };
};

export async function loadProductFormPrefill(
  product: Product | null | undefined,
  products: Product[],
): Promise<ProductFormPrefill> {
  api.clearCache();
  const [rms, vends] = await Promise.all([api.getRawMaterials(), api.getVendors()]);
  const materialsList = unwrapList(rms) as MaterialLike[];
  const vendors = unwrapList(vends) as unknown[];

  if (!product) return emptyPrefill(materialsList, vendors);

  const children = products.filter(p => p.parentId === product._id);
  const [parentBom, ...childBoms] = await Promise.all([
    api.getBOMForProduct(product._id).catch(() => null),
    ...children.map(c => api.getBOMForProduct(c._id).catch(() => null)),
  ]);

  const variantRow = (row: Product, bom: unknown): ProductVariantRow => ({
    _id: row._id,
    size: variantSizeWithoutUnit(row.size),
    price: toStringOr(row.price, ''),
    mrp: toStringOr(row.mrp, ''),
    packaging: splitBomIngredients(bom as BomBomLike | null, materialsList).packaging,
  });

  const form = bomFormFromBom(parentBom as BomBomLike | null, product.productType || '');
  const normalizedType = product.productType ? normalizeTitleCase(product.productType) : '';

  return {
    materials: materialsList,
    vendors,
    name: product.name || '',
    sku: product.sku || '',
    stock: toStringOr(product.stockLevel, ''),
    minReorder: toStringOr(product.minReorder, '5'),
    hsnCode: product.hsnCode || '',
    gstRate: toStringOr(product.gstRate, '18'),
    productType: product.productType || '',
    colour: product.colour || '',
    shape: product.shape || '',
    weight: (product.weight || '').replace(/g$/i, '').trim(),
    description: product.description || '',
    disease: product.disease || '',
    ingredients: product.ingredients || '',
    suggestedDosage: product.suggestedDosage || '',
    benefits: product.benefits || '',
    images: product.image ? product.image.split(',').map(img => img.trim()).filter(Boolean) : [],
    variants: [variantRow(product, parentBom), ...children.map((c, idx) => variantRow(c, childBoms[idx]))],
    bom: {
      yieldSize: form.bomYield,
      overhead: form.bomOverhead,
      notes: form.bomNotes,
      isActive: form.bomIsActive,
      productionType: form.bomDefaultProductionType,
      jobWorkMode: form.bomDefaultJobWorkMode,
      packagingMode: form.bomDefaultPackagingMode,
      jobWorkerId: form.bomDefaultJobWorkerId,
      stages: form.bomStages,
      formulationBasis: form.formulationBasis,
      formulation: splitBomIngredients(parentBom as BomBomLike | null, materialsList).formulation,
    },
    discoveredType: normalizedType || undefined,
    discoveredShape: product.shape ? product.shape.toLowerCase() : undefined,
  };
}
