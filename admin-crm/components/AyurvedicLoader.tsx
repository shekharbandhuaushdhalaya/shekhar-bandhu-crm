import { AppText as Text } from './AppText';
import { useEffect, useState } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';
import { useStyles } from '../utils/themeContext';
import { useReducedMotionPreference } from '../utils/useReducedMotionPreference';
import { Radius, Typography, Motion, Spacing, LightColors } from '../constants/theme';

// A sweep that travels the track and returns reads as "working" without a spinning shape, and the
// segment never leaves the track, so the card stays still.
const TRACK_WIDTH = 168;
const SEGMENT_WIDTH = 56;
const SWEEP = TRACK_WIDTH - SEGMENT_WIDTH;

export default function AyurvedicLoader({ message }: { message?: string }) {
  const themed = useStyles(createThemedStyles);
  const reducedMotion = useReducedMotionPreference();
  const [sweep] = useState(() => new Animated.Value(SWEEP / 2));

  useEffect(() => {
    if (reducedMotion) {
      // A static segment still says "busy" through the progressbar role, with nothing moving.
      sweep.setValue(SWEEP / 2);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, { toValue: SWEEP, duration: Motion.shimmer, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(sweep, { toValue: 0, duration: Motion.shimmer, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, sweep]);

  const label = message ?? 'Loading';

  return (
    <View
      style={themed.backdrop}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      <View style={themed.card}>
        <Text style={themed.message}>{message ?? 'Loading…'}</Text>
        <View style={themed.track}>
          <Animated.View style={[themed.segment, { transform: [{ translateX: sweep }] }]} />
        </View>
      </View>
    </View>
  );
}

const createThemedStyles = (colors: typeof LightColors) => StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99999,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    // The scrim is black in both themes: it has to dim the page behind it, and a light wash would not.
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  card: {
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 320,
    minWidth: 260,
    width: '100%',
    borderWidth: 1,
    backgroundColor: colors.bg.card,
    borderColor: colors.border,
  },
  message: { ...Typography.body, ...Typography.bodyStrong, color: colors.text.secondary, textAlign: 'center' },
  track: {
    width: TRACK_WIDTH,
    height: 2,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    marginTop: Spacing.md,
    backgroundColor: colors.border,
  },
  segment: { width: SEGMENT_WIDTH, height: 2, borderRadius: Radius.pill, backgroundColor: colors.primary },
});
