import { Image } from 'expo-image';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { Confetti } from './Confetti';
import { Deck } from './Deck';
import { buzz } from './haptics';
import { locale, monthName, size, t } from './i18n';
import { daysLeft, formatDuration, liveStreak, sumBytes } from './logic';
import type { Access, Asset, BinItem, Dir, Pile, Saved } from './types';
import { Button, c, Chunky, Header, Icon, Round, Txt, type IconName } from './ui';

const num = (n: number) => n.toLocaleString(locale);

export function Welcome({ access, onAllow }: { access: Access; onAllow: () => void }) {
  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={s.welcome}>
      <Txt bold size={52} center accessibilityRole="header" style={{ letterSpacing: -1 }}>Tossy</Txt>
      <Txt size={20} center color={c.soft}>{t.tagline}</Txt>
      <Demo />
      <Txt bold size={20} center>{t.intro1}</Txt>
      <Txt center color={c.soft}>{t.intro2}</Txt>
      <View style={s.privacy}>
        <Icon name="shield-lock" size={22} />
        <Txt size={15} style={{ flexShrink: 1 }}>{t.privacy}</Txt>
      </View>
    </ScrollView>
    <View style={s.welcomeFooter}>
      {access === 'blocked' ? (
        <>
          <Txt center>{t.blocked}</Txt>
          <Button title={t.openSettings} icon="cog" onPress={() => Linking.openSettings()} style={s.wide} />
        </>
      ) : (
        <Button title={t.allow} onPress={onAllow} style={s.wide} />
      )}
    </View>
    </View>
  );
}

/** A tiny card that swipes itself, so the gesture needs no explaining. */
function Demo() {
  const x = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    x.value = withDelay(500, withRepeat(withSequence(
      withTiming(1, { duration: 600 }), withDelay(500, withTiming(0, { duration: 400 })),
      withDelay(400, withTiming(-1, { duration: 600 })), withDelay(500, withTiming(0, { duration: 400 })), withDelay(400, withTiming(0)),
    ), -1));
  }, [reduced, x]);
  const card = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 62 }, { rotate: `${x.value * 11}deg` }] }));
  const keep = useAnimatedStyle(() => ({ transform: [{ scale: 1 + Math.max(0, x.value) * 0.2 }] }));
  const toss = useAnimatedStyle(() => ({ transform: [{ scale: 1 + Math.max(0, -x.value) * 0.2 }] }));
  return (
    <View style={s.demo} aria-hidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[s.demoBadge, { backgroundColor: c.coral }, toss]}><Icon name="delete" size={28} /></Animated.View>
      <Animated.View style={[s.demoCard, card]}>
        <View style={s.sun} /><View style={s.hill} /><View style={[s.hill, s.hill2]} />
      </Animated.View>
      <Animated.View style={[s.demoBadge, { backgroundColor: c.green }, keep]}><Icon name="heart" size={28} /></Animated.View>
    </View>
  );
}

export function Notice({ icon, title, body, children }: { icon?: IconName; title: string; body?: string; children?: ReactNode }) {
  return (
    <View style={s.notice}>
      {icon ? <Icon name={icon} size={64} /> : <ActivityIndicator size="large" color={c.ink} />}
      <Txt bold size={22} center>{title}</Txt>
      {body && <Txt center color={c.soft}>{body}</Txt>}
      {children}
    </View>
  );
}

const look: Record<string, { icon: IconName; color: string }> = {
  videos: { icon: 'video', color: c.sky },
  whatsapp: { icon: 'whatsapp', color: c.green },
  screenshots: { icon: 'cellphone-screenshot', color: c.purple },
};
export const pileName = (p: Pile) => (p.kind === 'month' ? monthName(p.date!) : t[p.kind]);

