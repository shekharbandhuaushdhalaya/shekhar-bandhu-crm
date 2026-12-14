import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTextInput as TextInput } from '../../../components/AppTextInput';
import { AppText as Text } from '../../../components/AppText';
import { InputShell } from '../../../components/InputShell';
import { PressableOpacity as TouchableOpacity } from '../../../components/PressableOpacity';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { FIRM_DETAILS } from '../../../constants/firm';
import { Spacing } from '../../../constants/theme';
import { InventoryEntry, Product, QuotationItem } from '../../../utils/api';
import { formatMoney } from '../../../utils/format';
import { rowKey } from '../../../utils/listKey';
import { useStyles, useTheme } from '../../../utils/themeContext';
import { createStyles } from '../quotationStyles';

export interface ExtendedQuotationItem extends QuotationItem {
  maxQty?: number;
  rateText?: string;
  mrpText?: string;
  discountText?: string;
}

/** The quotation line editor: product stock picker, quantity, MRP, discount and batch. */
export function QuotationItemsEditor({
  items,
  onChangeItems,
  products,
  warehouseInventory,
  warehouseId,
}: {
  items: ExtendedQuotationItem[];
  onChangeItems: (items: ExtendedQuotationItem[]) => void;
  products: Product[];
  warehouseInventory: InventoryEntry[];
  warehouseId: string;
}) {
  const styles = useStyles(createStyles);
  const { colors } = useTheme();
  const [activeItemDropdownIdx, setActiveItemDropdownIdx] = useState<number | null>(null);
  const [itemSearchText, setItemSearchText] = useState('');

  const setItems = (next: ExtendedQuotationItem[]) => onChangeItems(next);

  const handleItemNameChange = (idx: number, text: string) => {
    const next = [...items];
    next[idx].name = text;
    setItems(next);
    setItemSearchText(text);
    setActiveItemDropdownIdx(idx);
  };

  const handleItemFocus = (idx: number) => {
    setActiveItemDropdownIdx(idx);
    setItemSearchText(items[idx].name);
  };

  const getInventoryEntryDisplayName = (entry: InventoryEntry) => {
    const product = products.find(p => p._id === entry.productId);
    const name = product ? product.name : entry.productType || 'Unnamed Product';
    const size = entry.size || '';
    if (size && !name.toLowerCase().includes(size.toLowerCase())) {
      return `${name} (${size})`;
    }
    return name;
  };

  const getFilteredInventoryEntries = (search: string) => {
    const s = search ? search.toLowerCase() : '';

    // Combine actual inventory entries with dummy zero-stock entries for unstocked products
    const allDropdownItems: InventoryEntry[] = [...warehouseInventory];

    // Add dummy entries for products that have NO inventory entries at all
    products.forEach(p => {
      const hasEntry = warehouseInventory.some(e => e.productId === p._id);
      if (!hasEntry) {
        allDropdownItems.push({
          _id: p._id,
          productId: p._id,
          productType: p.productType || '',
          size: p.size || '',
          colour: p.colour || '',
          shape: p.shape || '',
          weight: p.weight || '',
          hsnCode: p.hsnCode || '',
          vendorId: '',
          vendorName: '',
          qtyBoxes: 0,
          packing: 1,
          warehouseId,
          warehouseName: '',
          updatedAt: '',
        });
      }
    });

    if (!s) return allDropdownItems;

    return allDropdownItems.filter(entry => {
      const displayName = getInventoryEntryDisplayName(entry).toLowerCase();
      const colour = (entry.colour || '').toLowerCase();
      const shape = (entry.shape || '').toLowerCase();
      return displayName.includes(s) || colour.includes(s) || shape.includes(s);
    });
  };

  const handleSelectInventoryEntry = (idx: number, entry: InventoryEntry) => {
    const next = [...items];
    const product = products.find(p => p._id === entry.productId);
    const price = product ? product.price : 0;
    const gst = product ? (product.gstRate || FIRM_DETAILS.defaultGstRate) : FIRM_DETAILS.defaultGstRate;
    const hsn = product ? (product.hsnCode || '') : '';

    const productMrp = product ? (product.mrp || product.price || 0) : 0;

    next[idx] = {
      productId: entry.productId,
      name: getInventoryEntryDisplayName(entry),
      qty: 1,
      boxes: 1,
      mrp: productMrp,
      mrpText: productMrp > 0 ? productMrp.toString() : '',
      discountPercent: 0,
      discountText: '',
      rate: price,
      rateText: price.toString(),
      packing: entry.packing || 1,
      gstRate: gst,
      hsnCode: hsn,
      maxQty: entry.qtyBoxes,
      batchNo: entry.batchNo || ''
    };
    setItems(next);
    setActiveItemDropdownIdx(null);
  };

  const addItemRow = () => setItems([{ name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', mrp: 0, mrpText: '', discountPercent: 0, discountText: '', gstRate: 0, batchNo: '' }, ...items]);

  const removeItemRow = (idx: number) => {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== idx));
    }
    if (activeItemDropdownIdx === idx) {
      setActiveItemDropdownIdx(null);
    }
  };

  return (
    <View>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Quotation Items</Text>
              <WorkspaceButton label="Add Item" icon="add" onPress={addItemRow} variant="secondary" />
            </View>

            {items.map((it, idx) => {
              const subtotal = it.qty * (it.rate || 0) * (it.packing || 1);
              const isDropdownOpen = activeItemDropdownIdx === idx;
              const filtered = getFilteredInventoryEntries(isDropdownOpen ? itemSearchText : '');

              // Check stock limits
              const matchedEntry = warehouseInventory.find(e =>
                e.productId === it.productId &&
                (e.packing || 1) === (it.packing || 1)
              );
              const maxQty = matchedEntry ? matchedEntry.qtyBoxes : 0;
              const hasError = !!(it.productId && it.qty > maxQty);

              return (
                <View key={rowKey(it, idx)} style={[styles.itemCardForm, { zIndex: isDropdownOpen ? 1000 : 100 - idx, position: 'relative' }]}>
                  {/* Row Header/Top line: Product Selection */}
                  <View style={[styles.dropdownAnchor, isDropdownOpen && styles.dropdownAnchorInline]}>
                    <Text style={styles.itemSublabel}>Select Product (From Warehouse Stock) *</Text>
                    <InputShell icon="cube-outline" placeholder="Type to search product stock..." placeholderTextColor={colors.text.muted} value={it.name} onChangeText={(v) => handleItemNameChange(idx, v)} onFocus={() => handleItemFocus(idx)} right={it.name ? (
                        <TouchableOpacity onPress={() => {
                          const next = [...items];
                          next[idx] = { name: '', qty: 1, boxes: 1, rate: 0, packing: 1, rateText: '', gstRate: 0 };
                          setItems(next);
                          setItemSearchText('');
                          setActiveItemDropdownIdx(idx);
                        }}>
                          <Ionicons name="close-circle" size={16} color={colors.text.muted} />
                        </TouchableOpacity>
                      ) : null} />

                    {isDropdownOpen && (
                      <View style={styles.customSelectPanel}>
                        <ScrollView nestedScrollEnabled style={styles.dropdownScrollShort} keyboardShouldPersistTaps="handled">
                          {filtered.map(entry => (
                            <TouchableOpacity
                              key={entry._id}
                              style={styles.customSelectItem}
                              onPress={() => handleSelectInventoryEntry(idx, entry)}
                            >
                              <Text style={styles.customSelectItemText}>{getInventoryEntryDisplayName(entry)}</Text>
                              <Text style={styles.customSelectItemSubtext}>
                                Packing: {entry.packing} | Vendor: {entry.vendorName} | Available: {entry.qtyBoxes * (entry.packing || 1)} pcs
                              </Text>
                            </TouchableOpacity>
                          ))}
                          {filtered.length === 0 && (
                            <View style={styles.emptyOptionBox}>
                              <Text style={styles.emptyOptionText}>No available stock entries in this warehouse</Text>
                            </View>
                          )}
                          <TouchableOpacity
                            style={[styles.customSelectItem, { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary }]}
                            onPress={() => setActiveItemDropdownIdx(null)}
                          >
                            <Text style={[styles.customSelectItemText, { color: colors.primary, textAlign: 'center' }]}>
                               Close list
                            </Text>
                          </TouchableOpacity>
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Bottom line: Qty, MRP, Disc %, Net Rate, Subtotal, Remove */}
                  <View style={styles.itemMetaRow}>
                    <View style={styles.metaFieldNarrow}>
                      <Text style={styles.itemSublabel}>Boxes</Text>
                      <TextInput
                        style={[styles.itemInput, hasError && { borderColor: colors.danger, borderWidth: 1 }]}
                        placeholder="Qty"
                        placeholderTextColor={colors.text.muted}
                        keyboardType="numeric"
                        value={it.qty.toString()}
                        onChangeText={(v) => {
                          const next = [...items];
                          const val = parseInt(v, 10) || 0;
                          next[idx].qty = val;
                          next[idx].boxes = val;
                          setItems(next);
                        }}
                      />
                    </View>

                    <View style={styles.metaFieldMedium}>
                      <Text style={styles.itemSublabel}>MRP (₹)</Text>
                      <TextInput
                        style={styles.itemInput}
                        placeholder="0.00"
                        placeholderTextColor={colors.text.muted}
                        keyboardType="numeric"
                        value={it.mrpText !== undefined ? it.mrpText : (it.mrp || 0).toString()}
                        onChangeText={(v) => {
                          const next = [...items];
                          const mrpVal = parseFloat(v) || 0;
                          next[idx].mrpText = v;
                          next[idx].mrp = mrpVal;
                          const disc = next[idx].discountPercent || 0;
                          const computedRate = mrpVal > 0 ? (disc > 0 ? mrpVal * (1 - disc / 100) : mrpVal) : (next[idx].rate || 0);
                          next[idx].rate = computedRate;
                          next[idx].rateText = computedRate > 0 ? computedRate.toString() : '';
                          setItems(next);
                        }}
                      />
                    </View>

                    <View style={styles.metaFieldNarrow}>
                      <Text style={styles.itemSublabel}>Disc (%)</Text>
                      <TextInput
                        style={styles.itemInput}
                        placeholder="0%"
                        placeholderTextColor={colors.text.muted}
                        keyboardType="numeric"
                        value={it.discountText !== undefined ? it.discountText : (it.discountPercent || 0).toString()}
                        onChangeText={(v) => {
                          const next = [...items];
                          const discVal = parseFloat(v) || 0;
                          next[idx].discountText = v;
                          next[idx].discountPercent = discVal;
                          const mrpVal = next[idx].mrp || next[idx].rate || 0;
                          const computedRate = mrpVal > 0 ? mrpVal * (1 - discVal / 100) : (next[idx].rate || 0);
                          next[idx].rate = computedRate;
                          next[idx].rateText = computedRate > 0 ? computedRate.toString() : '';
                          setItems(next);
                        }}
                      />
                    </View>

                    <View style={styles.metaFieldMedium}>
                      <Text style={styles.itemSublabel}>Net Rate (₹)</Text>
                      <TextInput
                        style={styles.itemInput}
                        placeholder="Rate"
                        placeholderTextColor={colors.text.muted}
                        keyboardType="numeric"
                        value={it.rateText !== undefined ? it.rateText : (it.rate || 0).toString()}
                        onChangeText={(v) => {
                          const next = [...items];
                          const netRate = parseFloat(v) || 0;
                          next[idx].rateText = v;
                          next[idx].rate = netRate;
                          const mrpVal = next[idx].mrp || 0;
                          if (mrpVal > 0 && mrpVal >= netRate) {
                            const computedDisc = ((mrpVal - netRate) / mrpVal) * 100;
                            next[idx].discountPercent = parseFloat(computedDisc.toFixed(1));
                            next[idx].discountText = computedDisc > 0 ? computedDisc.toFixed(1) : '';
                          }
                          setItems(next);
                        }}
                      />
                    </View>

                    <View style={styles.amountCell}>
                      <Text style={styles.amountLabel}>Amount</Text>
                      <Text style={styles.amountValue}>
                        {formatMoney(subtotal)}
                      </Text>
                    </View>

                    {items.length > 1 && (
                      <TouchableOpacity style={[styles.itemRemoveBtn, { marginTop: Spacing.lg }]} onPress={() => removeItemRow(idx)}>
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    )}
                  </View>

                  {it.productId ? (
                    <View style={styles.stockRow}>
                      <Text style={[styles.fieldEyebrow, hasError && styles.fieldEyebrowError]}>
                        {hasError ? ` Exceeds stock: ${maxQty} boxes` : `Stock: ${maxQty} boxes (Pack: ${it.packing || 1})`}
                      </Text>
                      <View style={styles.inlineRow}>
                        <Ionicons name="barcode-outline" size={11} color={colors.primary} />
                        <TextInput
                          style={styles.batchInput}
                          placeholder="Batch No."
                          placeholderTextColor={colors.text.muted}
                          value={it.batchNo || ''}
                          onChangeText={(v) => {
                            const next = [...items];
                            next[idx].batchNo = v;
                            setItems(next);
                          }}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
    </View>
  );
}
