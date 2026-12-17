import { ModalFormDialog } from '../../components/ModalForm';
import { useState } from 'react';
import { useToast } from '../../utils/ToastContext';
import { api, type DrugLicence, type DrugLicenceType } from '../../utils/api';
import { useTheme } from '../../utils/themeContext';
import { InputShell } from '../../components/InputShell';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { messageOf } from '../../utils/errorMessage';
import { LICENCE_TYPES } from '../../constants/licences';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void; licence?: DrugLicence | null };

const isoDate = (value: string) => (value ? new Date(value).toISOString() : '');

/** Register a licence, or record its renewal. A renewal is the same edit with a later expiry. */
export default function LicenceModal(props: Props) {
  if (!props.visible) return null;
  return <Body key={props.licence?._id ?? 'new'} {...props} />;
}

const Body = ({ visible, onClose, onSaved, licence }: Props) => {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const editing = Boolean(licence?._id);
  const [licenseNo, setLicenseNo] = useState(licence?.licenseNo ?? '');
  const [title, setTitle] = useState(licence?.title ?? '');
  const [licenseType, setLicenseType] = useState<DrugLicenceType>(licence?.licenseType ?? 'Ayush_Form_25D');
  const [issuingAuthority, setIssuingAuthority] = useState(licence?.issuingAuthority ?? '');
  const [issuedDate, setIssuedDate] = useState(licence?.issuedDate ? licence.issuedDate.slice(0, 10) : '');
  const [expiryDate, setExpiryDate] = useState(licence?.expiryDate ? licence.expiryDate.slice(0, 10) : '');
  const [renewalAppliedDate, setRenewalAppliedDate] = useState(licence?.renewalAppliedDate ? licence.renewalAppliedDate.slice(0, 10) : '');
  const [notes, setNotes] = useState(licence?.notes ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (loading) return;
    if (!licenseNo.trim() || !title.trim() || !issuingAuthority.trim()) {
      setError('Licence number, title and issuing authority are required');
      return;
    }
    if (!expiryDate) {
      setError('Expiry date is required: the register reads its standing from it');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = {
        licenseNo: licenseNo.trim(),
        title: title.trim(),
        licenseType,
        issuingAuthority: issuingAuthority.trim(),
        expiryDate: isoDate(expiryDate),
        renewalAppliedDate: renewalAppliedDate ? isoDate(renewalAppliedDate) : null,
        notes: notes.trim(),
      };
      if (editing && licence) {
        await api.updateDrugLicence(licence._id, payload);
        showToast('Licence updated', 'success');
      } else {
        await api.createDrugLicence({ ...payload, issuedDate: isoDate(issuedDate) || undefined });
        showToast('Licence registered', 'success');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, editing ? 'Unable to update this licence' : 'Unable to register this licence'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title={editing ? 'Renew or correct licence' : 'Register a licence'}
      subtitle={editing ? licence?.licenseNo : 'The register reads standing from the expiry date.'}
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'licenseNo',
          label: 'Licence number',
          required: true,
          control: <InputShell placeholder="e.g. AY/25D/2026/0142" placeholderTextColor={colors.text.muted} value={licenseNo} onChangeText={setLicenseNo} />,
        },
        {
          key: 'licenseType',
          label: 'Type',
          control: (
            <ResponsiveSelect
              options={LICENCE_TYPES.map((type) => ({ label: type.label, value: type.value }))}
              value={licenseType}
              onChange={(next) => setLicenseType(next as DrugLicenceType)}
              accessibilityLabel="Licence type"
            />
          ),
        },
        {
          key: 'title',
          label: 'Title',
          required: true,
          wide: true,
          control: <InputShell placeholder="e.g. Licence to manufacture Ayurvedic drugs" placeholderTextColor={colors.text.muted} value={title} onChangeText={setTitle} />,
        },
        {
          key: 'issuingAuthority',
          label: 'Issuing authority',
          required: true,
          wide: true,
          control: <InputShell placeholder="e.g. State Licensing Authority, UP" placeholderTextColor={colors.text.muted} value={issuingAuthority} onChangeText={setIssuingAuthority} />,
        },
        {
          key: 'issuedDate',
          label: 'Issued on',
          control: <InputShell placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={issuedDate} onChangeText={setIssuedDate} />,
        },
        {
          key: 'expiryDate',
          label: editing ? 'New expiry date' : 'Expires on',
          required: true,
          control: <InputShell placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={expiryDate} onChangeText={setExpiryDate} />,
        },
        {
          key: 'renewalAppliedDate',
          label: 'Renewal applied on',
          wide: true,
          description: 'Leave empty until the application has actually been filed.',
          control: <InputShell placeholder="YYYY-MM-DD" placeholderTextColor={colors.text.muted} value={renewalAppliedDate} onChangeText={setRenewalAppliedDate} />,
        },
        {
          key: 'notes',
          label: 'Notes',
          wide: true,
          control: <InputShell placeholder="Conditions on the licence, inspector remarks" placeholderTextColor={colors.text.muted} value={notes} onChangeText={setNotes} multiline />,
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : editing ? 'Save' : 'Register', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};
