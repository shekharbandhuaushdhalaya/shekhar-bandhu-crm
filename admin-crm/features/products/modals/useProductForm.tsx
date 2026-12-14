import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState, useMemo } from 'react';
import { ScrollView, Platform, useWindowDimensions } from 'react-native';
import { api, Product } from '../../../utils/api';
import { createStyles } from '../productsStyles';
import { normalizeTitleCase } from '../productFormUtils';
import {
  activeVariantRows,
  bomFormFromBom,
  getFormulaStandard,
  splitBomIngredients,
  variantSizeWithoutUnit,
  type BomBomLike,
  type MaterialLike,
  buildChildPackagingBomPayload,
  buildParentBomPayload,
  buildProductPayload,
  validateProductForm,
  type ProductFormFields,
} from '../productFormPayload';
import { useConfirm } from '../../../utils/ConfirmContext';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { useToast } from '../../../utils/ToastContext';
import { formatPercent } from '../../../utils/format';
import { unwrapList } from '../../../utils/api/core';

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
  const [stock, setStock] = useState('');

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

  const fileInputRef = React.useRef<any>(null);
  const scrollRef = React.useRef<ScrollView>(null);

  const handleFileChange = async (e: any) => {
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
          } catch (err: any) {
            showToast(err.message || 'Failed to upload image', 'error');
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
  const [materials, setMaterials] = useState<any[]>([]);
  const [bomYield, setBomYield] = useState('100');
  const [bomOverhead, setBomOverhead] = useState('0');
  const [bomNotes, setBomNotes] = useState('');
  const [bomIsActive, setBomIsActive] = useState(true);
  const [bomDefaultProductionType, setBomDefaultProductionType] = useState<'in_house' | 'job_work'>('in_house');
  const [bomDefaultJobWorkMode, setBomDefaultJobWorkMode] = useState<'raw_materials_supplied' | 'direct_purchase' | 'none'>('none');
  const [bomDefaultPackagingMode, setBomDefaultPackagingMode] = useState<'packed_by_vendor' | 'self_packed'>('self_packed');
  const [bomDefaultJobWorkerId, setBomDefaultJobWorkerId] = useState('');
  const [vendors, setVendors] = useState<any[]>([]);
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

  // Load raw materials & existing BOM when product is set
  useEffect(() => {
    async function loadAllData() {
      setIngredientSearch({});
      setOpenIngredientRow(null);
      try {
        api.clearCache();
        const [rms, vends] = await Promise.all([api.getRawMaterials(), api.getVendors()]);
        const materialsList = unwrapList(rms) as MaterialLike[];
        setMaterials(materialsList);
        setVendors(unwrapList(vends));

        if (product) {
          setName(product.name || '');
          setSku(product.sku || '');
          setStock(product.stockLevel !== undefined && product.stockLevel !== null ? product.stockLevel.toString() : '');
          setMinReorder(product.minReorder !== undefined && product.minReorder !== null ? product.minReorder.toString() : '5');
          setHsnCode(product.hsnCode || '');
          setGstRate(product.gstRate !== undefined ? product.gstRate.toString() : '18');
          setProductType(product.productType || '');
          setColour(product.colour || '');
          setShape(product.shape || '');
          setWeight((product.weight || '').replace(/g$/i, '').trim());
          setDescription(product.description || '');
          setDisease(product.disease || '');
          setIngredients(product.ingredients || '');
          setSuggestedDosage(product.suggestedDosage || '');
          setBenefits(product.benefits || '');
          setImagesList(product.image ? product.image.split(',').map(img => img.trim()).filter(Boolean) : []);
          setLocalNewImages([]);

          const children = products.filter(p => p.parentId === product._id);
          const [parentBom, ...childBoms] = await Promise.all([
            api.getBOMForProduct(product._id).catch(() => null),
            ...children.map(c => api.getBOMForProduct(c._id).catch(() => null)),
          ]);

          const variantRow = (row: Product, bom: unknown) => {
            const split = splitBomIngredients(bom as BomBomLike | null, materialsList);
            return {
              _id: row._id,
              size: variantSizeWithoutUnit(row.size),
              price: row.price !== undefined && row.price !== null ? row.price.toString() : '',
              mrp: row.mrp !== undefined && row.mrp !== null ? row.mrp.toString() : '',
              packaging: split.packaging,
            };
          };

          setVariantsList([
            variantRow(product, parentBom),
            ...children.map((c, idx) => variantRow(c, childBoms[idx])),
          ]);

          const parentForm = bomFormFromBom(parentBom as BomBomLike | null, product.productType || '');
          setBomYield(parentForm.bomYield);
          setBomOverhead(parentForm.bomOverhead);
          setBomNotes(parentForm.bomNotes);
          setBomIsActive(parentForm.bomIsActive);
          setBomDefaultProductionType(parentForm.bomDefaultProductionType);
          setBomDefaultJobWorkMode(parentForm.bomDefaultJobWorkMode);
          setBomDefaultPackagingMode(parentForm.bomDefaultPackagingMode);
          setBomDefaultJobWorkerId(parentForm.bomDefaultJobWorkerId);
          setBomStages(parentForm.bomStages);
          setFormulationBasis(parentForm.formulationBasis);
          setBomIngredients(splitBomIngredients(parentBom as BomBomLike | null, materialsList).formulation);

          if (product.productType) {
            const norm = normalizeTitleCase(product.productType);
            if (norm && !types.map(t => normalizeTitleCase(t)).includes(norm)) {
              setTypes(prev => [...prev, norm]);
            }
          }

          if (product.shape) {
            const shapeValue = product.shape.toLowerCase();
            if (shapeValue && !shapes.includes(shapeValue)) {
              setShapes(prev => [...prev, shapeValue]);
            }
          }
        } else {
          setName('');
          setSku('');
          setStock('');
          setVariantsList([{ size: '', price: '', mrp: '', packaging: [{ rawMaterialId: '', qtyRequired: '1', stageName: '' }] }]);
          setHsnCode('');
          setGstRate('18');
          setProductType('');
          setColour('');
          setShape('');
          setWeight('');
          setDescription('');
          setDisease('');
          setIngredients('');
          setSuggestedDosage('');
          setBenefits('');
          setImagesList([]);
          setLocalNewImages([]);

          const emptyForm = bomFormFromBom(null, '');
          setBomYield(emptyForm.bomYield);
          setBomOverhead(emptyForm.bomOverhead);
          setBomNotes(emptyForm.bomNotes);
          setBomIsActive(emptyForm.bomIsActive);
          setBomDefaultProductionType(emptyForm.bomDefaultProductionType);
          setBomDefaultJobWorkMode(emptyForm.bomDefaultJobWorkMode);
          setBomDefaultPackagingMode(emptyForm.bomDefaultPackagingMode);
          setBomDefaultJobWorkerId(emptyForm.bomDefaultJobWorkerId);
          setBomStages(emptyForm.bomStages);
          setFormulationBasis(emptyForm.formulationBasis);
          setBomIngredients([{ rawMaterialId: '', qtyRequired: '', itemType: 'formulation' }]);
        }

        setShowTypeInput(false);
        setNewTypeName('');
        setShowShapeInput(false);
        setNewShapeName('');
        setActiveStep('step1');
        setIsDataLoaded(true);
      } catch (err) {
        console.error('Failed to load raw materials, BOM, or product data in AddEditProductModal:', err);
      }
    }

    if (visible) {
      loadAllData();
    }
  }, [visible, product]);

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

  const handleIngredientChange = (index: number, field: string, value: string) => {
    const list = [...bomIngredients];
    (list[index] as any)[field] = value;
    setBomIngredients(list);
  };

  const handleAddIngredientRow = (type: 'formulation' | 'packaging' = 'formulation') => {
    setBomIngredients([...bomIngredients, { rawMaterialId: '', qtyRequired: '', itemType: type }]);
  };

  const handleRemoveIngredientRow = (index: number) => {
    const list = [...bomIngredients];
    list.splice(index, 1);
    setBomIngredients(list.length > 0 ? list : [{ rawMaterialId: '', qtyRequired: '', itemType: 'formulation' }]);
  };

  const handleStageChange = (index: number, field: string, value: string) => {
    const list = [...bomStages];
    (list[index] as any)[field] = value;
    setBomStages(list);
  };

  const handleAddStageRow = () => {
    setBomStages([...bomStages, { name: '', targetDurationDays: '1' }]);
  };

  const handleRemoveStageRow = (index: number) => {
    const list = [...bomStages];
    list.splice(index, 1);
    setBomStages(list.length > 0 ? list : [{ name: '', targetDurationDays: '1' }]);
  };

  const handleVariantPackagingChange = (variantIndex: number, pkgIndex: number, field: string, value: string) => {
    const list = [...variantsList];
    if (!list[variantIndex].packaging) {
      list[variantIndex].packaging = [];
    }
    (list[variantIndex].packaging[pkgIndex] as any)[field] = value;
    setVariantsList(list);
  };

  const handleAddVariantPackagingRow = (variantIndex: number) => {
    const list = [...variantsList];
    if (!list[variantIndex].packaging) {
      list[variantIndex].packaging = [];
    }
    list[variantIndex].packaging.push({ rawMaterialId: '', qtyRequired: '1', stageName: '' });
    setVariantsList(list);
  };

  const handleRemoveVariantPackagingRow = (variantIndex: number, pkgIndex: number) => {
    const list = [...variantsList];
    if (list[variantIndex].packaging) {
      list[variantIndex].packaging.splice(pkgIndex, 1);
      setVariantsList(list);
    }
  };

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
        } catch (err: any) {
          showToast(err.message || 'Failed to upload image', 'error');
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
      } catch (err: any) {
        showToast(err.message || 'Failed to delete image', 'error');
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

    const activeVariants = activeVariantRows(variantsList);
    setIsSaving(true);

    try {
      const [parentVar, ...childVars] = activeVariants;
      const vendor = { vendorId: product?.vendorId || '', vendorName: product?.vendorName || '' };

      let savedParent = product
        ? await api.updateProduct(product._id, buildProductPayload(fields, {
            variant: parentVar,
            sku: product.sku,
            stockLevel: product.stockLevel,
            parentId: null,
            ...vendor,
          }))
        : await api.createProduct(buildProductPayload(fields, {
            variant: parentVar,
            stockLevel: 0,
            parentId: null,
            ...vendor,
          }));

      if (!product) {
        for (const localImg of localNewImages) {
          savedParent = await api.appendProductImage(savedParent._id, localImg);
        }
      }

      const existingChildren = products.filter(p => p.parentId === savedParent._id);
      const activeChildIds = new Set<string>();
      const resolvedChildIds: string[] = [];

      for (const item of childVars) {
        const payload = buildProductPayload(fields, {
          variant: item,
          stockLevel: item._id ? (products.find(p => p._id === item._id)?.stockLevel || 0) : 0,
          parentId: savedParent._id,
          ...vendor,
        });
        const childId = item._id
          ? (await api.updateProduct(item._id, payload), item._id)
          : (await api.createProduct(payload))._id;
        activeChildIds.add(childId);
        resolvedChildIds.push(childId);
      }

      for (const child of existingChildren) {
        if (!activeChildIds.has(child._id)) {
          await api.deleteProduct(child._id).catch(e => console.error('Failed to delete removed variant:', e));
        }
      }

      const parentBom = buildParentBomPayload({
        productId: savedParent._id,
        batchYield: bomYield,
        formulationBasis,
        formulationBasisUnit: formulaStd.unit,
        formulationBasisFallback: formulaStd.basis,
        formulation: bomIngredients,
        packaging: parentVar.packaging || [],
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
      });
      if (!parentBom.isEmpty) {
        const { isEmpty: _isEmpty, ...body } = parentBom;
        await api.configureBOM(body as Parameters<typeof api.configureBOM>[0]);
      }

      for (let i = 0; i < childVars.length; i++) {
        const childId = resolvedChildIds[i];
        if (!childId) continue;
        const childBom = buildChildPackagingBomPayload(childId, childVars[i].packaging || []);
        if (childBom.isEmpty) continue;
        const { isEmpty: _isEmpty, ...body } = childBom;
        await api.configureBOM(body);
      }

      setInitialFormState(null);
      setIsSaving(false);
      onSaved();
      onClose();
      showToast('Product and Formulation saved successfully!', 'success');
    } catch (err: any) {
      setIsSaving(false);
      showToast(err.message || 'Failed to save product specification', 'error');
    }
  };

  const getYieldLabelAndPlaceholder = () => {
    const s = (shape || '').toLowerCase().trim();
    if (s === 'liquid') {
      return { label: 'Standard Batch Yield Size (Liters)', placeholder: 'e.g. 100 (in Liters)' };
    }
    if (s === 'tablet' || s === 'capsule') {
      return { label: 'Standard Batch Yield Size (Number of Pieces)', placeholder: 'e.g. 10000 (Number of tablets/capsules)' };
    }
    if (s === 'powder') {
      return { label: 'Standard Batch Yield Size (Kilograms)', placeholder: 'e.g. 50 (in Kilograms)' };
    }
    return { label: 'Standard Batch Yield Output Size (Bottles / Units)', placeholder: 'e.g. 100' };
  };

  const yieldMeta = getYieldLabelAndPlaceholder();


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
