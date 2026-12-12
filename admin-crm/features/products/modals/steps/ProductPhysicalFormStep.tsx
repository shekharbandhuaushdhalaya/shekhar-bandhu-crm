import { Spacing } from '../../../../constants/theme';
import React from 'react';
import { AppText as Text } from '../../../../components/AppText';
import { PressableOpacity as TouchableOpacity } from '../../../../components/PressableOpacity';
import { View } from 'react-native';
import { InputShell } from '../../../../components/InputShell';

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
          <InputShell containerStyle={{ marginTop: Spacing.md }} placeholder="Enter custom type..." placeholderTextColor={colors.text.muted} value={newTypeName} onChangeText={setNewTypeName} right={<><TouchableOpacity style={styles.addTypeSaveBtn} onPress={handleAddCustomType}>
              <Text style={styles.stepFieldNote}>Save</Text>
            </TouchableOpacity></>} />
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
              <InputShell containerStyle={{ marginTop: Spacing.md }} placeholder="Enter custom form..." placeholderTextColor={colors.text.muted} value={newShapeName} onChangeText={setNewShapeName} right={<><TouchableOpacity style={styles.addTypeSaveBtn} onPress={handleAddCustomShape}>
                  <Text style={styles.stepFieldNote}>Save</Text>
                </TouchableOpacity></>} />
            )}
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Formulation Color</Text>
            <InputShell icon="color-palette" placeholder="e.g. Amber, Reddish Brown, Blackish" placeholderTextColor={colors.text.muted} value={colour} onChangeText={setColour} />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Total Weight (in grams)</Text>
            <InputShell icon="speedometer" placeholder="e.g. 500" placeholderTextColor={colors.text.muted} value={weight} onChangeText={setWeight} />
          </View>
        </>
      ) : null}
    </>
  );
}
