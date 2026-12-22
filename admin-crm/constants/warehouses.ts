import type { WarehouseType } from '../utils/api';

/** A `manufacturing` warehouse is a unit's production house; the rest are stock locations. */
const WAREHOUSE_TYPE_LABELS: Record<WarehouseType, string> = {
  main: 'Main warehouse',
  manufacturing: 'Production house',
  dealer_consignment: 'Dealer consignment',
};

export const warehouseTypeLabel = (type?: WarehouseType): string =>
  WAREHOUSE_TYPE_LABELS[type || 'main'];
