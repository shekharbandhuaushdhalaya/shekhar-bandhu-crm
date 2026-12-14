import { AppModal } from './../../../components/AppModal';
import { PressableOpacity as TouchableOpacity } from './../../../components/PressableOpacity';
import { AppTextInput as TextInput } from './../../../components/AppTextInput';
import { AppText as Text } from './../../../components/AppText';
import { Spacing, withAlpha, Semibold } from '../../../constants/theme';
import React, { useState, useMemo, useEffect } from 'react';
import { View, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useStyles } from '../../../utils/themeContext';
import { createStyles } from '../manufacturingStyles';
import { lookupAyurvedicHerb, AYURVEDIC_HERB_DICTIONARY } from '../../../utils/ayurvedicHerbs';
import { api } from '../../../utils/api';
import type { HerbDetails, PharmacopoeiaEntry, RawMaterial } from '../../../utils/api';
import { messageOf } from '../../../utils/errorMessage';
import { FormField } from '../../../components/FormField';
import { rowKey } from '../../../utils/listKey';

type HerbSuggestion = {
  name: string;
  botanicalName: string;
  partUsed?: string;
  category?: string;
  monographRef?: string;
  isScheduleE1?: boolean;
};

type HerbProfile = Partial<HerbDetails> & Omit<HerbSuggestion, 'name'> & { name?: string; ayurvedicName?: string };

