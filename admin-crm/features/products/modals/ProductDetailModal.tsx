import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppText as Text } from './../../../components/AppText';
import React from 'react';
import { View, ScrollView, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DetailItem } from '../../../components/DetailItem';
import { Spacing } from '../../../constants/theme';
import { api, Product, getImageUrl } from '../../../utils/api';
import { useAuth } from '../../../utils/auth';
import { usePermission } from '../../../utils/permissions';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { createStyles } from '../productsStyles';
import { AppModal } from '../../../components/AppModal';
import { formatMoneyAuto } from '../../../utils/format';
import { Money } from '../../../components/Money';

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
  const { user } = useAuth();
  const perm = usePermission();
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
    } catch (err: any) {
      showToast(err.message || 'Failed to delete product', 'error');
    }
  };

  const isLowStock = product.stockLevel <= product.minReorder;
  const children = products.filter(p => p.parentId === product._id);
  const allVariants = [product, ...children];

  const getSizeUnit = () => {
    const s = (product.shape || '').toLowerCase().trim();
    if (s === 'liquid') return 'ml';
    if (s === 'tablet') return 'Tablets';
    if (s === 'capsule') return 'Capsules';
    if (s === 'powder' || s === 'paste') return 'g';
    return 'ml';
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Product Specifications"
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
                  <View key={idx} style={styles.imageFrame}>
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

          <View style={styles.profileHeader}>
            <Text style={styles.profileName}>{product.name}</Text>
          </View>

          <View style={styles.infoGrid}>
            <DetailItem icon="finger-print" tone="primary" label="HSN Code">{product.hsnCode || 'N/A'}</DetailItem>

            <DetailItem icon="cash" tone="success" label="GST Rate (Tax Slab)">{product.gstRate !== undefined ? `${product.gstRate}%` : '18%'}</DetailItem>

            {product.ingredients ? (
              <View style={styles.infoItem}>
                <View style={[styles.infoIcon, { backgroundColor: colors.infoLight }]}>
                  <Ionicons name="flask" size={16} color={colors.info} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Key Ingredients</Text>
                  <Text style={[styles.infoValue, { fontStyle: 'italic' }]}>
                    {product.ingredients}
                  </Text>
                </View>
              </View>
            ) : null}

            {product.productType ? (
              <DetailItem icon="options" tone="info" label="Product Type">{product.productType}</DetailItem>
            ) : null}

            {product.colour ? (
              <DetailItem icon="color-palette" tone="warning" label="Colour">{product.colour}</DetailItem>
            ) : null}

            {product.shape ? (
              <DetailItem icon="shapes" tone="purple" label="Shape">{product.shape.toUpperCase()}</DetailItem>
            ) : null}

            <DetailItem icon="speedometer" tone="danger" label="Weight">{product.weight || 'N/A'}</DetailItem>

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

            {(product as any).benefits ? (
              <View style={[styles.infoItem, { width: '100%' }]}>
                <View style={[styles.infoIcon, { backgroundColor: colors.successLight }]}>
                  <Ionicons name="sparkles" size={16} color={colors.success} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Health Benefits</Text>
                  <Text style={styles.infoValue}>{(product as any).benefits}</Text>
                </View>
              </View>
            ) : null}

            {(product as any).suggestedDosage ? (
              <View style={[styles.infoItem, { width: '100%' }]}>
                <View style={[styles.infoIcon, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name="restaurant" size={16} color={colors.primary} />
                </View>
                <View style={styles.flexFill}>
                  <Text style={styles.infoLabel}>Suggested Dosage</Text>
                  <Text style={styles.infoValue}>{(product as any).suggestedDosage}</Text>
                </View>
              </View>
            ) : null}

            {product.vendorName ? (
              <DetailItem icon="business" tone="success" label="Preferred Vendor">{product.vendorName}</DetailItem>
            ) : null}
          </View>

          <View style={styles.variantsSection}>
            <Text style={styles.sectionTitle}>Available Sizes & Pricing:</Text>
            <View style={styles.variantTable}>
              <View style={styles.variantHeaderRow}>
                <Text style={styles.colValueWide}>Size</Text>
                <Text style={styles.colValueMedium}>B2B Price</Text>
                <Text style={styles.colValueMedium}>MRP</Text>
                <Text style={styles.colValueNarrow}>Stock</Text>
              </View>
              {allVariants.map((v, idx) => (
                <View key={idx} style={styles.variantRow}>
                  <Text style={styles.cellWideStrong}>{v.size || 'N/A'}</Text>
                  <Money value={v.price} compact style={styles.cellMedium} />
                  <Text style={styles.cellMedium}>{v.mrp ? `${formatMoneyAuto(v.mrp)}` : '—'}</Text>
                  <Text style={[styles.variantStock, v.stockLevel <= v.minReorder && styles.variantStockLow]}>
                    {v.stockLevel} units
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.footerActions}>
            {!product.parentId && perm.can('product:editPricing') && (
              <TouchableOpacity style={[styles.editBtn, { backgroundColor: colors.info }]} onPress={() => onAddSizeVariant(product._id)}>
                <Ionicons name="git-branch-outline" size={16} color={colors.onPrimary} />
                <Text style={styles.editBtnText}>Add Size</Text>
              </TouchableOpacity>
            )}
            {perm.can('product:editPricing') && (
              <TouchableOpacity style={styles.editBtn} onPress={onEdit}>
                <Ionicons name="create-outline" size={16} color={colors.onPrimary} />
                <Text style={styles.editBtnText}>Edit Details</Text>
              </TouchableOpacity>
            )}
            {perm.can('product:delete') && (
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={16} color={colors.onPrimary} />
                <Text style={styles.deleteBtnText}>Delete</Text>
              </TouchableOpacity>
            )}
          </View>
      </ScrollView>
    </AppModal>
  );
}
