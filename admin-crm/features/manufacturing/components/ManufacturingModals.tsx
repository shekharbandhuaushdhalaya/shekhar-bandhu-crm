
import type { BatchProduction, BillOfMaterials, ManufacturingUnit, Product, RawMaterial, Vendor, Warehouse } from '../../../utils/api';
import type { StageIngredient } from '../manufacturingTypes';
import BMRReportModal from '../../manufacturing/modals/BMRReportModal';
import BOMModal from '../../manufacturing/modals/BOMModal';
import BatchLifecycleCockpitModal from '../../manufacturing/modals/BatchLifecycleCockpitModal';
import CoAModal from '../../manufacturing/modals/CoAModal';
import ConfirmDeleteModal from '../../manufacturing/modals/ConfirmDeleteModal';
import FinishedProductQcModal from '../../manufacturing/modals/FinishedProductQcModal';
import LaunchBatchModal from '../../manufacturing/modals/LaunchBatchModal';
import ManufacturingUnitModal from '../../manufacturing/modals/ManufacturingUnitModal';
import PharmacopoeiaModal from '../../manufacturing/modals/PharmacopoeiaModal';
import QCSignoffModal from '../../manufacturing/modals/QCSignoffModal';
import RawMaterialModal from '../../manufacturing/modals/RawMaterialModal';
import StageActionModal from '../../manufacturing/modals/StageActionModal';
import StockTraceModal from '../../manufacturing/modals/StockTraceModal';

