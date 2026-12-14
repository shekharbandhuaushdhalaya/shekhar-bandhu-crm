import type { Product } from '../../utils/api';

export type ProductVariantRow = {
  _id?: string;
  size: string;
  price: string;
  mrp: string;
  packaging: { rawMaterialId: string; qtyRequired: string; stageName?: string }[];
};

export type BomIngredientRow = {
  rawMaterialId: string;
  qtyRequired: string;
  itemType: 'formulation' | 'packaging';
  stageName?: string;
};

export type BomStageRow = { name: string; targetDurationDays: string };

export type ProductFormFields = {
  name: string;
  productType: string;
  minReorder: string;
  hsnCode: string;
  gstRate: string;
  colour: string;
  shape: string;
  weight: string;
  description: string;
  disease: string;
  ingredients: string;
  suggestedDosage: string;
  benefits: string;
  sizeUnit: string;
};

/** The parent and its variants share every field except these three. */
export type VariantPayloadTarget = {
  variant: ProductVariantRow;
  sku?: string;
  stockLevel: number;
  parentId: string | null;
  vendorId?: string;
  vendorName?: string;
};

export type ProductValidationIssue = {
  step: 'step1' | 'step2' | 'step3' | 'step4';
  message: string;
};

/** A size that already carries its unit is left alone; one without gets the product's unit. */
export function formatVariantSize(size: string, unit: string): string {
  const trimmed = size.trim();
  if (!unit) return trimmed;
  return trimmed.toLowerCase().endsWith(unit.toLowerCase()) ? trimmed : `${trimmed} ${unit}`;
}

/** Rows the user left half-filled are not variants; they are placeholders for the next row. */
export function activeVariantRows(variants: ProductVariantRow[]): ProductVariantRow[] {
  return variants.filter(v => v.size.trim() && v.price.trim());
}

export function validateProductForm(fields: ProductFormFields, variants: ProductVariantRow[]): ProductValidationIssue | null {
  if (!fields.name.trim()) {
    return { step: 'step1', message: 'Ayurvedic Formulation Name is required!' };
  }
  if (activeVariantRows(variants).length === 0) {
    return { step: 'step2', message: 'At least one size and B2B price must be specified!' };
  }
  if (!fields.hsnCode.trim()) {
    return { step: 'step2', message: 'HSN Code is mandatory!' };
  }
  if (!fields.gstRate.trim()) {
    return { step: 'step2', message: 'Tax Slab is required!' };
  }
  return null;
}

export function buildProductPayload(fields: ProductFormFields, target: VariantPayloadTarget): Partial<Product> {
  const { variant } = target;
  return {
    name: fields.name.trim(),
    sku: target.sku,
    price: parseFloat(variant.price) || 0,
    mrp: variant.mrp ? parseFloat(variant.mrp) : undefined,
    stockLevel: target.stockLevel,
    category: fields.productType || 'General',
    minReorder: fields.minReorder.trim() !== '' ? parseInt(fields.minReorder, 10) : 5,
    hsnCode: fields.hsnCode.trim().toUpperCase(),
    gstRate: parseInt(fields.gstRate, 10) || 18,
    productType: fields.productType,
    size: formatVariantSize(variant.size, fields.sizeUnit),
    colour: fields.colour.trim(),
    shape: fields.shape.trim(),
    weight: fields.weight.trim(),
    description: fields.description.trim(),
    disease: fields.disease.trim(),
    ingredients: fields.ingredients.trim(),
    suggestedDosage: fields.suggestedDosage.trim(),
    benefits: fields.benefits.trim(),
    vendorId: target.vendorId || '',
    vendorName: target.vendorName || '',
    parentId: target.parentId,
  };
}

export function buildPackagingIngredients(packaging: { rawMaterialId: string; qtyRequired: string; stageName?: string }[]) {
  return packaging
    .filter(p => p.rawMaterialId && p.qtyRequired)
    .map(p => ({
      rawMaterialId: p.rawMaterialId,
      qtyRequired: parseFloat(p.qtyRequired) || 1,
      itemType: 'packaging' as const,
      stageName: p.stageName || '',
    }));
}

export type BomDefaults = {
  productionType: 'in_house' | 'job_work';
  jobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  packagingMode: 'packed_by_vendor' | 'self_packed';
  jobWorkerId: string;
};

