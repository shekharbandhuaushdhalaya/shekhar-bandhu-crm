
import { View, ScrollView } from 'react-native';
import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from '../../../components/AppText';
import { useTheme, useStyles } from '../../../utils/themeContext';
import type { BatchProduction, BillOfMaterials, ManufacturingUnit, Product, RawMaterial, Vendor, Warehouse } from '../../../utils/api';
import type { StageIngredient } from '../manufacturingTypes';
import { createStyles } from '../manufacturingStyles';
import BMRReportModal from '../../manufacturing/modals/BMRReportModal';
import BOMModal from '../../manufacturing/modals/BOMModal';
import BatchLifecycleCockpitModal from '../../manufacturing/modals/BatchLifecycleCockpitModal';
import CoAModal from '../../manufacturing/modals/CoAModal';
import ConfirmDeleteModal from '../../manufacturing/modals/ConfirmDeleteModal';
import FinishedProductQcModal from '../../manufacturing/modals/FinishedProductQcModal';
import { FormField } from '../../../components/FormField';
import { Ionicons } from '@expo/vector-icons';
import LaunchBatchModal from '../../manufacturing/modals/LaunchBatchModal';
import ManufacturingUnitModal from '../../manufacturing/modals/ManufacturingUnitModal';
import PharmacopoeiaModal from '../../manufacturing/modals/PharmacopoeiaModal';
import QCSignoffModal from '../../manufacturing/modals/QCSignoffModal';
import { Spacing, Radius, Typography } from '../../../constants/theme';
import RawMaterialModal from '../../manufacturing/modals/RawMaterialModal';
import StockTraceModal from '../../manufacturing/modals/StockTraceModal';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { WorkspaceButton } from '../../../components/WorkspaceButton';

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
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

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

      {/* ======================================================== */}
      {/* MODAL 9: STAGE ADVANCE / SKIP CONFIRMATION */}
      {/* ======================================================== */}
      <AppModal
        visible={stageModalVisible}
        onClose={closeStageModal}
        title={stageAction === 'advance' ? 'Complete manufacturing stage' : 'Skip manufacturing stage'}
        size="md"
        keyboardAvoiding
        bodyStyle={{ padding: Spacing.lg }}
        footer={[
          { label: 'Cancel', variant: 'secondary', onPress: closeStageModal },
          {
            label: stageAction === 'advance'
              ? (stageIngredients.length > 0 ? 'Submit dispensing for verification' : 'Complete stage')
              : 'Skip stage',
            variant: stageAction === 'skip' ? 'danger' : 'primary',
            onPress: handleSaveStageAction,
          },
        ]}
      >
        {stageError ? <Text style={styles.modalError}>{stageError}</Text> : null}
        <>
          <Text style={{ ...Typography.bodySm, color: colors.text.secondary, marginBottom: Spacing.compact }}>
            {stageAction === 'advance'
              ? 'Confirm that this production stage has been successfully processed and completed.'
              : 'Specify the justification reason for bypassing this manufacturing step.'}
          </Text>

          <FormField label="Operator / Signoff By" required>
            <TextInput
              style={styles.input}
              placeholder="Enter operator or supervisor name"
              placeholderTextColor={colors.text.muted}
              value={stageOperator}
              onChangeText={setStageOperator}
            />
          </FormField>

          <Text style={styles.inputLabel}>
            {stageAction === 'advance' ? 'Process Notes / Observations (Optional)' : 'Reason for Skipping *'}
          </Text>
          <TextInput
            style={[styles.input, { height: 80, paddingVertical: Spacing.sm }]}
            placeholder={stageAction === 'advance' ? "e.g. Temperature stable, mixing completed in 40 mins" : "e.g. Stage not required for this specific formulation run"}
            placeholderTextColor={colors.text.muted}
            value={stageNotes}
            onChangeText={setStageNotes}
            multiline
            numberOfLines={3}
          />

          {stageAction === 'advance' && stageBatchId && (() => {
            const batch = batches.find(b => b._id === stageBatchId);
            if (!batch) return null;
            const stage = batch.stages[stageIndex || 0];
            if (!stage) return null;
            const isPacking = stage.name.trim().toLowerCase().includes('pack') || stage.name.trim().toLowerCase().includes('label');
            if (!isPacking) return null;
            return (
              <View style={{ marginTop: Spacing.compact, marginBottom: Spacing.compact }}>
                <Text style={[styles.inputLabel, { color: colors.primary }]}>Production Yields (Bottle Split) *</Text>
                <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginBottom: Spacing.sm }}>
                  Set the actual bottle sizes and quantities filled. Packaging material requirements auto-update.
                </Text>
                {stageYields.map((y, yIdx) => {
                  const prod = productsForYield.find(p => p._id === y.productId);
                  return (
                    <View key={y.productId + yIdx} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.tight, backgroundColor: colors.bg.card, borderRadius: Radius.sm, padding: Spacing.sm, borderWidth: 1, borderColor: colors.border }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{prod?.name || 'Unknown'}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{y.size || prod?.size || ''}</Text>
                      </View>
                      <TextInput
                        style={{ ...Typography.body, width: 80, height: 36, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, fontWeight: '600', color: colors.text.primary, textAlign: 'center', backgroundColor: colors.bg.primary }}
                        keyboardType="numeric"
                        value={y.actualYieldQty > 0 ? String(y.actualYieldQty) : ''}
                        onChangeText={v => handleYieldQtyChange(yIdx, v)}
                        placeholder="0"
                        placeholderTextColor={colors.text.muted}
                      />
                      <TouchableOpacity onPress={() => removeYieldRow(yIdx)} style={{ padding: Spacing.xs }}>
                        <Ionicons name="close-circle" size={20} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  );
                })}
                <WorkspaceButton label="Add Product / Size" icon="add-circle-outline" onPress={addYieldRow} variant="secondary" style={{ marginBottom: Spacing.xs }} />
                {stageYields.length > 0 && (() => {
                  const totalUnits = stageYields.reduce((s, y) => s + (y.actualYieldQty || 0), 0);
                  const totalVolumeMl = stageYields.reduce((s, y) => {
                    const prod = productsForYield.find(p => p._id === y.productId);
                    return s + parseSizeMl(y.size || prod?.size || '') * (y.actualYieldQty || 0);
                  }, 0);
                  // Available volume = sum of planned yields × sizes
                  const batch2 = batches.find(b => b._id === stageBatchId);
                  const availableMl = (() => {
                    if (!batch2) return 0;
                    const py = (batch2 as any).plannedYields;
                    if (py && py.length > 0) {
                      return py.reduce((s: number, y: any) => {
                        return s + parseSizeMl(y.size || '') * (y.plannedQty || 0);
                      }, 0);
                    }
                    // Fallback: if single product, use plannedQty converted from basis unit
                    const qty = batch2.plannedQty || 0;
                    const unit = ((batch2.bomSnapshot as any)?.formulationBasisUnit || 'ml').toLowerCase();
                    const basisVolMl = unit === 'l' ? qty * 1000 : qty;
                    const basis = (batch2.bomSnapshot as any)?.formulationBasis || 100;
                    return basis > 0 ? (basisVolMl / basis) * basis : 0;
                  })();
                  const overVolume = availableMl > 0 && totalVolumeMl > availableMl;
                  return (
                    <View style={{ marginBottom: Spacing.xs }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                        <Text style={{ ...Typography.bodySm, color: colors.text.secondary }}>
                          Total: <Text style={{ fontWeight: '600', color: colors.primary }}>{totalUnits} units</Text>
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.xs }}>
                        <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                          Volume: <Text style={{ fontWeight: '600', color: overVolume ? colors.danger : colors.success }}>{totalVolumeMl} ml</Text>
                        </Text>
                        <Text style={{ ...Typography.caption, color: colors.text.muted }}>
                          / {availableMl} ml available
                        </Text>
                        {overVolume && (
                          <Text style={{ ...Typography.caption, color: colors.danger }}>
                             Over by {(totalVolumeMl - availableMl).toFixed(0)} ml
                          </Text>
                        )}
                      </View>
                    </View>
                  );
                })()}
              </View>
            );
          })()}

          {/* Product picker for adding yield items — only show size variants of the batch's main product */}
          {showYieldProductPicker && (() => {
            const batchP = batches.find(b => b._id === stageBatchId);
            const mainProdId = typeof batchP?.productId === 'string' ? batchP.productId : (batchP?.productId as any)?._id || '';
            const variantIds = new Set<string>();
            if (mainProdId) {
              variantIds.add(mainProdId);
              productsForYield.forEach(p => { if (p.parentId === mainProdId) variantIds.add(p._id); });
            }
            const availableVariants = productsForYield.filter(p => variantIds.has(p._id) && !stageYields.some(y => y.productId === p._id));
            return (
              <View style={{ marginTop: Spacing.sm, marginBottom: Spacing.compact, backgroundColor: colors.bg.card, borderRadius: Radius.md, padding: Spacing.sm, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>Select Product / Size</Text>
                <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                  {availableVariants.map(prod => (
                    <TouchableOpacity
                      key={prod._id}
                      onPress={() => selectYieldProduct(prod)}
                      style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border + '60' }}
                    >
                      <View>
                        <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{prod.name}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>{prod.size || ''}</Text>
                      </View>
                      <Ionicons name="add" size={18} color={colors.primary} />
                    </TouchableOpacity>
                  ))}
                  {availableVariants.length === 0 && (
                    <Text style={{ ...Typography.bodySm, color: colors.text.muted, padding: Spacing.sm }}>All sizes added</Text>
                  )}
                </ScrollView>
                <TouchableOpacity onPress={() => setShowYieldProductPicker(false)} style={{ alignSelf: 'flex-end', padding: Spacing.xs, marginTop: Spacing.xs }}>
                  <Text style={{ ...Typography.bodySm, color: colors.text.muted }}>Close</Text>
                </TouchableOpacity>
              </View>
            );
          })()}

          {stageAction === 'advance' && stageIngredients.length > 0 && (
            <View style={{ marginTop: Spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, marginBottom: Spacing.xs }}>
                <Ionicons name="flask-outline" size={16} color={colors.primary} />
                <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>
                  Raw Materials Added at This Stage
                </Text>
              </View>
              <Text style={{ ...Typography.caption, color: colors.text.secondary, marginBottom: Spacing.compact }}>
                Theoretical qty is auto-calculated from your formula. Enter the actual qty used — wastage is computed automatically.
              </Text>
              {stageIngredients.map((si, siIdx) => {
                const actual = parseFloat(si.actualQty) || 0;
                const theoretical = si.qtyTheoretical || 0;
                const wastageNum = parseFloat(si.wastage) || 0;
                const wastePct = theoretical > 0 ? ((wastageNum / theoretical) * 100).toFixed(1) : '0';
                const isOverUsed = actual > theoretical * 1.01;
                const isLoss = wastageNum > 0;
                return (
                  <View
                    key={si.rawMaterialId + siIdx}
                    style={{
                      backgroundColor: colors.bg.card,
                      borderRadius: Radius.md,
                      padding: Spacing.compact,
                      marginBottom: Spacing.compact,
                      borderWidth: 1,
                      borderColor: isLoss ? colors.warning + '60' : colors.border,
                      borderLeftWidth: 4,
                      borderLeftColor: isLoss ? colors.warning : colors.success,
                    }}
                  >
                    {/* Header */}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.snug }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ ...Typography.body, fontWeight: '600', color: colors.text.primary }}>{si.name}</Text>
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs }}>Reserved lot: {si.lotNo || 'No reserved lot'} · Reserved: {si.qtyReserved || 0} {si.unit}</Text>
                        <Text style={{ ...Typography.caption, color: colors.text.muted, marginTop: 1 }}>
                          Formula standard: <Text style={{ fontWeight: '600', color: colors.primary }}>{theoretical.toFixed(3)} {si.unit}</Text>
                        </Text>
                        {si.stockAvailable !== undefined && (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: Spacing.xxs }}>
                            <Text style={{ ...Typography.eyebrow, color: colors.text.muted }}>Reserved:</Text>
                            <Text style={{ ...Typography.caption, color: (si.stockAvailable || 0) >= theoretical ? colors.success : colors.danger }}>
                              {si.stockAvailable} {si.unit}
                            </Text>
                            {(si.stockAvailable || 0) < theoretical && (
                              <Text style={{ ...Typography.eyebrow, color: colors.danger }}> Short by {(theoretical - (si.stockAvailable || 0)).toFixed(2)}</Text>
                            )}
                          </View>
                        )}
                      </View>
                      {isLoss ? (
                        <View style={{ backgroundColor: colors.warning + '20', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.xs }}>
                          <Text style={{ ...Typography.caption, color: colors.warning }}>{wastePct}% process loss</Text>
                        </View>
                      ) : (
                        <View style={{ backgroundColor: colors.success + '20', paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: Radius.xs }}>
                          <Text style={{ ...Typography.caption, color: colors.success }}>No loss</Text>
                        </View>
                      )}
                    </View>

                    {/* Two input fields side by side */}
                    <View style={{ flexDirection: 'row', gap: Spacing.snug, marginBottom: Spacing.snug }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ ...Typography.caption, color: colors.text.muted, marginBottom: Spacing.xs, fontWeight: '600' }}>
                           Weighed / issued ({si.unit})
                        </Text>
                        <TextInput
                          style={[styles.input, { height: 44, marginBottom: 0, borderColor: isOverUsed ? colors.danger : colors.border, fontWeight: '600' }]}
                          keyboardType="decimal-pad"
                          value={si.actualQty}
                          onChangeText={v => handleStageIngredientChange(siIdx, 'actualQty', v)}
                          placeholderTextColor={colors.text.muted}
                          placeholder={theoretical.toFixed(3)}
                        />
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs }}>Submitted for independent stock issue</Text>
                        {isOverUsed && (
                          <Text style={{ ...Typography.eyebrow, color: colors.danger, marginTop: Spacing.xxs }}> More than formula qty</Text>
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ ...Typography.caption, color: colors.warning, marginBottom: Spacing.xs, fontWeight: '600' }}>
                           Process Loss ({si.unit})
                        </Text>
                        <TextInput
                          style={[styles.input, { height: 44, marginBottom: 0, borderColor: isLoss ? colors.warning + '80' : colors.border }]}
                          keyboardType="decimal-pad"
                          value={si.wastage}
                          onChangeText={v => handleStageIngredientChange(siIdx, 'wastage', v)}
                          placeholderTextColor={colors.text.muted}
                          placeholder="0"
                        />
                        <Text style={{ ...Typography.eyebrow, color: colors.text.muted, marginTop: Spacing.xxs }}>Evaporation / spill / cleaning</Text>
                      </View>
                    </View>

                    {/* Output preview bar */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.tight, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, padding: Spacing.sm, borderWidth: 1, borderColor: colors.border, flexWrap: 'wrap' }}>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>Deducted:</Text>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.primary }}>{parseFloat(si.actualQty) || 0} {si.unit}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>  −  Lost:</Text>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.warning }}>{parseFloat(si.wastage) || 0} {si.unit}</Text>
                      <Text style={{ ...Typography.caption, color: colors.text.muted }}>  =  Into product:</Text>
                      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.success }}>
                        {Math.max(0, (parseFloat(si.actualQty) || 0) - (parseFloat(si.wastage) || 0)).toFixed(3)} {si.unit}
                      </Text>
                    </View>
                  </View>
                );
              })}
              {stageIngredients.some(si => parseFloat(si.wastage) > 0) && (
                <View style={{ marginBottom: Spacing.sm }}>
                  <Text style={[styles.inputLabel, { color: colors.warning }]}>Loss / Wastage Reason *</Text>
                  <TextInput
                    style={[styles.input, { height: 70, paddingVertical: Spacing.sm }]}
                    placeholder="e.g. Boiling evaporation, cleaning loss during Kwath preparation..."
                    placeholderTextColor={colors.text.muted}
                    value={stageLossReason}
                    onChangeText={setStageLossReason}
                    multiline
                    numberOfLines={2}
                  />
                </View>
              )}
            </View>
          )}
          {stageAction === 'advance' && stageDispensings.length > 0 && (
            <View style={{ marginTop: Spacing.compact, padding: Spacing.snug, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg.secondary }}>
              <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary, marginBottom: Spacing.sm }}>Material dispensing history</Text>
              {stageDispensings.map((record: any) => (
                <View key={record._id} style={{ paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.primary }}>{record.dispensingNo} · {String(record.status || '').replace('_', ' ').toUpperCase()}</Text>
                  <Text style={{ ...Typography.caption, color: colors.text.secondary }}>{(record.items || []).map((item: any) => item.materialName + ' ' + item.qtyDispensed + ' ' + item.unit + (item.lotNo ? ' · ' + item.lotNo : '')).join(', ')}</Text>
                  {record.status === 'pending_verification' && (
                    <TouchableOpacity style={{ marginTop: Spacing.tight, alignSelf: 'flex-start', backgroundColor: colors.primary, paddingHorizontal: Spacing.compact, paddingVertical: Spacing.sm, borderRadius: Radius.sm }} onPress={() => handleVerifyMaterialDispensing(record._id)}>
                      <Text style={{ ...Typography.caption, color: colors.onPrimary, fontWeight: '600' }}>Verify as independent reviewer</Text>
                    </TouchableOpacity>
                  )}
                  {record.status === 'verified' && <Text style={{ ...Typography.caption, color: colors.success, marginTop: Spacing.xs }}>Verified by {record.verifiedByName || 'recorded reviewer'}</Text>}
                </View>
              ))}
            </View>
          )}
          {stageAction === 'advance' && stageIngredients.length === 0 && (
            <View style={{ marginTop: Spacing.compact, padding: Spacing.snug, backgroundColor: colors.bg.secondary, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }}>
              <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
              <Text style={{ ...Typography.bodySm, color: colors.text.secondary, flex: 1 }}>
                All required material quantities are already verified, or no materials are assigned to this stage. You may complete the stage.
              </Text>
            </View>
          )}
        </>
      </AppModal>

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
