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
import { Spacing, Radius, Typography } from '../../../constants/theme';
import { View, ScrollView, Platform, Image, ActivityIndicator } from 'react-native';
import { useProductForm } from './useProductForm';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  product?: Product | null;
  products: Product[];
}

export default function AddEditProductModal({ visible, onClose, onSaved, product, products }: Props) {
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
  } = useProductForm({ visible, onClose, onSaved, product, products });

  return (
    <AppModal
      visible={visible}
      onClose={handleCloseAttempt}
      title={product ? 'Edit Product Specification' : 'New Product Specification'}
      subtitle={product ? product.name : undefined}
      size="lg"
      keyboardAvoiding
      scrollable={false}
      bodyStyle={{ flex: 1 }}
      footer={(
      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
      {activeStep !== 'step1' && (
      <TouchableOpacity
      style={{ minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.snug, paddingHorizontal: Spacing.md, borderRadius: Radius.sm, borderWidth: 0, backgroundColor: colors.bg.cardHover, marginRight: Spacing.snug }}
      onPress={() => {
      if (activeStep === 'step4') setActiveStep('step3');
      else if (activeStep === 'step3') setActiveStep('step2');
      else if (activeStep === 'step2') setActiveStep('step1');
      }}
      >
      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.text.secondary }}>Back</Text>
      </TouchableOpacity>
      )}
      <TouchableOpacity
      disabled={isSaving}
      style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.snug, borderRadius: Radius.sm, backgroundColor: colors.primary, alignItems: 'center', opacity: isSaving ? 0.7 : 1 }}
      onPress={() => {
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
      }}
      >
      {isSaving ? (
      <ActivityIndicator size="small" color={colors.onPrimary} />
      ) : (
      <Text style={{ ...Typography.bodySm, fontWeight: '600', color: colors.onPrimary }}>
      {activeStep === 'step4' ? 'Save Product' : 'Next Step'}
      </Text>
      )}
      </TouchableOpacity>
      </View>
      )}
      >
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: Spacing.lg }}>
      
      <View style={{ marginBottom: Spacing.lg }}>
      <Text style={styles.formLabel}>Product Gallery</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={true} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ flexDirection: 'row', gap: Spacing.snug, paddingVertical: 5 }}>
      {Platform.OS === 'web' && (
      <input
      type="file"
      ref={fileInputRef}
      style={{ display: 'none' }}
      accept="image/*"
      onChange={handleFileChange}
    />
              )}

              {imagesList.map((url, idx) => (
                <View key={`exist-${idx}`} style={{ width: 80, height: 80, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', position: 'relative' }}>
                  <Image source={{ uri: getImageUrl(url) }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  <TouchableOpacity
                    style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: Radius.md, width: 24, height: 24, justifyContent: 'center', alignItems: 'center' }}
                    onPress={() => handleDeleteImage(url, idx)}
                    >
                    <Ionicons name="trash" size={14} color={colors.danger} />
                    </TouchableOpacity>
                    </View>
                    ))}
                    
                    {localNewImages.map((uri, idx) => (
                    <View key={`new-${idx}`} style={{ width: 80, height: 80, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', position: 'relative' }}>
                    <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    <TouchableOpacity
                    style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: Radius.md, width: 24, height: 24, justifyContent: 'center', alignItems: 'center' }}
                    onPress={() => handleDeleteImage(uri, idx)}
                    >
                    <Ionicons name="trash" size={14} color={colors.danger} />
                    </TouchableOpacity>
                    </View>
                    ))}
                    
                    <TouchableOpacity
                    onPress={triggerFileSelect}
                    style={{ width: 80, height: 80, borderRadius: Radius.sm, borderStyle: 'dashed', borderWidth: 1.5, borderColor: colors.primary, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg.secondary }}
                    >
                    <Ionicons name="add" size={24} color={colors.primary} />
                    <Text style={{ ...Typography.eyebrow, color: colors.primary, fontWeight: '600', marginTop: Spacing.xs }}>Add Photo</Text>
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