interface Props {
  addYieldRow: any;
  batchCockpitData: any;
  batchCockpitLoading: boolean;
  batchCockpitVisible: boolean;
  batches: BatchProduction[];
  bmrModalVisible: boolean;
  bmrReport: any;
  bomDefaultJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  bomDefaultJobWorkerId: string;
  bomDefaultPackagingMode: 'packed_by_vendor' | 'self_packed';
  bomDefaultProductionType: 'in_house' | 'job_work';
  bomError: string;
  bomIngredients: { rawMaterialId: string; qtyRequired: string; stageName?: string; itemType?: 'formulation' | 'packaging' }[];
  bomIsActive: boolean;
  bomIsDefault: boolean;
  bomModalVisible: boolean;
  bomNotes: string;
  bomOverhead: string;
  bomRecipeName: string;
  bomStages: { name: string; targetDurationDays: string }[];
  bomYield: string;
  boms: BillOfMaterials[];
  closeStageModal: any;
  coaData: any;
  coaModalVisible: boolean;
  computedTotalQty: any;
  deleteConfirmModalVisible: boolean;
  editingBomId: string | null;
  editingMaterialId: string | null;
  fetchDataset: any;
  formulaConversionError: string;
  handleAddIngredientRow: (...args: any[]) => any;
  handleAddQcYieldRow: (...args: any[]) => any;
  handleAddStageRow: (...args: any[]) => any;
  handleCloseMaterialModal: (...args: any[]) => any;
  handleCompleteProduction: () => Promise<any>;
  handleConfirmDeleteMaterial: (rm: any) => Promise<any>;
  handleIngredientChange: (...args: any[]) => any;
  handlePrintBMR: (...args: any[]) => any;
  handleQcYieldChange: (...args: any[]) => any;
  handleQcYieldQtyChange: (...args: any[]) => any;
  handleRemoveIngredientRow: (...args: any[]) => any;
  handleRemoveQcYieldRow: (...args: any[]) => any;
  handleRemoveStageRow: (...args: any[]) => any;
  handleSaveBOM: () => Promise<any>;
  handleSaveMaterial: () => Promise<any>;
  handleSaveStageAction: any;
  handleSaveUnit: () => Promise<any>;
  handleStageChange: (...args: any[]) => any;
  handleStageIngredientChange: any;
  handleStartProduction: () => Promise<any>;
  handleVerifyMaterialDispensing: any;
  handleYieldQtyChange: any;
  isDesktop: any;
  isIntegerQty: (...args: any[]) => any;
  loadedRef: any;
  loadingBmr: boolean;
  loadingCoa: boolean;
  manufacturingUnits: ManufacturingUnit[];
  materialModalVisible: boolean;
  materialToDelete: any;
  materials: RawMaterial[];
  parseSizeMl: (sizeStr: string) => number;
  pharmacopoeiaModalVisible: boolean;
  previewIngredients: any[];
  prodBatchNo: string;
  prodBomId: string;
  prodError: string;
  prodExpiryMonths: string;
  prodJobWorkMode: 'raw_materials_supplied' | 'direct_purchase' | 'none';
  prodJobWorkerChallanRef: string;
  prodJobWorkerId: string;
  prodJobWorkerName: string;
  prodManufacturingUnitId: string;
  prodPackagingMode: 'packed_by_vendor' | 'self_packed';
  prodPlannedQty: string;
  prodPlannedYields: { productId: string; plannedQty: string; size: string; enabled: boolean }[];
  prodProductId: string;
  prodProductionType: 'in_house' | 'job_work';
  productionModalVisible: boolean;
  products: Product[];
  productsForYield: any[];
  qcCoaDocumentRef: string;
  qcEnableSplit: boolean;
  qcError: string;
  qcJobWorkCharges: string;
  qcJobWorkerCertificateRef: string;
  qcModalVisible: boolean;
  qcNotes: string;
  qcPacking: string;
  qcWarehouseId: string;
  qcWasteQty: string;
  qcWasteReason: string;
  qcWorkflowBatch: any;
  qcWorkflowVisible: boolean;
  qcYieldQty: string;
  qcYields: { productId: string; actualYieldQty: string; packing: string }[];
  removeYieldRow: any;
  rmAcceptedScientificName: string;
  rmAdjustmentReason: string;
  rmBotanicalAuthority: string;
  rmBotanicalDescription: string;
  rmBotanicalName: string;
  rmBotanicalSynonyms: string[];
  rmCategory: string;
  rmCleaningLossPercent: string;
  rmCommonNames: string[];
  rmDosage: string;
  rmError: string;
  rmFamily: string;
  rmGenus: string;
  rmGuna: string[];
  rmIsScheduleE1: boolean;
  rmMaterialGrade: string;
  rmMaterialType: 'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other';
  rmMinReorder: string;
  rmMonographRef: string;
  rmName: string;
  rmOriginalStockLevel: number;
  rmPackagingType: string;
  rmPartUsed: string;
  rmPharmacopoeialStandard: string;
  rmRasa: string[];
  rmSku: string;
  rmSpecies: string;
  rmSpecification: string;
  rmStockLevel: string;
  rmTaxonomicRank: string;
  rmTaxonomicStatus: string;
  rmTaxonomySource: string;
  rmTherapeuticUses: string[];
  rmUnit: string;
  rmVipaka: string;
  rmVirya: string;
  selectYieldProduct: any;
  selectedBatchRun: BatchProduction | null;
  selectedProdId: string;
  setBatchCockpitVisible: (value: boolean) => void;
  setBmrModalVisible: (value: boolean) => void;
  setBomDefaultJobWorkMode: (value: 'raw_materials_supplied' | 'direct_purchase' | 'none') => void;
  setBomDefaultJobWorkerId: (value: string) => void;
  setBomDefaultPackagingMode: (value: 'packed_by_vendor' | 'self_packed') => void;
  setBomDefaultProductionType: (value: 'in_house' | 'job_work') => void;
  setBomIsActive: (value: boolean) => void;
  setBomIsDefault: (value: boolean) => void;
  setBomModalVisible: (value: boolean) => void;
  setBomNotes: (value: string) => void;
  setBomOverhead: (value: string) => void;
  setBomRecipeName: (value: string) => void;
  setBomYield: (value: string) => void;
  setCoaModalVisible: (value: boolean) => void;
  setDeleteConfirmModalVisible: (value: boolean) => void;
  setMaterialToDelete: (value: any) => void;
  setPharmacopoeiaModalVisible: (value: boolean) => void;
  setProdBatchNo: (value: string) => void;
  setProdBomId: (value: string) => void;
  setProdExpiryMonths: (value: string) => void;
  setProdJobWorkMode: (value: 'raw_materials_supplied' | 'direct_purchase' | 'none') => void;
  setProdJobWorkerChallanRef: (value: string) => void;
  setProdJobWorkerId: (value: string) => void;
  setProdJobWorkerName: (value: string) => void;
  setProdManufacturingUnitId: (value: string) => void;
  setProdPackagingMode: (value: 'packed_by_vendor' | 'self_packed') => void;
  setProdPlannedQty: (value: string) => void;
  setProdPlannedYields: (value: { productId: string; plannedQty: string; size: string; enabled: boolean }[]) => void;
  setProdProductId: (value: string) => void;
  setProdProductionType: (value: 'in_house' | 'job_work') => void;
  setProductionModalVisible: (value: boolean) => void;
  setQcCoaDocumentRef: (value: string) => void;
  setQcEnableSplit: (value: boolean) => void;
  setQcJobWorkCharges: (value: string) => void;
  setQcJobWorkerCertificateRef: (value: string) => void;
  setQcModalVisible: (value: boolean) => void;
  setQcNotes: (value: string) => void;
  setQcPacking: (value: string) => void;
  setQcWarehouseId: (value: string) => void;
  setQcWasteQty: (value: string) => void;
  setQcWasteReason: (value: string) => void;
  setQcWorkflowBatch: (value: any) => void;
  setQcWorkflowVisible: (value: boolean) => void;
  setRmAcceptedScientificName: (value: string) => void;
  setRmAdjustmentReason: (value: string) => void;
  setRmBotanicalAuthority: (value: string) => void;
  setRmBotanicalDescription: (value: string) => void;
  setRmBotanicalName: (value: string) => void;
  setRmBotanicalSynonyms: (value: string[]) => void;
  setRmCategory: (value: string) => void;
  setRmCleaningLossPercent: (value: string) => void;
  setRmCommonNames: (value: string[]) => void;
  setRmDosage: (value: string) => void;
  setRmFamily: (value: string) => void;
  setRmGenus: (value: string) => void;
  setRmGuna: (value: string[]) => void;
  setRmIsScheduleE1: (value: boolean) => void;
  setRmMaterialGrade: (value: string) => void;
  setRmMaterialType: (value: 'raw_material' | 'packaging' | 'consumable' | 'excipient' | 'semi_finished' | 'other') => void;
  setRmMinReorder: (value: string) => void;
  setRmMonographRef: (value: string) => void;
  setRmName: (value: string) => void;
  setRmPackagingType: (value: string) => void;
  setRmPartUsed: (value: string) => void;
  setRmPharmacopoeialStandard: (value: string) => void;
  setRmRasa: (value: string[]) => void;
  setRmSpecies: (value: string) => void;
  setRmSpecification: (value: string) => void;
  setRmStockLevel: (value: string) => void;
  setRmTaxonomicRank: (value: string) => void;
  setRmTaxonomicStatus: (value: string) => void;
  setRmTaxonomySource: (value: string) => void;
  setRmTherapeuticUses: (value: string[]) => void;
  setRmUnit: (value: string) => void;
  setRmVipaka: (value: string) => void;
  setRmVirya: (value: string) => void;
  setSelectedProdId: (value: string) => void;
  setShowYieldProductPicker: (value: boolean) => void;
  setStageLossReason: (value: string) => void;
  setStageNotes: (value: string) => void;
  setStageOperator: (value: string) => void;
  setTraceModalVisible: (value: boolean) => void;
  setTraceSearch: (value: string) => void;
  setTraceSubTab: (value: 'in' | 'out') => void;
  setUnitAddress: (value: string) => void;
  setUnitCity: (value: string) => void;
  setUnitCode: (value: string) => void;
  setUnitContact: (value: string) => void;
  setUnitModalVisible: (value: boolean) => void;
  setUnitName: (value: string) => void;
  setUnitPhone: (value: string) => void;
  setUnitPincode: (value: string) => void;
  setUnitState: (value: string) => void;
  showToast: any;
  showYieldProductPicker: boolean;
  stageAction: 'advance' | 'skip' | 'fail' | null;
  stageBatchId: string | null;
  stageDispensings: any[];
  stageError: string;
  stageIndex: number | null;
  stageIngredients: StageIngredient[];
  stageLossReason: string;
  stageModalVisible: boolean;
  stageNotes: string;
  stageOperator: string;
  stageYields: { productId: string; actualYieldQty: number; packing: number; size: string; productName?: string }[];
  traceBatchNo: string;
  traceLoading: boolean;
  traceModalVisible: boolean;
  traceResult: any;
  traceSearch: string;
  traceSubTab: 'in' | 'out';
  unitAddress: string;
  unitCity: string;
  unitCode: string;
  unitContact: string;
  unitError: string;
  unitModalVisible: boolean;
  unitName: string;
  unitPhone: string;
  unitPincode: string;
  unitState: string;
  vendors: Vendor[];
  warehouses: Warehouse[];}

