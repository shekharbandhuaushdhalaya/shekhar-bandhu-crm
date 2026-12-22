import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AppText as Text } from '../../../components/AppText';
import { WorkspaceError } from '../../../components/WorkspacePrimitives';
import type { BatchProduction, ManufacturingUnit, RawMaterial } from '../../../utils/api';
import { api } from '../../../utils/api';
import { messageOf } from '../../../utils/errorMessage';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { usePermission } from '../../../utils/permissions';
import { useAuth } from '../../../utils/auth';
import { createStyles } from '../manufacturingStyles';
import RawMaterialsTab from '../components/RawMaterialsTab';
import BatchProductionsTab from '../components/BatchProductionsTab';
import ProductionSchedulerTab from '../components/ProductionSchedulerTab';
import ManufacturingUnitsTab from '../components/ManufacturingUnitsTab';
import MRPPlanTab from '../components/MRPPlanTab';
import { CorrectReleasedBatchModal } from '../modals/CorrectReleasedBatchModal';
import type { useBatchStageActions } from '../hooks/useBatchStageActions';
import type { useManufacturingData } from '../hooks/useManufacturingData';
import type { useManufacturingDerived } from '../hooks/useManufacturingDerived';
import type { useManufacturingState } from '../hooks/useManufacturingState';
import type { useMaterialEditor } from '../hooks/useMaterialEditor';
import type { useProductionRunActions } from '../hooks/useProductionRunActions';
import type { useTraceAndReports } from '../hooks/useTraceAndReports';
import type { ManufacturingTab } from '../../../constants/manufacturingTabs';

type Props = ReturnType<typeof useManufacturingState> &
  ReturnType<typeof useManufacturingData> &
  ReturnType<typeof useManufacturingDerived> &
  ReturnType<typeof useBatchStageActions> &
  ReturnType<typeof useMaterialEditor> &
  ReturnType<typeof useProductionRunActions> &
  ReturnType<typeof useTraceAndReports> & {
    activeTab: ManufacturingTab;
    isDesktop: boolean;
    isIntegerQty: (unit?: string, category?: string, materialType?: string) => boolean;
    handleRefresh: () => void;
    traceMaterial: (material: RawMaterial) => void;
    traceBatch: (batchNo: string) => void;
    handleOpenDeleteMaterial: (material: RawMaterial) => void;
    toggleBatchExpanded: (batchId: string) => void;
  };

