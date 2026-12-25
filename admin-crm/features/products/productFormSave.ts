import { api, Product } from '../../utils/api';
import {
  BomDefaults,
  BomIngredientRow,
  BomStageRow,
  ProductFormFields,
  ProductVariantRow,
  activeVariantRows,
  buildChildPackagingBomPayload,
  buildParentBomPayload,
  buildProductPayload,
} from './productFormPayload';
import { logger } from '../../utils/logger';

export interface ProductSaveInput {
  fields: ProductFormFields;
  variants: ProductVariantRow[];
  product?: Product | null;
  products: Product[];
  localNewImages: string[];
  bom: {
    yieldSize: string;
    formulationBasis: string;
    formulationBasisUnit: string;
    formulationBasisFallback: number;
    formulation: BomIngredientRow[];
    isActive: boolean;
    notes: string;
    overhead: string;
    stages: BomStageRow[];
    defaults: BomDefaults;
  };
}

/**
 * Writes the product, its size variants and both BOMs, then removes variants the
 * operator dropped. Returns the saved parent product.
 */
export async function saveProductForm(input: ProductSaveInput): Promise<Product> {
  const { fields, product, products, localNewImages } = input;
  const activeVariants = activeVariantRows(input.variants);
  const [parentVar, ...childVars] = activeVariants;
  const vendor = { vendorId: product?.vendorId || '', vendorName: product?.vendorName || '' };

  let savedParent = product
    ? await api.updateProduct(product._id, buildProductPayload(fields, {
        variant: parentVar,
        sku: product.sku,
        stockLevel: product.stockLevel,
        parentId: null,
        ...vendor,
      }))
    : await api.createProduct(buildProductPayload(fields, {
        variant: parentVar,
        stockLevel: 0,
        parentId: null,
        ...vendor,
      }));

  if (!product) {
    for (const localImg of localNewImages) {
      savedParent = await api.appendProductImage(savedParent._id, localImg);
    }
  }

  const existingChildren = products.filter(p => p.parentId === savedParent._id);
  const activeChildIds = new Set<string>();
  const resolvedChildIds: string[] = [];

  for (const item of childVars) {
    const payload = buildProductPayload(fields, {
      variant: item,
      stockLevel: item._id ? (products.find(p => p._id === item._id)?.stockLevel || 0) : 0,
      parentId: savedParent._id,
      ...vendor,
    });
    const childId = item._id
      ? (await api.updateProduct(item._id, payload), item._id)
      : (await api.createProduct(payload))._id;
    activeChildIds.add(childId);
    resolvedChildIds.push(childId);
  }

  for (const child of existingChildren) {
    if (!activeChildIds.has(child._id)) {
      await api.deleteProduct(child._id).catch(e => logger.error('Failed to delete removed variant:', e));
    }
  }

  const parentBom = buildParentBomPayload({
    productId: savedParent._id,
    batchYield: input.bom.yieldSize,
    formulationBasis: input.bom.formulationBasis,
    formulationBasisUnit: input.bom.formulationBasisUnit,
    formulationBasisFallback: input.bom.formulationBasisFallback,
    formulation: input.bom.formulation,
    packaging: parentVar.packaging || [],
    isActive: input.bom.isActive,
    notes: input.bom.notes,
    overhead: input.bom.overhead,
    stages: input.bom.stages,
    defaults: input.bom.defaults,
  });
  if (!parentBom.isEmpty) {
    const { isEmpty: _isEmpty, ...body } = parentBom;
    await api.configureBOM(body as Parameters<typeof api.configureBOM>[0]);
  }

  for (let i = 0; i < childVars.length; i++) {
    const childId = resolvedChildIds[i];
    if (!childId) continue;
    const childBom = buildChildPackagingBomPayload(childId, childVars[i].packaging || []);
    if (childBom.isEmpty) continue;
    const { isEmpty: _isEmpty, ...body } = childBom;
    await api.configureBOM(body);
  }

  return savedParent;
}
