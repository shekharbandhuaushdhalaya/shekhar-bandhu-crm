import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { InputShell } from '../../components/InputShell';
import { ModalFormDialog } from '../../components/ModalForm';
import { SearchableSelect } from '../../components/SearchableSelect';
import { Spacing } from '../../constants/theme';
import { api } from '../../utils/api';
import type { Doctor, MedicalRepresentative, Product } from '../../utils/api';
import { unwrapList } from '../../utils/api/core';
import { messageOf } from '../../utils/errorMessage';
import { useToast } from '../../utils/ToastContext';
import {
  emptySampleDraft,
  sampleProblem,
  toSampleInput,
  type SampleDraft,
} from './sampleCopy';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void };

export default function RecordSampleModal(props: Props) {
  if (!props.visible) return null;
  return <Body {...props} />;
}

const Body = ({ visible, onClose, onSaved }: Props) => {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<SampleDraft>(emptySampleDraft);
  const [reps, setReps] = useState<MedicalRepresentative[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [openField, setOpenField] = useState<'mr' | 'doctor' | 'product' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getMRs(), api.getDoctors(), api.getProducts()])
      .then(([repRows, doctorRows, productRows]) => {
        if (cancelled) return;
        setReps(unwrapList(repRows) ?? []);
        setDoctors(Array.isArray(doctorRows) ? doctorRows : doctorRows?.data ?? []);
        setProducts(unwrapList(productRows) ?? []);
      })
      .catch(() => {
        if (!cancelled) setError('The representative, doctor and product lists could not be loaded. Close and try again.');
      });
    return () => { cancelled = true; };
  }, []);

  const patch = (values: Partial<SampleDraft>) => setDraft((current) => ({ ...current, ...values }));

  const repOptions = useMemo(
    () => reps.slice(0, 200).map((rep) => ({ value: rep._id, label: rep.name, sublabel: rep.territory || rep.phone || undefined })),
    [reps],
  );
  const doctorOptions = useMemo(
    () => doctors.slice(0, 200).map((doctor) => ({ value: doctor._id, label: doctor.name, sublabel: doctor.clinicName || doctor.city || undefined })),
    [doctors],
  );
  const productOptions = useMemo(
    () => products.slice(0, 200).map((product) => ({ value: product._id, label: product.name, sublabel: product.sku || undefined })),
    [products],
  );

  const handleSave = async () => {
    if (loading) return;
    const problem = sampleProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const created = await api.createSampleConversion(toSampleInput(draft));
      showToast(`${created.samplesQtyGiven} samples recorded for ${created.doctorName}`, 'success');
      onSaved();
      onClose();
    } catch (saveError) {
      setError(messageOf(saveError, 'The sample record could not be saved.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Record samples given"
      subtitle="A record starts as pending and is converted here when the prescription comes in."
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'mr',
          label: 'Given by',
          required: true,
          wide: true,
          control: (
            <SearchableSelect
              options={repOptions}
              value={draft.mrId || undefined}
              open={openField === 'mr'}
              onToggleOpen={(open) => setOpenField(open ? 'mr' : null)}
              onSelect={(option) => {
                patch({ mrId: option.value, mrName: option.label });
                setOpenField(null);
              }}
              onClear={() => patch({ mrId: '', mrName: '' })}
              placeholder="Choose a medical representative"
              accessibilityLabel="Medical representative who gave the samples"
            />
          ),
        },
        {
          key: 'doctor',
          label: 'Given to',
          required: true,
          wide: true,
          control: (
            <SearchableSelect
              options={doctorOptions}
              value={draft.doctorId || undefined}
              open={openField === 'doctor'}
              onToggleOpen={(open) => setOpenField(open ? 'doctor' : null)}
              onSelect={(option) => {
                patch({ doctorId: option.value, doctorName: option.label });
                setOpenField(null);
              }}
              onClear={() => patch({ doctorId: '', doctorName: '' })}
              placeholder="Choose a doctor"
              accessibilityLabel="Doctor who received the samples"
            />
          ),
        },
        {
          key: 'product',
          label: 'Product',
          required: true,
          wide: true,
          control: (
            <SearchableSelect
              options={productOptions}
              value={draft.productId || undefined}
              open={openField === 'product'}
              onToggleOpen={(open) => setOpenField(open ? 'product' : null)}
              onSelect={(option) => {
                patch({ productId: option.value, productName: option.label });
                setOpenField(null);
              }}
              onClear={() => patch({ productId: '', productName: '' })}
              placeholder="Choose the product sampled"
              accessibilityLabel="Product that was sampled"
            />
          ),
        },
        {
          key: 'quantity',
          label: 'Samples given',
          required: true,
          control: (
            <View style={styles.field}>
              <InputShell
                placeholder="1"
                keyboardType="numeric"
                value={draft.samplesQty}
                onChangeText={(samplesQty) => patch({ samplesQty })}
                accessibilityLabel="Number of samples given"
              />
            </View>
          ),
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : 'Record samples', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};

const styles = StyleSheet.create({
  field: { gap: Spacing.xs },
});
