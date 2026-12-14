import { BomIngredientRow, BomStageRow, ProductVariantRow } from './productFormPayload';

type IngredientField = keyof BomIngredientRow;
type StageField = keyof BomStageRow;
type PackagingField = keyof ProductVariantRow['packaging'][number];

const blankIngredient = (itemType: BomIngredientRow['itemType']): BomIngredientRow => ({
  rawMaterialId: '', qtyRequired: '', itemType,
});

const blankStage = (): BomStageRow => ({ name: '', targetDurationDays: '1' });

export function patchIngredient(
  rows: BomIngredientRow[],
  index: number,
  field: IngredientField,
  value: string,
): BomIngredientRow[] {
  return rows.map((row, i) => (i === index ? { ...row, [field]: value } : row));
}

export function addIngredientRow(
  rows: BomIngredientRow[],
  itemType: BomIngredientRow['itemType'] = 'formulation',
): BomIngredientRow[] {
  return [...rows, blankIngredient(itemType)];
}

export function removeIngredientRow(rows: BomIngredientRow[], index: number): BomIngredientRow[] {
  const next = rows.filter((_, i) => i !== index);
  return next.length > 0 ? next : [blankIngredient('formulation')];
}

export function patchStage(rows: BomStageRow[], index: number, field: StageField, value: string): BomStageRow[] {
  return rows.map((row, i) => (i === index ? { ...row, [field]: value } : row));
}

export function addStageRow(rows: BomStageRow[]): BomStageRow[] {
  return [...rows, blankStage()];
}

export function removeStageRow(rows: BomStageRow[], index: number): BomStageRow[] {
  const next = rows.filter((_, i) => i !== index);
  return next.length > 0 ? next : [blankStage()];
}

const withPackaging = (variants: ProductVariantRow[], variantIndex: number): ProductVariantRow[] =>
  variants.map((variant, i) => (i === variantIndex && !variant.packaging ? { ...variant, packaging: [] } : variant));

export function patchVariantPackaging(
  variants: ProductVariantRow[],
  variantIndex: number,
  packagingIndex: number,
  field: PackagingField,
  value: string,
): ProductVariantRow[] {
  return withPackaging(variants, variantIndex).map((variant, i) =>
    i === variantIndex
      ? {
          ...variant,
          packaging: variant.packaging.map((row, j) => (j === packagingIndex ? { ...row, [field]: value } : row)),
        }
      : variant,
  );
}

export function addVariantPackagingRow(variants: ProductVariantRow[], variantIndex: number): ProductVariantRow[] {
  return withPackaging(variants, variantIndex).map((variant, i) =>
    i === variantIndex
      ? { ...variant, packaging: [...variant.packaging, { rawMaterialId: '', qtyRequired: '1', stageName: '' }] }
      : variant,
  );
}

export function removeVariantPackagingRow(
  variants: ProductVariantRow[],
  variantIndex: number,
  packagingIndex: number,
): ProductVariantRow[] {
  return variants.map((variant, i) =>
    i === variantIndex
      ? { ...variant, packaging: variant.packaging.filter((_, j) => j !== packagingIndex) }
      : variant,
  );
}
