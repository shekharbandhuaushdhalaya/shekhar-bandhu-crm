import { View, Switch } from 'react-native';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { ModalFormDialog, type ModalFormField } from '../../../components/ModalForm';
import { withAlpha, Typography } from '../../../constants/theme';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createRbacStyles, getRoleColor } from './rbacStyles';

export type NewUserDraft = {
  name: string;
  email: string;
  password: string;
  role: string;
  canAccessCash: boolean;
};

type RegisterUserModalProps = {
  visible: boolean;
  onClose: () => void;
  busy: boolean;
  error: string;
  draft: NewUserDraft;
  availableRoles: string[];
  onChange: (patch: Partial<NewUserDraft>) => void;
  onSubmit: () => void;
};

export function RegisterUserModal({ visible, onClose, busy, error, draft, availableRoles, onChange, onSubmit }: RegisterUserModalProps) {
  const styles = useStyles(createRbacStyles);
  const { colors } = useTheme();

  const fields: ModalFormField[] = [
    {
      key: 'name',
      label: 'Full name',
      required: true,
      control: (
        <TextInput style={styles.input} placeholder="Enter user name" placeholderTextColor={colors.text.muted}
          value={draft.name} onChangeText={name => onChange({ name })} />
      ),
    },
    {
      key: 'email',
      label: 'Email address',
      required: true,
      control: (
        <TextInput style={styles.input} placeholder="Enter email address" placeholderTextColor={colors.text.muted}
          keyboardType="email-address" autoCapitalize="none" value={draft.email} onChangeText={email => onChange({ email })} />
      ),
    },
    {
      key: 'password',
      label: 'Initial password',
      required: true,
      control: (
        <TextInput style={styles.input} placeholder="Enter account password" placeholderTextColor={colors.text.muted}
          secureTextEntry value={draft.password} onChangeText={password => onChange({ password })} />
      ),
    },
    {
      key: 'role',
      label: 'Assign system role',
      required: true,
      wide: true,
      control: (
        <View style={styles.modalRoleGroup}>
          {availableRoles.map(role => {
            const isSelected = draft.role === role;
            const roleColor = getRoleColor(role, colors);
            return (
              <TouchableOpacity
                key={role}
                style={[styles.modalRoleBtn, isSelected && { borderColor: roleColor, backgroundColor: colors.bg.secondary }]}
                onPress={() => onChange(role === 'admin' ? { role, canAccessCash: true } : { role })}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
              >
                <View style={[styles.radioDot, isSelected && { backgroundColor: roleColor }]} />
                <Text style={[styles.modalRoleText, isSelected && { color: roleColor, ...Typography.bodyStrong }]}>{role.toUpperCase()}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ),
    },
  ];

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Register new user"
      size="md"
      error={error || null}
      busy={busy}
      fields={fields}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        { label: 'Create account', variant: 'primary', onPress: onSubmit, loading: busy },
      ]}
    >
      <View style={styles.modalCashAccessRow}>
        <View style={styles.cashAccessCopy}>
          <Text style={styles.modalCashLabel}>Grant cash access</Text>
          <Text style={styles.modalCashDesc}>Allows view/edit actions for cash transactions and ledger tabs.</Text>
        </View>
        <Switch value={draft.canAccessCash} onValueChange={canAccessCash => onChange({ canAccessCash })} disabled={draft.role === 'admin'}
          trackColor={{ false: colors.border, true: withAlpha(colors.success, 0.251) }} thumbColor={draft.canAccessCash ? colors.success : colors.text.muted} />
      </View>
    </ModalFormDialog>
  );
}
