
import type { RawMaterial } from '../../../utils/api';
import type { useBatchStageActions } from '../hooks/useBatchStageActions';
import type { useManufacturingData } from '../hooks/useManufacturingData';
import type { useManufacturingDerived } from '../hooks/useManufacturingDerived';
import type { useManufacturingState } from '../hooks/useManufacturingState';
import type { useMaterialEditor } from '../hooks/useMaterialEditor';
import type { useProductionRunActions } from '../hooks/useProductionRunActions';
import type { useTraceAndReports } from '../hooks/useTraceAndReports';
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

type Props = ReturnType<typeof useManufacturingState> &
  ReturnType<typeof useManufacturingData> &
  ReturnType<typeof useManufacturingDerived> &
  ReturnType<typeof useBatchStageActions> &
  ReturnType<typeof useMaterialEditor> &
  ReturnType<typeof useProductionRunActions> &
  ReturnType<typeof useTraceAndReports> & {
    isIntegerQty: (unit?: string, category?: string, materialType?: string) => boolean;
    isDesktop: boolean;
    computedTotalQty: number;
    handleConfirmDeleteMaterial: (rm: RawMaterial) => Promise<void>;
  };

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
