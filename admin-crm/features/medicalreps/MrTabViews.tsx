import React from 'react';
import { categoryIcons, MrSelector } from './mrHelpers';
import MrAttendanceTab from './tabs/MrAttendanceTab';
import MrDashboardTab from './tabs/MrDashboardTab';
import MrExpensesTab from './tabs/MrExpensesTab';
import MrHierarchyTab from './tabs/MrHierarchyTab';
import MrListTab from './tabs/MrListTab';
import MrPortfolioTab from './tabs/MrPortfolioTab';
import MrVisitsTab from './tabs/MrVisitsTab';
import type { useMrWorkspace } from './useMrWorkspace';

type Workspace = ReturnType<typeof useMrWorkspace>;

/** One body per workspace tab, kept out of the controller so the hook stays about state. */
export function MrTabViews({ ws }: { ws: Workspace }) {
  const mrSelector = (onSelect: (id: string) => void, selectedId?: string) => (
    <MrSelector mrs={ws.mrs} selectedId={selectedId} onSelect={onSelect} onAdd={ws.handleOpenNewMrModal} />
  );

  switch (ws.activeTab) {
    case 'dashboard':
      return (
        <MrDashboardTab
          activityErrors={ws.activityErrors}
          dashboard={ws.dashboard}
          dateRange={ws.dateRange}
          loadDashboard={ws.loadDashboard}
          onRefresh={ws.onRefresh}
          refreshing={ws.refreshing}
          setDateRange={ws.setDateRange}
        />
      );
    case 'mrs':
      return (
        <MrListTab
          editMr={ws.editMr}
          handleDeleteMr={ws.handleDeleteMr}
          handleLoadMoreMrs={ws.handleLoadMoreMrs}
          handleOpenNewMrModal={ws.handleOpenNewMrModal}
          handleSaveMr={ws.handleSaveMr}
          handleSaveTransfer={ws.handleSaveTransfer}
          hierarchyNodes={ws.hierarchyNodes}
          isOrgAdmin={ws.isOrgAdmin}
          loadMrs={ws.loadMrs}
          loading={ws.loading}
          mrForm={ws.mrForm}
          mrLoadError={ws.mrLoadError}
          mrLoadingMore={ws.mrLoadingMore}
          mrModal={ws.mrModal}
          mrSaving={ws.mrSaving}
          mrSearch={ws.mrSearch}
          mrs={ws.mrs}
          onRefresh={ws.onRefresh}
          openTransferModal={ws.openTransferModal}
          perm={ws.perm}
          refreshing={ws.refreshing}
          setEditMr={ws.setEditMr}
          setMrForm={ws.setMrForm}
          setMrModal={ws.setMrModal}
          setMrSearch={ws.setMrSearch}
          setTransferAssignments={ws.setTransferAssignments}
          setTransferModal={ws.setTransferModal}
          setTransferReason={ws.setTransferReason}
          setTransferReportingTo={ws.setTransferReportingTo}
          setTransferTargetMrId={ws.setTransferTargetMrId}
          setTransferTerritory={ws.setTransferTerritory}
          showErrors={ws.showErrors}
          transferAssignments={ws.transferAssignments}
          transferDoctors={ws.transferDoctors}
          transferLoading={ws.transferLoading}
          transferModal={ws.transferModal}
          transferMr={ws.transferMr}
          transferReason={ws.transferReason}
          transferReportingTo={ws.transferReportingTo}
          transferTargetMrId={ws.transferTargetMrId}
          transferTerritory={ws.transferTerritory}
        />
      );
    case 'portfolio':
      return (
        <MrPortfolioTab
          activityErrors={ws.activityErrors}
          activityLoadingMore={ws.activityLoadingMore}
          assignmentForm={ws.assignmentForm}
          assignmentModal={ws.assignmentModal}
          assignments={ws.assignments}
          loadAssignments={ws.loadAssignments}
          loadMoreMrActivity={ws.loadMoreMrActivity}
          mrSelector={mrSelector}
          mrs={ws.mrs}
          perm={ws.perm}
          saveAssignment={ws.saveAssignment}
          selectedMrId={ws.selectedMrId}
          setAssignmentForm={ws.setAssignmentForm}
          setAssignmentModal={ws.setAssignmentModal}
          setSelectedMrId={ws.setSelectedMrId}
          showToast={ws.showToast}
        />
      );
    case 'attendance':
      return (
        <MrAttendanceTab
          activityErrors={ws.activityErrors}
          activityLoadingMore={ws.activityLoadingMore}
          attendanceLogs={ws.attendanceLogs}
          checkInForm={ws.checkInForm}
          checkInModal={ws.checkInModal}
          checkOutForm={ws.checkOutForm}
          checkOutModal={ws.checkOutModal}
          fetchGpsLocation={ws.fetchGpsLocation}
          handleCheckInSubmit={ws.handleCheckInSubmit}
          handleCheckOutSubmit={ws.handleCheckOutSubmit}
          handleLoadMoreMrActivity={ws.handleLoadMoreMrActivity}
          handleOpenCheckInModal={ws.handleOpenCheckInModal}
          handleOpenCheckOutModal={ws.handleOpenCheckOutModal}
          loadAttendance={ws.loadAttendance}
          mrSelector={mrSelector}
          onRefresh={ws.onRefresh}
          perm={ws.perm}
          refreshing={ws.refreshing}
          selectedMrId={ws.selectedMrId}
          setCheckInForm={ws.setCheckInForm}
          setCheckInModal={ws.setCheckInModal}
          setCheckOutForm={ws.setCheckOutForm}
          setCheckOutModal={ws.setCheckOutModal}
          setSelectedMrId={ws.setSelectedMrId}
          showToast={ws.showToast}
        />
      );
    case 'visits':
      return (
        <MrVisitsTab
          activityErrors={ws.activityErrors}
          activityLoadingMore={ws.activityLoadingMore}
          doctorSuggestions={ws.doctorSuggestions}
          handleAddSampleProduct={ws.handleAddSampleProduct}
          handleDoctorNameChange={ws.handleDoctorNameChange}
          handleLogVisitLocation={ws.handleLogVisitLocation}
          handleRemoveSampleProduct={ws.handleRemoveSampleProduct}
          handleSaveVisit={ws.handleSaveVisit}
          handleSelectDoctorSuggestion={ws.handleSelectDoctorSuggestion}
          handleUpdateSampleQty={ws.handleUpdateSampleQty}
          loadMoreMrActivity={ws.loadMoreMrActivity}
          loadVisits={ws.loadVisits}
          mrSelector={mrSelector}
          onRefresh={ws.onRefresh}
          visitsScope={ws.visitsScope}
          setVisitsScope={ws.setVisitsScope}
          openVisitCancellation={ws.openVisitCancellation}
          closeVisitCancellation={ws.closeVisitCancellation}
          confirmVisitCancellation={ws.confirmVisitCancellation}
          visitCancellationId={ws.visitCancellationId}
          visitCancellationReason={ws.visitCancellationReason}
          setVisitCancellationReason={ws.setVisitCancellationReason}
          cancellingVisit={ws.cancellingVisit}
          perm={ws.perm}
          products={ws.products}
          refreshing={ws.refreshing}
          sampleProdId={ws.sampleProdId}
          sampleQty={ws.sampleQty}
          selectedMrId={ws.selectedMrId}
          setSampleProdId={ws.setSampleProdId}
          setSampleQty={ws.setSampleQty}
          setSelectedMrId={ws.setSelectedMrId}
          setShowDoctorSuggestions={ws.setShowDoctorSuggestions}
          setVisitForm={ws.setVisitForm}
          setVisitModal={ws.setVisitModal}
          showDoctorSuggestions={ws.showDoctorSuggestions}
          visitForm={ws.visitForm}
          visitModal={ws.visitModal}
          visits={ws.visits}
        />
      );
    case 'expenses':
      return (
        <MrExpensesTab
          activityErrors={ws.activityErrors}
          activityLoadingMore={ws.activityLoadingMore}
          categoryIcons={categoryIcons}
          expenseFilter={ws.expenseFilter}
          expenseForm={ws.expenseForm}
          expenseModal={ws.expenseModal}
          expenseRejectionId={ws.expenseRejectionId}
          expenseRejectionReason={ws.expenseRejectionReason}
          expenseReversalId={ws.expenseReversalId}
          expenseReversalReason={ws.expenseReversalReason}
          expenseReversalReference={ws.expenseReversalReference}
          expenses={ws.expenses}
          handleApproveExpense={ws.handleApproveExpense}
          handleConfirmExpenseRejection={ws.handleConfirmExpenseRejection}
          handleConfirmExpenseReversal={ws.handleConfirmExpenseReversal}
          handleSaveExpense={ws.handleSaveExpense}
          loadExpenses={ws.loadExpenses}
          loadMoreMrActivity={ws.loadMoreMrActivity}
          mrSelector={mrSelector}
          mrs={ws.mrs}
          onRefresh={ws.onRefresh}
          perm={ws.perm}
          refreshing={ws.refreshing}
          selectedMrId={ws.selectedMrId}
          setExpenseFilter={ws.setExpenseFilter}
          setExpenseForm={ws.setExpenseForm}
          setExpenseModal={ws.setExpenseModal}
          setExpenseRejectionId={ws.setExpenseRejectionId}
          setExpenseRejectionReason={ws.setExpenseRejectionReason}
          setExpenseReversalId={ws.setExpenseReversalId}
          setExpenseReversalReason={ws.setExpenseReversalReason}
          setExpenseReversalReference={ws.setExpenseReversalReference}
          setSelectedMrId={ws.setSelectedMrId}
        />
      );
    case 'hierarchy':
      return ws.isOrgAdmin ? (
        <MrHierarchyTab
          activityErrors={ws.activityErrors}
          editHierarchyNode={ws.editHierarchyNode}
          handleOpenNewMrModal={ws.handleOpenNewMrModal}
          handleSaveHierarchy={ws.handleSaveHierarchy}
          hierarchyLevelKey={ws.hierarchyLevelKey}
          hierarchyLevelOrder={ws.hierarchyLevelOrder}
          hierarchyNodes={ws.hierarchyNodes}
          hierarchyParentUserId={ws.hierarchyParentUserId}
          hierarchyRegion={ws.hierarchyRegion}
          hierarchySaving={ws.hierarchySaving}
          hierarchyTerritories={ws.hierarchyTerritories}
          hierarchyTitle={ws.hierarchyTitle}
          hierarchyUserId={ws.hierarchyUserId}
          hierarchyZone={ws.hierarchyZone}
          loadHierarchy={ws.loadHierarchy}
          mrs={ws.mrs}
          onRefresh={ws.onRefresh}
          orgUsers={ws.orgUsers}
          refreshing={ws.refreshing}
          resetHierarchyForm={ws.resetHierarchyForm}
          setHierarchyLevelKey={ws.setHierarchyLevelKey}
          setHierarchyLevelOrder={ws.setHierarchyLevelOrder}
          setHierarchyParentUserId={ws.setHierarchyParentUserId}
          setHierarchyRegion={ws.setHierarchyRegion}
          setHierarchyTerritories={ws.setHierarchyTerritories}
          setHierarchyTitle={ws.setHierarchyTitle}
          setHierarchyUserId={ws.setHierarchyUserId}
          setHierarchyZone={ws.setHierarchyZone}
        />
      ) : null;
    default:
      return null;
  }
}
