import { compareSizes } from './inventoryFormat';

type GroupArgs = {
  consolidatedItems: any[];
  warehouseEntries: any[];
  selectedWarehouseId: string;
  selectedVendorId: string;
  showZero: boolean;
  products: any[];
};

/** Groups the warehouse rows into the product cards the stock table renders, one shape per view mode. */
export function groupInventoryItems({
  consolidatedItems,
  warehouseEntries,
  selectedWarehouseId,
  selectedVendorId,
  showZero,
  products,
}: GroupArgs) {
  // 1. Grouping Consolidated view
  if (selectedWarehouseId === 'all') {
    const map: Record<string, {
      productId: string;
      productType: string;
      size?: string;
      colour: string;
      shape: string;
      weight: string;
      hsnCode: string;
      totalBoxes: number;
      vendorName: string;
      warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
      vendorDetails: {
        vendorId: string;
        vendorName: string;
        packing: number;
        qtyBoxes: number;
        warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
        batchNo?: string;
        mfgDate?: string;
        expiryDate?: string;
        _id?: string;
        manufacturingUnitName?: string;
      }[];
    }> = {};

    consolidatedItems.forEach(item => {
      if (selectedVendorId !== 'all' && item.vendorId !== selectedVendorId) {
        return;
      }
      const key = item.productId;
      if (!map[key]) {
        map[key] = {
          productId: item.productId,
          productType: item.productType,
          size: item.size,
          colour: item.colour,
          shape: item.shape,
          weight: item.weight,
          hsnCode: item.hsnCode,
          totalBoxes: 0,
          vendorName: '',
          warehouses: [],
          vendorDetails: []
        };
      }
      const g = map[key];
      g.totalBoxes += item.totalBoxes;
      
      // Merge warehouses
      (item.warehouses || []).forEach((w: any) => {
        const existingW = g.warehouses.find(x => x.warehouseId === w.warehouseId);
        if (existingW) {
          existingW.qtyBoxes += w.qtyBoxes;
        } else {
          g.warehouses.push({ ...w });
        }
      });

      // Add vendor details
      g.vendorDetails.push({
        vendorId: item.vendorId,
        vendorName: item.vendorName,
        packing: item.packing,
        qtyBoxes: item.totalBoxes,
        warehouses: item.warehouses,
        batchNo: item.batchNo || '',
        mfgDate: item.mfgDate || '',
        expiryDate: item.expiryDate || ''
      });
    });

    // Merge all products if showZero is true to include items that never had stock
    if (showZero) {
      products.forEach(p => {
        if (!map[p._id]) {
          map[p._id] = {
            productId: p._id,
            productType: p.productType || '',
            size: p.size || '',
            colour: p.colour || '',
            shape: p.shape || '',
            weight: p.weight || '',
            hsnCode: p.hsnCode || '',
            totalBoxes: 0,
            vendorName: '',
            warehouses: [],
            vendorDetails: []
          };
        }
      });
    }

    const consolidatedResult = Object.values(map);
    const filtered = showZero
      ? consolidatedResult.filter(item => (item as any).totalBoxes === 0)
      : consolidatedResult.filter(item => (item as any).totalBoxes > 0);
    return filtered.sort((a, b) => compareSizes(a.size, b.size));
  } 
  
  // 2. Grouping single godown entries
  else {
    const map: Record<string, {
      productId: string;
      productType: string;
      size?: string;
      colour: string;
      shape: string;
      weight: string;
      hsnCode: string;
      totalBoxes: number;
      vendorName: string;
      warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
      vendorDetails: {
        vendorId: string;
        vendorName: string;
        packing: number;
        qtyBoxes: number;
        warehouses: { warehouseId: string; warehouseName: string; qtyBoxes: number }[];
        _id: string;
        purchaseRate?: number;
        purchaseRateBasis?: 'unknown' | 'per_box' | 'per_piece';
        batchNo?: string;
        mfgDate?: string;
        expiryDate?: string;
        manufacturingUnitName?: string;
      }[];
    }> = {};

    warehouseEntries.forEach(entry => {
      if (selectedVendorId !== 'all' && entry.vendorId !== selectedVendorId) {
        return;
      }
      const key = entry.productId;
      if (!map[key]) {
        map[key] = {
          productId: entry.productId,
          productType: entry.productType,
          size: entry.size,
          colour: entry.colour,
          shape: entry.shape,
          weight: entry.weight,
          hsnCode: entry.hsnCode,
          totalBoxes: 0,
          vendorName: '',
          warehouses: [],
          vendorDetails: []
        };
      }
      const g = map[key];
      g.totalBoxes += entry.qtyBoxes;
      
      const existingW = g.warehouses.find(x => x.warehouseId === entry.warehouseId);
      if (existingW) {
        existingW.qtyBoxes += entry.qtyBoxes;
      } else {
        g.warehouses.push({ warehouseId: entry.warehouseId, warehouseName: entry.warehouseName, qtyBoxes: entry.qtyBoxes });
      }

      g.vendorDetails.push({
        vendorId: entry.vendorId || '',
        vendorName: entry.vendorName,
        packing: entry.packing,
        qtyBoxes: entry.qtyBoxes,
        warehouses: [{ warehouseId: entry.warehouseId, warehouseName: entry.warehouseName, qtyBoxes: entry.qtyBoxes }],
        _id: entry._id,
        purchaseRate: entry.purchaseRate || 0,
        purchaseRateBasis: entry.purchaseRateBasis || 'unknown',
        batchNo: entry.batchNo || '',
        mfgDate: entry.mfgDate || '',
        expiryDate: entry.expiryDate || '',
        manufacturingUnitName: entry.manufacturingUnitName || ''
      });
    });

    // Merge all products if showZero is true to include items that never had stock
    if (showZero) {
      products.forEach(p => {
        if (!map[p._id]) {
          map[p._id] = {
            productId: p._id,
            productType: p.productType || '',
            size: p.size || '',
            colour: p.colour || '',
            shape: p.shape || '',
            weight: p.weight || '',
            hsnCode: p.hsnCode || '',
            totalBoxes: 0,
            vendorName: '',
            warehouses: [],
            vendorDetails: []
          };
        }
      });
    }

    const result = Object.values(map);
    const filtered = showZero
      ? result.filter(item => (item as any).totalBoxes === 0)
      : result.filter(item => (item as any).totalBoxes > 0);
    return filtered.sort((a, b) => compareSizes(a.size, b.size));
  }
}