export default function ManufacturingModals({
addYieldRow, batchCockpitData, batchCockpitLoading, batchCockpitVisible, batches, bmrModalVisible, bmrReport, bomDefaultJobWorkMode, bomDefaultJobWorkerId, bomDefaultPackagingMode, bomDefaultProductionType, bomError, bomIngredients, bomIsActive, bomIsDefault, bomModalVisible, bomNotes, bomOverhead, bomRecipeName, bomStages, bomYield, boms, closeStageModal, coaData, coaModalVisible, computedTotalQty, deleteConfirmModalVisible, editingBomId, editingMaterialId, fetchDataset, formulaConversionError, handleAddIngredientRow, handleAddQcYieldRow, handleAddStageRow, handleCloseMaterialModal, handleCompleteProduction, handleConfirmDeleteMaterial, handleIngredientChange, handlePrintBMR, handleQcYieldChange, handleQcYieldQtyChange, handleRemoveIngredientRow, handleRemoveQcYieldRow, handleRemoveStageRow, handleSaveBOM, handleSaveMaterial, handleSaveStageAction, handleSaveUnit, handleStageChange, handleStageIngredientChange, handleStartProduction, handleVerifyMaterialDispensing, handleYieldQtyChange, isDesktop, isIntegerQty, loadedRef, loadingBmr, loadingCoa, manufacturingUnits, materialModalVisible, materialToDelete, materials, parseSizeMl, pharmacopoeiaModalVisible, previewIngredients, prodBatchNo, prodBomId, prodError, prodExpiryMonths, prodJobWorkMode, prodJobWorkerChallanRef, prodJobWorkerId, prodJobWorkerName, prodManufacturingUnitId, prodPackagingMode, prodPlannedQty, prodPlannedYields, prodProductId, prodProductionType, productionModalVisible, products, productsForYield, qcCoaDocumentRef, qcEnableSplit, qcError, qcJobWorkCharges, qcJobWorkerCertificateRef, qcModalVisible, qcNotes, qcPacking, qcWarehouseId, qcWasteQty, qcWasteReason, qcWorkflowBatch, qcWorkflowVisible, qcYieldQty, qcYields, removeYieldRow, rmAcceptedScientificName, rmAdjustmentReason, rmBotanicalAuthority, rmBotanicalDescription, rmBotanicalName, rmBotanicalSynonyms, rmCategory, rmCleaningLossPercent, rmCommonNames, rmDosage, rmError, rmFamily, rmGenus, rmGuna, rmIsScheduleE1, rmMaterialGrade, rmMaterialType, rmMinReorder, rmMonographRef, rmName, rmOriginalStockLevel, rmPackagingType, rmPartUsed, rmPharmacopoeialStandard, rmRasa, rmSku, rmSpecies, rmSpecification, rmStockLevel, rmTaxonomicRank, rmTaxonomicStatus, rmTaxonomySource, rmTherapeuticUses, rmUnit, rmVipaka, rmVirya, selectYieldProduct, selectedBatchRun, selectedProdId, setBatchCockpitVisible, setBmrModalVisible, setBomDefaultJobWorkMode, setBomDefaultJobWorkerId, setBomDefaultPackagingMode, setBomDefaultProductionType, setBomIsActive, setBomIsDefault, setBomModalVisible, setBomNotes, setBomOverhead, setBomRecipeName, setBomYield, setCoaModalVisible, setDeleteConfirmModalVisible, setMaterialToDelete, setPharmacopoeiaModalVisible, setProdBatchNo, setProdBomId, setProdExpiryMonths, setProdJobWorkMode, setProdJobWorkerChallanRef, setProdJobWorkerId, setProdJobWorkerName, setProdManufacturingUnitId, setProdPackagingMode, setProdPlannedQty, setProdPlannedYields, setProdProductId, setProdProductionType, setProductionModalVisible, setQcCoaDocumentRef, setQcEnableSplit, setQcJobWorkCharges, setQcJobWorkerCertificateRef, setQcModalVisible, setQcNotes, setQcPacking, setQcWarehouseId, setQcWasteQty, setQcWasteReason, setQcWorkflowBatch, setQcWorkflowVisible, setRmAcceptedScientificName, setRmAdjustmentReason, setRmBotanicalAuthority, setRmBotanicalDescription, setRmBotanicalName, setRmBotanicalSynonyms, setRmCategory, setRmCleaningLossPercent, setRmCommonNames, setRmDosage, setRmFamily, setRmGenus, setRmGuna, setRmIsScheduleE1, setRmMaterialGrade, setRmMaterialType, setRmMinReorder, setRmMonographRef, setRmName, setRmPackagingType, setRmPartUsed, setRmPharmacopoeialStandard, setRmRasa, setRmSpecies, setRmSpecification, setRmStockLevel, setRmTaxonomicRank, setRmTaxonomicStatus, setRmTaxonomySource, setRmTherapeuticUses, setRmUnit, setRmVipaka, setRmVirya, setSelectedProdId, setShowYieldProductPicker, setStageLossReason, setStageNotes, setStageOperator, setTraceModalVisible, setTraceSearch, setTraceSubTab, setUnitAddress, setUnitCity, setUnitCode, setUnitContact, setUnitModalVisible, setUnitName, setUnitPhone, setUnitPincode, setUnitState, showToast, showYieldProductPicker, stageAction, stageBatchId, stageDispensings, stageError, stageIndex, stageIngredients, stageLossReason, stageModalVisible, stageNotes, stageOperator, stageYields, traceBatchNo, traceLoading, traceModalVisible, traceResult, traceSearch, traceSubTab, unitAddress, unitCity, unitCode, unitContact, unitError, unitModalVisible, unitName, unitPhone, unitPincode, unitState, vendors, warehouses
}: Props) {
  return (
    <>
      {/* ── Modals (extracted into focused components) ─────────────────────────── */}

      <ManufacturingUnitModal
        visible={unitModalVisible}
        unitName={unitName} setUnitName={setUnitName}
        unitCode={unitCode} setUnitCode={setUnitCode}
        unitAddress={unitAddress} setUnitAddress={setUnitAddress}
        unitCity={unitCity} setUnitCity={setUnitCity}
        unitState={unitState} setUnitState={setUnitState}
        unitPincode={unitPincode} setUnitPincode={setUnitPincode}
        unitContact={unitContact} setUnitContact={setUnitContact}
        unitPhone={unitPhone} setUnitPhone={setUnitPhone}
        unitError={unitError}
        onClose={() => setUnitModalVisible(false)}
        onSave={handleSaveUnit}
      />

      <RawMaterialModal
        visible={materialModalVisible}
        editingMaterialId={editingMaterialId}
        rmName={rmName} setRmName={setRmName}
        rmMaterialType={rmMaterialType} setRmMaterialType={setRmMaterialType}
        rmPackagingType={rmPackagingType} setRmPackagingType={setRmPackagingType}
        rmMaterialGrade={rmMaterialGrade} setRmMaterialGrade={setRmMaterialGrade}
        rmSpecification={rmSpecification} setRmSpecification={setRmSpecification}
        rmBotanicalName={rmBotanicalName} setRmBotanicalName={setRmBotanicalName}
        rmAcceptedScientificName={rmAcceptedScientificName} setRmAcceptedScientificName={setRmAcceptedScientificName}
        rmFamily={rmFamily} setRmFamily={setRmFamily}
        rmGenus={rmGenus} setRmGenus={setRmGenus}
        rmSpecies={rmSpecies} setRmSpecies={setRmSpecies}
        rmBotanicalAuthority={rmBotanicalAuthority} setRmBotanicalAuthority={setRmBotanicalAuthority}
        rmTaxonomicRank={rmTaxonomicRank} setRmTaxonomicRank={setRmTaxonomicRank}
        rmTaxonomicStatus={rmTaxonomicStatus} setRmTaxonomicStatus={setRmTaxonomicStatus}
        rmBotanicalSynonyms={rmBotanicalSynonyms} setRmBotanicalSynonyms={setRmBotanicalSynonyms}
        rmCommonNames={rmCommonNames} setRmCommonNames={setRmCommonNames}
        rmTaxonomySource={rmTaxonomySource} setRmTaxonomySource={setRmTaxonomySource}
        rmTherapeuticUses={rmTherapeuticUses} setRmTherapeuticUses={setRmTherapeuticUses}
        rmRasa={rmRasa} setRmRasa={setRmRasa}
        rmVirya={rmVirya} setRmVirya={setRmVirya}
        rmVipaka={rmVipaka} setRmVipaka={setRmVipaka}
        rmGuna={rmGuna} setRmGuna={setRmGuna}
        rmDosage={rmDosage} setRmDosage={setRmDosage}
        rmBotanicalDescription={rmBotanicalDescription} setRmBotanicalDescription={setRmBotanicalDescription}
        rmPartUsed={rmPartUsed} setRmPartUsed={setRmPartUsed}
        rmSku={rmSku}
        rmUnit={rmUnit} setRmUnit={setRmUnit}
        rmCategory={rmCategory} setRmCategory={setRmCategory}
        rmPharmacopoeialStandard={rmPharmacopoeialStandard} setRmPharmacopoeialStandard={setRmPharmacopoeialStandard}
        rmMonographRef={rmMonographRef} setRmMonographRef={setRmMonographRef}
        rmIsScheduleE1={rmIsScheduleE1} setRmIsScheduleE1={setRmIsScheduleE1}
        rmMinReorder={rmMinReorder} setRmMinReorder={setRmMinReorder}
        rmCleaningLossPercent={rmCleaningLossPercent} setRmCleaningLossPercent={setRmCleaningLossPercent}
        rmError={rmError}
        rmStockLevel={rmStockLevel} setRmStockLevel={setRmStockLevel}
        rmOriginalStockLevel={rmOriginalStockLevel}
        rmAdjustmentReason={rmAdjustmentReason} setRmAdjustmentReason={setRmAdjustmentReason}
        onClose={handleCloseMaterialModal}
        onSave={handleSaveMaterial}
      />

      <BOMModal
        visible={bomModalVisible}
        editingBomId={editingBomId}
        selectedProdId={selectedProdId} setSelectedProdId={setSelectedProdId}
        bomYield={bomYield} setBomYield={setBomYield}
        bomIngredients={bomIngredients}
        bomError={bomError}
        bomIsActive={bomIsActive} setBomIsActive={setBomIsActive}
        bomIsDefault={bomIsDefault} setBomIsDefault={setBomIsDefault}
        bomRecipeName={bomRecipeName} setBomRecipeName={setBomRecipeName}
        bomNotes={bomNotes} setBomNotes={setBomNotes}
        bomOverhead={bomOverhead} setBomOverhead={setBomOverhead}
        bomDefaultProductionType={bomDefaultProductionType} setBomDefaultProductionType={setBomDefaultProductionType}
        bomDefaultJobWorkMode={bomDefaultJobWorkMode} setBomDefaultJobWorkMode={setBomDefaultJobWorkMode}
        bomDefaultPackagingMode={bomDefaultPackagingMode} setBomDefaultPackagingMode={setBomDefaultPackagingMode}
        bomDefaultJobWorkerId={bomDefaultJobWorkerId} setBomDefaultJobWorkerId={setBomDefaultJobWorkerId}
        bomStages={bomStages}
        products={products}
        materials={materials}
        vendors={vendors}
        onClose={() => setBomModalVisible(false)}
        onSave={handleSaveBOM}
        onAddIngredient={handleAddIngredientRow}
        onRemoveIngredient={handleRemoveIngredientRow}
        onIngredientChange={handleIngredientChange}
        onAddStage={handleAddStageRow}
        onRemoveStage={handleRemoveStageRow}
        onStageChange={handleStageChange}
      />

      <LaunchBatchModal
        visible={productionModalVisible}
        products={products}
        vendors={vendors}
        manufacturingUnits={manufacturingUnits}
        boms={boms}
        materials={materials}
        prodProductId={prodProductId} setProdProductId={setProdProductId}
        prodBomId={prodBomId} setProdBomId={setProdBomId}
        prodPlannedQty={prodPlannedQty} setProdPlannedQty={setProdPlannedQty}
        prodBatchNo={prodBatchNo} setProdBatchNo={setProdBatchNo}
        prodExpiryMonths={prodExpiryMonths} setProdExpiryMonths={setProdExpiryMonths}
        prodProductionType={prodProductionType} setProdProductionType={setProdProductionType}
        prodJobWorkMode={prodJobWorkMode} setProdJobWorkMode={setProdJobWorkMode}
        prodPackagingMode={prodPackagingMode} setProdPackagingMode={setProdPackagingMode}
        prodJobWorkerId={prodJobWorkerId} setProdJobWorkerId={setProdJobWorkerId}
        prodJobWorkerName={prodJobWorkerName} setProdJobWorkerName={setProdJobWorkerName}
        prodJobWorkerChallanRef={prodJobWorkerChallanRef} setProdJobWorkerChallanRef={setProdJobWorkerChallanRef}
        prodManufacturingUnitId={prodManufacturingUnitId} setProdManufacturingUnitId={setProdManufacturingUnitId}
        prodError={prodError}
        formulaConversionError={formulaConversionError}
        computedTotalQty={computedTotalQty}
        prodPlannedYields={prodPlannedYields} setProdPlannedYields={setProdPlannedYields}
        previewIngredients={previewIngredients}
        onClose={() => setProductionModalVisible(false)}
        onLaunch={handleStartProduction}
      />

      <QCSignoffModal
        visible={qcModalVisible}
        selectedBatchRun={selectedBatchRun}
        warehouses={warehouses}
        products={products}
        qcYieldQty={qcYieldQty} setQcYieldQty={handleQcYieldQtyChange}
        qcPacking={qcPacking} setQcPacking={setQcPacking}
        qcWasteQty={qcWasteQty} setQcWasteQty={setQcWasteQty}
        qcWasteReason={qcWasteReason} setQcWasteReason={setQcWasteReason}
        qcNotes={qcNotes} setQcNotes={setQcNotes}
        qcJobWorkerCertificateRef={qcJobWorkerCertificateRef} setQcJobWorkerCertificateRef={setQcJobWorkerCertificateRef}
        qcCoaDocumentRef={qcCoaDocumentRef} setQcCoaDocumentRef={setQcCoaDocumentRef}
        qcJobWorkCharges={qcJobWorkCharges} setQcJobWorkCharges={setQcJobWorkCharges}
        qcWarehouseId={qcWarehouseId} setQcWarehouseId={setQcWarehouseId}
        qcError={qcError}
        qcEnableSplit={qcEnableSplit} setQcEnableSplit={setQcEnableSplit}
        qcYields={qcYields}
        onClose={() => setQcModalVisible(false)}
        onComplete={handleCompleteProduction}
        onAddQcYieldRow={handleAddQcYieldRow}
        onRemoveQcYieldRow={handleRemoveQcYieldRow}
        onQcYieldChange={handleQcYieldChange}
      />

      <FinishedProductQcModal
        visible={qcWorkflowVisible}
        batch={qcWorkflowBatch}
        onClose={() => setQcWorkflowVisible(false)}
        onCompleted={() => {
          setQcWorkflowVisible(false);
          setQcWorkflowBatch(null);
          loadedRef.current.delete('batches');
          fetchDataset('batches');
        }}
      />

      <BatchLifecycleCockpitModal
        visible={batchCockpitVisible}
        loading={batchCockpitLoading}
        data={batchCockpitData}
        onClose={() => setBatchCockpitVisible(false)}
      />
      <BMRReportModal
        visible={bmrModalVisible}
        loadingBmr={loadingBmr}
        bmrReport={bmrReport}
        onClose={() => setBmrModalVisible(false)}
        onPrint={handlePrintBMR}
      />

      <CoAModal
        visible={coaModalVisible}
        loadingCoa={loadingCoa}
        coaData={coaData}
        onClose={() => setCoaModalVisible(false)}
      />

      <PharmacopoeiaModal
        visible={pharmacopoeiaModalVisible}
        onClose={() => setPharmacopoeiaModalVisible(false)}
        onRefreshMaterials={() => fetchDataset('materials')}
        showToast={showToast}
      />

      {/* ── Genealogy / Trace / Stage Modals ────────────────── */}
      <StockTraceModal
        visible={traceModalVisible}
        traceLoading={traceLoading}
        traceResult={traceResult}
        traceBatchNo={traceBatchNo}
        traceSearch={traceSearch}
        setTraceSearch={setTraceSearch}
        traceSubTab={traceSubTab}
        setTraceSubTab={setTraceSubTab}
        isDesktop={isDesktop}
        onClose={() => setTraceModalVisible(false)}
        isIntegerQty={isIntegerQty}
      />

      <StageActionModal
        visible={stageModalVisible}
        onClose={closeStageModal}
        stageAction={stageAction}
        stageError={stageError}
        stageOperator={stageOperator}
        setStageOperator={setStageOperator}
        stageNotes={stageNotes}
        setStageNotes={setStageNotes}
        stageBatchId={stageBatchId}
        stageIndex={stageIndex}
        batches={batches}
        productsForYield={productsForYield}
        parseSizeMl={parseSizeMl}
        stageYields={stageYields}
        handleYieldQtyChange={handleYieldQtyChange}
        addYieldRow={addYieldRow}
        removeYieldRow={removeYieldRow}
        showYieldProductPicker={showYieldProductPicker}
        setShowYieldProductPicker={setShowYieldProductPicker}
        selectYieldProduct={selectYieldProduct}
        stageIngredients={stageIngredients}
        handleStageIngredientChange={handleStageIngredientChange}
        stageLossReason={stageLossReason}
        setStageLossReason={setStageLossReason}
        stageDispensings={stageDispensings}
        handleVerifyMaterialDispensing={handleVerifyMaterialDispensing}
        handleSaveStageAction={handleSaveStageAction}
      />

      {/* Confirm Delete Raw Material / Ingredient Modal */}
      <ConfirmDeleteModal
        visible={deleteConfirmModalVisible}
        rawMaterial={materialToDelete}
        onClose={() => {
          setDeleteConfirmModalVisible(false);
          setMaterialToDelete(null);
        }}
        onConfirmDelete={handleConfirmDeleteMaterial}
      />
    </>
  );
}
