/**
 * The purchase form's destination picker offers manufacturing units first, but a purchase
 * invoice has to name the warehouse that receives the stock — finalization posts every line
 * against `warehouseId`, and a unit id there fails with WAREHOUSE_NOT_FOUND. A unit's stock
 * belongs in its production house, so the picker's choice is resolved to that warehouse
 * before the draft is written.
 */
export type DestinationWarehouse = {
  _id: string;
  name: string;
  manufacturingUnitId?: string | null;
};

export type DestinationUnit = { _id: string; name: string };

export type PurchaseDestination = {
  warehouseId: string;
  warehouseName: string;
  unitName: string;
  /** Set when the chosen unit has no production house to receive the stock. */
  missingProductionHouse: string | null;
};

export function resolvePurchaseDestination(
  choiceId: string | undefined,
  warehouses: DestinationWarehouse[],
  units: DestinationUnit[],
): PurchaseDestination {
  if (!choiceId) {
    return { warehouseId: '', warehouseName: '', unitName: '', missingProductionHouse: null };
  }

  const warehouse = warehouses.find(candidate => candidate._id === choiceId);
  if (warehouse) {
    return { warehouseId: warehouse._id, warehouseName: warehouse.name, unitName: '', missingProductionHouse: null };
  }

  const unit = units.find(candidate => candidate._id === choiceId);
  if (unit) {
    const productionHouse = warehouses.find(candidate => candidate.manufacturingUnitId === unit._id);
    if (productionHouse) {
      return {
        warehouseId: productionHouse._id,
        warehouseName: productionHouse.name,
        unitName: unit.name,
        missingProductionHouse: null,
      };
    }
    return { warehouseId: '', warehouseName: '', unitName: unit.name, missingProductionHouse: unit.name };
  }

  return { warehouseId: choiceId, warehouseName: '', unitName: '', missingProductionHouse: null };
}
