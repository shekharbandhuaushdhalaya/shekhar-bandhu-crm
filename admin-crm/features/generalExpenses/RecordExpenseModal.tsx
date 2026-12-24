import { useState } from 'react';
import { InputShell } from '../../components/InputShell';
import { ModalFormDialog } from '../../components/ModalForm';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { api } from '../../utils/api';
import type { GeneralExpenseInput } from '../../utils/api/domains/finance';
import { messageOf } from '../../utils/errorMessage';
import { useToast } from '../../utils/ToastContext';
import { useTheme } from '../../utils/themeContext';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_MODES,
  emptyExpense,
  expenseProblem,
  toExpenseInput,
  type ExpenseDraft,
} from './expenseCopy';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void };

/**
 * Record an office expense. The server numbers it and posts it to the ledger in one
 * transaction, so a saved expense is already in the books — there is nothing to post later.
 */
export default function RecordExpenseModal(props: Props) {
  if (!props.visible) return null;
  return <Body {...props} />;
}

const Body = ({ visible, onClose, onSaved }: Props) => {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const [draft, setDraft] = useState<ExpenseDraft>({ ...emptyExpense });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const patch = (values: Partial<ExpenseDraft>) => setDraft((current) => ({ ...current, ...values }));

  const handleSave = async () => {
    if (loading) return;
    const problem = expenseProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const created = await api.createGeneralExpense(toExpenseInput(draft) as GeneralExpenseInput);
      showToast(`Expense ${created.expenseNo} recorded`, 'success');
      onSaved();
      onClose();
    } catch (saveError) {
      setError(messageOf(saveError, 'The expense could not be recorded.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Record an expense"
      subtitle="The server numbers the expense and posts it to the ledger when it is saved."
      size="md"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'title',
          label: 'What it was for',
          required: true,
          wide: true,
          control: (
            <InputShell
              placeholder="e.g. Electricity bill for March"
              placeholderTextColor={colors.text.muted}
              value={draft.title}
              onChangeText={(title) => patch({ title })}
            />
          ),
        },
        {
          key: 'amount',
          label: 'Amount',
          required: true,
          control: (
            <InputShell
              placeholder="0.00"
              placeholderTextColor={colors.text.muted}
              keyboardType="numeric"
              value={draft.amount}
              onChangeText={(amount) => patch({ amount })}
            />
          ),
        },
        {
          key: 'date',
          label: 'Date',
          description: 'Leave empty for today.',
          control: (
            <InputShell
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.text.muted}
              value={draft.date}
              onChangeText={(date) => patch({ date })}
            />
          ),
        },
        {
          key: 'category',
          label: 'Category',
          control: (
            <ResponsiveSelect
              options={EXPENSE_CATEGORIES.map((row) => ({ label: row.label, value: row.value }))}
              value={draft.category}
              onChange={(category) => patch({ category: category as ExpenseDraft['category'] })}
              accessibilityLabel="Expense category"
            />
          ),
        },
        {
          key: 'paymentMode',
          label: 'Paid by',
          control: (
            <ResponsiveSelect
              options={EXPENSE_PAYMENT_MODES.map((row) => ({ label: row.label, value: row.value }))}
              value={draft.paymentMode}
              onChange={(paymentMode) => patch({ paymentMode: paymentMode as ExpenseDraft['paymentMode'] })}
              accessibilityLabel="How the expense was paid"
            />
          ),
        },
        {
          key: 'vendorName',
          label: 'Paid to',
          control: (
            <InputShell
              placeholder="Vendor or payee"
              placeholderTextColor={colors.text.muted}
              value={draft.vendorName}
              onChangeText={(vendorName) => patch({ vendorName })}
            />
          ),
        },
        {
          key: 'notes',
          label: 'Notes',
          wide: true,
          control: (
            <InputShell
              placeholder="Bill number, period covered"
              placeholderTextColor={colors.text.muted}
              value={draft.notes}
              onChangeText={(notes) => patch({ notes })}
              multiline
            />
          ),
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Recording...' : 'Record expense', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};
