export interface StageIngredient {
  rawMaterialId: string;
  rawMaterialEntryId?: string;
  lotNo?: string;
  qtyReserved?: number;
  name: string;
  unit: string;
  qtyTheoretical: number;
  actualQty: string;
  wastage: string;
  itemType?: string;
  qtyRequiredPerUnit?: number;
  stockAvailable?: number;
}
