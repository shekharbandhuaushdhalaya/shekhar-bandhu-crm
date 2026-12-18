import ProductClassificationStep from './steps/ProductClassificationStep';
import ProductCoreDetailsStep from './steps/ProductCoreDetailsStep';
import ProductFormStepper from './steps/ProductFormStepper';
import ProductFormulationStep from './steps/ProductFormulationStep';
import ProductPhysicalFormStep from './steps/ProductPhysicalFormStep';
import ProductSizesPricingStep from './steps/ProductSizesPricingStep';
import { AppModal } from '../../../components/AppModal';
import { AppText as Text } from './../../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { Product, getImageUrl } from '../../../utils/api';
import { Spacing } from '../../../constants/theme';
import { View, ScrollView, Platform, Image } from 'react-native';
import { useProductForm } from './useProductForm';
import { loadProductFormPrefill, type ProductFormPrefill } from '../productFormPrefill';
import { useRetainedQuery } from '../../../utils/useRetainedQuery';
import { InlineAlert } from '../../../components/InlineAlert';
import { useCallback } from 'react';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  product?: Product | null;
  products: Product[];
}

export default function AddEditProductModal(props: Props) {
  // A fresh open, or a different product, mounts a fresh form: the fields are seeded from
  // the loaded prefill instead of being overwritten by an effect after the first paint.
  if (!props.visible) return null;
  return <ProductFormLoader key={props.product?._id ?? 'new'} {...props} />;
}

function ProductFormLoader({ onClose, onSaved, product, products }: Omit<Props, 'visible'>) {
  const prefill = useRetainedQuery(
    `product-prefill:${product?._id ?? 'new'}`,
    useCallback(() => loadProductFormPrefill(product, products), [product, products]),
    'Could not load raw materials, BOM, or product data. Close and retry.',
  );
  const title = product ? 'Edit product' : 'New product';
  if (!prefill.data) {
    return (
      <AppModal visible onClose={onClose} title={title} size="lg" loading={prefill.loading}>
        {prefill.error ? <InlineAlert message={prefill.error} /> : null}
      </AppModal>
    );
  }
  return <ProductFormBody onClose={onClose} onSaved={onSaved} product={product} products={products} prefill={prefill.data} />;
}

