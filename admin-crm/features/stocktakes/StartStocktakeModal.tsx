import { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../components/AppText';
import { InputShell } from '../../components/InputShell';
import { ModalFormDialog } from '../../components/ModalForm';
import { PressableOpacity as TouchableOpacity } from '../../components/PressableOpacity';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { SearchableSelect } from '../../components/SearchableSelect';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { LightColors, Radius, Spacing, Typography } from '../../constants/theme';
import { api } from '../../utils/api';
import type { Product, Warehouse } from '../../utils/api';
import { messageOf } from '../../utils/errorMessage';
import { useToast } from '../../utils/ToastContext';
import { useStyles, useTheme } from '../../utils/themeContext';
import { draftProblem, emptyLine, toStocktakeInput, type DraftLine } from './stocktakeCopy';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void };

/**
 * Start a count: pick the warehouse, list what was counted, and record what the shelf actually
 * holds. Nothing is posted here — the count stays a draft until somebody finishes it on the
 * list, which is where the server checks the stock has not moved.
 */
export default function StartStocktakeModal(props: Props) {
  if (!props.visible) return null;
  return <Body {...props} />;
}

const Body = ({ visible, onClose, onSaved }: Props) => {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { showToast } = useToast();

  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([{ ...emptyLine }]);
  const [openLine, setOpenLine] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api.getWarehouses(), api.getProducts()])
      .then(([nextWarehouses, nextProducts]) => {
        if (!active) return;
        setWarehouses(nextWarehouses || []);
        setProducts(Array.isArray(nextProducts) ? nextProducts : []);
      })
      .catch(loadError => {
        if (active) setError(messageOf(loadError, 'Warehouses and products could not be loaded.'));
      });
    return () => { active = false; };
  }, []);

  const warehouse = warehouses.find((row) => row._id === warehouseId);

  const setLine = (index: number, patch: Partial<DraftLine>) => {
    setLines(current => current.map((line, at) => (at === index ? { ...line, ...patch } : line)));
  };

  const addLine = () => setLines(current => [...current, { ...emptyLine }]);

  const removeLine = (index: number) => {
    setLines(current => (current.length === 1 ? [{ ...emptyLine }] : current.filter((_, at) => at !== index)));
    setOpenLine(null);
  };

  const handleSave = async () => {
    if (loading) return;
    const problem = draftProblem(warehouseId, lines);
    if (problem) {
      setError(problem);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const input = toStocktakeInput(warehouseId, warehouse?.name || '', lines, notes);
      const created = await api.createStocktake(input);
      showToast(`Count ${created.stocktakeNo} started`, 'success');
      onSaved();
      onClose();
    } catch (saveError) {
      setError(messageOf(saveError, 'The count could not be started.'));
    } finally {
      setLoading(false);
    }
  };

  const productOptions = products.map((product) => ({
    value: product._id,
    label: product.name,
    sublabel: [product.sku, product.size].filter(Boolean).join(' · ') || undefined,
  }));

  return (
    <ModalFormDialog
      visible={visible}
      onClose={onClose}
      title="Start a stocktake"
      subtitle="Count what is on the shelf. The difference from the books is posted only when the count is completed."
      size="lg"
      busy={loading}
      error={error}
      fields={[
        {
          key: 'warehouse',
          label: 'Warehouse',
          required: true,
          control: (
            <ResponsiveSelect
              options={warehouses.map((row) => ({ label: row.name, value: row._id }))}
              value={warehouseId}
              onChange={setWarehouseId}
              accessibilityLabel="Warehouse being counted"
            />
          ),
        },
        {
          key: 'notes',
          label: 'Notes',
          wide: true,
          control: (
            <InputShell
              placeholder="Why this count, who counted"
              placeholderTextColor={colors.text.muted}
              value={notes}
              onChangeText={setNotes}
            />
          ),
        },
      ]}
      footer={[
        { label: 'Cancel', variant: 'secondary' as const, onPress: onClose, disabled: loading },
        { label: loading ? 'Starting...' : 'Start count', primary: true, onPress: handleSave, loading, disabled: loading },
      ]}
    >
      <View style={styles.lines}>
        <Text style={styles.linesHeading}>What was counted</Text>
        {lines.map((line, index) => (
          <View key={index} style={styles.line}>
            <View style={styles.lineTop}>
              <View style={styles.lineProduct}>
                <SearchableSelect
                  options={productOptions}
                  value={line.productId || undefined}
                  open={openLine === index}
                  onToggleOpen={(next) => setOpenLine(next ? index : null)}
                  onSelect={(option) => {
                    setLine(index, { productId: option.value, productName: option.label });
                    setOpenLine(null);
                  }}
                  onClear={() => setLine(index, { productId: '', productName: '' })}
                  placeholder="Product"
                  accessibilityLabel={`Product on line ${index + 1}`}
                />
              </View>
              {lines.length > 1 ? (
                <TouchableOpacity
                  onPress={() => removeLine(index)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove line ${index + 1}`}
                  style={styles.remove}
                >
                  <Ionicons name="close-circle-outline" size={20} color={colors.text.muted} />
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.lineBottom}>
              <InputShell
                containerStyle={styles.grow}
                placeholder="Batch"
                placeholderTextColor={colors.text.muted}
                value={line.batchNo}
                onChangeText={(value) => setLine(index, { batchNo: value })}
                accessibilityLabel={`Batch on line ${index + 1}`}
              />
              <InputShell
                containerStyle={styles.grow}
                placeholder="In books"
                placeholderTextColor={colors.text.muted}
                keyboardType="numeric"
                value={line.expectedQty}
                onChangeText={(value) => setLine(index, { expectedQty: value })}
                accessibilityLabel={`Quantity in the books on line ${index + 1}`}
              />
              <InputShell
                containerStyle={styles.grow}
                placeholder="Counted"
                placeholderTextColor={colors.text.muted}
                keyboardType="numeric"
                value={line.countedQty}
                onChangeText={(value) => setLine(index, { countedQty: value })}
                accessibilityLabel={`Quantity counted on line ${index + 1}`}
              />
            </View>
          </View>
        ))}
        <WorkspaceButton label="Add another product" variant="secondary" onPress={addLine} />
      </View>
    </ModalFormDialog>
  );
};

const createStyles = (colors: typeof LightColors) => StyleSheet.create({
  lines: { gap: Spacing.sm, paddingHorizontal: Spacing.xxl, paddingBottom: Spacing.lg },
  linesHeading: { ...Typography.body, color: colors.text.secondary, ...Typography.bodyStrong },
  line: { gap: Spacing.xs, padding: Spacing.sm, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border },
  lineTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  lineProduct: { flex: 1 },
  lineBottom: { flexDirection: 'row', gap: Spacing.xs },
  grow: { flex: 1 },
  remove: { padding: Spacing.xs },
});