interface Props {
  visible: boolean;
  editingMaterialId: string | null;
  rmName: string; setRmName: (v: string) => void;
  rmMaterialType: RawMaterial['materialType']; setRmMaterialType: (v: NonNullable<RawMaterial['materialType']>) => void;
  rmPackagingType: string; setRmPackagingType: (v: string) => void;
  rmMaterialGrade: string; setRmMaterialGrade: (v: string) => void;
  rmSpecification: string; setRmSpecification: (v: string) => void;
  rmBotanicalName: string; setRmBotanicalName: (v: string) => void;
  rmAcceptedScientificName: string; setRmAcceptedScientificName: (v: string) => void;
  rmFamily: string; setRmFamily: (v: string) => void;
  rmGenus: string; setRmGenus: (v: string) => void;
  rmSpecies: string; setRmSpecies: (v: string) => void;
  rmBotanicalAuthority: string; setRmBotanicalAuthority: (v: string) => void;
  rmTaxonomicRank: string; setRmTaxonomicRank: (v: string) => void;
  rmTaxonomicStatus: string; setRmTaxonomicStatus: (v: string) => void;
  rmBotanicalSynonyms: string[]; setRmBotanicalSynonyms: (v: string[]) => void;
  rmCommonNames: string[]; setRmCommonNames: (v: string[]) => void;
  rmTaxonomySource: string; setRmTaxonomySource: (v: string) => void;
  rmTherapeuticUses: string[]; setRmTherapeuticUses: (v: string[]) => void;
  rmRasa: string[]; setRmRasa: (v: string[]) => void;
  rmVirya: string; setRmVirya: (v: string) => void;
  rmVipaka: string; setRmVipaka: (v: string) => void;
  rmGuna: string[]; setRmGuna: (v: string[]) => void;
  rmDosage: string; setRmDosage: (v: string) => void;
  rmBotanicalDescription: string; setRmBotanicalDescription: (v: string) => void;
  rmPartUsed: string; setRmPartUsed: (v: string) => void;
  rmSku: string;
  rmUnit: string; setRmUnit: (v: string) => void;
  rmCategory: string; setRmCategory: (v: string) => void;
  rmPharmacopoeialStandard: string; setRmPharmacopoeialStandard: (v: string) => void;
  rmMonographRef: string; setRmMonographRef: (v: string) => void;
  rmIsScheduleE1: boolean; setRmIsScheduleE1: (v: boolean) => void;
  rmMinReorder: string; setRmMinReorder: (v: string) => void;
  rmCleaningLossPercent: string; setRmCleaningLossPercent: (v: string) => void;
  rmError: string;
  rmStockLevel?: string; setRmStockLevel?: (v: string) => void;
  rmOriginalStockLevel?: number;
  rmAdjustmentReason?: string; setRmAdjustmentReason?: (v: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export default function RawMaterialModal({
  visible,
  editingMaterialId,
  rmName, setRmName,
  rmMaterialType, setRmMaterialType,
  rmPackagingType, setRmPackagingType,
  rmMaterialGrade, setRmMaterialGrade,
  rmSpecification, setRmSpecification,
  rmBotanicalName, setRmBotanicalName,
  rmAcceptedScientificName, setRmAcceptedScientificName, rmFamily, setRmFamily, rmGenus, setRmGenus, rmSpecies, setRmSpecies, rmBotanicalAuthority, setRmBotanicalAuthority, rmTaxonomicRank, setRmTaxonomicRank, rmTaxonomicStatus, setRmTaxonomicStatus, rmBotanicalSynonyms, setRmBotanicalSynonyms, rmCommonNames, setRmCommonNames, rmTaxonomySource, setRmTaxonomySource, rmTherapeuticUses, setRmTherapeuticUses, rmRasa, setRmRasa, rmVirya, setRmVirya, rmVipaka, setRmVipaka, rmGuna, setRmGuna, rmDosage, setRmDosage, rmBotanicalDescription, setRmBotanicalDescription,
  rmPartUsed, setRmPartUsed,
  rmSku,
  rmUnit, setRmUnit,
  rmCategory, setRmCategory,
  rmPharmacopoeialStandard, setRmPharmacopoeialStandard,
  rmMonographRef, setRmMonographRef,
  rmIsScheduleE1, setRmIsScheduleE1,
  rmMinReorder, setRmMinReorder,
  rmCleaningLossPercent, setRmCleaningLossPercent,
  rmError,
  onClose,
  onSave,
  rmStockLevel = '', setRmStockLevel,
  rmOriginalStockLevel = 0,
  rmAdjustmentReason = '', setRmAdjustmentReason
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles(createStyles);
  const [autoFilledBadge, setAutoFilledBadge] = useState<string | null>(null);
  const [dbSuggestions, setDbSuggestions] = useState<PharmacopoeiaEntry[]>([]);
  const [botanicalLookupLoading, setBotanicalLookupLoading] = useState(false);
  const [botanicalLookupMessage, setBotanicalLookupMessage] = useState('');

  const PLANT_PARTS = [
    { key: 'Root (Mool)', label: ' Root' },
    { key: 'Leaf (Patra)', label: ' Leaf' },
    { key: 'Bark (Twak)', label: ' Bark' },
    { key: 'Fruit (Phala)', label: ' Fruit' },
    { key: 'Seed (Beej)', label: ' Seed' },
    { key: 'Whole Plant (Panchang)', label: ' Whole Plant' },
    { key: 'Resin / Gum (Niryasa)', label: ' Resin / Gum' },
    { key: 'Flower (Pushpa)', label: ' Flower' },
    { key: 'Bhasma / Mineral', label: ' Bhasma / Mineral' },
    { key: 'Kashaya / Extract', label: ' Extract' }
  ];

  const CATEGORIES = [
    { key: 'Dry Herb', label: ' Dry Herb' },
    { key: 'Fresh Herb', label: ' Fresh Herb' },
    { key: 'Metallic/Mineral', label: ' Mineral / Bhasma' },
    { key: 'Animal Source', label: ' Milk / Honey / Ghee' },
    { key: 'Plant Concentrate', label: ' Plant Extract' },
    { key: 'Volatile Oil', label: ' Essential Oil' },
    { key: 'Excipient', label: ' Excipient / Base' },
    { key: 'Packaging', label: ' Bottle / Label / Box' },
    { key: 'General', label: ' General Material' }
  ];

  const STANDARDS = [
    { key: 'API', label: 'API (Ayurvedic Pharmacopoeia)' },
    { key: 'AFI', label: 'AFI (Ayurvedic Formulary)' },
    { key: 'IP', label: 'IP (Indian Pharmacopoeia)' },
    { key: 'BP', label: 'BP' },
    { key: 'USP', label: 'USP' },
    { key: 'House Standard', label: 'House Specification' }
  ];

  const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'units', 'boxes', 'rolls'];

  const isPackaging = rmMaterialType === 'packaging' || rmCategory === 'Packaging' || rmCategory === 'Packaging Material';
  const isExcipient = rmCategory === 'Excipient';
  const isHerb = !isPackaging && rmCategory !== 'General';

  // Live query to backend database for matching pharmacopoeia monographs
  useEffect(() => {
    if (!rmName || rmName.length < 2 || isPackaging) {
      setDbSuggestions([]);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const results = await api.searchPharmacopoeia(rmName);
        if (active) {
          setDbSuggestions(results || []);
        }
      } catch (err) {
        // Silently ignore network search errors
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [rmName, isPackaging]);

  const applyHerbData = (entry: HerbProfile, nameToSet?: string) => {
    const finalName = nameToSet || entry.ayurvedicName || (entry.commonNames ? entry.commonNames[0] : '');
    if (finalName) setRmName(finalName.toUpperCase());
    setRmBotanicalName(entry.botanicalName);
    setRmAcceptedScientificName(entry.acceptedScientificName || entry.botanicalName || '');
    setRmFamily(entry.family || ''); setRmGenus(entry.genus || ''); setRmSpecies(entry.species || ''); setRmBotanicalAuthority(entry.botanicalAuthority || ''); setRmTaxonomicRank(entry.taxonomicRank || ''); setRmTaxonomicStatus(entry.taxonomicStatus || ''); setRmBotanicalSynonyms(entry.botanicalSynonyms || entry.synonyms || []); setRmCommonNames(entry.commonNames || entry.commonNames || []); setRmTaxonomySource(entry.taxonomySource || ''); setRmTherapeuticUses(entry.therapeuticUses || []); setRmRasa(entry.rasa || []); setRmVirya(entry.virya || ''); setRmVipaka(entry.vipaka || ''); setRmGuna(entry.guna || []); setRmDosage(entry.dosage || ''); setRmBotanicalDescription(entry.description || '');
    if (entry.partUsed) setRmPartUsed(entry.partUsed);
    if (entry.category) setRmCategory(entry.category);
    if (entry.monographRef) setRmMonographRef(entry.monographRef);
    if (entry.isScheduleE1 !== undefined) setRmIsScheduleE1(entry.isScheduleE1);
    setAutoFilledBadge(entry.botanicalName);
  };

  const applyNonHerbPreset = (preset: { name: string; category: string; unit: string; std: string }) => {
    setRmName(preset.name);
    setRmCategory(preset.category);
    if (preset.category === 'Packaging') setRmMaterialType('packaging');
    setRmUnit(preset.unit);
    setRmPharmacopoeialStandard(preset.std);
  };

  const applyCustomHerbPreset = () => {
    if (!rmCategory || rmCategory === 'Packaging') setRmCategory('Dry Herb');
    if (!rmUnit) setRmUnit('kg');
    if (!rmPharmacopoeialStandard) setRmPharmacopoeialStandard('API');
    setAutoFilledBadge(rmName);
  };

  const handleNameChange = (text: string) => {
    const upper = text.toUpperCase();
    setRmName(upper);

    // Auto-populate parallel Latin botanical name if matched
    const matched = lookupAyurvedicHerb(upper);
    if (matched) {
      setRmBotanicalName(matched.botanicalName);
      if (matched.partUsed && (!rmPartUsed || rmPartUsed.trim() === '')) {
        setRmPartUsed(matched.partUsed);
      }
      if (matched.category && (!rmCategory || rmCategory === 'Herb')) {
        setRmCategory(matched.category);
      }
      if (matched.monographRef && (!rmMonographRef || rmMonographRef.trim() === '')) {
        setRmMonographRef(matched.monographRef);
      }
      if (matched.isScheduleE1 !== undefined) {
        setRmIsScheduleE1(matched.isScheduleE1);
      }
      setAutoFilledBadge(matched.botanicalName);
    } else {
      setAutoFilledBadge(null);
    }
  };

  // Live Herb Search Suggestions — Combines static dictionary + live backend pharmacopoeia search results
  const suggestions = useMemo(() => {
    if (!rmName || rmName.length < 2 || isPackaging) return [];
    const search = rmName.toUpperCase();

    // 1. Static Dictionary
    const staticMatches = AYURVEDIC_HERB_DICTIONARY.filter(h =>
      h.commonNames.some(cn => cn.includes(search))
    ).map((h): HerbSuggestion => ({
      name: h.commonNames[0],
      botanicalName: h.botanicalName,
      partUsed: h.partUsed,
      category: h.category,
      monographRef: h.monographRef,
      isScheduleE1: h.isScheduleE1
    }));

    // 2. Database Pharmacopoeia Matches
    const dbMatches = dbSuggestions.map((d): HerbSuggestion => ({
      name: d.ayurvedicName,
      botanicalName: d.botanicalName,
      partUsed: d.partUsed,
      category: d.pharmacopoeialStandard === 'AFI' ? 'Metallic/Mineral' : 'Dry Herb',
      monographRef: d.monographRef
    }));

    // Merge and deduplicate by botanicalName
    const seen = new Set<string>();
    const merged: HerbSuggestion[] = [];
    for (const item of [...staticMatches, ...dbMatches]) {
      if (!seen.has(item.botanicalName.toLowerCase())) {
        seen.add(item.botanicalName.toLowerCase());
        merged.push(item);
      }
    }
    return merged.slice(0, 6);
  }, [rmName, isPackaging, dbSuggestions]);

  const lookupExternalBotanicalProfile = async () => {
    if (!rmName.trim() || isPackaging) return;
    setBotanicalLookupLoading(true); setBotanicalLookupMessage('');
    try {
      const info = await api.lookupHerbDetails(rmName.trim());
      if (info && (info.scientificName || info.botanicalName)) {
        applyHerbData(info, info.matchedName || rmName);
        setBotanicalLookupMessage(`Verified via ${info.taxonomySource || 'botanical database'}`);
      } else {
        setBotanicalLookupMessage('No reliable botanical match found. You can enter the scientific name manually.');
      }
    } catch (e) {
      setBotanicalLookupMessage(messageOf(e, 'Botanical lookup failed'));
    } finally { setBotanicalLookupLoading(false); }
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={editingMaterialId ? 'Edit Material / Item' : 'Define New Material / Item'}
      subtitle="Raw Materials Master • Supports Herbs, Packaging (Boxes/Bottles/Labels), Excipients (Sugar/Salt), Oils & Minerals"
      size="md"
      bodyPadding="compact"
      footer={[
        { label: 'Cancel', onPress: onClose },
        { label: editingMaterialId ? 'Save Material Changes' : 'Define Material', onPress: onSave, primary: true },
      ]}
    >

          {rmError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{rmError}</Text>
            </View>
          ) : null}

            <>
            {/* 1. CORE DETAILS */}
            <View style={styles.formSection}>
              <View style={styles.formSectionHeader}>
                <View style={styles.formSectionIcon}>
                  <Ionicons name="cube-outline" size={16} color={colors.primary} />
                </View>
                <View style={styles.fieldCol}>
                  <Text style={styles.formSectionTitle}>Basic material details</Text>
                  <Text style={styles.formSectionHint}>Start with the few fields needed to identify this item.</Text>
                </View>
              </View>

              <Text style={styles.inputLabel}>Material Type *</Text>
              <View style={styles.chipRow}>
                {([
                  ['raw_material', ' Raw / Ingredient'], ['packaging', ' Packaging'], ['excipient', ' Excipient'],
                  ['consumable', ' Consumable'], ['semi_finished', ' Semi-finished'], ['other', 'Other']
                ] as const).map(([key, label]) => (
                  <TouchableOpacity key={key} onPress={() => { setRmMaterialType(key); if (key === 'packaging') setRmCategory('Packaging'); else if (rmCategory === 'Packaging' || rmCategory === 'Packaging Material') setRmCategory(key === 'excipient' ? 'Excipient' : 'General'); }}
                    style={[styles.chip, rmMaterialType === key && styles.chipSelectedSoft]}>
                    <Text style={[styles.chipText, rmMaterialType === key && styles.chipTextSelectedSoft]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <FormField label={`${isPackaging ? 'Packaging Item Name / Description *' : 'Material Item Name *'}`}>
                <TextInput
                  style={styles.input}
                  placeholder={isPackaging ? 'e.g. MONO CARTON BOX 100ML' : isExcipient ? 'e.g. PHARMA GRADE SUGAR' : 'e.g. ASHWAGANDHA, TULSI'}
                  placeholderTextColor={colors.text.muted}
                  value={rmName}
                  onChangeText={handleNameChange}
                  autoCapitalize="characters"
                />
              </FormField>
              <Text style={styles.fieldHint}>
                {isPackaging ? 'Use the commercial name or a clear size / specification.' : 'Use the commonly used ingredient or material name.'}
              </Text>

              <View style={styles.fieldRow}>
                <View style={styles.fieldCol}>
                  <FormField label="Category" required>
                    <TextInput style={styles.input} placeholder="e.g. Dry Herb" placeholderTextColor={colors.text.muted} value={rmCategory} onChangeText={setRmCategory} />
                  </FormField>
                </View>
                <View style={styles.fieldCol}>
                  <FormField label="Unit" required>
                    <TextInput style={styles.input} placeholder="kg / pcs / L" placeholderTextColor={colors.text.muted} value={rmUnit} onChangeText={setRmUnit} />
                  </FormField>
                </View>
              </View>
            </View>

            {/* Quick setup / suggestions */}
            {(isPackaging && !rmName) && (
              <View style={styles.presetPanel}>
                <Text style={styles.presetPanelTitle}>Quick packaging setup</Text>
                <View style={styles.chipRowPlain}>
                  {[
                    { name: 'MONO CARTON BOX 100ML', category: 'Packaging', unit: 'pcs', std: 'House Standard' },
                    { name: 'OUTER CORRUGATED BOX (50 PCS)', category: 'Packaging', unit: 'pcs', std: 'House Standard' },
                    { name: '100ML PET BOTTLE (AMBER)', category: 'Packaging', unit: 'pcs', std: 'House Standard' },
                    { name: 'FRONT BOTTLE LABEL STICKER', category: 'Packaging', unit: 'pcs', std: 'House Standard' },
                    { name: 'FLIP TOP BOTTLE CAP 28MM', category: 'Packaging', unit: 'pcs', std: 'House Standard' }
                  ].map((preset, idx) => <TouchableOpacity key={rowKey(preset, idx)} onPress={() => applyNonHerbPreset(preset)} style={styles.presetChip}><Text style={styles.presetChipText}> {preset.name}</Text></TouchableOpacity>)}
                </View>
              </View>
            )}

            {(isExcipient && !rmName) && (
              <View style={styles.presetPanel}>
                <Text style={styles.presetPanelTitle}>Quick excipient setup</Text>
                <View style={styles.chipRowPlain}>
                  {[
                    { name: 'PHARMA GRADE SUGAR (SHARKARA)', category: 'Excipient', unit: 'kg', std: 'IP' },
                    { name: 'PURIFIED ROCK SALT (SAINDHAVA)', category: 'Excipient', unit: 'kg', std: 'API' },
                    { name: 'SODIUM BENZOATE (PRESERVATIVE)', category: 'Excipient', unit: 'kg', std: 'IP' },
                    { name: 'LIQUID GLUCOSE', category: 'Excipient', unit: 'kg', std: 'IP' }
                  ].map((preset, idx) => <TouchableOpacity key={rowKey(preset, idx)} onPress={() => applyNonHerbPreset(preset)} style={styles.presetChip}><Text style={styles.presetChipText}> {preset.name}</Text></TouchableOpacity>)}
                </View>
              </View>
            )}

            {suggestions.length > 0 ? (
              <View style={styles.presetPanelSuccess}>
                <Text style={styles.presetPanelTitleSuccess}>Suggested Ayurvedic matches</Text>
                <View style={styles.chipRowPlain}>
                  {suggestions.map((herb, idx) => <TouchableOpacity key={rowKey(herb, idx)} onPress={() => applyHerbData(herb, herb.name)} style={styles.presetChipSuccess}><Text style={styles.presetChipTextSuccess}> {herb.name} <Text style={styles.chipTextMuted}>({herb.botanicalName})</Text></Text></TouchableOpacity>)}
                </View>
              </View>
            ) : (rmName.length >= 2 && !isPackaging ? <TouchableOpacity onPress={applyCustomHerbPreset} style={styles.quickSetupBanner}><Ionicons name="sparkles-outline" size={15} color={colors.success} /><Text style={styles.quickSetupBannerText}>Quick-setup “{rmName.toUpperCase()}” as an Ayurvedic herb</Text></TouchableOpacity> : null)}

            {/* 2. MATERIAL SPECIFICATION */}
            <View style={styles.formSection}>
              <Text style={styles.formSectionTitleSpaced}>{isPackaging ? 'Packaging specification' : 'Material specification'}</Text>
              <Text style={styles.formSectionHintSpaced}>{isPackaging ? 'Capture physical packaging details.' : 'Add the physical and botanical details used for purchasing and quality control.'}</Text>

              {isPackaging && <>
                <Text style={styles.inputLabel}>Packaging Sub-type</Text>
                <View style={styles.chipRowTight}>
                  {['bottle','cap','label','carton','corrugated_box','pouch','sachet','foil','shrink_wrap','insert','tape','other'].map(type => <TouchableOpacity key={type} onPress={() => setRmPackagingType(type)} style={[styles.chip, rmPackagingType === type && styles.chipSelectedSoft]}><Text style={[styles.chipText, rmPackagingType === type && styles.chipTextSelectedSoft]}>{type.replace('_',' ')}</Text></TouchableOpacity>)}
                </View>
                <FormField label="Grade / Specification">
                  <TextInput style={styles.input} placeholder="e.g. Amber PET, 300 GSM Duplex Board, Food Grade HDPE" placeholderTextColor={colors.text.muted} value={rmMaterialGrade} onChangeText={setRmMaterialGrade} />
                </FormField>
                <TextInput style={[styles.input, { marginTop: Spacing.sm }]} placeholder="Dimensions / print / pack details (optional)" placeholderTextColor={colors.text.muted} value={rmSpecification} onChangeText={setRmSpecification} />
              </>}

              <View style={styles.fieldLabelRow}>
                <Text style={styles.inputLabel}>{isPackaging ? 'Material grade / spec code' : 'Botanical / Scientific Name'}</Text>
                {autoFilledBadge && <View style={styles.badgeSoft}><Text style={styles.badgeSoftText}>Auto-matched</Text></View>}
              </View>
              <TextInput style={[styles.input, autoFilledBadge ? { borderColor: colors.success, backgroundColor: withAlpha(colors.success, 0.02) } : null]} placeholder={isPackaging ? 'e.g. 300 GSM Duplex Board / Amber PET' : 'e.g. Withania somnifera (L.) Dunal'} placeholderTextColor={colors.text.muted} value={rmBotanicalName} onChangeText={(v) => { setRmBotanicalName(v); setAutoFilledBadge(null); }} />
              <Text style={styles.fieldHint}>{isPackaging ? 'Physical material grade or thickness specification.' : 'Latin botanical binomial or mineral / chemical identity.'}</Text>

              <Text style={styles.inputLabel}>{isPackaging ? 'Form Factor / Part' : 'Plant Part Used'}</Text>
              {isHerb && <View style={styles.chipRowLoose}>{PLANT_PARTS.map(part => { const selected = rmPartUsed === part.key; return <TouchableOpacity key={part.key} onPress={() => setRmPartUsed(part.key)} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{part.label}</Text></TouchableOpacity>; })}</View>}
              <TextInput style={styles.input} placeholder={isPackaging ? 'e.g. Outer Box, Bottle Cap, Sticker Label...' : 'Or enter plant part (e.g. Bark & Leaves)...'} placeholderTextColor={colors.text.muted} value={rmPartUsed} onChangeText={setRmPartUsed} />
            </View>

            {/* 3. QUALITY & AYUSH */}
            <View style={styles.formSection}>
              <Text style={styles.formSectionTitleSpaced}>Quality & AYUSH compliance</Text>
              <Text style={styles.formSectionHintSpaced}>Standards and safety information used during procurement and quality review.</Text>
              <Text style={styles.inputLabel}>Material Category / AYUSH Type</Text>
              <View style={styles.chipRowLoose}>{CATEGORIES.map(c => { const selected = rmCategory === c.key; return <TouchableOpacity key={c.key} onPress={() => setRmCategory(c.key)} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{c.label}</Text></TouchableOpacity>; })}</View>
              <Text style={styles.inputLabel}>Pharmacopoeial Standard</Text>
              <View style={styles.chipRowTightGap}>{STANDARDS.map(s => { const selected = rmPharmacopoeialStandard === s.key; return <TouchableOpacity key={s.key} onPress={() => setRmPharmacopoeialStandard(s.key)} style={[styles.chip, selected && styles.chipSelectedSoft]}><Text style={[styles.chipText, selected && styles.chipTextSelectedSoft]}>{s.label}</Text></TouchableOpacity>; })}</View>
              <FormField label="Monograph Reference / Page">
                <TextInput style={styles.input} placeholder="e.g. API Part I, Vol II, Page 45" placeholderTextColor={colors.text.muted} value={rmMonographRef} onChangeText={setRmMonographRef} />
              </FormField>
              {!isPackaging && <View style={[styles.toggleRow, rmIsScheduleE1 && styles.toggleRowDanger]}><View style={styles.toggleCopy}><Text style={[styles.toggleText, rmIsScheduleE1 && styles.toggleTextDanger]}>Schedule E1 controlled / toxic flag</Text><Text style={styles.formSectionHint}>Use only when the ingredient is listed under Schedule E1.</Text></View><Switch value={rmIsScheduleE1} onValueChange={setRmIsScheduleE1} trackColor={{ false: colors.border, true: colors.danger }} thumbColor="#fff" /></View>}
            </View>

            {/* 4. INVENTORY */}
            <View style={styles.formSection}>
              <Text style={styles.formSectionTitleSpaced}>Inventory settings</Text>
              <Text style={styles.formSectionHintSpaced}>Define the unit and stock controls used by inventory.</Text>
              <Text style={styles.inputLabel}>Unit of Measurement *</Text>
              <View style={styles.chipRowLoose}>{UNITS.map(u => { const selected = rmUnit === u; return <TouchableOpacity key={u} onPress={() => setRmUnit(u)} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{u}</Text></TouchableOpacity>; })}</View>
              <View style={styles.fieldRow}><View style={styles.fieldCol}><Text style={styles.inputLabel}>Min reorder level ({rmUnit})</Text><TextInput style={styles.input} placeholder="e.g. 10" placeholderTextColor={colors.text.muted} value={rmMinReorder} onChangeText={setRmMinReorder} keyboardType="numeric" /></View><View style={styles.fieldCol}><Text style={styles.inputLabel}>Cleaning loss %</Text><TextInput style={styles.input} placeholder="e.g. 5" placeholderTextColor={colors.text.muted} value={rmCleaningLossPercent} onChangeText={setRmCleaningLossPercent} keyboardType="numeric" /></View></View>
              <Text style={styles.fieldHintTight}>Cleaning loss covers dirt, sorting, sifting, drying, and moisture loss during processing.</Text>
            </View>

            {/* Advanced botanical information is secondary; keep it available without dominating the form. */}
            {!isPackaging && (rmFamily || rmGenus || rmSpecies || rmBotanicalSynonyms.length || rmTherapeuticUses.length || rmAcceptedScientificName || rmBotanicalDescription) && (
              <View style={styles.formSection}>
                <Text style={styles.detailSectionTitle}>Botanical / pharmacognostic details</Text>
                <View style={styles.detailGrid}>{[['Accepted name', rmAcceptedScientificName], ['Family', rmFamily], ['Genus', rmGenus], ['Species', rmSpecies], ['Authority', rmBotanicalAuthority], ['Rank', rmTaxonomicRank], ['Taxonomic status', rmTaxonomicStatus]].map(([label,value]) => value ? <View key={label as string} style={styles.detailCell}><Text style={styles.detailLabel}>{label}</Text><Text style={[styles.detailValue, label === 'Accepted name' && styles.detailValueItalic]}>{value}</Text></View> : null)}</View>
                {rmBotanicalSynonyms.length ? <Text style={styles.detailLineTight}><Text style={styles.detailLineLabel}>Synonyms: </Text>{rmBotanicalSynonyms.join(', ')}</Text> : null}
                {rmCommonNames.length ? <Text style={styles.detailLine}><Text style={styles.detailLineLabel}>Common names: </Text>{rmCommonNames.join(', ')}</Text> : null}
                {rmTherapeuticUses.length ? <Text style={styles.detailLine}><Text style={styles.detailLineLabel}>Traditional uses: </Text>{rmTherapeuticUses.join(', ')}</Text> : null}
                {(rmRasa.length || rmVirya || rmVipaka || rmGuna.length || rmDosage) ? <Text style={styles.detailLine}><Text style={styles.detailLineLabel}>Ayurvedic profile: </Text>{[rmRasa.length ? `Rasa: ${rmRasa.join(', ')}` : '', rmVirya ? `Virya: ${rmVirya}` : '', rmVipaka ? `Vipaka: ${rmVipaka}` : '', rmGuna.length ? `Guna: ${rmGuna.join(', ')}` : '', rmDosage ? `Dosage: ${rmDosage}` : ''].filter(Boolean).join(' • ')}</Text> : null}
                {rmBotanicalDescription ? <Text style={styles.detailLine}>{rmBotanicalDescription}</Text> : null}
                {rmTaxonomySource ? <Text style={styles.detailSource}>Source: {rmTaxonomySource}</Text> : null}
              </View>
            )}

            {/* Existing stock is only relevant while editing. Keep it at the end so it doesn't distract from definition. */}
            {editingMaterialId !== null && (
              <View style={styles.formSectionLast}>
                <Text style={styles.formSectionTitleSpaced}>Current stock adjustment</Text>
                <Text style={styles.formSectionHintSpaced}>Only change physical stock here when it differs from the recorded quantity.</Text>
                <FormField label="SKU / System Code">
                  <TextInput style={[styles.input, { backgroundColor: colors.bg.secondary, color: colors.text.muted }]} value={rmSku} editable={false} />
                </FormField>
                <FormField label={`Current Physical Stock (${rmUnit})`}>
                  <TextInput style={[styles.input, { ...Semibold }]} placeholder="Enter current physical stock qty" placeholderTextColor={colors.text.muted} value={rmStockLevel} onChangeText={setRmStockLevel} keyboardType="numeric" />
                </FormField>
                {setRmStockLevel && parseFloat(rmStockLevel) !== rmOriginalStockLevel && <View style={styles.inlineNote}><Text style={styles.warningLabel}>Reason for stock adjustment *</Text><TextInput style={styles.input} placeholder="e.g. Sorting loss, moisture, spillage" placeholderTextColor={colors.text.muted} value={rmAdjustmentReason} onChangeText={setRmAdjustmentReason} /></View>}
              </View>
            )}
            </>
    </AppModal>
  );
}