function ProductFormBody({ onClose, onSaved, product, products, prefill }: Omit<Props, 'visible'> & {
  prefill: ProductFormPrefill;
}) {
  const {
    name,
    setName,
    sku,
    variantsList,
    setVariantsList,
    minReorder,
    setMinReorder,
    hsnCode,
    setHsnCode,
    gstRate,
    setGstRate,
    isSaving,
    types,
    productType,
    setProductType,
    showTypeInput,
    setShowTypeInput,
    newTypeName,
    setNewTypeName,
    colour,
    setColour,
    shape,
    setShape,
    weight,
    setWeight,
    description,
    setDescription,
    disease,
    setDisease,
    ingredients,
    suggestedDosage,
    setSuggestedDosage,
    benefits,
    setBenefits,
    imagesList,
    localNewImages,
    shapes,
    showShapeInput,
    setShowShapeInput,
    newShapeName,
    setNewShapeName,
    activeStep,
    setActiveStep,
    materials,
    bomOverhead,
    setBomOverhead,
    bomNotes,
    setBomNotes,
    bomIsActive,
    setBomIsActive,
    bomDefaultProductionType,
    setBomDefaultProductionType,
    bomDefaultJobWorkMode,
    setBomDefaultJobWorkMode,
    bomDefaultPackagingMode,
    setBomDefaultPackagingMode,
    bomDefaultJobWorkerId,
    setBomDefaultJobWorkerId,
    vendors,
    bomIngredients,
    ingredientSearch,
    setIngredientSearch,
    openIngredientRow,
    setOpenIngredientRow,
    bomStages,
    formulationBasis,
    setFormulationBasis,
    showErrors,
    setShowErrors,
    colors,
    styles,
    isCompactStepper,
    fileInputRef,
    scrollRef,
    handleFileChange,
    triggerFileSelect,
    formulaStd,
    formulationMaterials,
    totalFormulaQty,
    handleCloseAttempt,
    handleAddCustomType,
    handleAddCustomShape,
    handleIngredientChange,
    handleAddIngredientRow,
    handleRemoveIngredientRow,
    handleStageChange,
    handleAddStageRow,
    handleRemoveStageRow,
    handleVariantPackagingChange,
    handleAddVariantPackagingRow,
    handleRemoveVariantPackagingRow,
    getSizeUnit,
    handleDeleteImage,
    handleSave,
  } = useProductForm({ onClose, onSaved, product, products, prefill });

  const handleBack = () => {
    if (activeStep === 'step4') setActiveStep('step3');
    else if (activeStep === 'step3') setActiveStep('step2');
    else if (activeStep === 'step2') setActiveStep('step1');
  };

  const handleAdvance = () => {
    if (activeStep === 'step1') {
      if (!name.trim()) { setShowErrors(true); return; }
      setShowErrors(false);
      setActiveStep('step2');
    } else if (activeStep === 'step2') {
      const activeVariants = variantsList.filter(v => v.size.trim() && v.price.trim());
      if (activeVariants.length === 0 || !hsnCode.trim() || !gstRate.trim()) { setShowErrors(true); return; }
      setShowErrors(false);
      setActiveStep('step3');
    } else if (activeStep === 'step3') {
      setShowErrors(false);
      setActiveStep('step4');
    } else handleSave();
  };

  return (
    <AppModal
      visible
      onClose={handleCloseAttempt}
      title={product ? 'Edit product specification' : 'New product specification'}
      subtitle={product ? product.name : undefined}
      size="lg"
      keyboardAvoiding
      scrollable={false}
      bodyStyle={{ flex: 1 }}
      footer={[
        ...(activeStep === 'step1' ? [] : [{
          label: 'Back',
          onPress: handleBack,
          variant: 'secondary' as const,
          disabled: isSaving,
        }]),
        {
          label: activeStep === 'step4' ? 'Save product' : 'Next step',
          onPress: handleAdvance,
          variant: 'primary' as const,
          loading: isSaving,
        },
      ]}
      >
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: Spacing.xxl }}>
      
      <View style={styles.galleryBlock}>
      <Text style={styles.groupLabel}>Product gallery</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={true} style={styles.galleryScroll} contentContainerStyle={styles.galleryScrollContent}>
      {Platform.OS === 'web' && (
      <input
      type="file"
      ref={fileInputRef}
      style={styles.hiddenFileInput}
      accept="image/*"
      onChange={handleFileChange}
    />
              )}

              {imagesList.map((url, idx) => (
                <View key={`exist-${idx}`} style={styles.thumbFrame}>
                  <Image source={{ uri: getImageUrl(url) }} style={styles.thumbImage} resizeMode="cover" />
                  <TouchableOpacity
                    style={styles.thumbDelete}
                    onPress={() => handleDeleteImage(url, idx)}
                    accessibilityRole="button"
                    accessibilityLabel="Remove photo"
                    >
                    <Ionicons name="trash" size={14} color={colors.danger} />
                    </TouchableOpacity>
                    </View>
                    ))}
                    
                    {localNewImages.map((uri, idx) => (
                    <View key={`new-${idx}`} style={styles.thumbFrame}>
                    <Image source={{ uri }} style={styles.thumbImage} resizeMode="cover" />
                    <TouchableOpacity
                    style={styles.thumbDelete}
                    onPress={() => handleDeleteImage(uri, idx)}
                    accessibilityRole="button"
                    accessibilityLabel="Remove photo"
                    >
                    <Ionicons name="trash" size={14} color={colors.danger} />
                    </TouchableOpacity>
                    </View>
                    ))}
                    
                    <TouchableOpacity
                    onPress={triggerFileSelect}
                    style={styles.thumbAdd}
                    >
                    <Ionicons name="add" size={24} color={colors.primary} />
                    <Text style={styles.thumbAddText}>Add photo</Text>
                    </TouchableOpacity>
                    </ScrollView>
                    </View>
                    
                    <ProductFormStepper activeStep={activeStep} colors={colors} isCompactStepper={isCompactStepper} />
                    
                    {activeStep === 'step1' && (
                    <ProductCoreDetailsStep
                    colors={colors}
                    minReorder={minReorder}
                    name={name}
                    setMinReorder={setMinReorder}
                    setName={setName}
                    showErrors={showErrors}
                    sku={sku}
                    styles={styles}
                  />
          )}

          {activeStep === 'step2' && (
            <ProductSizesPricingStep
              colors={colors}
              getSizeUnit={getSizeUnit}
              gstRate={gstRate}
              hsnCode={hsnCode}
              setGstRate={setGstRate}
              setHsnCode={setHsnCode}
              setVariantsList={setVariantsList}
              showErrors={showErrors}
              styles={styles}
              variantsList={variantsList}
            />
          )}

          {activeStep === 'step3' && (
            <ProductClassificationStep
              benefits={benefits}
              colors={colors}
              description={description}
              disease={disease}
              ingredients={ingredients}
              setBenefits={setBenefits}
              setDescription={setDescription}
              setDisease={setDisease}
              setSuggestedDosage={setSuggestedDosage}
              styles={styles}
              suggestedDosage={suggestedDosage}
            />
          )}

          {activeStep === 'step1' && (
            <ProductPhysicalFormStep
              colors={colors}
              colour={colour}
              handleAddCustomShape={handleAddCustomShape}
              handleAddCustomType={handleAddCustomType}
              newShapeName={newShapeName}
              newTypeName={newTypeName}
              productType={productType}
              setColour={setColour}
              setNewShapeName={setNewShapeName}
              setNewTypeName={setNewTypeName}
              setProductType={setProductType}
              setShape={setShape}
              setShowShapeInput={setShowShapeInput}
              setShowTypeInput={setShowTypeInput}
              setWeight={setWeight}
              shape={shape}
              shapes={shapes}
              showShapeInput={showShapeInput}
              showTypeInput={showTypeInput}
              styles={styles}
              types={types}
              weight={weight}
            />
          )}

          {activeStep === 'step4' && (
            <ProductFormulationStep
              bomDefaultJobWorkMode={bomDefaultJobWorkMode}
              bomDefaultJobWorkerId={bomDefaultJobWorkerId}
              bomDefaultPackagingMode={bomDefaultPackagingMode}
              bomDefaultProductionType={bomDefaultProductionType}
              bomIngredients={bomIngredients}
              bomIsActive={bomIsActive}
              bomNotes={bomNotes}
              bomOverhead={bomOverhead}
              bomStages={bomStages}
              colors={colors}
              formulaStd={formulaStd}
              formulationBasis={formulationBasis}
              formulationMaterials={formulationMaterials}
              getSizeUnit={getSizeUnit}
              handleAddIngredientRow={handleAddIngredientRow}
              handleAddStageRow={handleAddStageRow}
              handleAddVariantPackagingRow={handleAddVariantPackagingRow}
              handleIngredientChange={handleIngredientChange}
              handleRemoveIngredientRow={handleRemoveIngredientRow}
              handleRemoveStageRow={handleRemoveStageRow}
              handleRemoveVariantPackagingRow={handleRemoveVariantPackagingRow}
              handleStageChange={handleStageChange}
              handleVariantPackagingChange={handleVariantPackagingChange}
              ingredientSearch={ingredientSearch}
              materials={materials}
              openIngredientRow={openIngredientRow}
              setBomDefaultJobWorkMode={setBomDefaultJobWorkMode}
              setBomDefaultJobWorkerId={setBomDefaultJobWorkerId}
              setBomDefaultPackagingMode={setBomDefaultPackagingMode}
              setBomDefaultProductionType={setBomDefaultProductionType}
              setBomIsActive={setBomIsActive}
              setBomNotes={setBomNotes}
              setBomOverhead={setBomOverhead}
              setFormulationBasis={setFormulationBasis}
              setIngredientSearch={setIngredientSearch}
              setOpenIngredientRow={setOpenIngredientRow}
              showErrors={showErrors}
              styles={styles}
              totalFormulaQty={totalFormulaQty}
              variantsList={variantsList}
              vendors={vendors}
            />
          )}
        </ScrollView>
    </AppModal>
  );
}
