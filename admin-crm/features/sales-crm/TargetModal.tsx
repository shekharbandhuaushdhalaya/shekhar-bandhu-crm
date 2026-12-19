import { useState } from 'react';
import { View } from 'react-native';
import { AppModal } from '../../components/AppModal';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { AppText as Text } from '../../components/AppText';
import { FormField } from '../../components/FormField';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { api } from '../../utils/api';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createStyles } from './salesCrmModalStyles';

export interface TargetAgent {
  _id: string;
  name: string;
  role: string;
}

export function TargetModal({
  visible,
  agents,
  month,
  year,
  monthLabel,
  onClose,
  onSaved,
}: {
  visible: boolean;
  agents: TargetAgent[];
  month: number;
  year: number;
  monthLabel: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const [agentId, setAgentId] = useState('');
  const [agentName, setAgentName] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  const close = () => {
    setAgentId(''); setAgentName(''); setAmount(''); setError('');
    onClose();
  };

  const save = async () => {
    if (!agentId || !amount) {
      setError('Select an agent and enter target amount.');
      return;
    }
    try {
      await api.setSalesTarget({
        agentId, agentName, month, year, targetAmount: parseFloat(amount),
      });
      onSaved();
      close();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <AppModal
      visible={visible}
      onClose={close}
      title="Set sales target"
      size="md"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: close },
        { label: 'Save target', variant: 'primary', onPress: save },
      ]}
    >
      {error ? <Text style={styles.modalError}>{error}</Text> : null}
      <View style={styles.modalForm}>
        <Text style={styles.inputLabel}>Select Agent *</Text>
        <ResponsiveSelect
          value={agentId}
          onChange={(id) => {
            setAgentId(id);
            setAgentName(agents.find(a => a._id === id)?.name || '');
          }}
          options={agents.map(a => ({ value: a._id, label: `${a.name} (${a.role})` }))}
          placeholder="Select agent"
          searchable
        />
        <FormField label="Target amount (₹)" required>
          <TextInput value={amount} onChangeText={setAmount} placeholder="e.g. 100000" keyboardType="numeric" placeholderTextColor={colors.text.muted} />
        </FormField>
        <Text style={styles.captionMutedTop}>Period: {monthLabel} {year}</Text>
      </View>
    </AppModal>
  );
}
