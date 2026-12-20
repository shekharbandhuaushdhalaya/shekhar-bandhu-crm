import { useState } from 'react';
import { ModalFormDialog } from '../../components/ModalForm';
import { InputShell } from '../../components/InputShell';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { api, type SmsTemplateCategory } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { useToast } from '../../utils/ToastContext';
import { useTheme } from '../../utils/themeContext';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void };

const CATEGORIES: Array<{ value: SmsTemplateCategory; label: string }> = [
  { value: 'service', label: 'Service (about an order or visit)' },
  { value: 'transactional', label: 'Transactional' },
  { value: 'otp', label: 'One-time password' },
  { value: 'promotional', label: 'Promotional (marketing)' },
];

/** A draft only. Nothing sends until the operator approves it on the register. */
export default function SmsTemplateModal({ visible, onClose, onSaved }: Props) {
  if (!visible) return null;
  return <Body onClose={onClose} onSaved={onSaved} visible={visible} />;
}

const Body = ({ onClose, onSaved }: Props) => {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<SmsTemplateCategory>('service');
  const [senderId, setSenderId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (loading) return;
    if (!name.trim() || !body.trim()) {
      setError('A name and the message body are required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api.createSmsTemplate({
        name: name.trim(),
        body: body.trim(),
        category,
        senderId: senderId.trim() || undefined,
      });
      showToast('Template registered as a draft', 'success');
      onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, 'Unable to register this template'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFormDialog
      visible
      onClose={onClose}
      title="Register an SMS template"
      subtitle="Registered here, then submitted to the operator. Nothing sends until it is approved."
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'name',
          label: 'Name',
          required: true,
          control: <InputShell placeholder="e.g. order-dispatched" placeholderTextColor={colors.text.muted} value={name} onChangeText={setName} />,
        },
        {
          key: 'category',
          label: 'Category',
          control: (
            <ResponsiveSelect
              options={CATEGORIES.map(option => ({ label: option.label, value: option.value }))}
              value={category}
              onChange={next => setCategory(next as SmsTemplateCategory)}
              accessibilityLabel="Template category"
            />
          ),
        },
        {
          key: 'senderId',
          label: 'Sender id',
          description: 'The six-letter id the operator issued. Leave empty until it is assigned.',
          control: <InputShell placeholder="e.g. SBHAYU" placeholderTextColor={colors.text.muted} value={senderId} onChangeText={setSenderId} />,
        },
        {
          key: 'body',
          label: 'Message body',
          required: true,
          wide: true,
          description: 'Use the operator’s variable placeholders exactly as registered.',
          control: <InputShell placeholder="Your order {{#var#}} has been dispatched." placeholderTextColor={colors.text.muted} value={body} onChangeText={setBody} multiline />,
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : 'Register', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};
