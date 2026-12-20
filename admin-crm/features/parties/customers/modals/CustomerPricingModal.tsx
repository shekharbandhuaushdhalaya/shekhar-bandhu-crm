import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { ModalFormDialog, type ModalFormField } from '../../../../components/ModalForm';
import { AppTextInput } from '../../../../components/AppTextInput';
import { AppText } from '../../../../components/AppText';
import { SearchableSelect } from '../../../../components/SearchableSelect';
import { CustomDatePicker } from '../../../../components/CustomDatePicker';
import { api } from '../../../../utils/api';
import type { CustomerPricingRule, Product, RawMaterial } from '../../../../utils/api';
import { messageOf } from '../../../../utils/errorMessage';
import { Spacing, Typography, LightColors } from '../../../../constants/theme';
import { useStyles } from '../../../../utils/themeContext';

type Props = {
  customerId: string;
  /** The rule being changed, or null when a new one is being added. */
  rule: CustomerPricingRule | null;
  visible: boolean;
  onClose: () => void;
  onSaved: (rule: CustomerPricingRule) => void;
};

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  locked: { ...Typography.body, color: colors.text.primary, paddingVertical: Spacing.xs },
  tiers: { ...Typography.caption, color: colors.text.muted, paddingVertical: Spacing.xs },
});

const itemKey = (rule: CustomerPricingRule) =>
  rule.productId ? `product:${rule.productId._id}` : rule.rawMaterialId ? `rawMaterial:${rule.rawMaterialId._id}` : '';

/**
 * One customer's price for one item. The route upserts on (customer, item), so the item is
 * chosen once and locked afterwards — changing it would write a different rule, not move
 * this one. Quantity tiers are shown but not edited here; they are carried through as-is.
 */
export function CustomerPricingModal({ customerId, rule, visible, onClose, onSaved }: Props) {
  if (!visible) return null;
  return <Body key={rule?._id ?? 'new'} customerId={customerId} rule={rule} visible={visible} onClose={onClose} onSaved={onSaved} />;
}

function Body({ customerId, rule, visible, onClose, onSaved }: Props) {
  const styles = useStyles(createStyles);
  const [itemOptions, setItemOptions] = useState<{ value: string; label: string; sublabel?: string }[]>([]);
  const [item, setItem] = useState(rule ? itemKey(rule) : '');
  const [rate, setRate] = useState(rule?.customRate != null ? String(rule.customRate) : '');
  const [discount, setDiscount] = useState(rule?.discountPercent ? String(rule.discountPercent) : '');
  const [validUntil, setValidUntil] = useState((rule?.validUntil || '').slice(0, 10));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ item?: string; rate?: string; discount?: string }>({});

  useEffect(() => {
    let active = true;
    void Promise.all([
      api.fetchAllRows<Product>('/products', 'products', 5),
      api.fetchAllRows<RawMaterial>('/raw-materials', 'rawMaterials', 5),
    ])
      .then(([products, materials]) => {
        if (!active) return;
        setItemOptions([
          ...products.map(p => ({ value: `product:${p._id}`, label: p.name, sublabel: `Product · ${p.sku || 'no SKU'}` })),
          ...materials.map(m => ({ value: `rawMaterial:${m._id}`, label: m.name, sublabel: `Raw material · ${m.sku || 'no SKU'}` })),
        ]);
      })
      .catch(() => { if (active) setError('The product and raw material lists could not be loaded.'); });
    return () => { active = false; };
  }, []);

  const save = async () => {
    const rateValue = rate.trim() === '' ? null : Number(rate);
    const discountValue = discount.trim() === '' ? 0 : Number(discount);
    const nextErrors: { item?: string; rate?: string; discount?: string } = {};
    if (!item) nextErrors.item = 'Choose the product or raw material this price applies to.';
    if (rateValue !== null && (!Number.isFinite(rateValue) || rateValue < 0)) nextErrors.rate = 'The rate must be a number of zero or more.';
    if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue > 100) nextErrors.discount = 'The discount must be between 0 and 100.';
    if (!nextErrors.rate && !nextErrors.discount && rateValue === null && discountValue === 0) {
      nextErrors.rate = 'Set a rate, a discount, or both — a rule with neither changes nothing.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    setError('');
    try {
      const [kind, itemId] = item.split(':');
      const saved = await api.saveCustomerPricing(customerId, {
        ...(kind === 'product' ? { productId: itemId, rawMaterialId: null } : { productId: null, rawMaterialId: itemId }),
        customRate: rateValue,
        discountPercent: discountValue,
        volumeTiers: rule?.volumeTiers ?? [],
        validUntil: validUntil || null,
      });
      onSaved(saved);
    } catch (err) {
      setError(messageOf(err, 'The special price could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  const tiers = rule?.volumeTiers ?? [];
  const fields: ModalFormField[] = [
    {
      key: 'item',
      label: 'Item',
      required: true,
      wide: true,
      error: fieldErrors.item,
      control: rule
        ? <AppText style={styles.locked}>{rule.productId?.name || rule.rawMaterialId?.name || 'Unknown item'}</AppText>
        : (
          <SearchableSelect
            icon="pricetag-outline"
            value={item}
            onSelect={option => { setItem(option.value); setPickerOpen(false); }}
            open={pickerOpen}
            onToggleOpen={setPickerOpen}
            placeholder={itemOptions.length ? 'Select product or raw material' : 'Loading items…'}
            options={itemOptions}
            accessibilityLabel="Item this price applies to"
            maxHeight={220}
          />
        ),
    },
    {
      key: 'rate',
      label: 'Special rate',
      description: 'Per unit. Leave blank to price from a discount instead.',
      error: fieldErrors.rate,
      control: <AppTextInput value={rate} onChangeText={setRate} placeholder="e.g. 240" keyboardType="decimal-pad" accessibilityLabel="Special rate" />,
    },
    {
      key: 'discount',
      label: 'Discount %',
      description: 'Off the list price. Applied only when no rate is set above.',
      error: fieldErrors.discount,
      control: <AppTextInput value={discount} onChangeText={setDiscount} placeholder="0" keyboardType="decimal-pad" accessibilityLabel="Discount percent" />,
    },
    {
      key: 'validUntil',
      label: 'Valid until',
      description: 'Optional. The list price returns once this date passes.',
      control: <CustomDatePicker value={validUntil} onChange={setValidUntil} placeholder="No end date" />,
    },
  ];

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title={rule ? 'Edit special price' : 'Add special price'}
      subtitle={rule ? 'Saving rewrites this customer’s rule for the item.' : 'This customer pays this rate regardless of the list price.'}
      size="sm"
      busy={saving}
      error={error}
      footer={[
        { label: 'Cancel', onPress: onClose, variant: 'secondary' },
        { label: rule ? 'Save price' : 'Add price', onPress: save, primary: true, loading: saving },
      ]}
      fields={fields}
      note={tiers.length ? `${tiers.length} quantity break${tiers.length === 1 ? '' : 's'} stay attached to this rule: ${tiers.map(t => `${t.minQty}+`).join(', ')} units.` : undefined}
    />
  );
}
