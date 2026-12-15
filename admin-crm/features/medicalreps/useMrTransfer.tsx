import { useState } from 'react';
import { api, Doctor, MedicalRepresentative, SalesHierarchyNode } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';

type Params = {
  mrs: MedicalRepresentative[];
  loadMrs: () => Promise<void>;
  setHierarchyNodes: (nodes: SalesHierarchyNode[]) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
};

/** Territory and doctor-book transfer, with the audit reason the server requires. */
export function useMrTransfer({ mrs, loadMrs, setHierarchyNodes, showToast }: Params) {
  const [transferModal, setTransferModal] = useState(false);
  const [transferMr, setTransferMr] = useState<MedicalRepresentative | null>(null);
  const [transferTerritory, setTransferTerritory] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferDoctors, setTransferDoctors] = useState<Doctor[]>([]);
  const [transferAssignments, setTransferAssignments] = useState<Record<string, 'retain' | 'assign' | 'unassign'>>({});
  const [transferTargetMrId, setTransferTargetMrId] = useState('');
  const [transferReportingTo, setTransferReportingTo] = useState('');
  const [transferOriginalReportingTo, setTransferOriginalReportingTo] = useState('');
  const [transferLoading, setTransferLoading] = useState(false);

  const openTransferModal = async (mr: MedicalRepresentative) => {
    setTransferMr(mr);
    setTransferTerritory(mr.territory || '');
    setTransferReason('');
    setTransferAssignments({});
    const otherActiveMrs = mrs.filter(item => item.isActive && item._id !== mr._id);
    setTransferTargetMrId(otherActiveMrs[0]?._id || '');
    const currentReportingTo = typeof mr.reportingTo === 'object' ? mr.reportingTo?._id || '' : mr.reportingTo || '';
    setTransferReportingTo(currentReportingTo);
    setTransferOriginalReportingTo(currentReportingTo);
    setTransferModal(true);
    try { setHierarchyNodes(await api.getSalesHierarchy()); } catch { /* hierarchy selection remains optional until configured */ }
    try {
      const result = await api.getDoctors('', undefined, mr._id, 1, 100);
      setTransferDoctors(Array.isArray(result) ? result : (result?.data || []));
    } catch (err) {
      showToast(messageOf(err, 'Unable to load the MR doctor book.'), 'error');
      setTransferDoctors([]);
    }
  };

  const handleSaveTransfer = async () => {
    if (!transferMr) return;
    if (!transferReason.trim()) { showToast('A reason is required for an auditable territory or doctor-book transfer.', 'info'); return; }
    const assignments = Object.entries(transferAssignments)
      .filter(([, action]) => action !== 'retain')
      .map(([doctorId, action]) => ({ doctorId, action, ...(action === 'assign' ? { targetMrId: transferTargetMrId } : {}) }));
    if (assignments.some(item => item.action === 'assign') && !transferTargetMrId) {
      showToast('Select an active target MR before moving doctors.', 'info');
      return;
    }
    setTransferLoading(true);
    try {
      await api.transferMedicalRep(transferMr._id, {
        territory: transferTerritory.trim(),
        reason: transferReason.trim(),
        ...(transferReportingTo !== transferOriginalReportingTo ? { reportingTo: transferReportingTo === '__none__' ? null : transferReportingTo || null } : {}),
        doctorAssignments: assignments
      });
      showToast('MR territory and doctor-book transfer saved with audit history.', 'success');
      setTransferModal(false);
      setTransferMr(null);
      await loadMrs();
    } catch (err) {
      showToast(messageOf(err, 'Unable to transfer territory or doctor assignments.'), 'error');
    } finally {
      setTransferLoading(false);
    }
  };

  return {
    transferModal, transferMr, transferTerritory, transferReason, transferDoctors, transferAssignments,
    transferTargetMrId, transferReportingTo, transferOriginalReportingTo, transferLoading,
    setTransferModal, setTransferMr, setTransferTerritory, setTransferReason, setTransferAssignments,
    setTransferTargetMrId, setTransferReportingTo, setTransferDoctors,
    openTransferModal, handleSaveTransfer,
  };
}
