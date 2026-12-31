import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { buzz } from './haptics';
import { dateName, size, t } from './i18n';
import { formatDuration } from './logic';
import type { Asset, Dir } from './types';
import { c, Icon, Round, Txt } from './ui';

const SPRING = { damping: 18, stiffness: 190, mass: 0.7 };

export function Deck({ round, index, decisions, onDecide, onView }: {
  onView: (asset: Asset) => void; round: Asset[]; index: number; decisions: Record<string, Dir | undefined>; onDecide: (id: string, dir: Dir) => void;
}) {
  // One card behind stays mounted so it can finish flying out, or spring back on undo.
  const from = Math.max(0, index - 2);
  return (
    <View style={{ flex: 1, direction: 'ltr' }}>
      {round.slice(from, index + 3).map((asset, i) => (
        <Card key={asset.id} asset={asset} offset={from + i - index} decision={decisions[asset.id]} onDecide={onDecide} onView={onView} />
      ))}
    </View>
  );
}

function Card({ asset, offset, decision, onDecide, onView }: {
  onView: (asset: Asset) => void;
  asset: Asset; offset: number; decision?: Dir; onDecide: (id: string, dir: Dir) => void;
}) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const out = width * 1.4;
  const threshold = Math.min(width * 0.26, 120);
  const target = decision === 'keep' ? out : decision === 'toss' ? -out : 0;
  const x = useSharedValue(target);
  const y = useSharedValue(0);
  const goal = useSharedValue(target); // Read on the UI thread, so a stale gesture can't pull a decided card back.
  const depth = useSharedValue(Math.max(0, offset));
  const armed = useSharedValue(false);
  const top = offset === 0;
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(false);

  // Buttons, swipes and undo all go through `decision`, so the card always ends up where the state says.
  useEffect(() => {
    goal.value = target;
    if (target === 0) {
      x.value = reduced ? withTiming(0, { duration: 120 }) : withSpring(0, SPRING);
      y.value = reduced ? withTiming(0, { duration: 120 }) : withSpring(0, SPRING);
    } else {
      x.value = withTiming(target, { duration: reduced ? 0 : 260, easing: Easing.out(Easing.quad) });
    }
  }, [target, reduced, x, y, goal]);
  useEffect(() => {
    depth.value = reduced ? withTiming(Math.max(0, offset), { duration: 0 }) : withSpring(Math.max(0, offset), SPRING);
    if (offset !== 0) setPlaying(false);
  }, [offset, reduced, depth]);

  const pan = Gesture.Pan()
    .enabled(top)
    .activeOffsetX([-8, 8])
    .onUpdate((e) => {
      x.value = e.translationX;
      y.value = e.translationY * 0.35;
      const over = Math.abs(e.translationX) > threshold;
      if (over !== armed.value) {
        armed.value = over;
        if (over) scheduleOnRN(buzz, 'tick');
      }
    })
    .onEnd((e, ok) => {
      if (!ok) return; // The system interrupted the drag. That is not a decision.
      const flick = Math.abs(e.velocityX) > 700 && Math.abs(e.translationX) > 30 && Math.sign(e.velocityX) === Math.sign(e.translationX);
      if (Math.abs(e.translationX) > threshold || flick) scheduleOnRN(onDecide, asset.id, e.translationX > 0 ? 'keep' : 'toss');
      else {
        x.value = withSpring(0, SPRING);
        y.value = withSpring(0, SPRING);
      }
    })
    .onFinalize((_e, ok) => {
      armed.value = false;
      if (!ok) {
        x.value = withSpring(goal.value, SPRING);
        y.value = withSpring(0, SPRING);
      }
    });

  // Videos have a play button in the middle instead.
  const tap = Gesture.Tap().enabled(top && !asset.video).maxDistance(8).onEnd((_e, ok) => {
    if (ok) scheduleOnRN(onView, asset);
  });

  const place = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value + depth.value * 14 },
      { rotate: `${interpolate(x.value, [-width, width], [-16, 16])}deg` },
      { scale: 1 - depth.value * 0.05 },
    ],
  }));
  const keepStamp = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [15, threshold], [0, 1], 'clamp'),
    transform: [{ rotate: '-12deg' }, { scale: interpolate(x.value, [15, threshold], [0.7, 1], 'clamp') }],
  }));
  const tossStamp = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-threshold, -15], [1, 0], 'clamp'),
    transform: [{ rotate: '12deg' }, { scale: interpolate(x.value, [-threshold, -15], [1, 0.7], 'clamp') }],
  }));

  const about = `${dateName(asset.date)} · ${size(asset.bytes)}`;
  return (
    <GestureDetector gesture={Gesture.Race(pan, tap)}>
      <Animated.View
        testID={top ? 'top-card' : undefined}
        pointerEvents={top ? 'auto' : 'none'}
        accessibilityElementsHidden={!top}
        importantForAccessibility={top ? 'auto' : 'no-hide-descendants'}
        aria-hidden={!top}
        style={[s.card, { zIndex: 10 - offset }, place]}
      >
        <View style={s.clip}>
          <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={24} recyclingKey={asset.id} accessible={false} draggable={false} />
          <View style={[StyleSheet.absoluteFill, s.dim]} />
          {broken ? (
            <View style={s.broken}>
              <Icon name="image-broken-variant" size={48} color="#fff" />
              <Txt bold color="#fff">{t.cardError}</Txt>
            </View>
          ) : (
            <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} contentFit="contain" recyclingKey={asset.id}
              draggable={false} onError={() => setBroken(true)} accessible accessibilityLabel={`${asset.video ? t.video : t.photo}, ${asset.favorite ? `${t.favorite}, ` : ''}${about}`} />
          )}
          {playing && <Player uri={asset.uri} />}
          <View style={s.meta} pointerEvents="none">
            {asset.video && <Icon name="video" size={16} color="#fff" />}
            {asset.favorite && <Icon name="star" size={16} color={c.orange} />}
            <Txt bold size={14} color="#fff">{asset.video ? `${formatDuration(asset.duration)} · ${about}` : about}</Txt>
          </View>
          {asset.video && top && (
            <View style={playing ? s.stop : s.play} pointerEvents="box-none">
              <Round icon={playing ? 'pause' : 'play'} label={playing ? t.stop : t.play} size={playing ? 48 : 72} color="flame" onPress={() => setPlaying((p) => !p)} />
            </View>
          )}
          <Animated.View style={[s.stamp, { left: 20, backgroundColor: c.green }, keepStamp]} pointerEvents="none">
            <Icon name="heart" size={26} color={c.ink} /><Txt bold size={26} color={c.ink}>{t.keep}</Txt>
          </Animated.View>
          <Animated.View style={[s.stamp, { right: 20, backgroundColor: c.pink }, tossStamp]} pointerEvents="none">
            <Icon name="delete" size={26} color={c.ink} /><Txt bold size={26} color={c.ink}>{t.toss}</Txt>
          </Animated.View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

export function Player({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" pointerEvents="none" />;
}

const s = StyleSheet.create({
  card: { ...StyleSheet.absoluteFill, backgroundColor: c.line, borderRadius: 32, padding: 3, paddingBottom: 8 },
  clip: { flex: 1, borderRadius: 29, overflow: 'hidden', backgroundColor: c.card },
  dim: { backgroundColor: 'rgba(20,16,43,0.4)' },
  broken: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8 },
  meta: { position: 'absolute', bottom: 14, left: 14, flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: 'rgba(20,16,43,0.85)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  play: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  stop: { position: 'absolute', right: 14, bottom: 14 },
  stamp: { position: 'absolute', top: 28, flexDirection: 'row', gap: 8, alignItems: 'center', borderWidth: 3, borderColor: c.ink, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8 },
});
