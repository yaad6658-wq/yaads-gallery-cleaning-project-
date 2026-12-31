import { Image } from 'expo-image';
import { Modal, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Player } from './Deck';
import { dateName, size, t } from './i18n';
import type { Asset } from './types';
import { c, Round, Txt } from './ui';

// Android can't draw a bitmap over 100 MB, so photos above about 24 megapixels are loaded a little smaller.
/** Full screen, with pinch and double-tap zoom, for telling a sharp photo from a soft one. */
export function Viewer({ asset, onClose }: { asset: Asset | null; onClose: () => void }) {
  return (
    <Modal visible={!!asset} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>{asset && <Zoom key={asset.id} asset={asset} onClose={onClose} />}</GestureHandlerRootView>
    </Modal>
  );
}

function Zoom({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const start = useSharedValue({ scale: 1, x: 0, y: 0 });
  const box = useSharedValue({ w: 1, h: 1 });

  const settle = () => {
    'worklet';
    const s = Math.min(6, Math.max(1, scale.value));
    const mx = ((s - 1) * box.value.w) / 2;
    const my = ((s - 1) * box.value.h) / 2;
    scale.value = withTiming(s);
    x.value = withTiming(Math.min(mx, Math.max(-mx, x.value)));
    y.value = withTiming(Math.min(my, Math.max(-my, y.value)));
  };
  const remember = () => {
    'worklet';
    start.value = { scale: scale.value, x: x.value, y: y.value };
  };
  const pinch = Gesture.Pinch().onStart(remember).onUpdate((e) => {
    scale.value = start.value.scale * e.scale;
  }).onEnd(settle);
  const pan = Gesture.Pan().onStart(remember).onUpdate((e) => {
    if (scale.value <= 1) return;
    x.value = start.value.x + e.translationX;
    y.value = start.value.y + e.translationY;
  }).onEnd(settle);
  const twice = Gesture.Tap().numberOfTaps(2).onEnd(() => {
    const zoomIn = scale.value <= 1.05;
    scale.value = withTiming(zoomIn ? 3 : 1);
    x.value = withTiming(0);
    y.value = withTiming(0);
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));

  return (
    <View style={{ flex: 1 }} onLayout={(e) => { box.value = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, twice)}>
        <Animated.View style={[StyleSheet.absoluteFill, style]}>
          {asset.video ? <Player uri={asset.uri} /> : <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} contentFit="contain" allowDownscaling={asset.width * asset.height > 24e6} draggable={false} accessible accessibilityLabel={t.photo} />}
        </Animated.View>
      </GestureDetector>
      <View style={{ position: 'absolute', top: insets.top + 12, end: 16 }}><Round icon="close" label={t.close} onPress={onClose} size={48} /></View>
      <View style={{ position: 'absolute', bottom: insets.bottom + 20, alignSelf: 'center', backgroundColor: 'rgba(20,16,43,0.85)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6 }} pointerEvents="none">
        <Txt bold size={14} color={c.text}>{`${dateName(asset.date)} · ${asset.width}×${asset.height} · ${size(asset.bytes)}`}</Txt>
      </View>
    </View>
  );
}