export default function ManufacturingTabContent(props: Props) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const { can } = usePermission();
  const { user } = useAuth();
  const [correctingBatch, setCorrectingBatch] = useState<BatchProduction | null>(null);
  const [creatingHouseForUnitId, setCreatingHouseForUnitId] = useState<string | null>(null);
  const {
    activeTab,
    refreshing,
    handleRefresh,
    showToast,
    handleLoadMoreBatches,
    triggerLoadMoreMaterials,
    materialPageError,
    fetchDataset,
    loadedRef,
    handleLoadMoreMaterials,
    expiryAlerts,
    manufacturingUnits,
    mfgUnitFilter,
    setMfgUnitFilter,
    materialSearch,
    setMaterialSearch,
    stockFilter,
    setStockFilter,
    filteredMaterials,
    isIntegerQty,
    handleEditMaterial,
    handleOpenDeleteMaterial: _deleteMaterial,
    hasMoreMaterials,
    loadingMoreMaterials,
    materialsPage,
    materialsTotalPages,
    batches,
    products,
    warehouses,
    expandedBatchIds,
    toggleBatchExpanded: _toggleExpanded,
    setProductionModalVisible,
    handleAdvanceStage,
    handleSkipStage,
    handleFailStage,
    handleVerifyStage,
    handleDeleteBatchDoc,
    handleUploadBatchDoc,
    handleOpenBMR,
    handleOpenBatchCockpit,
    handleOpenCoA,
    handleCancelProduction,
    setSelectedBatchRun,
    setQcWasteQty,
    setQcWasteReason,
    setQcNotes,
    setQcError,
    setQcModalVisible,
    setQcWorkflowBatch,
    setQcWorkflowVisible,
    getStatusColor,
    batchPageError,
    loadMoreBatches,
    batchesPage,
    batchesTotalPages,
    mfgAnalytics,
    setUnitModalVisible,
    mrpData,
    mrpLoading,
    mrpCreatingPlan,
    handleCreateProductionPlansFromMRP,
    isDesktop,
    traceMaterial,
    traceBatch,
  } = props;

  const handleCreateProductionHouse = async (unit: ManufacturingUnit) => {
    if (creatingHouseForUnitId) return;
    setCreatingHouseForUnitId(unit._id);
    try {
      await api.createWarehouse({
        name: `${unit.name} Production House`,
        type: 'manufacturing',
        manufacturingUnitId: unit._id,
        addressLine1: unit.addressLine1,
        city: unit.city,
        state: unit.state,
        pincode: unit.pincode,
        contactPerson: unit.contactPerson,
        phone: unit.phone,
      });
      showToast('Production house created', 'success');
      loadedRef.current.delete('warehouses');
      fetchDataset('warehouses');
    } catch (err) {
      showToast(messageOf(err, 'Could not create the production house'), 'error');
    } finally {
      setCreatingHouseForUnitId(null);
    }
  };

  return (
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        scrollEventThrottle={400}
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 160;
          if (isCloseToBottom && activeTab === 'batches') handleLoadMoreBatches();
          if (isCloseToBottom && activeTab === 'materials') triggerLoadMoreMaterials();
        }}
      >
        {/* ======================================================== */}
        {activeTab === 'materials' && materialPageError ? <WorkspaceError message={materialPageError} onRetry={handleLoadMoreMaterials} /> : null}
        {activeTab === 'materials' && (
          <RawMaterialsTab
            expiryAlerts={expiryAlerts}
            manufacturingUnits={manufacturingUnits}
            mfgUnitFilter={mfgUnitFilter}
            setMfgUnitFilter={setMfgUnitFilter}
            materialSearch={materialSearch}
            setMaterialSearch={setMaterialSearch}
            stockFilter={stockFilter}
            setStockFilter={setStockFilter}
            filteredMaterials={filteredMaterials}
            isDesktop={isDesktop}
            isIntegerQty={isIntegerQty}
            onEditMaterial={handleEditMaterial}
            onDeleteMaterial={_deleteMaterial}
            hasMore={hasMoreMaterials}
            loadingMore={loadingMoreMaterials}
            materialsPage={materialsPage}
            materialsTotalPages={materialsTotalPages}
            onLoadMore={handleLoadMoreMaterials}
            onTraceMaterial={traceMaterial}
          />
        )}

        {activeTab === 'batches' && (
          <BatchProductionsTab
            batches={batches}
            products={products}
            warehouses={warehouses}
            expandedBatchIds={expandedBatchIds}
            toggleBatchExpanded={_toggleExpanded}
            onStartProductionBatch={() => setProductionModalVisible(true)}
            onTraceBatch={traceBatch}
            onAdvanceStage={handleAdvanceStage}
            onSkipStage={handleSkipStage}
            onFailStage={handleFailStage}
            onVerifyStage={handleVerifyStage}
            canVerifyStage={can('manufacturing:verify')}
            canCorrectReleased={can('manufacturing:correctReleased')}
            onCorrectReleased={setCorrectingBatch}
            currentUserId={user?.id}
            onDeleteBatchDoc={handleDeleteBatchDoc}
            onUploadBatchDoc={handleUploadBatchDoc}
            onOpenBMR={handleOpenBMR}
            onOpenCockpit={handleOpenBatchCockpit}
            onOpenCoA={handleOpenCoA}
            onCancelProduction={handleCancelProduction}
            onQcSignOff={(batch) => {
              setSelectedBatchRun(batch);
              setQcWasteQty('');
              setQcWasteReason('');
              setQcNotes('');
              setQcError('');
              setQcModalVisible(true);
            }}
            onOpenQcWorkflow={(batch) => {
              setQcWorkflowBatch(batch);
              setQcWorkflowVisible(true);
            }}
            isIntegerQty={isIntegerQty}
            getStatusColor={getStatusColor}
          />
        )}

        {correctingBatch ? (
          <CorrectReleasedBatchModal
            key={correctingBatch._id}
            batch={correctingBatch}
            onClose={() => setCorrectingBatch(null)}
            onSaved={handleRefresh}
          />
        ) : null}

        {activeTab === 'batches' && batchPageError ? <WorkspaceError message={batchPageError} onRetry={loadMoreBatches} /> : null}
        {activeTab === 'batches' && batchesPage < batchesTotalPages && (
          <View style={styles.loadingMoreBlock}>
            <Text style={styles.loadingMoreText}>Loading more batches...</Text>
          </View>
        )}

        {activeTab === 'scheduler' && (
          <ProductionSchedulerTab
            mfgAnalytics={mfgAnalytics}
            onOpenBMR={handleOpenBMR}
            getStatusColor={getStatusColor}
          />
        )}

        {activeTab === 'units' && (
          <ManufacturingUnitsTab
            manufacturingUnits={manufacturingUnits}
            warehouses={warehouses}
            onAddUnit={() => setUnitModalVisible(true)}
            onCreateProductionHouse={handleCreateProductionHouse}
            creatingHouseForUnitId={creatingHouseForUnitId}
          />
        )}

        {activeTab === 'mrp' && (
          <MRPPlanTab
            mrpData={mrpData}
            loading={mrpLoading}
            creatingPlan={mrpCreatingPlan}
            isDesktop={isDesktop}
            onRefresh={() => {
              loadedRef.current.delete('mrp');
              fetchDataset('mrp');
            }}
            onCreateProductionPlans={handleCreateProductionPlansFromMRP}
          />
        )}
      </ScrollView>
  );
}
