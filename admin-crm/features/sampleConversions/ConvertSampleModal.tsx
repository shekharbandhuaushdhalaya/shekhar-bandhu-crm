import { useState } from 'react';
import { InputShell } from '../../components/InputShell';
import { ModalFormDialog } from '../../components/ModalForm';
import { api } from '../../utils/api';
import type { SampleConversionRecord } from '../../utils/api/domains/fieldforce';
import { messageOf } from '../../utils/errorMessage';
import { useToast } from '../../utils/ToastContext';
import { convertProblem } from './sampleCopy';

type Props = { record: SampleConversionRecord | null; onClose: () => void; onSaved: () => void };

/**
 * Marks a sample record converted and records what the prescription was worth. The server
 * accepts a zero here and still flips the status, so the form refuses one: a conversion worth
 * nothing is how an unfinished record hides.
 */
export default function ConvertSampleModal(props: Props) {
  if (!props.record) return null;
  return <Body {...props} record={props.record} />;
}

const Body = ({ record, onClose, onSaved }: Props & { record: SampleConversionRecord }) => {
  const { showToast } = useToast();
  const [amount, setAmount] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (loading) return;
    const problem = convertProblem(amount);
    if (problem) {
      setError(problem);
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api.convertSample(record._id, {
        prescriptionOrderAmount: Number(amount),
        resultingInvoiceId: invoiceId.trim() || undefined,
      });
      showToast(`${record.doctorName}'s samples marked converted`, 'success');
      onSaved();
      onClose();
    } catch (saveError) {
      setError(messageOf(saveError, 'The conversion could not be saved.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFormDialog
      visible
      onClose={onClose}
      title="Mark samples converted"
      subtitle={`${record.doctorName} · ${record.productName} · ${record.samplesQtyGiven} given`}
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'amount',
          label: 'Prescription value',
          required: true,
          wide: true,
          description: 'What the prescription that followed was worth.',
          control: (
            <InputShell
              placeholder="0.00"
              keyboardType="numeric"
              value={amount}
              onChangeText={setAmount}
              accessibilityLabel="Prescription value"
            />
          ),
        },
        {
          key: 'invoice',
          label: 'Invoice reference',
          wide: true,
          description: 'Optional. Leave empty when the prescription has not been billed yet.',
          control: (
            <InputShell
              placeholder="Invoice id"
              value={invoiceId}
              onChangeText={setInvoiceId}
              accessibilityLabel="Resulting invoice reference"
            />
          ),
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : 'Mark converted', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};
