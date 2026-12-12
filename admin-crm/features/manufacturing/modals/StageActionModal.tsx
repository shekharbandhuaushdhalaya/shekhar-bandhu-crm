import { AppModal } from './../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import { FormField } from './../../../components/FormField';
import { WorkspaceButton } from './../../../components/WorkspacePrimitives';
import { View, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import type { BatchProduction, Product } from '../../../utils/api';
import type { StageIngredient } from '../manufacturingTypes';
import { formatNumber, formatPercent } from '../../../utils/format';

interface BatchYieldPlan {
  size?: string;
  plannedQty?: number;
}

interface BatchBasisView {
  plannedYields?: BatchYieldPlan[];
  bomSnapshot?: { formulationBasisUnit?: string; formulationBasis?: number };
}

export interface DispensingRecord {
  _id: string;
  dispensingNo?: string;
  status?: string;
  verifiedByName?: string;
  items?: { materialName: string; qtyDispensed: number; unit: string; lotNo?: string }[];
}

interface Props {
  visible: boolean;
  onClose: () => void;
  stageAction: 'advance' | 'skip' | 'fail' | null;
  stageError: string;
  stageOperator: string;
  setStageOperator: (value: string) => void;
  stageNotes: string;
  setStageNotes: (value: string) => void;
  stageBatchId: string | null;
  stageIndex: number | null;
  batches: BatchProduction[];
  productsForYield: Product[];
  parseSizeMl: (size: string) => number;
  stageYields: { productId: string; actualYieldQty: number; packing: number; size: string; productName?: string }[];
  handleYieldQtyChange: (index: number, value: string) => void;
  addYieldRow: () => void;
  removeYieldRow: (index: number) => void;
  showYieldProductPicker: boolean;
  setShowYieldProductPicker: (value: boolean) => void;
  selectYieldProduct: (product: Product) => void;
  stageIngredients: StageIngredient[];
  handleStageIngredientChange: (index: number, field: string, value: string) => void;
  stageLossReason: string;
  setStageLossReason: (value: string) => void;
  stageDispensings: DispensingRecord[];
  handleVerifyMaterialDispensing: (id: string) => void;
  handleSaveStageAction: () => void;
}

export default function StageActionModal(props: Props) {
  const {
    visible, onClose, stageAction, stageError, stageOperator, setStageOperator,
    stageNotes, setStageNotes, stageBatchId, stageIndex, batches, productsForYield, parseSizeMl,
    stageYields, handleYieldQtyChange, addYieldRow, removeYieldRow,
    showYieldProductPicker, setShowYieldProductPicker, selectYieldProduct,
    stageIngredients, handleStageIngredientChange, stageLossReason, setStageLossReason,
    stageDispensings, handleVerifyMaterialDispensing, handleSaveStageAction,
  } = props;
  const { colors } = useTheme();
  const styles = useStyles(createStyles);

  const batch = stageBatchId ? batches.find(b => b._id === stageBatchId) : undefined;
  const stage = batch?.stages?.[stageIndex || 0];
  const stageName = (stage?.name || '').trim().toLowerCase();
  const isPacking = stageName.includes('pack') || stageName.includes('label');
  const showYields = stageAction === 'advance' && !!stage && isPacking;

  const totalUnits = stageYields.reduce((sum, y) => sum + (y.actualYieldQty || 0), 0);
  const totalVolumeMl = stageYields.reduce((sum, y) => {
    const product = productsForYield.find(p => p._id === y.productId);
    return sum + parseSizeMl(y.size || product?.size || '') * (y.actualYieldQty || 0);
  }, 0);
  const availableMl = (() => {
    const view = batch as unknown as BatchBasisView | undefined;
    if (!view) return 0;
    if (view.plannedYields && view.plannedYields.length > 0) {
      return view.plannedYields.reduce((sum, y) => sum + parseSizeMl(y.size || '') * (y.plannedQty || 0), 0);
    }
    const qty = batch?.plannedQty || 0;
    const unit = (view.bomSnapshot?.formulationBasisUnit || 'ml').toLowerCase();
    const basisVolumeMl = unit === 'l' ? qty * 1000 : qty;
    const basis = view.bomSnapshot?.formulationBasis || 100;
    return basis > 0 ? (basisVolumeMl / basis) * basis : 0;
  })();
  const overVolume = availableMl > 0 && totalVolumeMl > availableMl;

  const mainProductId = typeof batch?.productId === 'string' ? batch.productId : batch?.productId?._id || '';
  const variantIds = new Set<string>();
  if (mainProductId) {
    variantIds.add(mainProductId);
    productsForYield.forEach(p => { if (p.parentId === mainProductId) variantIds.add(p._id); });
  }
  const availableVariants = productsForYield.filter(
    p => variantIds.has(p._id) && !stageYields.some(y => y.productId === p._id),
  );

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={stageAction === 'advance' ? 'Complete manufacturing stage' : 'Skip manufacturing stage'}
      size="md"
      keyboardAvoiding
      bodyStyle={styles.saBody}
      footer={[
        { label: 'Cancel', variant: 'secondary', onPress: onClose },
        {
          label: stageAction === 'advance'
            ? (stageIngredients.length > 0 ? 'Submit dispensing for verification' : 'Complete stage')
            : 'Skip stage',
          variant: stageAction === 'skip' ? 'danger' : 'primary',
          onPress: handleSaveStageAction,
        },
      ]}
    >
      {stageError ? <Text style={styles.modalError}>{stageError}</Text> : null}

      <Text style={styles.saIntro}>
        {stageAction === 'advance'
          ? 'Confirm that this production stage has been successfully processed and completed.'
          : 'Specify the justification reason for bypassing this manufacturing step.'}
      </Text>

      <FormField label="Operator / Signoff By" required>
        <TextInput
          style={styles.input}
          placeholder="Enter operator or supervisor name"
          placeholderTextColor={colors.text.muted}
          value={stageOperator}
          onChangeText={setStageOperator}
        />
      </FormField>

      <FormField
        label={stageAction === 'advance' ? 'Process Notes / Observations (Optional)' : 'Reason for Skipping'}
        required={stageAction === 'skip'}
      >
        <TextInput
          style={[styles.input, styles.saNotesInput]}
          placeholder={stageAction === 'advance'
            ? 'e.g. Temperature stable, mixing completed in 40 mins'
            : 'e.g. Stage not required for this specific formulation run'}
          placeholderTextColor={colors.text.muted}
          value={stageNotes}
          onChangeText={setStageNotes}
          multiline
          numberOfLines={3}
        />
      </FormField>

      {showYields && (
        <View style={styles.saSection}>
          <Text style={[styles.inputLabel, styles.saLabelPrimary]}>Production Yields (Bottle Split) *</Text>
          <Text style={styles.saHint}>
            Set the actual bottle sizes and quantities filled. Packaging material requirements auto-update.
          </Text>
          {stageYields.map((yieldRow, index) => {
            const product = productsForYield.find(p => p._id === yieldRow.productId);
            return (
              <View key={yieldRow.productId + index} style={styles.saYieldRow}>
                <View style={styles.saYieldBody}>
                  <Text style={styles.saYieldName}>{product?.name || 'Unknown'}</Text>
                  <Text style={styles.saYieldSize}>{yieldRow.size || product?.size || ''}</Text>
                </View>
                <TextInput
                  style={styles.saYieldInput}
                  keyboardType="numeric"
                  value={yieldRow.actualYieldQty > 0 ? String(yieldRow.actualYieldQty) : ''}
                  onChangeText={value => handleYieldQtyChange(index, value)}
                  placeholder="0"
                  placeholderTextColor={colors.text.muted}
                />
                <TouchableOpacity
                  onPress={() => removeYieldRow(index)}
                  style={styles.saIconBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${product?.name || 'yield row'}`}
                >
                  <Ionicons name="close-circle" size={20} color={colors.danger} />
                </TouchableOpacity>
              </View>
            );
          })}
          <WorkspaceButton label="Add Product / Size" icon="add-circle-outline" onPress={addYieldRow} variant="secondary" style={styles.saAddRowBtn} />
          {stageYields.length > 0 && (
            <View style={styles.saTotals}>
              <View style={styles.saTotalsLine}>
                <Text style={styles.saPreviewLabel}>
                  Total: <Text style={styles.saTotalStrong}>{totalUnits} units</Text>
                </Text>
              </View>
              <View style={styles.saTotalsGap}>
                <Text style={styles.saPreviewLabel}>
                  Volume: <Text style={overVolume ? styles.saTotalOver : styles.saTotalOk}>{totalVolumeMl} ml</Text>
                </Text>
                <Text style={styles.saPreviewLabel}>/ {availableMl} ml available</Text>
                {overVolume && (
                  <Text style={styles.saOverBy}>Over by {formatNumber(totalVolumeMl - availableMl, { maxDecimals: 0 })} ml</Text>
                )}
              </View>
            </View>
          )}
        </View>
      )}

      {showYieldProductPicker && (
        <View style={styles.saPicker}>
          <Text style={styles.saPickerTitle}>Select Product / Size</Text>
          <ScrollView style={styles.saPickerScroll} nestedScrollEnabled>
            {availableVariants.map(product => (
              <TouchableOpacity
                key={product._id}
                onPress={() => selectYieldProduct(product)}
                style={styles.saPickerRow}
                accessibilityRole="button"
                accessibilityLabel={`Add ${product.name}`}
              >
                <View>
                  <Text style={styles.saPickerName}>{product.name}</Text>
                  <Text style={styles.saPickerSize}>{product.size || ''}</Text>
                </View>
                <Ionicons name="add" size={18} color={colors.primary} />
              </TouchableOpacity>
            ))}
            {availableVariants.length === 0 && (
              <Text style={styles.saPickerEmpty}>All sizes added</Text>
            )}
          </ScrollView>
          <TouchableOpacity onPress={() => setShowYieldProductPicker(false)} style={styles.saPickerClose}>
            <Text style={styles.saPickerCloseText}>Close</Text>
          </TouchableOpacity>
        </View>
      )}

      {stageAction === 'advance' && stageIngredients.length > 0 && (
        <View style={styles.saMaterials}>
          <View style={styles.saMaterialsHead}>
            <Ionicons name="flask-outline" size={16} color={colors.primary} />
            <Text style={styles.saMaterialsTitle}>Raw Materials Added at This Stage</Text>
          </View>
          <Text style={styles.saMaterialsHint}>
            Theoretical qty is auto-calculated from your formula. Enter the actual qty used — wastage is computed automatically.
          </Text>
          {stageIngredients.map((ingredient, index) => {
            const actual = parseFloat(ingredient.actualQty) || 0;
            const theoretical = ingredient.qtyTheoretical || 0;
            const wastage = parseFloat(ingredient.wastage) || 0;
            const wastePercent = theoretical > 0 ? formatPercent((wastage / theoretical) * 100) : '0%';
            const isOverUsed = actual > theoretical * 1.01;
            const hasLoss = wastage > 0;
            const reservedEnough = (ingredient.stockAvailable || 0) >= theoretical;

            return (
              <View
                key={ingredient.rawMaterialId + index}
                style={[styles.saIngredient, hasLoss && styles.saIngredientLoss]}
              >
                <View style={styles.saIngredientHead}>
                  <View style={styles.saIngredientBody}>
                    <Text style={styles.saIngredientName}>{ingredient.name}</Text>
                    <Text style={styles.saIngredientMeta}>
                      Reserved lot: {ingredient.lotNo || 'No reserved lot'} · Reserved: {ingredient.qtyReserved || 0} {ingredient.unit}
                    </Text>
                    <Text style={styles.saIngredientFormula}>
                      Formula standard: <Text style={styles.saFormulaStrong}>{formatNumber(theoretical, { minDecimals: 3, maxDecimals: 3 })} {ingredient.unit}</Text>
                    </Text>
                    {ingredient.stockAvailable !== undefined && (
                      <View style={styles.saReservedRow}>
                        <Text style={styles.saIngredientMeta}>Reserved:</Text>
                        <Text style={reservedEnough ? styles.saReservedOk : styles.saReservedShort}>
                          {ingredient.stockAvailable} {ingredient.unit}
                        </Text>
                        {!reservedEnough && (
                          <Text style={styles.saShortBy}>Short by {formatNumber(theoretical - (ingredient.stockAvailable || 0), { minDecimals: 2, maxDecimals: 2 })}</Text>
                        )}
                      </View>
                    )}
                  </View>
                  {hasLoss ? (
                    <View style={[styles.saPill, styles.saPillWarning]}>
                      <Text style={styles.saPillTextWarning}>{wastePercent} process loss</Text>
                    </View>
                  ) : (
                    <View style={[styles.saPill, styles.saPillSuccess]}>
                      <Text style={styles.saPillTextSuccess}>No loss</Text>
                    </View>
                  )}
                </View>

                <View style={styles.saInputPair}>
                  <View style={styles.saInputCol}>
                    <Text style={styles.saInputLabel}>Weighed / issued ({ingredient.unit})</Text>
                    <TextInput
                      style={[styles.input, styles.saQtyInput, isOverUsed && styles.saQtyInputOver]}
                      keyboardType="decimal-pad"
                      value={ingredient.actualQty}
                      onChangeText={value => handleStageIngredientChange(index, 'actualQty', value)}
                      placeholderTextColor={colors.text.muted}
                      placeholder={theoretical.toFixed(3)}
                    />
                    <Text style={styles.saMicroHint}>Submitted for independent stock issue</Text>
                    {isOverUsed && <Text style={styles.saMicroDanger}>More than formula qty</Text>}
                  </View>
                  <View style={styles.saInputCol}>
                    <Text style={styles.saInputLabelWarning}>Process Loss ({ingredient.unit})</Text>
                    <TextInput
                      style={[styles.input, styles.saQtyInput, hasLoss && styles.saQtyInputLoss]}
                      keyboardType="decimal-pad"
                      value={ingredient.wastage}
                      onChangeText={value => handleStageIngredientChange(index, 'wastage', value)}
                      placeholderTextColor={colors.text.muted}
                      placeholder="0"
                    />
                    <Text style={styles.saMicroHint}>Evaporation / spill / cleaning</Text>
                  </View>
                </View>

                <View style={styles.saPreview}>
                  <Text style={styles.saPreviewLabel}>Deducted:</Text>
                  <Text style={styles.saPreviewValue}>{actual} {ingredient.unit}</Text>
                  <Text style={styles.saPreviewLabel}>  −  Lost:</Text>
                  <Text style={styles.saPreviewValueWarn}>{wastage} {ingredient.unit}</Text>
                  <Text style={styles.saPreviewLabel}>  =  Into product:</Text>
                  <Text style={styles.saPreviewValueOk}>
                    {formatNumber(Math.max(0, actual - wastage), { minDecimals: 3, maxDecimals: 3 })} {ingredient.unit}
                  </Text>
                </View>
              </View>
            );
          })}
          {stageIngredients.some(ingredient => parseFloat(ingredient.wastage) > 0) && (
            <View style={styles.saLossBlock}>
              <Text style={[styles.inputLabel, styles.saLabelWarning]}>Loss / Wastage Reason *</Text>
              <TextInput
                style={[styles.input, styles.saLossInput]}
                placeholder="e.g. Boiling evaporation, cleaning loss during Kwath preparation..."
                placeholderTextColor={colors.text.muted}
                value={stageLossReason}
                onChangeText={setStageLossReason}
                multiline
                numberOfLines={2}
              />
            </View>
          )}
        </View>
      )}

      {stageAction === 'advance' && stageDispensings.length > 0 && (
        <View style={styles.saHistory}>
          <Text style={styles.saHistoryTitle}>Material dispensing history</Text>
          {stageDispensings.map(record => (
            <View key={record._id} style={styles.saHistoryRow}>
              <Text style={styles.saHistoryName}>
                {record.dispensingNo} · {String(record.status || '').replace('_', ' ').toUpperCase()}
              </Text>
              <Text style={styles.saHistoryItems}>
                {(record.items || []).map(item => item.materialName + ' ' + item.qtyDispensed + ' ' + item.unit + (item.lotNo ? ' · ' + item.lotNo : '')).join(', ')}
              </Text>
              {record.status === 'pending_verification' && (
                <TouchableOpacity
                  style={styles.saVerifyBtn}
                  onPress={() => handleVerifyMaterialDispensing(record._id)}
                  accessibilityRole="button"
                  accessibilityLabel="Verify as independent reviewer"
                >
                  <Text style={styles.saVerifyText}>Verify as independent reviewer</Text>
                </TouchableOpacity>
              )}
              {record.status === 'verified' && (
                <Text style={styles.saVerifiedText}>Verified by {record.verifiedByName || 'recorded reviewer'}</Text>
              )}
            </View>
          ))}
        </View>
      )}

      {stageAction === 'advance' && stageIngredients.length === 0 && (
        <View style={styles.saAllGood}>
          <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
          <Text style={styles.saAllGoodText}>
            All required material quantities are already verified, or no materials are assigned to this stage. You may complete the stage.
          </Text>
        </View>
      )}
    </AppModal>
  );
}
