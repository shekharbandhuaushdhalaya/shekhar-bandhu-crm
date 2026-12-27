import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { InputShell } from '../../components/InputShell';
import { ModalFormDialog } from '../../components/ModalForm';
import { Money } from '../../components/Money';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { SearchableSelect } from '../../components/SearchableSelect';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { api } from '../../utils/api';
import { unwrapList } from '../../utils/api/core';
import type { Customer, Product } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { useStyles, useTheme } from '../../utils/themeContext';
import { useToast } from '../../utils/ToastContext';
import {
  draftProblem,
  draftTotal,
  emptyDraft,
  emptyLine,
  FREQUENCIES,
  lineAmount,
  toTemplateInput,
  type TemplateDraft,
  type TemplateLine,
} from './recurringCopy';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void };

export default function StartRecurringTemplateModal(props: Props) {
  if (!props.visible) return null;
  return <Body {...props} />;
}

const Body = ({ visible, onClose, onSaved }: Props) => {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const { showToast } = useToast();
  const [draft, setDraft] = useState<TemplateDraft>(emptyDraft);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerOpen, setCustomerOpen] = useState(false);
  const [openLine, setOpenLine] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getCustomers(), api.getProducts()])
      .then(([customerRows, productRows]) => {
        if (cancelled) return;
        setCustomers(unwrapList(customerRows) ?? []);
        setProducts(unwrapList(productRows) ?? []);
      })
      .catch(() => {
        if (!cancelled) setError('The customer and product lists could not be loaded. Close and try again.');
      });
    return () => { cancelled = true; };
  }, []);

  const patch = (values: Partial<TemplateDraft>) => setDraft((current) => ({ ...current, ...values }));

  const patchLine = (index: number, values: Partial<TemplateLine>) => {
    setDraft((current) => ({
      ...current,
      lines: current.lines.map((line, position) => (position === index ? { ...line, ...values } : line)),
    }));
  };

  const customerOptions = useMemo(() => {
    const query = customerQuery.trim().toLowerCase();
    return customers
      .filter((customer) => !query || `${customer.name} ${customer.company || ''}`.toLowerCase().includes(query))
      .slice(0, 30)
      .map((customer) => ({
        value: customer._id,
        label: customer.company || customer.name,
        sublabel: customer.gstin || customer.phone || undefined,
      }));
  }, [customers, customerQuery]);

  const productOptions = useMemo(
    () => products.slice(0, 200).map((product) => ({
      value: product._id,
      label: product.name,
      sublabel: product.sku || product.category,
      badge: product.gstRate !== undefined ? { label: `${product.gstRate}% GST`, tone: 'warning' as const } : undefined,
    })),
    [products],
  );

  const handleSave = async () => {
    if (loading) return;
    const problem = draftProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const created = await api.createRecurringInvoice(toTemplateInput(draft));
      showToast(`Template ${created.templateName} saved`, 'success');
      onSaved();
      onClose();
    } catch (saveError) {
      setError(messageOf(saveError, 'The template could not be saved.'));
    } finally {
      setLoading(false);
    }
  };

  const lineEditor = (
    <View style={styles.lines}>
      {draft.lines.map((line, index) => (
        <View key={index} style={styles.line}>
          <View style={styles.lineHead}>
            <Text style={styles.lineIndex}>Line {index + 1}</Text>
            <Money value={lineAmount(line)} compact tone="muted" />
            <TouchableOpacity
              onPress={() => patch({ lines: draft.lines.filter((_, position) => position !== index) })}
              accessibilityRole="button"
              accessibilityLabel={`Remove line ${index + 1}`}
            >
              <Ionicons name="close-circle-outline" size={18} color={colors.text.muted} />
            </TouchableOpacity>
          </View>
          <SearchableSelect
            options={productOptions}
            value={line.productId || undefined}
            open={openLine === index}
            onToggleOpen={(open) => setOpenLine(open ? index : null)}
            onSelect={(option) => {
              const product = products.find((row) => row._id === option.value);
              patchLine(index, {
                productId: option.value,
                name: option.label,
                rate: line.rate || String(product?.price ?? ''),
                gstRate: line.gstRate === '0' ? String(product?.gstRate ?? 0) : line.gstRate,
              });
              setOpenLine(null);
            }}
            placeholder="Choose a product"
            accessibilityLabel={`Product for line ${index + 1}`}
          />
          <View style={styles.lineFields}>
            <InputShell
              placeholder="Qty"
              keyboardType="numeric"
              value={line.qty}
              onChangeText={(qty) => patchLine(index, { qty })}
              accessibilityLabel={`Quantity for line ${index + 1}`}
            />
            <InputShell
              placeholder="Rate"
              keyboardType="numeric"
              value={line.rate}
              onChangeText={(rate) => patchLine(index, { rate })}
              accessibilityLabel={`Rate for line ${index + 1}`}
            />
            <InputShell
              placeholder="GST %"
              keyboardType="numeric"
              value={line.gstRate}
              onChangeText={(gstRate) => patchLine(index, { gstRate })}
              accessibilityLabel={`GST rate for line ${index + 1}`}
            />
          </View>
        </View>
      ))}
      <WorkspaceButton
        label="Add a product line"
        icon="add"
        onPress={() => patch({ lines: [...draft.lines, emptyLine()] })}
      />
      <Text style={styles.total}>Template value <Money value={draftTotal(draft)} /></Text>
    </View>
  );

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="New recurring template"
      subtitle="Each run raises a sales order. Goods move when a sale challan is finalised."
      size="lg"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'templateName',
          label: 'Template name',
          required: true,
          wide: true,
          control: (
            <InputShell
              placeholder="e.g. Monthly supplement supply"
              value={draft.templateName}
              onChangeText={(templateName) => patch({ templateName })}
            />
          ),
        },
        {
          key: 'customer',
          label: 'Customer',
          required: true,
          wide: true,
          control: (
            <SearchableSelect
              options={customerOptions}
              query={customerQuery}
              onQueryChange={setCustomerQuery}
              value={draft.customerId || undefined}
              open={customerOpen}
              onToggleOpen={setCustomerOpen}
              onSelect={(option) => {
                patch({ customerId: option.value, customerName: option.label });
                setCustomerOpen(false);
              }}
              onClear={() => patch({ customerId: '', customerName: '' })}
              placeholder="Search customers"
              accessibilityLabel="Customer the template bills"
            />
          ),
        },
        {
          key: 'frequency',
          label: 'How often',
          control: (
            <ResponsiveSelect
              options={FREQUENCIES.map((row) => ({ label: row.label, value: row.value }))}
              value={draft.frequency}
              onChange={(frequency) => patch({ frequency: frequency as TemplateDraft['frequency'] })}
              accessibilityLabel="How often the template runs"
            />
          ),
        },
        {
          key: 'startDate',
          label: 'First run',
          description: 'Leave empty to run from today.',
          control: (
            <InputShell
              placeholder="YYYY-MM-DD"
              value={draft.startDate}
              onChangeText={(startDate) => patch({ startDate })}
            />
          ),
        },
        { key: 'lines', label: 'Products', wide: true, control: lineEditor },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Saving...' : 'Save template', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    />
  );
};

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  lines: { gap: Spacing.sm },
  line: { gap: Spacing.xs, padding: Spacing.sm, borderRadius: Radius.md, backgroundColor: colors.bg.primary },
  lineHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  lineIndex: { ...Typography.caption, color: colors.text.muted, ...Typography.bodyStrong, flex: 1, textTransform: 'uppercase' },
  lineFields: { flexDirection: 'row', gap: Spacing.xs },
  total: { ...Typography.body, color: colors.text.secondary, textAlign: 'right' },
});
