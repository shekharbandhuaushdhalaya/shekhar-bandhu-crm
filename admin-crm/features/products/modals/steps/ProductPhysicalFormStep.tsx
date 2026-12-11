import { Spacing } from '../../../../constants/theme';
import React from 'react';
import { AppText as Text } from '../../../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { AppTextInput as TextInput } from '../../../../components/AppTextInput';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { View } from 'react-native';

interface Props {
  colors: any;
  colour: string;
  handleAddCustomShape: (...args: any[]) => any;
  handleAddCustomType: (...args: any[]) => any;
  newShapeName: string;
  newTypeName: string;
  productType: string;
  setColour: React.Dispatch<React.SetStateAction<string>>;
  setNewShapeName: React.Dispatch<React.SetStateAction<string>>;
  setNewTypeName: React.Dispatch<React.SetStateAction<string>>;
  setProductType: React.Dispatch<React.SetStateAction<string>>;
  setShape: React.Dispatch<React.SetStateAction<string>>;
  setShowShapeInput: React.Dispatch<React.SetStateAction<boolean>>;
  setShowTypeInput: React.Dispatch<React.SetStateAction<boolean>>;
  setWeight: React.Dispatch<React.SetStateAction<string>>;
  shape: string;
  shapes: string[];
  showShapeInput: boolean;
  showTypeInput: boolean;
  styles: any;
  types: string[];
  weight: string;
}

export default function ProductPhysicalFormStep({
colors, colour, handleAddCustomShape, handleAddCustomType, newShapeName, newTypeName, productType, setColour, setNewShapeName, setNewTypeName, setProductType, setShape, setShowShapeInput, setShowTypeInput, setWeight, shape, shapes, showShapeInput, showTypeInput, styles, types, weight
}: Props) {
  return (
    <>
      <View style={styles.formGroup}>
        <Text style={styles.formLabel}>Formulation Type</Text>
        <View style={styles.typeSelector}>
          {types.map(t => (
            <TouchableOpacity
              key={t}
              style={[
                styles.typeBtn,
                productType.toLowerCase() === t.toLowerCase() && { backgroundColor: colors.primary, borderColor: colors.primary }
              ]}
              onPress={() => {
                setProductType(t);
                setShowTypeInput(false);
              }}
            >
              <Text style={[styles.typeBtnText, productType.toLowerCase() === t.toLowerCase() && { color: colors.onPrimary }]}>{t}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.typeBtn, showTypeInput && { borderColor: colors.primary }]}
            onPress={() => setShowTypeInput(!showTypeInput)}
          >
            <Text style={[styles.typeBtnText, { color: colors.primary }]}>+ Custom Type</Text>
          </TouchableOpacity>
        </View>

        {showTypeInput && (
          <View style={[styles.formInput, { marginTop: Spacing.snug }]}>
            <TextInput
              style={styles.formInputText}
              placeholder="Enter custom type..."
              placeholderTextColor={colors.text.muted}
              value={newTypeName}
              onChangeText={setNewTypeName}
            />
            <TouchableOpacity style={styles.addTypeSaveBtn} onPress={handleAddCustomType}>
              <Text style={{ color: colors.primary, fontWeight: '600' }}>Save</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {productType ? (
        <>
          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Physical Form</Text>
            <View style={styles.typeSelector}>
              {shapes.map(s => (
                <TouchableOpacity
                  key={s}
                  style={[
                    styles.typeBtn,
                    shape === s && { backgroundColor: colors.primary, borderColor: colors.primary }
                  ]}
                  onPress={() => { setShape(s); setShowShapeInput(false); }}
                >
                  <Text style={[styles.typeBtnText, shape === s && { color: colors.onPrimary }]}>{s.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={[styles.typeBtn, showShapeInput && { borderColor: colors.primary }]}
                onPress={() => setShowShapeInput(!showShapeInput)}
              >
                <Text style={[styles.typeBtnText, { color: colors.primary }]}>+ Custom</Text>
              </TouchableOpacity>
            </View>
            {showShapeInput && (
              <View style={[styles.formInput, { marginTop: Spacing.snug }]}>
                <TextInput
                  style={styles.formInputText}
                  placeholder="Enter custom form..."
                  placeholderTextColor={colors.text.muted}
                  value={newShapeName}
                  onChangeText={setNewShapeName}
                />
                <TouchableOpacity style={styles.addTypeSaveBtn} onPress={handleAddCustomShape}>
                  <Text style={{ color: colors.primary, fontWeight: '600' }}>Save</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Formulation Color</Text>
            <View style={styles.formInput}>
              <Ionicons name="color-palette" size={16} color={colors.text.muted} />
              <TextInput
                style={styles.formInputText}
                placeholder="e.g. Amber, Reddish Brown, Blackish"
                placeholderTextColor={colors.text.muted}
                value={colour}
                onChangeText={setColour}
              />
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Total Weight (in grams)</Text>
            <View style={styles.formInput}>
              <Ionicons name="speedometer" size={16} color={colors.text.muted} />
              <TextInput
                style={styles.formInputText}
                placeholder="e.g. 500"
                placeholderTextColor={colors.text.muted}
                value={weight}
                onChangeText={setWeight}
              />
            </View>
          </View>
        </>
      ) : null}
    </>
  );
}
