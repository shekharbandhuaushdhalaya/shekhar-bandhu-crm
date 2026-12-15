import React from 'react';
import type { Product, Vendor, Warehouse } from '../../../utils/api';
import type { StockEntryRef } from '../groupInventoryItems';
import AddWarehouseModal from '../modals/AddWarehouseModal';
import AddStockModal from '../modals/AddStockModal';
import AdjustStockModal from '../modals/AdjustStockModal';
import EditInventoryCostModal from '../modals/EditInventoryCostModal';
import StockLedgerModal from '../modals/StockLedgerModal';
import AddTransferModal from '../modals/AddTransferModal';

interface Props {
  warehouses: Warehouse[];
  products: Product[];
  vendors: Vendor[];
  selectedWarehouseId: string;
  addWarehouseVisible: boolean;
  addStockVisible: boolean;
  addStockInitialProductId: string;
  adjustStockVisible: boolean;
  costBasisVisible: boolean;
  ledgerVisible: boolean;
  addTransferVisible: boolean;
  editingWarehouse: Warehouse | null;
  selectedEntry: StockEntryRef | null;
  selectedCostEntry: StockEntryRef | null;
  selectedLedgerProduct: { id: string; name: string; packing?: number; vendorId?: string } | null;
  setAddWarehouseVisible: (visible: boolean) => void;
  setEditingWarehouse: (warehouse: Warehouse | null) => void;
  setAddStockVisible: (visible: boolean) => void;
  setAdjustStockVisible: (visible: boolean) => void;
  setCostBasisVisible: (visible: boolean) => void;
  setLedgerVisible: (visible: boolean) => void;
  setAddTransferVisible: (visible: boolean) => void;
  setSelectedEntry: (entry: StockEntryRef | null) => void;
  setSelectedCostEntry: (entry: StockEntryRef | null) => void;
  setSelectedLedgerProduct: (product: Props['selectedLedgerProduct']) => void;
  loadData: () => void;
}

export default function InventoryModals(props: Props) {
  const {
    warehouses, products, vendors, selectedWarehouseId,
    addWarehouseVisible, addStockVisible, addStockInitialProductId, adjustStockVisible,
    costBasisVisible, ledgerVisible, addTransferVisible, editingWarehouse,
    selectedEntry, selectedCostEntry, selectedLedgerProduct,
    setAddWarehouseVisible, setEditingWarehouse, setAddStockVisible, setAdjustStockVisible,
    setCostBasisVisible, setLedgerVisible, setAddTransferVisible, setSelectedEntry,
    setSelectedCostEntry, setSelectedLedgerProduct, loadData,
  } = props;

  return (
    <>
  <AddWarehouseModal
          visible={addWarehouseVisible}
          onClose={() => { setAddWarehouseVisible(false); setEditingWarehouse(null); }}
          onSaved={loadData}
          warehouse={editingWarehouse}
        />

        <AddStockModal
          visible={addStockVisible}
          initialProductId={addStockInitialProductId}
          onClose={() => setAddStockVisible(false)}
          onSaved={loadData}
          warehouses={warehouses}
          products={products}
          vendors={vendors}
        />

        <AdjustStockModal
          visible={adjustStockVisible}
          entry={selectedEntry}
          onClose={() => { setSelectedEntry(null); setAdjustStockVisible(false); }}
          onSaved={loadData}
          products={products}
        />

        <EditInventoryCostModal
          visible={costBasisVisible}
          entry={selectedCostEntry}
          onClose={() => { setSelectedCostEntry(null); setCostBasisVisible(false); }}
          onSaved={loadData}
        />

        <StockLedgerModal
          visible={ledgerVisible}
          productInfo={selectedLedgerProduct}
          warehouseId={selectedWarehouseId}
          onClose={() => { setSelectedLedgerProduct(null); setLedgerVisible(false); loadData(); }}
        />

        <AddTransferModal
          visible={addTransferVisible}
          onClose={() => setAddTransferVisible(false)}
          onSaved={loadData}
          warehouses={warehouses}
          products={products}
        />
    </>
  );
}
