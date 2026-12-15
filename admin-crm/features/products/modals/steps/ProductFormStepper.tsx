import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../../components/AppText';
import { useStyles } from '../../../../utils/themeContext';
import { createStyles } from '../../productsStyles';
import { LightColors } from '../../../../constants/theme';

const STEP_LABELS = ['Product Details', 'Sizes & Pricing', 'Sales & Classification', 'Formulation & Process'];
const STEP_KEYS = ['step1', 'step2', 'step3', 'step4'];

interface Props {
  activeStep: 'step1' | 'step2' | 'step3' | 'step4';
  colors: typeof LightColors;
  isCompactStepper: boolean;
}

export default function ProductFormStepper({ activeStep, colors, isCompactStepper }: Props) {
  const styles = useStyles(createStyles);
  const currentStep = STEP_KEYS.indexOf(activeStep) + 1;

  if (isCompactStepper) {
    return (
      <View style={styles.stepperCompact}>
        <Text style={styles.stepperCompactLabel}>
          Step {currentStep} of {STEP_KEYS.length}
        </Text>
        <Text style={styles.stepperCompactTitle}>
          {STEP_LABELS[currentStep - 1]}
        </Text>
        <View style={styles.stepperCompactTrack}>
          {STEP_KEYS.map((key, i) => (
            <View
              key={key}
              style={[styles.stepperCompactBar, { backgroundColor: i < currentStep ? colors.primary : colors.border }]}
            />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.stepperBar}>
      {STEP_KEYS.map((key, i) => {
        const isActive = activeStep === key;
        const isPast = currentStep > i + 1;
        const isReached = isActive || isPast;
        return (
          <View key={key} style={[styles.stepperStep, i < STEP_KEYS.length - 1 ? styles.stepperStepGrow : styles.stepperStepFixed]}>
            <View style={styles.stepperStepColumn}>
              <View style={[styles.stepperBubble, { backgroundColor: isReached ? colors.primary : colors.bg.secondary, borderColor: isReached ? colors.primary : colors.border }]}>
                {isPast ? (
                  <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.stepperBubbleText, { color: isActive ? colors.onPrimary : colors.text.muted }]}>{i + 1}</Text>
                )}
              </View>
              <Text style={[styles.stepperCaption, { color: isActive ? colors.primary : isPast ? colors.text.primary : colors.text.muted }, isReached ? styles.stepperCaptionReached : null]}>
                {STEP_LABELS[i]}
              </Text>
            </View>
            {i < STEP_KEYS.length - 1 ? (
              <View style={[styles.stepperConnector, { backgroundColor: isPast ? colors.primary : colors.border }]} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
