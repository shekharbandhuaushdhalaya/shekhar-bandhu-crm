import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { ModalFormDialog, type ModalFormField } from '../../../components/ModalForm';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createRbacStyles } from './rbacStyles';

export type NewRoleDraft = {
  name: string;
  label: string;
  description: string;
};

type CreateRoleModalProps = {
  visible: boolean;
  onClose: () => void;
  busy: boolean;
  error: string;
  draft: NewRoleDraft;
  onChange: (patch: Partial<NewRoleDraft>) => void;
  onSubmit: () => void;
};

export function CreateRoleModal({ visible, onClose, busy, error, draft, onChange, onSubmit }: CreateRoleModalProps) {
  const styles = useStyles(createRbacStyles);
  const { colors } = useTheme();

  const fields: ModalFormField[] = [
    {
      key: 'name',
      label: 'Role Name',
      required: true,
      description: 'Will be normalized to lowercase with underscores (e.g. "Sales Manager" → "sales_manager")',
      control: (
        <TextInput style={styles.input} placeholder="e.g. supervisor, accountant" placeholderTextColor={colors.text.muted}
          value={draft.name} onChangeText={name => onChange({ name })} autoCapitalize="none" />
      ),
    },
    {
      key: 'label',
      label: 'Display Label',
      description: 'Optional display name',
      control: (
        <TextInput style={styles.input} placeholder="e.g. Sales Manager" placeholderTextColor={colors.text.muted}
          value={draft.label} onChangeText={label => onChange({ label })} />
      ),
    },
    {
      key: 'description',
      label: 'Description',
      description: 'Optional role description',
      wide: true,
      control: (
        <TextInput style={styles.input} placeholder="Describe what this role can do..." placeholderTextColor={colors.text.muted}
          value={draft.description} onChangeText={description => onChange({ description })} />
      ),
    },
  ];

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Create Custom Role"
      size="md"
      error={error || null}
      busy={busy}
      fields={fields}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Create Role', variant: 'primary', onPress: onSubmit, loading: busy },
      ]}
    />
  );
}
