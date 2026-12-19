import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View, ScrollView, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DetailItem } from '../../../components/DetailItem';
import { Spacing } from '../../../constants/theme';
import { api, Product, getImageUrl } from '../../../utils/api';
import { usePermission } from '../../../utils/permissions';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { createStyles } from '../productsStyles';
import { AppModal } from '../../../components/AppModal';
import { formatMoneyAuto } from '../../../utils/format';
import { Money } from '../../../components/Money';
import { WorkspaceButton } from '../../../components/WorkspaceButton';
import { rowKey } from '../../../utils/listKey';
import { messageOf } from '../../../utils/errorMessage';
import { EntityHeader } from '../../../components/EntityHeader';

interface Props {
  product: Product | null;
  visible: boolean;
  onClose: () => void;
  onDeleted: () => void;
  onEdit: () => void;
  onAddSizeVariant: (id: string) => void;
  products: Product[];
}

export default function ProductDetailModal({ product, visible, onClose, onDeleted, onEdit, onAddSizeVariant, products }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const perm = usePermission();
  const canSeePricing = perm.can('product:viewPricing');
  const { showToast } = useToast();

  if (!product) return null;

  const handleDelete = async () => {
    try {
      const success = await api.deleteProduct(product._id);
      if (success) {
        showToast('Product deleted successfully. Inventory ledger preserved.', 'success');
        onDeleted();
        onClose();
      }
    } catch (err) {
      showToast(messageOf(err, 'Failed to delete product'), 'error');
    }
  };

  const children = products.filter(p => p.parentId === product._id);
  const allVariants = [product, ...children];


  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Product specifications"
      size="lg"
      scrollable={false}
      dismissOnBackdrop={false}
    >
      <ScrollView contentContainerStyle={{ padding: Spacing.xxl }}>
          {/* Image Gallery */}
          <View style={styles.headerSpacing}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.imageWrap} contentContainerStyle={{ flexDirection: 'row', gap: Spacing.md, alignSelf: 'center', paddingVertical: 5 }}>
              {product.image ? (
                product.image.split(',').map((img, idx) => (
                  <View key={rowKey(img, idx)} style={styles.imageFrame}>
                    <Image source={{ uri: getImageUrl(img.trim()) }} style={styles.imageFill} resizeMode="cover" />
                  </View>
                ))
              ) : (
                <View style={styles.imagePlaceholder}>
                  <Ionicons name="cube" size={36} color={colors.primary} />
                </View>
              )}
            </ScrollView>
          </View>

          <EntityHeader title={product.name} />

          <View style={styles.infoGrid}>
            <DetailItem icon="finger-print" label="HSN code">{product.hsnCode || 'N/A'}</DetailItem>

            <DetailItem icon="cash" label="GST rate (tax slab)">{product.gstRate !== undefined ? `${product.gstRate}%` : '18%'}</DetailItem>

            {product.ingredients ? (
              <View style={styles.infoItem}>
                <View style={[styles.infoIcon, { backgroundColor: colors.infoLight }]}>
                  <Ionicons name="flask" size={16} color={colors.info} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Key ingredients</Text>
                  <Text style={[styles.infoValue, { fontStyle: 'italic' }]}>
                    {product.ingredients}
                  </Text>
                </View>
              </View>
            ) : null}

            {product.productType ? (
              <DetailItem icon="options" label="Product type">{product.productType}</DetailItem>
            ) : null}

            {product.colour ? (
              <DetailItem icon="color-palette" label="Colour">{product.colour}</DetailItem>
            ) : null}

            {product.shape ? (
              <DetailItem icon="shapes" label="Shape">{product.shape.toUpperCase()}</DetailItem>
            ) : null}

            <DetailItem icon="speedometer" label="Weight">{product.weight || 'N/A'}</DetailItem>

            {product.description ? (
              <View style={[styles.infoItem, { width: '100%' }]}>
                <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="document-text" size={16} color={colors.primary} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Description</Text>
                  <Text style={styles.infoValue}>{product.description}</Text>
                </View>
              </View>
            ) : null}

            {product.disease ? (
              <View style={[styles.infoItem, { width: '100%' }]}>
                <View style={[styles.infoIcon, { backgroundColor: colors.warningLight }]}>
                  <Ionicons name="medical" size={16} color={colors.warning} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Used For (Disease)</Text>
                  <Text style={styles.infoValue}>{product.disease}</Text>
                </View>
              </View>
            ) : null}

            {product.benefits ? (
              <View style={[styles.infoItem, { width: '100%' }]}>
                <View style={[styles.infoIcon, { backgroundColor: colors.successLight }]}>
                  <Ionicons name="sparkles" size={16} color={colors.success} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Health benefits</Text>
                  <Text style={styles.infoValue}>{product.benefits}</Text>
                </View>
              </View>
            ) : null}

            {product.suggestedDosage ? (
              <View style={[styles.infoItem, { width: '100%' }]}>
                <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="restaurant" size={16} color={colors.primary} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Suggested dosage</Text>
                  <Text style={styles.infoValue}>{product.suggestedDosage}</Text>
                </View>
              </View>
            ) : null}

            {product.vendorName ? (
              <DetailItem icon="business" label="Preferred vendor">{product.vendorName}</DetailItem>
            ) : null}
          </View>

          <View style={styles.variantsSection}>
            <Text style={styles.sectionTitle}>{canSeePricing ? 'Available sizes & pricing:' : 'Available sizes:'}</Text>
            <View style={styles.variantTable}>
              <View style={styles.variantHeaderRow}>
                <Text style={styles.colValueWide}>Size</Text>
                {canSeePricing && <Text style={styles.colValueMedium}>B2B price</Text>}
                <Text style={styles.colValueMedium}>MRP</Text>
                <Text style={styles.colValueNarrow}>Stock</Text>
              </View>
              {allVariants.map((v, idx) => (
                <View key={rowKey(v, idx)} style={styles.variantRow}>
                  <Text style={styles.cellWideStrong}>{v.size || 'N/A'}</Text>
                  {canSeePricing && <Money value={v.price} compact style={styles.cellMedium} />}
                  <Text style={styles.cellMedium}>{v.mrp ? `${formatMoneyAuto(v.mrp)}` : '—'}</Text>
                  <Text style={[styles.variantStock, v.stockLevel <= v.minReorder && styles.variantStockLow]}>
                    {v.stockLevel} units
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.footerActions}>
            {!product.parentId && perm.can('product:edit') && (
              <WorkspaceButton label="Add size" onPress={() => onAddSizeVariant(product._id)} variant="primary" color={colors.info} icon="git-branch-outline" />
            )}
            {perm.can('product:edit') && (
              <WorkspaceButton label="Edit details" onPress={onEdit} variant="primary" icon="create-outline" />
            )}
            {perm.can('product:delete') && (
              <WorkspaceButton label="Delete" onPress={handleDelete} variant="danger" icon="trash-outline" />
            )}
          </View>
      </ScrollView>
    </AppModal>
  );
}
