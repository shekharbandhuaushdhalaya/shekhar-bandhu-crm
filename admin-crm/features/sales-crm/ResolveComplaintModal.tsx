import { useState } from 'react';
import { View } from 'react-native';
import { AppModal } from '../../components/AppModal';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { FormField } from '../../components/FormField';
import { api, Complaint } from '../../utils/api';
import { useToast } from '../../utils/ToastContext';
import { useStyles, useTheme } from '../../utils/themeContext';
import { createStyles } from './salesCrmModalStyles';

export function ResolveComplaintModal({
  complaint,
  onClose,
  onSaved,
}: {
  complaint: Complaint | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const { showToast } = useToast();
  const [resolution, setResolution] = useState('');
  const [resolvedBy, setResolvedBy] = useState('');

  const close = () => {
    setResolution(''); setResolvedBy('');
    onClose();
  };

  const save = async () => {
    if (!complaint) return;
    try {
      await api.updateComplaint(complaint._id, { status: 'resolved', resolution, resolvedBy });
      onSaved();
      close();
    } catch (e) {
      showToast((e as Error)?.message || 'Unable to resolve this complaint.', 'error');
    }
  };

  return (
    <AppModal
      visible={!!complaint}
      onClose={close}
      title={`Resolve ${complaint?.complaintNo ?? ''}`}
      size="md"
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: close },
        { label: 'Mark resolved', variant: 'primary', onPress: save },
      ]}
    >
      <View style={styles.modalForm}>
        <FormField label="Resolution details" required>
          <TextInput style={styles.textareaTall} value={resolution} onChangeText={setResolution} placeholder="What action was taken?" placeholderTextColor={colors.text.muted} multiline />
        </FormField>
        <FormField label="Resolved by">
          <TextInput value={resolvedBy} onChangeText={setResolvedBy} placeholder="Staff name" placeholderTextColor={colors.text.muted} />
        </FormField>
      </View>
    </AppModal>
  );
}
