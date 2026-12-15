import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState, useMemo } from 'react';
import { ScrollView, Platform, useWindowDimensions } from 'react-native';
import { api, Product, RawMaterial, Vendor } from '../../../utils/api';
import { createStyles } from '../productsStyles';
import { normalizeTitleCase } from '../productFormUtils';
import {
  getFormulaStandard,
  validateProductForm,
  type ProductFormFields,
  type BomIngredientRow,
  type BomStageRow,
  type ProductVariantRow,
} from '../productFormPayload';
import {
  patchIngredient,
  addIngredientRow,
  removeIngredientRow,
  patchStage,
  addStageRow,
  removeStageRow,
  patchVariantPackaging,
  addVariantPackagingRow,
  removeVariantPackagingRow,
} from '../productFormRows';
import { saveProductForm } from '../productFormSave';
import { loadProductFormPrefill } from '../productFormPrefill';
import { useConfirm } from '../../../utils/ConfirmContext';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { formatPercent } from '../../../utils/format';
import { messageOf } from '../../../utils/errorMessage';
import { useLatestRef } from '../../../utils/useLatestRef';

export function useProductForm({ visible, onClose, onSaved, product, products }: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  product?: Product | null;
  products: Product[];
}) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const { width: viewportWidth } = useWindowDimensions();
  const isCompactStepper = viewportWidth < 640;

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');

  const [variantsList, setVariantsList] = useState<{
    _id?: string;
    size: string;
    price: string;
    mrp: string;
    packaging: { rawMaterialId: string; qtyRequired: string; stageName?: string }[];
  }[]>([
    { size: '', price: '', mrp: '', packaging: [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }] }
  ]);

  const [minReorder, setMinReorder] = useState('5');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const scrollRef = React.useRef<ScrollView>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = async () => {
        const fileUri = reader.result as string;
        if (product) {
          try {
            const updated = await api.appendProductImage(product._id, fileUri);
            setImagesList(updated.image ? updated.image.split(',').map(s => s.trim()).filter(Boolean) : []);
            showToast('Image uploaded successfully!', 'success');
          } catch (err) {
            showToast(messageOf(err, 'Failed to upload image'), 'error');
          }
        } else {
          setLocalNewImages(prev => [...prev, fileUri]);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const triggerFileSelect = () => {
    if (Platform.OS === 'web' && fileInputRef.current) {
      fileInputRef.current.click();
    } else {
      pickImage();
    }
  };

  const [types, setTypes] = useState(['Asava & Arishta', 'Syrups', 'Medicated Oils', 'Vati & Guggulu', 'Avaleha', 'Churn']);
  const [productType, setProductType] = useState('');
  const [showTypeInput, setShowTypeInput] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');

  const [colour, setColour] = useState('');
  const [shape, setShape] = useState('');
  const [weight, setWeight] = useState('');
  const [description, setDescription] = useState('');
  const [disease, setDisease] = useState('');
  const [ingredients, setIngredients] = useState('');
  const [suggestedDosage, setSuggestedDosage] = useState('');
  const [benefits, setBenefits] = useState('');
  const [imagesList, setImagesList] = useState<string[]>([]);
  const [localNewImages, setLocalNewImages] = useState<string[]>([]);

  const [shapes, setShapes] = useState(['liquid', 'tablet', 'capsule', 'powder', 'paste']);
  const [showShapeInput, setShowShapeInput] = useState(false);
  const [newShapeName, setNewShapeName] = useState('');

  const [activeStep, setActiveStep] = useState<'step1' | 'step2' | 'step3' | 'step4'>('step1');
  const [materials, setMaterials] = useState<RawMaterial[]>([]);
  const [bomYield, setBomYield] = useState('100');
  const [bomOverhead, setBomOverhead] = useState('0');
  const [bomNotes, setBomNotes] = useState('');
  const [bomIsActive, setBomIsActive] = useState(true);
  const [bomDefaultProductionType, setBomDefaultProductionType] = useState<'in_house' | 'job_work'>('in_house');
  const [bomDefaultJobWorkMode, setBomDefaultJobWorkMode] = useState<'raw_materials_supplied' | 'direct_purchase' | 'none'>('none');
  const [bomDefaultPackagingMode, setBomDefaultPackagingMode] = useState<'packed_by_vendor' | 'self_packed'>('self_packed');
  const [bomDefaultJobWorkerId, setBomDefaultJobWorkerId] = useState('');
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [bomIngredients, setBomIngredients] = useState<{ rawMaterialId: string; qtyRequired: string; itemType: 'formulation' | 'packaging'; stageName?: string }[]>([{ rawMaterialId: '', qtyRequired: '', itemType: 'formulation' }]);
  const [ingredientSearch, setIngredientSearch] = useState<Record<number, string>>({});
  const [openIngredientRow, setOpenIngredientRow] = useState<number | null>(null);
  const [bomStages, setBomStages] = useState<{ name: string; targetDurationDays: string }[]>([{ name: '', targetDurationDays: '1' }]);
  const [formulationBasis, setFormulationBasis] = useState('100');

  const formulaStd = getFormulaStandard(productType);
  const formulationMaterials = useMemo(() => materials.filter(rm => {
    const materialType = String(rm.materialType || '').toLowerCase();
    const category = String(rm.category || '').toLowerCase();
    return materialType !== 'packaging'
      && category !== 'packaging'
      && category !== 'packaging material';
  }), [materials]);

  // Compute live total formula quantity (for formulation items only)
  const totalFormulaQty = useMemo(() => {
    return bomIngredients
      .filter(ing => ing.itemType !== 'packaging')
      .reduce((acc, ing) => {
        const val = parseFloat(ing.qtyRequired);
        return acc + (isNaN(val) ? 0 : val);
      }, 0);
  }, [bomIngredients]);

  // Dirty state tracking
  const currentFormState = JSON.stringify({
    name, sku, minReorder, variantsList, hsnCode, gstRate, description, benefits, suggestedDosage, disease,
    productType, shape, colour, weight, localNewImages,
    bomYield, bomOverhead, bomNotes, bomIsActive, bomIngredients, bomStages, formulationBasis,
    bomDefaultProductionType, bomDefaultJobWorkMode, bomDefaultPackagingMode, bomDefaultJobWorkerId,
  });
  const [initialFormState, setInitialFormState] = useState<string | null>(null);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (!visible) {
      setInitialFormState(null);
      setIsDataLoaded(false);
    } else if (isDataLoaded && initialFormState === null) {
      setInitialFormState(currentFormState);
    }
  }, [visible, isDataLoaded, currentFormState, initialFormState]);

  const isDirty = initialFormState !== null && currentFormState !== initialFormState;

  const handleCloseAttempt = () => {
    if (isDirty) {
      confirm({
        title: 'Discard Changes?',
        description: 'You have unsaved changes. Are you sure you want to discard them?',
        destructive: true,
        iconName: 'trash',
        onConfirm: async () => {
          setInitialFormState(null);
          onClose();
        }
      });
    } else {
      setInitialFormState(null);
      onClose();
    }
  };

  // Sync Key Ingredients summary text from BOM formulation ingredients ratio
  useEffect(() => {
    const activeIngs = bomIngredients.filter(ing => {
      const mat = materials.find(m => m._id === ing.rawMaterialId);
      const isPackaging = mat?.category === 'Packaging' || ing.itemType === 'packaging';
      return !isPackaging && ing.rawMaterialId && ing.qtyRequired;
    });
    const totalQty = activeIngs.reduce((sum, ing) => sum + (parseFloat(ing.qtyRequired) || 0), 0);
    const basisNum = Number(formulationBasis) || 100;
    const std = getFormulaStandard(productType);

    if (activeIngs.length > 0 && totalQty > 0) {
      const summary = activeIngs.map(ing => {
        const mat = materials.find(m => m._id === ing.rawMaterialId);
        const name = mat ? mat.name : 'Ingredient';
        const qty = parseFloat(ing.qtyRequired) || 0;
        const pct = formatPercent((qty / basisNum) * 100);
        const unit = mat?.unit || std.unit;
        return `${name} ${qty}${unit} (${pct} of ${basisNum}${std.unit})`;
      }).join(', ');
      setIngredients(summary);
    } else {
      setIngredients('');
    }
  }, [bomIngredients, materials, formulationBasis, productType]);

  // Read, not trigger: a refreshed product list must not wipe the open form.
  const productsRef = useLatestRef(products);

  // Load raw materials & existing BOM when product is set
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setIngredientSearch({});
    setOpenIngredientRow(null);

    loadProductFormPrefill(product, productsRef.current)
      .then(prefill => {
        if (cancelled) return;
        setMaterials(prefill.materials);
        setVendors(prefill.vendors);
        setName(prefill.name);
        setSku(prefill.sku);
        setMinReorder(prefill.minReorder);
        setHsnCode(prefill.hsnCode);
        setGstRate(prefill.gstRate);
        setProductType(prefill.productType);
        setColour(prefill.colour);
        setShape(prefill.shape);
        setWeight(prefill.weight);
        setDescription(prefill.description);
        setDisease(prefill.disease);
        setIngredients(prefill.ingredients);
        setSuggestedDosage(prefill.suggestedDosage);
        setBenefits(prefill.benefits);
        setImagesList(prefill.images);
        setLocalNewImages([]);
        setVariantsList(prefill.variants);
        setBomYield(prefill.bom.yieldSize);
        setBomOverhead(prefill.bom.overhead);
        setBomNotes(prefill.bom.notes);
        setBomIsActive(prefill.bom.isActive);
        setBomDefaultProductionType(prefill.bom.productionType);
        setBomDefaultJobWorkMode(prefill.bom.jobWorkMode);
        setBomDefaultPackagingMode(prefill.bom.packagingMode);
        setBomDefaultJobWorkerId(prefill.bom.jobWorkerId);
        setBomStages(prefill.bom.stages);
        setFormulationBasis(prefill.bom.formulationBasis);
        setBomIngredients(prefill.bom.formulation);
        if (prefill.discoveredType) setTypes(prev => [...prev, prefill.discoveredType as string]);
        if (prefill.discoveredShape) setShapes(prev => [...prev, prefill.discoveredShape as string]);
        setShowTypeInput(false);
        setNewTypeName('');
        setShowShapeInput(false);
        setNewShapeName('');
        setActiveStep('step1');
        setIsDataLoaded(true);
      })
      .catch(err => console.error('Failed to load raw materials, BOM, or product data in AddEditProductModal:', err));

    return () => { cancelled = true; };
  }, [visible, product, productsRef]);

  const handleAddCustomType = () => {
    const val = normalizeTitleCase(newTypeName);
    if (val) {
      if (!types.map(t => normalizeTitleCase(t)).includes(val)) {
        setTypes([...types, val]);
      }
      setProductType(val);
      setNewTypeName('');
      setShowTypeInput(false);
    }
  };

  const handleAddCustomShape = () => {
    const val = newShapeName.trim().toLowerCase();
    if (val) {
      if (!shapes.includes(val)) {
        setShapes([...shapes, val]);
      }
      setShape(val);
      setNewShapeName('');
      setShowShapeInput(false);
    }
  };

  const handleIngredientChange = (index: number, field: string, value: string) =>
    setBomIngredients(prev => patchIngredient(prev, index, field as keyof BomIngredientRow, value));

  const handleAddIngredientRow = (type: 'formulation' | 'packaging' = 'formulation') =>
    setBomIngredients(prev => addIngredientRow(prev, type));

  const handleRemoveIngredientRow = (index: number) =>
    setBomIngredients(prev => removeIngredientRow(prev, index));

  const handleStageChange = (index: number, field: string, value: string) =>
    setBomStages(prev => patchStage(prev, index, field as keyof BomStageRow, value));

  const handleAddStageRow = () => setBomStages(addStageRow);

  const handleRemoveStageRow = (index: number) => setBomStages(prev => removeStageRow(prev, index));

  const handleVariantPackagingChange = (variantIndex: number, pkgIndex: number, field: string, value: string) =>
    setVariantsList(prev => patchVariantPackaging(prev, variantIndex, pkgIndex, field as keyof ProductVariantRow['packaging'][number], value));

  const handleAddVariantPackagingRow = (variantIndex: number) =>
    setVariantsList(prev => addVariantPackagingRow(prev, variantIndex));

  const handleRemoveVariantPackagingRow = (variantIndex: number, pkgIndex: number) =>
    setVariantsList(prev => removeVariantPackagingRow(prev, variantIndex, pkgIndex));

  const getSizeUnit = () => {
    const s = (shape || '').toLowerCase().trim();
    if (s === 'liquid') return 'ml';
    if (s === 'tablet') return 'Tablets';
    if (s === 'capsule') return 'Capsules';
    if (s === 'powder' || s === 'paste') return 'g';
    return 'ml';
  };

  const pickImage = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        showToast('Sorry, we need camera roll permissions to upload product photos!', 'error');
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      const pickedUri = result.assets[0].uri;
      if (product) {
        try {
          const updated = await api.appendProductImage(product._id, pickedUri);
          setImagesList(updated.image ? updated.image.split(',').map(s => s.trim()).filter(Boolean) : []);
          showToast('Image uploaded successfully!', 'success');
        } catch (err) {
          showToast(messageOf(err, 'Failed to upload image'), 'error');
        }
      } else {
        setLocalNewImages(prev => [...prev, pickedUri]);
      }
    }
  };

  const handleDeleteImage = async (url: string, index: number) => {
    if (product) {
      try {
        const updated = await api.deleteProductImage(product._id, url);
        setImagesList(updated.image ? updated.image.split(',').map(s => s.trim()).filter(Boolean) : []);
        showToast('Image deleted successfully!', 'success');
      } catch (err) {
        showToast(messageOf(err, 'Failed to delete image'), 'error');
      }
    } else {
      setLocalNewImages(prev => prev.filter((_, idx) => idx !== index));
    }
  };

  const handleSave = async () => {
    setShowErrors(true);

    const fields: ProductFormFields = {
      name, productType, minReorder, hsnCode, gstRate, colour, shape, weight,
      description, disease, ingredients, suggestedDosage, benefits, sizeUnit: getSizeUnit(),
    };

    const issue = validateProductForm(fields, variantsList);
    if (issue) {
      setActiveStep(issue.step);
      setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 100);
      showToast(issue.message, 'error');
      return;
    }

    setIsSaving(true);
    try {
      await saveProductForm({
        fields,
        variants: variantsList,
        product,
        products,
        localNewImages,
        bom: {
          yieldSize: bomYield,
          formulationBasis,
          formulationBasisUnit: formulaStd.unit,
          formulationBasisFallback: formulaStd.basis,
          formulation: bomIngredients,
          isActive: bomIsActive,
          notes: bomNotes,
          overhead: bomOverhead,
          stages: bomStages,
          defaults: {
            productionType: bomDefaultProductionType,
            jobWorkMode: bomDefaultJobWorkMode,
            packagingMode: bomDefaultPackagingMode,
            jobWorkerId: bomDefaultJobWorkerId,
          },
        },
      });
      setInitialFormState(null);
      setIsSaving(false);
      onSaved();
      onClose();
      showToast('Product and Formulation saved successfully!', 'success');
    } catch (err) {
      setIsSaving(false);
      showToast((err as Error).message || 'Failed to save product specification', 'error');
    }
  };

  return {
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
  };
}
