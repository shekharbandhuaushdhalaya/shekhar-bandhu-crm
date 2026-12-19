import { useState } from 'react';
import { AppTextInput } from '../../../components/AppTextInput';
import { ModalFormDialog, type ModalFormField } from '../../../components/ModalForm';
import { api } from '../../../utils/api';
import type { BatchProduction } from '../../../utils/api';
import { messageOf } from '../../../utils/errorMessage';
import { formatDate } from '../../../utils/format';
import { useToast } from '../../../utils/ToastContext';

interface Props {
  batch: BatchProduction;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/**
 * Corrects the record of an already released batch. The server writes the reason and the previous
 * values to the audit log before it changes anything, so this dialog asks for both the new values
 * and the reason that justifies them.
 */
export function CorrectReleasedBatchModal({ batch, onClose, onSaved }: Props) {
  const { showToast } = useToast();
  const [reason, setReason] = useState('');
  const [qcNotes, setQcNotes] = useState(batch.qcNotes || '');
  const [notes, setNotes] = useState(batch.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ reason?: string; qcNotes?: string }>({});

  const submit = async () => {
    const nextErrors: typeof fieldErrors = {};
    if (reason.trim().length < 10) nextErrors.reason = 'Give a reason of at least 10 characters; it is written to the audit log.';
    const changedQc = qcNotes.trim() !== (batch.qcNotes || '').trim();
    const changedNotes = notes.trim() !== (batch.notes || '').trim();
    if (!changedQc && !changedNotes) nextErrors.qcNotes = 'Change at least one value, or there is nothing to correct.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setError('');
    try {
      const { message } = await api.correctReleasedBatch(batch._id, {
        reason: reason.trim(),
        updates: {
          ...(changedQc ? { qcNotes: qcNotes.trim() } : {}),
          ...(changedNotes ? { notes: notes.trim() } : {}),
        },
      });
      showToast(message || `Batch ${batch.batchNo} corrected.`, 'success');
      onClose();
      await onSaved();
    } catch (err) {
      setError(messageOf(err, 'The correction could not be recorded.'));
    } finally {
      setSaving(false);
    }
  };

  const fields: ModalFormField[] = [
    {
      key: 'reason', label: 'Reason for the correction', required: true, wide: true, error: fieldErrors.reason,
      description: 'Kept with the batch forever, together with the values you replace.',
      control: <AppTextInput value={reason} onChangeText={setReason} placeholder="e.g. QC notes transposed with the previous batch" multiline numberOfLines={3} accessibilityLabel="Reason for the correction" />,
    },
    {
      key: 'qcNotes', label: 'QC notes', wide: true, error: fieldErrors.qcNotes,
      control: <AppTextInput value={qcNotes} onChangeText={setQcNotes} placeholder="Finished-product QC conclusion" multiline numberOfLines={3} accessibilityLabel="Corrected QC notes" />,
    },
    {
      key: 'notes', label: 'Batch notes', wide: true,
      control: <AppTextInput value={notes} onChangeText={setNotes} placeholder="Production notes" multiline numberOfLines={3} accessibilityLabel="Corrected batch notes" />,
    },
  ];

  return (
    <ModalFormDialog
      visible
      onClose={onClose}
      title={`Correct released batch ${batch.batchNo}`}
      subtitle={batch.releasedAt ? `Released on ${formatDate(batch.releasedAt)}${batch.releasedByName ? ` by ${batch.releasedByName}` : ''}.` : undefined}
      size="md"
      busy={saving}
      error={error}
      fields={fields}
      note="The batch stays released. Only the text you change is rewritten, and the correction is logged against your name."
      footer={[
        { label: 'Cancel', onPress: onClose, variant: 'secondary' },
        { label: 'Record correction', onPress: submit, primary: true, loading: saving },
      ]}
    />
  );
}
