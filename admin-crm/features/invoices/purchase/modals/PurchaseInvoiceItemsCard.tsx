import { AppText as Text } from '../../../../components/AppText';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { Money } from '../../../../components/Money';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { Spacing, Typography, withAlpha, Bold, Semibold } from '../../../../constants/theme';
import { CustomDatePicker } from '../../../../components/CustomDatePicker';
import { View, ScrollView } from 'react-native';
import { WorkspaceButton } from '../../../../components/WorkspaceButton';
import { rowTotal } from '../../../../utils/invoiceLineModel';
import type { PurchaseInvoiceFormState } from './useAddPurchaseInvoiceForm';

export function PurchaseInvoiceItemsCard({ form }: { form: PurchaseInvoiceFormState }) {
  const { rows, setRows, colors, styles, mode, selectableItems, materialTypeLabel, handleSelectRowItem, updateRowProductSearch, addRow, removeRow } = form;

  // Items breakdown table card.
  return (
      <View style={[styles.itemsCard, { zIndex: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? 2500 : 50 }]}>
        <View style={styles.tableCardHeader}>
          <View style={styles.tableCardTitleRow}>
            <Ionicons name="cube-outline" size={18} color={colors.primary} />
            <Text style={styles.tableCardTitle}>Items Breakdown *</Text>
          </View>
          <View style={styles.lineCountChip}>
            <Text style={styles.primaryCaption}>{rows.length} {rows.length === 1 ? 'Line Item' : 'Line Items'}</Text>
          </View>
        </View>

        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={true} 
          style={[styles.itemsScroll, { zIndex: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? 2600 : 1 }]}
          contentContainerStyle={{ minHeight: rows.some(r => r.showProductDropdown || r.showGstDropdown) ? Math.max(350, rows.length * 55 + 180) : 220, flexGrow: 1 }}
        >
          <View style={styles.printTable}>
            {/* Header Row */}
            <View style={styles.printHeaderRow}>
              <Text style={styles.colProduct}>Material / Packaging *</Text>
              <Text style={styles.colWide110Center}>Qty / Unit *</Text>
              <Text style={styles.colWide95Right}>Rate (₹)</Text>
              <Text style={styles.colWide100}>Batch no</Text>
              <Text style={styles.colNarrow44Center}>Exp</Text>
              {mode === 'regular' && (
                <Text style={styles.colWide75Center}>GST rate</Text>
              )}
              <Text style={styles.colWide120Right}>Line Total (₹)</Text>
              <View style={styles.colNarrow} />
            </View>

            {/* Rows */}
            {rows.map((row, index) => {
              const totals = rowTotal(row.boxes, row.rate, row.gstRate, mode === 'regular');
              const lineLabel = row.productSearch || `line ${index + 1}`;

              const selectedOtherRawMaterialIds = rows
                .filter(r => r.id !== row.id && r.rawMaterialId)
                .map(r => r.rawMaterialId);

              const rowFilteredItems = selectableItems.filter(item => {
                if (selectedOtherRawMaterialIds.includes(item.id)) return false;
                if (row.productSearch) {
                  return (
                    item.name.toLowerCase().includes(row.productSearch.toLowerCase()) ||
                    item.sku.toLowerCase().includes(row.productSearch.toLowerCase())
                  );
                }
                return true;
              });

              return (
                <View
                  key={row.id}
                  style={[
                    styles.itemRow,
                    index % 2 === 0 ? styles.itemRowEven : styles.itemRowOdd,
                    { zIndex: (row.showProductDropdown || row.showGstDropdown) ? 5000 : 100 - index },
                  ]}
                >
                  {/* Raw Material search */}
                  <View style={[styles.itemNameCell, { zIndex: row.showProductDropdown ? 5005 : 1 }]}>
                    <TextInput
                      style={[styles.tableInput, { ...Semibold }]}
                      placeholder="Search material, packaging, SKU..."
                      accessibilityLabel={`Search material for ${lineLabel}`}
                      placeholderTextColor={colors.text.muted}
                      value={row.productSearch}
                      onChangeText={(text) => updateRowProductSearch(row.id, text)}
                      onFocus={() => {
                        setRows(prev => prev.map(r => r.id === row.id ? { ...r, showProductDropdown: true } : { ...r, showProductDropdown: false }));
                      }}
                    />
                    {row.showProductDropdown && (
                      <View style={styles.rowDropdown}>
                        <ScrollView nestedScrollEnabled style={styles.dropdownScroll} keyboardShouldPersistTaps="handled">
                          {rowFilteredItems.map(item => (
                            <TouchableOpacity
                              key={`rm-${item.id}`}
                              style={styles.rowDropdownItem}
                              onPress={() => handleSelectRowItem(row.id, item)}
                            >
                              <Text style={styles.rowDropdownItemText}>
                                {materialTypeLabel(item.materialType)}  {item.name}
                              </Text>
                              <Text style={styles.rowDropdownItemSubtext}>
                                SKU: {item.sku || 'N/A'} | Unit: {item.unit || 'units'}
                                {item.rawMaterial?.packagingType ? ` | ${String(item.rawMaterial.packagingType).replace(/_/g, ' ')}` : ''}
                              </Text>
                            </TouchableOpacity>
                          ))}
                          {rowFilteredItems.length === 0 && (
                            <View style={styles.suggestionEmptyBox}>
                              <Text style={styles.suggestionEmptyText}>No materials or packaging found in Manufacturing Material Master</Text>
                            </View>
                          )}
                          <TouchableOpacity
                            style={[styles.rowDropdownItem, { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg.secondary }]}
                            onPress={() => setRows(prev => prev.map(r => r.id === row.id ? { ...r, showProductDropdown: false } : r))}
                          >
                            <Text style={styles.suggestionAddText}>Close</Text>
                          </TouchableOpacity>
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  {/* Qty (Unit) */}
                  <View style={styles.colUnit}>
                    <TextInput
                      style={[styles.tableInput, { width: '100%', textAlign: 'center', ...Semibold, paddingRight: row.unit ? 42 : 8 }]}
                      placeholder="0"
                      placeholderTextColor={colors.text.muted}
                      accessibilityLabel={`Quantity for ${lineLabel}`}
                      keyboardType="numeric"
                      value={row.boxes}
                      onChangeText={(text) => {
                        let sanitized = text;
                        if (row.unit && (row.unit.toLowerCase().startsWith('pc') || row.unit.toLowerCase().startsWith('unit'))) {
                          sanitized = text.replace(/[^0-9]/g, '');
                        } else {
                          sanitized = text.replace(/[^0-9.]/g, '');
                          const parts = sanitized.split('.');
                          if (parts.length > 2) {
                            sanitized = parts[0] + '.' + parts.slice(1).join('');
                          }
                        }
                        setRows(prev => prev.map(r => r.id === row.id ? { ...r, boxes: sanitized } : r));
                      }}
                    />
                    {row.unit ? (
                      <View style={styles.unitBadge}>
                        <Text style={styles.primaryEyebrow}>{row.unit}</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Rate */}
                  <TextInput
                    style={[styles.tableInput, { width: 95, textAlign: 'right', ...Semibold }]}
                    placeholder="0.00"
                    placeholderTextColor={colors.text.muted}
                    accessibilityLabel={`Rate for ${lineLabel}`}
                    keyboardType="numeric"
                    value={row.rate}
                    onChangeText={(text) => {
                      setRows(prev => prev.map(r => r.id === row.id ? { ...r, rate: text } : r));
                    }}
                  />

                  {/* Batch No */}
                  <TextInput
                    style={[styles.tableInput, { width: 100, ...Semibold }]}
                    placeholder="e.g. B-09"
                    placeholderTextColor={colors.text.muted}
                    accessibilityLabel={`Batch number for ${lineLabel}`}
                    value={row.batchNo}
                    onChangeText={(text) => {
                      setRows(prev => prev.map(r => r.id === row.id ? { ...r, batchNo: text } : r));
                    }}
                  />

                  {/* Expiry Date Icon Only */}
                  <View style={styles.colIcon}>
                    <CustomDatePicker
                      value={row.expiryDate}
                      onChange={(date) => {
                        setRows(prev => prev.map(r => r.id === row.id ? { ...r, expiryDate: date } : r));
                      }}
                      placeholder="EXP date"
                      compact
                      iconOnly
                    />
                  </View>

                  {/* GST (Only in Regular mode) */}
                  {mode === 'regular' && (
                    <View style={styles.colTax}>
                      <TouchableOpacity
                        style={[styles.tableInputBtn, { width: '100%', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: Spacing.xs, backgroundColor: colors.bg.secondary, borderColor: withAlpha(colors.primary, 0.188) }]}
                        onPress={() => {
                          setRows(prev => prev.map(r => r.id === row.id ? { ...r, showGstDropdown: !r.showGstDropdown, showProductDropdown: false } : { ...r, showGstDropdown: false }));
                        }}
                      >
                        <Text style={[styles.tableInputBtnText, { color: colors.primary, ...Semibold }]}>{row.gstRate}%</Text>
                        <Ionicons name={row.showGstDropdown ? "chevron-up" : "chevron-down"} size={12} color={colors.primary} />
                      </TouchableOpacity>

                      {row.showGstDropdown && (
                        <View style={styles.rowGstDropdown}>
                          {[0, 5, 12, 18, 28].map(rateVal => (
                            <TouchableOpacity
                              key={rateVal}
                              style={[styles.rowGstDropdownItem, row.gstRate === rateVal && { backgroundColor: colors.bg.secondary, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.251) }]}
                              onPress={() => {
                                setRows(prev => prev.map(r => r.id === row.id ? { ...r, gstRate: rateVal, showGstDropdown: false } : r));
                              }}
                            >
                              <Text style={[styles.rowGstDropdownItemText, row.gstRate === rateVal && { color: colors.primary, ...Bold }]}>
                                {rateVal}%
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  )}

                  {/* Row Subtotal */}
                  <View style={styles.lineTotalCell}>
                     <Money
                       value={totals.total}
                       numberOfLines={1}
                       style={[styles.tableRowSubtotal, { ...Typography.bodySm, ...Semibold, color: colors.text.primary }]}
                     />
                  </View>

                  {/* Delete button */}
                  <TouchableOpacity
                    style={styles.removeLineButton}
                    onPress={() => removeRow(row.id)} accessibilityRole="button" accessibilityLabel="Remove line item">
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        </ScrollView>

        <WorkspaceButton label="Add raw material line" icon="add-circle" onPress={addRow} variant="secondary" style={styles.sectionSpacer} />
      </View>
  );
}
