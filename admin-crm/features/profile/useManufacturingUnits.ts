import { useState } from 'react';
import { api, ManufacturingUnit } from '../../utils/api';
import type { ShowToast } from '../../utils/ToastContext';

type Params = { showToast: ShowToast; initial: ManufacturingUnit[] };

export function useManufacturingUnits({ showToast, initial }: Params) {
  const [manufacturingUnits, setManufacturingUnits] = useState<ManufacturingUnit[]>(initial);
  const [unitModalVisible, setUnitModalVisible] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitName, setUnitName] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [unitAddress, setUnitAddress] = useState('');
  const [unitCity, setUnitCity] = useState('');
  const [unitState, setUnitState] = useState('');
  const [unitPincode, setUnitPincode] = useState('');
  const [unitContact, setUnitContact] = useState('');
  const [unitPhone, setUnitPhone] = useState('');
  const [unitError, setUnitError] = useState('');
  const [savingUnit, setSavingUnit] = useState(false);

  const loadManufacturingUnits = async () => {
    try {
      setManufacturingUnits(await api.getManufacturingUnits());
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      showToast(message || 'Unable to load manufacturing units. Please try again.', 'error');
    }
  };

  const resetUnitForm = () => {
    setUnitName('');
    setUnitCode('');
    setUnitAddress('');
    setUnitCity('');
    setUnitState('');
    setUnitPincode('');
    setUnitContact('');
    setUnitPhone('');
    setUnitError('');
  };

  const handleOpenAddUnit = () => {
    setEditingUnitId(null);
    resetUnitForm();
    setUnitModalVisible(true);
  };

  const handleOpenEditUnit = (unit: ManufacturingUnit) => {
    setEditingUnitId(unit._id);
    setUnitName(unit.name || '');
    setUnitCode(unit.code || '');
    setUnitAddress(unit.addressLine1 || '');
    setUnitCity(unit.city || '');
    setUnitState(unit.state || '');
    setUnitPincode(unit.pincode || '');
    setUnitContact(unit.contactPerson || '');
    setUnitPhone(unit.phone || '');
    setUnitError('');
    setUnitModalVisible(true);
  };

  const handleSaveUnit = async () => {
    if (!unitName.trim() || !unitCode.trim()) {
      setUnitError('Unit Name and Code are required.');
      return;
    }
    setSavingUnit(true);
    setUnitError('');
    try {
      const payload = {
        name: unitName.trim(),
        code: unitCode.trim().toUpperCase(),
        addressLine1: unitAddress.trim(),
        city: unitCity.trim(),
        state: unitState.trim(),
        pincode: unitPincode.trim(),
        contactPerson: unitContact.trim(),
        phone: unitPhone.trim(),
      };

      if (editingUnitId) {
        await api.updateManufacturingUnit(editingUnitId, payload);
        showToast('Manufacturing Unit updated successfully!', 'success');
      } else {
        await api.createManufacturingUnit(payload);
        showToast('Manufacturing Unit created successfully!', 'success');
      }

      setEditingUnitId(null);
      resetUnitForm();
      setUnitModalVisible(false);
      await loadManufacturingUnits();
    } catch (error: unknown) {
      const message = (error as { message?: string } | null)?.message;
      setUnitError(message || 'Failed to save manufacturing unit');
    } finally {
      setSavingUnit(false);
    }
  };

  return {
    manufacturingUnits,
    unitModalVisible,
    setUnitModalVisible,
    editingUnitId,
    unitName,
    setUnitName,
    unitCode,
    setUnitCode,
    unitAddress,
    setUnitAddress,
    unitCity,
    setUnitCity,
    unitState,
    setUnitState,
    unitPincode,
    setUnitPincode,
    unitContact,
    setUnitContact,
    unitPhone,
    setUnitPhone,
    unitError,
    savingUnit,
    loadManufacturingUnits,
    handleOpenAddUnit,
    handleOpenEditUnit,
    handleSaveUnit,
  };
}