/** Job-work settings only apply to a job-work batch; the server stores them as neutral otherwise. */
export function buildParentBomPayload(input: {
  productId: string;
  batchYield: string;
  formulationBasis: string;
  formulationBasisUnit: string;
  formulationBasisFallback: number;
  formulation: BomIngredientRow[];
  packaging: { rawMaterialId: string; qtyRequired: string; stageName?: string }[];
  isActive: boolean;
  notes: string;
  overhead: string;
  stages: BomStageRow[];
  defaults: BomDefaults;
}) {
  const merged = [
    ...input.formulation
      .filter(ing => ing.rawMaterialId && ing.qtyRequired)
      .map(ing => ({
        rawMaterialId: ing.rawMaterialId,
        qtyRequired: parseFloat(ing.qtyRequired) || 0,
        itemType: ing.itemType || ('formulation' as const),
        stageName: ing.stageName || '',
      })),
    ...buildPackagingIngredients(input.packaging),
  ];
  const stages = input.stages
    .filter(st => st.name.trim().length > 0)
    .map(st => ({ name: st.name.trim(), targetDurationDays: parseFloat(st.targetDurationDays) || 1 }));
  const jobWork = input.defaults.productionType === 'job_work';

  return {
    productId: input.productId,
    batchYieldSize: Number(input.batchYield) || 100,
    formulationBasis: Number(input.formulationBasis) || input.formulationBasisFallback,
    formulationBasisUnit: input.formulationBasisUnit,
    ingredients: merged,
    isActive: input.isActive,
    isDefault: true,
    recipeName: 'Standard Recipe',
    productionNotes: input.notes.trim(),
    overheadCost: parseFloat(input.overhead) || 0,
    stages,
    defaultProductionType: input.defaults.productionType,
    defaultJobWorkMode: jobWork ? input.defaults.jobWorkMode : 'none',
    defaultPackagingMode: jobWork ? input.defaults.packagingMode : 'self_packed',
    defaultJobWorkerId: jobWork ? (input.defaults.jobWorkerId || null) : null,
    /** A batch with no ingredients, stages or notes is not a recipe worth storing. */
    isEmpty: merged.length === 0 && stages.length === 0 && input.notes.trim() === '',
  };
}

export function buildChildPackagingBomPayload(productId: string, packaging: ProductVariantRow['packaging']) {
  const ingredients = buildPackagingIngredients(packaging);
  return {
    productId,
    batchYieldSize: 1,
    ingredients,
    isActive: true,
    isDefault: true,
    recipeName: 'Packaging BOM',
    productionNotes: 'Auto-configured packaging recipe',
    overheadCost: 0,
    stages: [],
    defaultProductionType: 'in_house' as const,
    defaultJobWorkMode: 'none' as const,
    defaultPackagingMode: 'self_packed' as const,
    defaultJobWorkerId: null,
    isEmpty: ingredients.length === 0,
  };
}

export type FormulaStandard = { basis: number; unit: string; label: string };

/** Default formulation basis per product family, used when a BOM has none recorded. */
export function getFormulaStandard(type: string): FormulaStandard {
  const t = (type || '').toLowerCase();
  if (t.includes('asava') || t.includes('arishta')) return { basis: 450, unit: 'ml', label: 'per 450 ml' };
  if (t.includes('syrup') || t.includes('kwath') || t.includes('oil') || t.includes('liquid') || t.includes('ark') || t.includes('tailam')) {
    return { basis: 100, unit: 'ml', label: 'per 100 ml' };
  }
  if (t.includes('tablet') || t.includes('vati') || t.includes('guggulu') || t.includes('bhasma')) return { basis: 10, unit: 'pcs', label: 'per 10 pcs' };
  if (t.includes('capsule')) return { basis: 10, unit: 'caps', label: 'per 10 capsules' };
  if (t.includes('powder') || t.includes('churn') || t.includes('churna') || t.includes('avaleha') || t.includes('lehyam') || t.includes('granule')) {
    return { basis: 100, unit: 'g', label: 'per 100 g' };
  }
  if (t.includes('ghee') || t.includes('ghrita') || t.includes('paste') || t.includes('cream') || t.includes('ointment') || t.includes('lepa')) {
    return { basis: 100, unit: 'g', label: 'per 100 g' };
  }
  return { basis: 100, unit: 'units', label: 'per 100 units' };
}

