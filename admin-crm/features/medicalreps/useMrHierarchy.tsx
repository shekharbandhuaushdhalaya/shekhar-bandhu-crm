import React, { useCallback, useState } from 'react';
import { api, AuthUser, SalesHierarchyNode } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';

type Params = {
  isOrgAdmin: boolean;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  setActivityErrors: React.Dispatch<React.SetStateAction<Partial<Record<
    'portfolio' | 'attendance' | 'visits' | 'expenses' | 'dashboard' | 'hierarchy', string>>>>;
};

/** The sales reporting hierarchy: the org chart seats the admin edits, plus the user directory they pick from. */
export function useMrHierarchy({ isOrgAdmin, showToast, setActivityErrors }: Params) {
  const [hierarchyNodes, setHierarchyNodes] = useState<SalesHierarchyNode[]>([]);
  const [orgUsers, setOrgUsers] = useState<AuthUser[]>([]);
  const [hierarchyUserId, setHierarchyUserId] = useState('');
  const [hierarchyParentUserId, setHierarchyParentUserId] = useState('');
  const [hierarchyTitle, setHierarchyTitle] = useState('');
  const [hierarchyLevelKey, setHierarchyLevelKey] = useState('');
  const [hierarchyLevelOrder, setHierarchyLevelOrder] = useState('');
  const [hierarchyRegion, setHierarchyRegion] = useState('');
  const [hierarchyZone, setHierarchyZone] = useState('');
  const [hierarchyTerritories, setHierarchyTerritories] = useState('');
  const [hierarchySaving, setHierarchySaving] = useState(false);

  const loadHierarchy = useCallback(async () => {
    if (!isOrgAdmin) return;
    try {
      const [nodes, users] = await Promise.all([api.getSalesHierarchy(), api.getUsers()]);
      setHierarchyNodes(Array.isArray(nodes) ? nodes : []);
      setOrgUsers(Array.isArray(users) ? users.filter(item => item && item._id) : []);
      setActivityErrors(prev => ({ ...prev, hierarchy: undefined }));
    } catch (err) {
      const message = messageOf(err, 'Unable to load sales reporting hierarchy.');
      setActivityErrors(prev => ({ ...prev, hierarchy: message }));
      showToast(message, 'error');
    }
  }, [isOrgAdmin, showToast, setActivityErrors, setActivityErrors]);

  const resetHierarchyForm = () => {
    setHierarchyUserId(''); setHierarchyParentUserId(''); setHierarchyTitle('');
    setHierarchyLevelKey(''); setHierarchyLevelOrder(''); setHierarchyRegion('');
    setHierarchyZone(''); setHierarchyTerritories('');
  };

  const editHierarchyNode = (node: SalesHierarchyNode) => {
    const userId = typeof node.userId === 'object' ? node.userId?._id : node.userId;
    const parentId = typeof node.parentUserId === 'object' ? node.parentUserId?._id : node.parentUserId;
    setHierarchyUserId(userId || '');
    setHierarchyParentUserId(parentId || '');
    setHierarchyTitle(node.title || ''); setHierarchyLevelKey(node.levelKey || '');
    setHierarchyLevelOrder(String(node.levelOrder || '')); setHierarchyRegion(node.region || '');
    setHierarchyZone(node.zone || ''); setHierarchyTerritories((node.territories || []).join(', '));
  };

  const handleSaveHierarchy = async (): Promise<void> => {
    const order = Number(hierarchyLevelOrder);
    if (!hierarchyUserId || !hierarchyTitle.trim() || !hierarchyLevelKey.trim() || !Number.isInteger(order) || order < 1 || order > 20) {
      showToast('Choose a user and enter a title, level key and valid level order (1–20).', 'info');
      return;
    }
    setHierarchySaving(true);
    try {
      await api.updateSalesHierarchy(hierarchyUserId, {
        title: hierarchyTitle.trim(), levelKey: hierarchyLevelKey.trim().toLowerCase(),
        levelOrder: order, parentUserId: hierarchyParentUserId || null,
        region: hierarchyRegion.trim(), zone: hierarchyZone.trim(),
        territories: hierarchyTerritories.split(',').map(value => value.trim()).filter(Boolean)
      });
      showToast('Sales hierarchy seat saved.', 'success');
      resetHierarchyForm();
      await loadHierarchy();
    } catch (err) {
      showToast(messageOf(err, 'Unable to save hierarchy seat.'), 'error');
    } finally {
      setHierarchySaving(false);
    }
  };

  return {
    hierarchyNodes, hierarchyUserId, hierarchyParentUserId, hierarchyTitle, hierarchyLevelKey,
    hierarchyLevelOrder, hierarchyRegion, hierarchyZone, hierarchyTerritories, hierarchySaving, orgUsers,
    setHierarchyUserId, setHierarchyParentUserId, setHierarchyTitle, setHierarchyLevelKey,
    setHierarchyLevelOrder, setHierarchyRegion, setHierarchyZone, setHierarchyTerritories,
    setHierarchyNodes, loadHierarchy, resetHierarchyForm, editHierarchyNode, handleSaveHierarchy,
  };
}