export function Home({ saved, waiting, piles, access, now, onPile, onReview, onBin, onAllowAll }: {
  saved: Saved; waiting: number; piles: { special: Pile[]; months: Pile[] }; access: Access; now: number;
  onPile: (p: Pile) => void; onReview: () => void; onBin: () => void; onAllowAll: () => void;
}) {
  const quick = piles.special.find((p) => p.kind === 'quick');
  const rest = piles.special.filter((p) => p.kind !== 'quick');
  const streak = liveStreak(saved, now);
  const head = (
    <View style={{ gap: 20, paddingBottom: 8 }}>
      <View style={s.topRow}>
        <Txt bold size={30} style={{ flex: 1 }} accessibilityRole="header">{t.hello}</Txt>
        <View>
          <Round icon="delete-outline" label={`${t.bin}, ${saved.bin.length}`} onPress={onBin} size={48} />
          {saved.bin.length > 0 && <View style={s.badge} pointerEvents="none"><Txt bold size={13}>{saved.bin.length > 99 ? '99+' : saved.bin.length}</Txt></View>}
        </View>
      </View>

      <Chunky color={c.card} radius={28} face={s.stats}>
        <Stat value={size(saved.bytes)} label={t.tossedTotal} />
        <View style={s.rule} />
        <Stat value={num(saved.reviewed)} label={t.reviewed} />
        <View style={s.rule} />
        <Stat value={num(streak)} label={t.streak} icon={streak > 0 ? 'fire' : undefined} />
      </Chunky>

      {access === 'partial' && (
        <View style={s.strip}>
          <Txt style={{ flex: 1 }}>{t.partial}</Txt>
          <Pressable accessibilityRole="button" onPress={onAllowAll} style={s.link}><Txt bold style={{ textDecorationLine: 'underline' }}>{t.allowAll}</Txt></Pressable>
        </View>
      )}

      {waiting > 0 && (
        <Chunky color={c.coral} onPress={onReview} label={`${t.pendingTitle(waiting)}. ${t.review}`} face={s.row}>
          <Icon name="delete-clock" size={28} />
          <Txt bold style={{ flex: 1 }}>{t.pendingTitle(waiting)}</Txt>
          <Txt bold>{t.review}</Txt>
        </Chunky>
      )}

      {quick ? (
        <Chunky color={c.yellow} radius={28} onPress={() => onPile(quick)} label={`${t.quick}, ${t.quickSub}, ${t.left(quick.left)}`} face={s.quick}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt bold size={26}>{t.quick}</Txt>
            <Txt>{quick.left ? t.quickSub : t.left(0)}</Txt>
          </View>
          <View style={s.fan}>
            {quick.assets.slice(0, 3).map((a, i) => (
              <Image key={a.id} source={{ uri: a.uri }} accessible={false}
                style={[s.fanCard, { transform: [{ rotate: `${(i - 1) * 13}deg` }, { translateX: (i - 1) * 16 }], zIndex: i === 1 ? 2 : 1 }]} />
            ))}
          </View>
        </Chunky>
      ) : (
        <Notice icon="image-off-outline" title={t.emptyTitle} body={t.emptyBody} />
      )}

      {rest.length > 0 && (
        <View style={s.trio}>
          {rest.map((p) => (
            <Chunky key={p.key} color={look[p.kind].color} onPress={() => onPile(p)} label={`${pileName(p)}, ${t.left(p.left)}`} style={{ flex: 1 }} face={s.small}>
              <Icon name={look[p.kind].icon} size={28} />
              <View>
                <Txt bold size={14} numberOfLines={1} adjustsFontSizeToFit>{pileName(p)}</Txt>
                <Txt size={13}>{t.left(p.left)}</Txt>
              </View>
            </Chunky>
          ))}
        </View>
      )}
      {piles.months.length > 0 && <Txt bold size={20} accessibilityRole="header">{t.byMonth}</Txt>}
    </View>
  );
  return (
    <FlatList
      data={piles.months} keyExtractor={(p) => p.key} numColumns={2} ListHeaderComponent={head}
      contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 12 }} columnWrapperStyle={{ gap: 12 }}
      renderItem={({ item: p }) => {
        const done = 1 - p.left / p.assets.length;
        return (
          <Chunky onPress={() => onPile(p)} label={`${pileName(p)}, ${t.left(p.left)}`} style={{ flex: 1, maxWidth: '50%' }} face={{ overflow: 'hidden' }}>
            <Image source={{ uri: p.assets[0].uri }} style={s.cover} contentFit="cover" recyclingKey={p.assets[0].id} accessible={false} />
            <View style={{ padding: 10, gap: 2 }}>
              <Txt bold size={15} numberOfLines={1}>{pileName(p)}</Txt>
              <Txt size={13} color={c.soft}>{t.left(p.left)}</Txt>
              <View style={s.track}><View style={[s.fill, { width: `${done * 100}%` }]} /></View>
            </View>
          </Chunky>
        );
      }}
    />
  );
}