export type BomBomLike = {
  batchYieldSize?: number | string | null;
  overheadCost?: number | string | null;
  productionNotes?: string | null;
  isActive?: boolean;
  formulationBasis?: number | string | null;
  defaultProductionType?: 'in_house' | 'job_work';
  defaultJobWorkMode?: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  defaultPackagingMode?: 'packed_by_vendor' | 'self_packed';
  defaultJobWorkerId?: string | { _id?: string } | null;
  ingredients?: {
    rawMaterialId?: string | { _id?: string };
    qtyRequired?: number | string;
    itemType?: string;
    stageName?: string;
  }[];
  stages?: { name: string; targetDurationHours?: number; targetDurationDays?: number }[];
};

export type MaterialLike = { _id: string; category?: string; unit?: string };

const EMPTY_PACKAGING_ROW = () => [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }];

export function materialIdOf(ref: string | { _id?: string } | undefined): string {
  if (!ref) return '';
  return typeof ref === 'string' ? ref : ref._id || '';
}

/** A BOM stores packaging and formulation rows in one list; the dialog edits them apart. */
export function splitBomIngredients(bom: BomBomLike | null | undefined, materials: MaterialLike[]) {
  const isPackaging = (ing: NonNullable<BomBomLike['ingredients']>[number]) => {
    const material = materials.find(m => m._id === materialIdOf(ing.rawMaterialId));
    return ing.itemType === 'packaging' || material?.category === 'Packaging';
  };
  const rows = bom?.ingredients || [];
  const packaging = rows.filter(isPackaging).map(ing => ({
    rawMaterialId: materialIdOf(ing.rawMaterialId),
    qtyRequired: String(ing.qtyRequired ?? ''),
    stageName: ing.stageName || '',
  }));
  const formulation = rows.filter(ing => !isPackaging(ing)).map(ing => ({
    rawMaterialId: materialIdOf(ing.rawMaterialId),
    qtyRequired: String(ing.qtyRequired ?? ''),
    itemType: 'formulation' as const,
    stageName: ing.stageName || '',
  }));
  return {
    packaging: packaging.length > 0 ? packaging : EMPTY_PACKAGING_ROW(),
    formulation: formulation.length > 0
      ? formulation
      : [{ rawMaterialId: '', qtyRequired: '', itemType: 'formulation' as const, stageName: '' }],
  };
}

export function jobWorkerIdOf(ref: string | { _id?: string } | null | undefined): string {
  if (!ref) return '';
  return typeof ref === 'string' ? ref : ref._id || '';
}

export function bomFormFromBom(bom: BomBomLike | null | undefined, productType: string) {
  const standard = getFormulaStandard(productType);
  return {
    bomYield: bom?.batchYieldSize ? String(bom.batchYieldSize) : '100',
    bomOverhead: bom?.overheadCost ? String(bom.overheadCost) : '0',
    bomNotes: bom?.productionNotes || '',
    bomIsActive: bom?.isActive !== undefined ? bom.isActive : true,
    bomDefaultProductionType: bom?.defaultProductionType || ('in_house' as const),
    bomDefaultJobWorkMode: bom?.defaultJobWorkMode || ('none' as const),
    bomDefaultPackagingMode: bom?.defaultPackagingMode || ('self_packed' as const),
    bomDefaultJobWorkerId: jobWorkerIdOf(bom?.defaultJobWorkerId),
    bomStages: bom?.stages && bom.stages.length > 0
      ? bom.stages.map(st => ({ name: st.name, targetDurationDays: String(st.targetDurationHours || st.targetDurationDays || 1) }))
      : [{ name: '', targetDurationDays: '1' }],
    formulationBasis: bom?.formulationBasis ? String(bom.formulationBasis) : String(standard.basis),
  };
}

/** The size suffix a stored product carries is stripped so the editor shows the number alone. */
export function variantSizeWithoutUnit(size: string | undefined): string {
  if (!size) return '';
  return size.replace(/\s*(ml|mm|pcs|Tablets|Capsules|g)$/i, '').trim();
}
