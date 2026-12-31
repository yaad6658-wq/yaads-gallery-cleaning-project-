import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { c } from './ui';

const colors = [c.orange, c.coral, c.pink, '#FFD9A8', '#FFFFFF'];

export function Confetti() {
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    x: Math.random() * width, drift: (Math.random() - 0.5) * 120, delay: Math.random() * 500,
    time: 1700 + Math.random() * 1300, spin: 360 + Math.random() * 720, color: colors[i % colors.length], size: 9 + Math.random() * 9,
  })), [width]);
  if (reduced) return null;
  return <View style={[StyleSheet.absoluteFill, { direction: 'ltr' }]} pointerEvents="none">{bits.map((b, i) => <Bit key={i} {...b} height={height} />)}</View>;
}

function Bit({ x, drift, delay, time, spin, color, size, height }: {
  x: number; drift: number; delay: number; time: number; spin: number; color: string; size: number; height: number;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration: time, easing: Easing.in(Easing.quad) }));
  }, [delay, time, p]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x + drift * p.value }, { translateY: -40 + (height + 80) * p.value }, { rotate: `${spin * p.value}deg` }],
  }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size * 1.5, borderRadius: 3, backgroundColor: color, borderWidth: 1.5, borderColor: c.ink }, style]} />;
}