const Stat = ({ value, label, icon }: { value: string; label: string; icon?: IconName }) => (
  <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${value} ${label}`}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {icon && <Icon name={icon} size={20} />}
      <Txt bold size={20} numberOfLines={1} adjustsFontSizeToFit>{value}</Txt>
    </View>
    <Txt size={13} color={c.soft} center>{label}</Txt>
  </View>
);

export function Swipe({ round, onDecide, onUndo, onClose, onFinish }: {
  round: Asset[]; onDecide: (id: string, dir: Dir) => void; onUndo: (id: string) => void; onClose: () => void; onFinish: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [decisions, setDecisions] = useState<Record<string, Dir | undefined>>({});
  const [run, setRun] = useState(0);
  const over = index >= round.length;

  useEffect(() => {
    if (!over) return;
    const id = setTimeout(onFinish, 380); // Let the last card leave the screen.
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const decide = (id: string, dir: Dir) => {
    if (over || round[index].id !== id || decisions[id]) return; // A late gesture must never hit the next photo.
    setDecisions((d) => ({ ...d, [id]: dir }));
    setIndex(index + 1);
    setRun(run + 1);
    buzz(dir);
    onDecide(id, dir);
  };
  const undo = () => {
    if (index === 0 || over) return;
    const id = round[index - 1].id;
    setDecisions((d) => ({ ...d, [id]: undefined }));
    setIndex(index - 1);
    setRun(0);
    buzz('tick');
    onUndo(id);
  };
  const current = round[index];
  // Focus stays on the Keep and Toss buttons, so TalkBack has to be told the photo changed.
  useEffect(() => {
    if (current) AccessibilityInfo.announceForAccessibility(`${describe(current)}, ${t.progress(index + 1, round.length)}`);
  }, [current, index, round.length]);
  const tossed = round.filter((a) => decisions[a.id] === 'toss');

  return (
    <View style={{ flex: 1 }}>
      <View style={s.swipeTop}>
        <Round icon="close" label={t.close} onPress={onClose} size={48} />
        <View style={{ flex: 1, gap: 6 }}>
          <View style={[s.track, { height: 14 }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: round.length, now: index }}>
            <View style={[s.fill, { width: `${(index / round.length) * 100}%` }]} />
          </View>
          <Txt size={13} color={c.soft} center>{t.progress(Math.min(index + 1, round.length), round.length)}</Txt>
        </View>
        <View style={s.weight}>
          <Icon name="delete" size={16} />
          <Txt bold size={14}>{size(sumBytes(tossed))}</Txt>
        </View>
      </View>
      <View style={s.deck}>
        <Deck round={round} index={index} decisions={decisions} onDecide={decide} />
        {run > 0 && run % 10 === 0 && !over && (
          <Animated.View key={run} entering={ZoomIn.springify()} style={s.combo} pointerEvents="none">
            <Icon name="fire" size={22} /><Txt bold size={18}>{t.combo(run)}</Txt>
          </Animated.View>
        )}
      </View>
      <View style={s.controls}>
        <Labeled label={t.toss}><Round icon="delete" label={t.toss} color={c.coral} size={72} disabled={!current} onPress={() => current && decide(current.id, 'toss')} /></Labeled>
        <Round icon="undo-variant" label={t.undo} size={52} disabled={index === 0 || over} onPress={undo} />
        <Labeled label={t.keep}><Round icon="heart" label={t.keep} color={c.green} size={72} disabled={!current} onPress={() => current && decide(current.id, 'keep')} /></Labeled>
      </View>
    </View>
  );
}
const Labeled = ({ label, children }: { label: string; children: ReactNode }) => (
  <View style={{ alignItems: 'center', gap: 4 }}>{children}<View aria-hidden importantForAccessibility="no-hide-descendants"><Txt bold size={14}>{label}</Txt></View></View>
);

function Tile({ asset, onPress, label, selected, children }: { asset: Asset; onPress: () => void; label: string; selected?: boolean; children?: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!selected }} onPress={onPress}
      style={({ pressed }) => [s.tile, selected && { borderColor: c.ink, borderWidth: 4 }, pressed && { opacity: 0.7 }]}>
      <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={asset.id} accessible={false} />
      {asset.video && <View style={s.tag}><Icon name="video" size={12} color="#fff" /><Txt bold size={12} color="#fff">{formatDuration(asset.duration)}</Txt></View>}
      {children}
    </Pressable>
  );
}
const describe = (a: Asset) => `${a.video ? t.video : t.photo}, ${monthName(a.date)}, ${size(a.bytes)}`;

export function Review({ items, busy, message, onRescue, onToss, onClose }: {
  items: Asset[]; busy: boolean; message?: string; onRescue: (a: Asset) => void; onToss: () => void; onClose: () => void;
}) {
  return (
    <View style={{ flex: 1 }}>
      <Header title={t.reviewTitle} sub={t.reviewSub} onClose={onClose} />
      <FlatList
        data={items} keyExtractor={(a) => a.id} numColumns={3} contentContainerStyle={s.grid} columnWrapperStyle={{ gap: 8 }}
        renderItem={({ item }) => (
          <Tile asset={item} label={`${t.keep}: ${describe(item)}`} onPress={() => !busy && onRescue(item)}>
            <View style={s.corner}><Icon name="heart-plus" size={18} /></View>
          </Tile>
        )}
      />
      <View style={s.footer}>
        {message && <Txt center accessibilityLiveRegion="polite">{message}</Txt>}
        {!message && <Txt center color={c.soft}>{t.systemAsks}</Txt>}
        <Button title={busy ? t.tossing : t.tossN(items.length, size(sumBytes(items)))} icon="delete" color={c.coral} disabled={busy} onPress={onToss} />
        <Pressable accessibilityRole="button" onPress={onClose} disabled={busy} style={s.link}><Txt bold center>{t.notNow}</Txt></Pressable>
      </View>
    </View>
  );
}

export function Done({ count, bytes, message, canContinue, onNext, onHome, onBin }: {
  count: number; bytes: number; message?: string; canContinue: boolean; onNext: () => void; onHome: () => void; onBin: () => void;
}) {
  const scale = useSharedValue(0.6);
  useEffect(() => {
    scale.value = withSpring(1, { damping: 9, stiffness: 160 });
    buzz('party');
  }, [scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.done}>
        <Animated.View style={pop}>
          <Chunky color={count ? c.yellow : c.green} radius={40} depth={8} face={s.trophy}>
            <Icon name={count ? 'delete-empty' : 'heart'} size={56} />
            {count > 0 && <Txt bold size={44} center>{size(bytes)}</Txt>}
          </Chunky>
        </Animated.View>
        <Txt bold size={34} center accessibilityRole="header">{count ? t.tossedTitle : t.allKeptTitle}</Txt>
        <Txt size={18} center>{count ? t.tossedBody(count) : t.allKeptBody}</Txt>
        {message && <Txt center>{message}</Txt>}
        {count > 0 && <Txt center color={c.soft}>{t.tossedNote}</Txt>}
        <View style={[s.wide, { gap: 12, marginTop: 12 }]}>
          {canContinue && <Button title={t.next} icon="cards" onPress={onNext} />}
          {count > 0 && <Button title={t.goBin} icon="delete-outline" color={c.card} onPress={onBin} />}
          <Pressable accessibilityRole="button" onPress={onHome} style={s.link}><Txt bold center>{t.home}</Txt></Pressable>
        </View>
      </ScrollView>
      {count > 0 && <Confetti />}
    </View>
  );
}

export function Bin({ items, busy, message, now, onRestore, onDelete, onClose }: {
  items: BinItem[]; busy: boolean; message?: string; now: number;
  onRestore: (list: BinItem[]) => void; onDelete: (list: BinItem[]) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const chosen = useMemo(() => {
    const some = items.filter((b) => picked.has(b.id));
    return some.length ? some : items;
  }, [items, picked]);
  const some = items.some((b) => picked.has(b.id));
  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p);
    if (!n.delete(id)) n.add(id);
    return n;
  });
  return (
    <View style={{ flex: 1 }}>
      <Header title={t.binTitle} sub={t.binSub} onClose={onClose} />
      {items.length === 0 ? (
        <Notice icon="delete-empty-outline" title={t.binEmpty} body={message ?? t.binEmptyBody} />
      ) : (
        <>
          <FlatList
            data={items} keyExtractor={(b) => b.id} extraData={picked} numColumns={3} contentContainerStyle={s.grid} columnWrapperStyle={{ gap: 8 }}
            renderItem={({ item }) => (
              <Tile asset={item} selected={picked.has(item.id)} label={`${describe(item)}, ${t.days(daysLeft(item, now))}`} onPress={() => toggle(item.id)}>
                {picked.has(item.id) && <View style={[s.corner, { backgroundColor: c.yellow }]}><Icon name="check-bold" size={18} /></View>}
                <View style={s.days}><Txt bold size={12}>{t.days(daysLeft(item, now))}</Txt></View>
              </Tile>
            )}
          />
          <View style={s.footer}>
            {message && <Txt center accessibilityLiveRegion="polite">{message}</Txt>}
            <Button title={some ? t.restoreN(chosen.length) : t.restoreAll} icon="restore" color={c.green} disabled={busy} onPress={() => onRestore(chosen)} />
            <Button title={t.emptyAll(size(sumBytes(chosen)))} icon="delete-forever" color={c.card} disabled={busy} onPress={() => setAsking(true)} />
          </View>
        </>
      )}
      <Ask open={asking} title={t.emptyTitle2} body={t.emptyBody2(chosen.length)} yes={t.emptyYes} color={c.coral}
        onNo={() => setAsking(false)} onYes={() => { setAsking(false); onDelete(chosen); }} />
    </View>
  );
}

export function Ask({ open, title, body, yes, color = c.yellow, onYes, onNo }: {
  open: boolean; title: string; body?: string; yes: string; color?: string; onYes: () => void; onNo: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onNo} statusBarTranslucent navigationBarTranslucent>
      <View style={s.scrim}>
        <Chunky radius={28} style={{ width: '100%', maxWidth: 400 }} face={{ padding: 24, gap: 14 }}>
          <Txt bold size={22} center accessibilityRole="header">{title}</Txt>
          {body && <Txt center>{body}</Txt>}
          <Button title={yes} color={color} onPress={onYes} />
          <Pressable accessibilityRole="button" onPress={onNo} style={s.link}><Txt bold center>{t.cancel}</Txt></Pressable>
        </Chunky>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  welcome: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16, alignItems: 'center' },
  wide: { width: '100%', maxWidth: 360 },
  welcomeFooter: { padding: 24, paddingTop: 8, gap: 12, alignItems: 'center' },
  privacy: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: '#DDF7E8', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12 },
  demo: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, height: 220, width: '100%' },
  demoCard: { width: 136, height: 184, borderRadius: 24, borderWidth: 3, borderBottomWidth: 8, borderColor: c.ink, backgroundColor: c.sky, overflow: 'hidden', zIndex: 2 },
  demoBadge: { width: 56, height: 56, borderRadius: 28, borderWidth: 3, borderColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  sun: { position: 'absolute', top: 24, left: 22, width: 36, height: 36, borderRadius: 18, backgroundColor: c.yellow, borderWidth: 2.5, borderColor: c.ink },
  hill: { position: 'absolute', bottom: -60, left: -30, width: 140, height: 130, borderRadius: 70, backgroundColor: c.green, borderWidth: 2.5, borderColor: c.ink },
  hill2: { left: 50, bottom: -80, backgroundColor: c.purple },
  notice: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  badge: { position: 'absolute', top: -8, end: -8, minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 5, backgroundColor: c.yellow, borderWidth: 2, borderColor: c.ink, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', paddingVertical: 16, paddingHorizontal: 8, alignItems: 'center' },
  rule: { width: 2, height: 32, backgroundColor: c.line },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFE7A8', borderRadius: 16, paddingHorizontal: 16 },
  link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  quick: { flexDirection: 'row', alignItems: 'center', padding: 20, minHeight: 124 },
  fan: { width: 112, height: 84, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', direction: 'ltr' },
  fanCard: { position: 'absolute', width: 56, height: 76, borderRadius: 12, borderWidth: 2.5, borderColor: c.ink },
  trio: { flexDirection: 'row', gap: 10 },
  small: { padding: 10, gap: 14, minHeight: 112, justifyContent: 'space-between' },
  cover: { width: '100%', height: 96, borderBottomWidth: 2.5, borderColor: c.ink },
  track: { height: 8, borderRadius: 8, backgroundColor: c.line, overflow: 'hidden', marginTop: 4 },
  fill: { height: '100%', borderRadius: 8, backgroundColor: c.green },
  swipeTop: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12 },
  weight: { flexDirection: 'row', gap: 4, alignItems: 'center', minWidth: 76, justifyContent: 'flex-end' },
  deck: { flex: 1, marginHorizontal: 20, marginTop: 14, marginBottom: 40 },
  combo: { position: 'absolute', zIndex: 50, top: -6, alignSelf: 'center', flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: c.yellow, borderWidth: 3, borderColor: c.ink, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 6 },
  controls: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, paddingBottom: 14 },
  grid: { paddingHorizontal: 20, paddingBottom: 20, gap: 8 },
  tile: { flex: 1, maxWidth: '32%', aspectRatio: 1, borderRadius: 18, overflow: 'hidden', borderWidth: 2.5, borderColor: c.ink, backgroundColor: c.line },
  corner: { position: 'absolute', top: 6, end: 6, backgroundColor: c.green, borderRadius: 16, borderWidth: 2, borderColor: c.ink, padding: 4 },
  tag: { position: 'absolute', bottom: 6, start: 6, flexDirection: 'row', gap: 4, alignItems: 'center', backgroundColor: 'rgba(35,21,60,0.82)', borderRadius: 8, paddingHorizontal: 6 },
  days: { position: 'absolute', top: 6, start: 6, backgroundColor: c.card, borderRadius: 8, borderWidth: 1.5, borderColor: c.ink, paddingHorizontal: 6 },
  footer: { padding: 20, paddingTop: 14, gap: 10, borderTopWidth: 2.5, borderColor: c.ink, backgroundColor: c.bg },
  done: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  trophy: { paddingHorizontal: 40, paddingVertical: 28, alignItems: 'center', gap: 4 },
  scrim: { flex: 1, backgroundColor: 'rgba(35,21,60,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
});
