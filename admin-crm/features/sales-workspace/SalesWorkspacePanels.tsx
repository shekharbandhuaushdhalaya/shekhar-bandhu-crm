import { useState } from 'react';
import { Platform, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { AppTextInput as TextInput } from '../../components/AppTextInput';
import { Money } from '../../components/Money';
import { ResponsiveSelect } from '../../components/ResponsiveSelect';
import { EmptyState, Panel, StatusPill, WorkspaceLoading } from '../../components/WorkspacePrimitives';
import { WorkspaceButton } from '../../components/WorkspaceButton';
import { LightColors, Radius } from '../../constants/theme';
import { formatMoneyAuto } from '../../utils/format';
import { useStyles, useTheme } from '../../utils/themeContext';
import { webFieldStyle } from '../../utils/webStyles';
import { createStyles } from './salesWorkspaceStyles';

export interface CustomerOption {
  _id: string;
  name?: string;
  company?: string;
  phone?: string;
  email?: string;
}

export interface WarehouseOption {
  _id: string;
  name?: string;
  city?: string;
  addressLine1?: string;
}

export interface ProductOption {
  _id: string;
  name?: string;
  productType?: string;
  size?: string;
}

export interface SchemeRow {
  _id: string;
  name: string;
  code: string;
  minQty?: number;
  freeQty?: number;
  discountPercent?: number;
  active?: boolean;
}

export interface ReturnRow {
  _id: string;
  returnNo: string;
  status?: string;
  customerName?: string;
  resolution?: string;
  items?: unknown[];
  totalAmount: number;
}

export interface CommissionReportView {
  rows: {
    orderId: string;
    personName?: string;
    orderNo?: string;
    netSales: number;
    rate: number;
    commission: number;
  }[];
  total: number;
}

export interface SchemeDraft {
  name: string;
  code: string;
  productId: string;
  minQty: number;
  freeQty: number;
  discountPercent: number;
}

const webSelectStyle = (colors: typeof LightColors) =>
  webFieldStyle(colors, { minHeight: 42, minWidth: 200, width: 'auto', borderRadius: Radius.md }, { padding: '0 12px' });

export function QuickSalePanel({
  customers,
  warehouses,
  products,
  customerId,
  onCustomerChange,
  warehouseId,
  onWarehouseChange,
  productId,
  onProductChange,
  qty,
  onQtyChange,
  batch,
  onBatchChange,
  onPrepare,
  busy,
}: {
  customers: CustomerOption[];
  warehouses: WarehouseOption[];
  products: ProductOption[];
  customerId: string;
  onCustomerChange: (value: string) => void;
  warehouseId: string;
  onWarehouseChange: (value: string) => void;
  productId: string;
  onProductChange: (value: string) => void;
  qty: string;
  onQtyChange: (value: string) => void;
  batch: string;
  onBatchChange: (value: string) => void;
  onPrepare: () => void;
  busy: boolean;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();

  return (
    <View style={styles.inlinePanelWrap}>
      <Panel
        title="Quick Sale"
        subtitle="Prepare a Sales Order and draft Sale Challan together. Stock moves only after Challan finalization."
      >
        {Platform.OS === 'web' ? (
          <View style={styles.formRow}>
            <select value={customerId} onChange={(e) => onCustomerChange(e.target.value)} style={webSelectStyle(colors)}>
              <option value="">Select customer</option>
              {customers.map(c => <option key={c._id} value={c._id}>{c.name || c.company}</option>)}
            </select>
            <select value={warehouseId} onChange={(e) => onWarehouseChange(e.target.value)} style={webSelectStyle(colors)}>
              <option value="">Select warehouse</option>
              {warehouses.map(w => <option key={w._id} value={w._id}>{w.name}</option>)}
            </select>
            <select value={productId} onChange={(e) => onProductChange(e.target.value)} style={webSelectStyle(colors)}>
              <option value="">Select product</option>
              {products.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
          </View>
        ) : (
          <View style={styles.gapSm}>
            <ResponsiveSelect
              value={customerId}
              onChange={onCustomerChange}
              options={customers.map(c => ({
                value: c._id,
                label: c.name || c.company || 'Unnamed customer',
                description: c.phone || c.email || '',
              }))}
              placeholder="Select customer"
              searchPlaceholder="Search customers..."
              searchable
              style={styles.fullWidth}
            />
            <ResponsiveSelect
              value={warehouseId}
              onChange={onWarehouseChange}
              options={warehouses.map(w => ({
                value: w._id,
                label: w.name || 'Unnamed warehouse',
                description: w.city || w.addressLine1 || '',
              }))}
              placeholder="Select warehouse"
              searchPlaceholder="Search warehouses..."
              searchable
              style={styles.fullWidth}
            />
            <ResponsiveSelect
              value={productId}
              onChange={onProductChange}
              options={products.map(p => ({
                value: p._id,
                label: p.name || 'Unnamed product',
                description: p.productType || p.size || '',
              }))}
              placeholder="Select product"
              searchPlaceholder="Search products..."
              searchable
              style={styles.fullWidth}
            />
          </View>
        )}
        <View style={styles.formRow}>
          <TextInput style={styles.input} placeholder="Quantity" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={qty} onChangeText={onQtyChange} />
          <TextInput style={styles.input} placeholder="Batch (optional — blank uses FEFO)" placeholderTextColor={colors.text.muted} value={batch} onChangeText={onBatchChange} />
          <WorkspaceButton label="Prepare sale" onPress={onPrepare} variant="primary" icon="document-text-outline" disabled={busy} />
        </View>
      </Panel>
    </View>
  );
}

export function SchemesPanel({
  products,
  schemes,
  onCreate,
  busy,
}: {
  products: ProductOption[];
  schemes: SchemeRow[];
  onCreate: (draft: SchemeDraft) => void;
  busy: boolean;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [productId, setProductId] = useState('');
  const [minQty, setMinQty] = useState('10');
  const [freeQty, setFreeQty] = useState('1');
  const [discountPercent, setDiscountPercent] = useState('0');

  const submit = () => {
    onCreate({
      name,
      code,
      productId,
      minQty: Number(minQty),
      freeQty: Number(freeQty),
      discountPercent: Number(discountPercent),
    });
    setName('');
    setCode('');
    setProductId('');
  };

  return (
    <View style={styles.twoColumn}>
      <Panel title="Create sales scheme" subtitle="Configure Buy X Get Y or percentage discount rules." style={styles.columnPanel}>
        <View style={styles.formRow}>
          <TextInput style={styles.input} placeholder="Scheme name" placeholderTextColor={colors.text.muted} value={name} onChangeText={setName} />
          <TextInput style={styles.input} placeholder="Code" placeholderTextColor={colors.text.muted} value={code} onChangeText={setCode} />
        </View>
        <ResponsiveSelect
          value={productId}
          onChange={setProductId}
          options={products.map(p => ({ value: p._id, label: p.name || 'Unnamed product', description: p.productType || p.size || '' }))}
          placeholder="Select scheme product"
          searchPlaceholder="Search products..."
          searchable
          style={styles.width100MarginBottomSm}
        />
        <View style={styles.formRow}>
          <TextInput style={styles.input} placeholder="Buy qty" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={minQty} onChangeText={setMinQty} />
          <TextInput style={styles.input} placeholder="Free qty" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={freeQty} onChangeText={setFreeQty} />
          <TextInput style={styles.input} placeholder="Discount %" placeholderTextColor={colors.text.muted} keyboardType="numeric" value={discountPercent} onChangeText={setDiscountPercent} />
        </View>
        <WorkspaceButton label="Save scheme" onPress={submit} variant="primary" icon="save-outline" disabled={busy} />
      </Panel>

      <Panel title="Active schemes" subtitle="Current promotional rules." style={styles.columnPanel}>
        {!schemes.length ? <EmptyState icon="pricetags-outline" title="No schemes configured" /> : schemes.map(scheme => (
          <View style={styles.dataRow} key={scheme._id}>
            <View style={styles.flexFill}>
              <Text style={styles.rowMain}>{scheme.name}</Text>
              <Text style={styles.rowSub}>
                {scheme.code} • Buy {scheme.minQty ?? 0}, free {scheme.freeQty ?? 0} • {scheme.discountPercent ?? 0}% off
              </Text>
            </View>
            <StatusPill label={scheme.active === false ? 'Inactive' : 'Active'} tone={scheme.active === false ? 'neutral' : 'success'} />
          </View>
        ))}
      </Panel>
    </View>
  );
}

export function ReturnsPanel({ returns, loadingMore }: { returns: ReturnRow[]; loadingMore: boolean }) {
  const styles = useStyles(createStyles);

  return (
    <Panel title="Sales returns" subtitle="Controlled incoming stock transaction linked to the original Challan.">
      {!returns.length ? (
        <EmptyState icon="return-down-back-outline" title="No sales returns" message="Posted returns and credit-note resolutions will appear here." />
      ) : returns.map(r => (
        <View style={styles.dataRow} key={r._id}>
          <View style={styles.flexFill}>
            <View style={styles.orderTitleRow}>
              <Text style={styles.rowMain}>{r.returnNo}</Text>
              <StatusPill label={r.status || 'draft'} status={r.status || 'draft'} />
            </View>
            <Text style={styles.rowSub}>{r.customerName} • {r.resolution} • {r.items?.length || 0} items</Text>
          </View>
          <Money value={r.totalAmount} compact style={styles.money} />
        </View>
      ))}
      {loadingMore ? <WorkspaceLoading title="Loading more returns…" /> : null}
    </Panel>
  );
}

export function CommissionsPanel({ report, loadingMore }: { report: CommissionReportView | null; loadingMore: boolean }) {
  const styles = useStyles(createStyles);

  return (
    <Panel title="MR / salesperson commissions" subtitle="Calculated from attributed business, not the operator who entered the order.">
      {!report?.rows?.length ? <EmptyState icon="cash-outline" title="No commission rows yet" /> : report.rows.map(row => (
        <View style={styles.dataRow} key={row.orderId}>
          <View style={styles.flexFill}>
            <Text style={styles.rowMain}>{row.personName || 'Unassigned'}</Text>
            <Text style={styles.rowSub}>{row.orderNo} • {formatMoneyAuto(row.netSales)} × {row.rate}%</Text>
          </View>
          <Money value={row.commission} compact style={styles.money} />
        </View>
      ))}
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>Total commission</Text>
        <Money value={report?.total} compact style={styles.totalValue} />
      </View>
      {loadingMore ? <WorkspaceLoading title="Loading more commissions…" /> : null}
    </Panel>
  );
}
