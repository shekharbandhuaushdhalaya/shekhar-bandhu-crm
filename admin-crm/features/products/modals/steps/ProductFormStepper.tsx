import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../../../../components/AppText';
import { Radius, Spacing, Typography } from '../../../../constants/theme';

const STEP_LABELS = ['Product Details', 'Sizes & Pricing', 'Sales & Classification', 'Formulation & Process'];
const STEP_KEYS = ['step1', 'step2', 'step3', 'step4'];

interface Props {
  activeStep: 'step1' | 'step2' | 'step3' | 'step4';
  colors: any;
  isCompactStepper: boolean;
}

export default function ProductFormStepper({ activeStep, colors, isCompactStepper }: Props) {
  const currentStep = STEP_KEYS.indexOf(activeStep) + 1;

  if (isCompactStepper) {
    return (
      <View style={{ marginBottom: Spacing.comfortable, paddingHorizontal: Spacing.xs }}>
        <Text style={{ ...Typography.caption, color: colors.text.muted, fontWeight: '600' }}>
          Step {currentStep} of {STEP_KEYS.length}
        </Text>
        <Text style={{ ...Typography.body, color: colors.text.primary, fontWeight: '600', marginTop: Spacing.xxs }}>
          {STEP_LABELS[currentStep - 1]}
        </Text>
        <View style={{ flexDirection: 'row', gap: Spacing.tight, marginTop: Spacing.snug }}>
          {STEP_KEYS.map((key, i) => (
            <View
              key={key}
              style={{
                height: 4,
                flex: 1,
                borderRadius: Radius.xs,
                backgroundColor: i < currentStep ? colors.primary : colors.border,
              }}
            />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flexDirection: 'row', marginBottom: Spacing.xl, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.snug }}>
      {STEP_KEYS.map((key, i) => {
        const isActive = activeStep === key;
        const isPast = currentStep > i + 1;
        return (
          <View key={key} style={{ flexDirection: 'row', alignItems: 'flex-start', flex: i < STEP_KEYS.length - 1 ? 1 : 0, height: 28 }}>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 28, height: 28, borderRadius: Radius.lg, backgroundColor: isActive || isPast ? colors.primary : colors.bg.secondary, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: isActive || isPast ? colors.primary : colors.border }}>
                {isPast ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : <Text style={{ color: isActive ? colors.onPrimary : colors.text.muted, fontSize: 12, fontWeight: 'bold' }}>{i + 1}</Text>}
              </View>
              <Text style={{ position: 'absolute', top: 32, ...Typography.caption, color: isActive ? colors.primary : isPast ? colors.text.primary : colors.text.muted, fontWeight: isActive || isPast ? '700' : '500', width: 120, textAlign: 'center', marginLeft: -46 }}>{STEP_LABELS[i]}</Text>
            </View>
            {i < STEP_KEYS.length - 1 && <View style={{ flex: 1, height: 2, backgroundColor: isPast ? colors.primary : colors.border, marginHorizontal: Spacing.sm, marginTop: Spacing.compact }} />}
          </View>
        );
      })}
    </View>
  );
}
