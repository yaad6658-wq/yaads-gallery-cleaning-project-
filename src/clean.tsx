import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { buzz } from './haptics';
import { size, t } from './i18n';
import { sumBytes } from './logic';
import { Ask, describe, pileName, s, Tile } from './screens';
import type { Asset, OpenGroup, Pile } from './types';
import { Button, c, Chunky, Header, Icon, Round, Txt } from './ui';
import { Viewer } from './Viewer';

// A second tap on the same spot must not decide about something that only just appeared.
const useSettled = (key: string) => {
  const since = useRef(0);
  useEffect(() => {
    since.current = Date.now();
  }, [key]);
  return (run: () => void) => () => {
    if (since.current && Date.now() - since.current > 500) run();
  };
};

/**
 * Goes through groups of identical or similar photos. `groups` always holds what is still open:
 * a decided group leaves the list by itself, and undoing brings it back.
 */
export function Groups({ groups, tossed, canUndo, onDecide, onUndo, onReview, onClose }: {
  groups: OpenGroup[]; tossed: number; canUndo: boolean; onDecide: (list: { keep: Asset[]; toss: Asset[] }[]) => void;
  onUndo: () => void; onReview: () => void; onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const group = groups[0];
  const settled = useSettled(group?.key ?? 'end');
  const same = groups.filter((g) => g.kind === 'same' && g.suggest.length);
  const spare = same.flatMap((g) => g.suggest);
  const plan = (g: OpenGroup) => {
    const out = new Set(g.suggest.map((a) => a.id));
    return { keep: g.items.filter((a) => !out.has(a.id)), toss: g.suggest };
  };
  const undo = canUndo && <Round icon="undo-variant" label={t.undoChoice} onPress={onUndo} size={48} />;
  const marked = tossed > 0 ? t.marked(tossed) : '';
  useEffect(() => {
    if (marked) AccessibilityInfo.announceForAccessibility(marked);
  }, [marked]);

  if (!group) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={t.groups} onClose={onClose} end={undo} />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, padding: 24 }}>
          <Icon name="check-decagram" size={72} color={c.green} />
          <Txt bold size={26} center>{t.groupsDone}</Txt>
          {!!marked && <Txt center color={c.soft}>{marked}</Txt>}
        </View>
        <View style={s.footer}>
          <Button title={tossed ? t.toReview : t.home} icon={tossed ? 'eye' : 'home'} onPress={settled(tossed ? onReview : onClose)} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <Header title={group.kind === 'same' ? t.sameTitle(group.items.length) : t.similarTitle(group.items.length)} sub={`${t.groupsToGo(groups.length)} ${marked || t.groupHelp}`} onClose={onClose} end={undo} />
      <One key={group.key + group.items.length} group={group} guard={settled} onApply={(keep, toss) => {
        buzz(toss.length ? 'toss' : 'keep');
        onDecide([{ keep, toss }]);
      }} all={same.length > 1 && group === same[0] ? { title: t.allSame(same.length, spare.length), run: () => setAsking(true) } : undefined} />
      <Ask open={asking} title={t.allSameTitle(spare.length)} body={t.allSameBody} yes={t.tossN(spare.length, size(sumBytes(spare)))} onNo={() => setAsking(false)}
        onYes={() => {
          setAsking(false);
          buzz('toss');
          onDecide(same.map(plan));
        }} />
    </View>
  );
}

function One({ group, all, guard, onApply }: {
  group: OpenGroup; all?: { title: string; run: () => void }; guard: (run: () => void) => () => void; onApply: (keep: Asset[], toss: Asset[]) => void;
}) {
  const [out, setOut] = useState(() => new Set(group.suggest.map((a) => a.id)));
  const [shownId, setShown] = useState(group.items[0].id);
  const [zoom, setZoom] = useState<Asset | null>(null);
  const [note, setNote] = useState(false);
  const shown = group.items.find((a) => a.id === shownId) ?? group.items[0];
  const keep = group.items.filter((a) => !out.has(a.id));
  const toss = group.items.filter((a) => out.has(a.id));
  const total = size(sumBytes(toss));
  const toggle = (a: Asset) => {
    setShown(a.id);
    // Identical copies: losing all of them loses the photo, and that's never what "duplicates" is about.
    if (group.kind === 'same' && !out.has(a.id) && keep.length === 1) {
      setNote(true);
      AccessibilityInfo.announceForAccessibility(t.keepOne);
      return;
    }
    setNote(false);
    buzz('tick');
    setOut((o) => {
      const n = new Set(o);
      if (!n.delete(a.id)) n.add(a.id);
      return n;
    });
  };
  const goes = out.has(shown.id);
  const name = (a: Asset) => [t.photoOf(group.items.indexOf(a) + 1, group.items.length), a === group.items[0] ? t.best : '', a.favorite ? t.favorite : ''].filter(Boolean).join(', ');
  return (
    <>
      <View style={[s.hero, { borderColor: goes ? c.pink : c.green }]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={`${t.view}: ${name(shown)}`} onPress={() => setZoom(shown)}>
          <Image source={{ uri: shown.uri }} style={StyleSheet.absoluteFill} contentFit="contain" recyclingKey={shown.id} accessible={false} />
          <View style={s.zoomHint}><Icon name="magnify-plus-outline" size={22} color="#fff" /></View>
        </Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: !goes }} accessibilityLabel={`${name(shown)}, ${goes ? t.willToss : t.willKeep}`} onPress={() => toggle(shown)}
          style={[s.pill, { backgroundColor: goes ? c.pink : c.green }]}>
          <Icon name={goes ? 'delete' : 'heart'} size={18} color={c.ink} />
          <Txt bold size={15} color={c.ink}>{`${goes ? t.willToss : t.willKeep}${shown === group.items[0] ? ` · ${t.best}` : ''}`}</Txt>
          <Icon name="swap-horizontal" size={18} color={c.ink} />
        </Pressable>
      </View>
      <FlatList horizontal data={group.items} keyExtractor={(a) => a.id} extraData={[out, shownId]} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={s.strip2} showsHorizontalScrollIndicator={false}
        renderItem={({ item }) => {
          const gone = out.has(item.id);
          return (
            <View style={{ width: 104 }}>
              <Tile asset={item} selected={item === shown} label={`${t.show}: ${name(item)}, ${gone ? t.willToss : t.willKeep}`} onPress={() => setShown(item.id)}>
                {gone && <View style={s.fade} />}
              </Tile>
              <Pressable accessibilityRole="switch" accessibilityState={{ checked: !gone }} accessibilityLabel={`${name(item)}, ${gone ? t.willToss : t.willKeep}`} onPress={() => toggle(item)} style={s.save}>
                <View style={[s.corner, { top: 8, end: 8, backgroundColor: gone ? c.pink : c.green }]}><Icon name={gone ? 'delete' : 'heart'} size={18} color={c.ink} /></View>
              </Pressable>
            </View>
          );
        }} />
      <View style={s.footer}>
        {note && <Txt center>{t.keepOne}</Txt>}
        <Button title={!toss.length ? t.keepAll : keep.length ? t.keepToss(keep.length, toss.length, total) : t.tossAllN(toss.length, total)} icon={toss.length ? 'delete' : 'heart'} onPress={guard(() => onApply(keep, toss))} />
        {all && <Button title={all.title} icon="lightning-bolt" color={c.card} onPress={guard(all.run)} />}
        {toss.length > 0 && <Pressable accessibilityRole="button" onPress={guard(() => onApply(group.items, []))} style={s.link}><Txt bold center>{t.keepAll}</Txt></Pressable>}
      </View>
      <Viewer asset={zoom} onClose={() => setZoom(null)} />
    </>
  );
}

const MONTH = 30 * 86_400_000;

/** For obvious junk: choose many at once. Nothing is ever selected in advance. */
export function Grid({ pile, items, onDecide, onSwipe, onClose }: {
  pile: Pile; items: Asset[]; onDecide: (keep: Asset[], toss: Asset[]) => void; onSwipe: () => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState<Asset | null>(null);
  const [note, setNote] = useState('');
  const chosen = useMemo(() => items.filter((a) => picked.has(a.id)), [items, picked]);
  // Favourites can be picked one by one, but never in bulk.
  const all = useMemo(() => items.filter((a) => !a.favorite), [items]);
  const old = useMemo(() => (pile.kind === 'screenshots' ? all.filter((a) => a.date < Date.now() - MONTH) : []), [all, pile.kind]);
  const add = (list: Asset[]) => {
    setNote('');
    setPicked((p) => new Set([...p, ...list.map((a) => a.id)]));
  };
  const clear = () => {
    setPicked(new Set());
    setNote(t.cleared);
    AccessibilityInfo.announceForAccessibility(t.cleared);
  };
  const toggle = (id: string) => {
    setNote('');
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  };
  const any = chosen.length > 0;
  // Leaving with a selection only drops the selection, so a long one isn't lost by surprise.
  const leave = any ? clear : onClose;
  const latest = useRef(leave);
  latest.current = leave;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();
      return true;
    });
    return () => sub.remove();
  }, []);
  const blurry = pile.kind === 'blurry';
  const columns = blurry ? 2 : 3; // Bigger, because softness can't be judged on a tiny picture
  return (
    <View style={{ flex: 1 }}>
      <Header title={blurry ? t.blurryShort : pileName(pile)} sub={blurry ? t.blurryNote : t.gridSub} onClose={leave} />
      <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={s.chips} showsHorizontalScrollIndicator={false}>
        {any && <Chip title={t.clear} icon="close" onPress={clear} />}
        {old.length > 0 && <Chip title={`${t.selectOld} (${old.length})`} on={old.every((a) => picked.has(a.id))} onPress={() => add(old)} />}
        {!blurry && all.length > 0 && <Chip title={t.selectAll} on={all.every((a) => picked.has(a.id))} onPress={() => add(all)} />}
        {!any && <Chip title={t.swipeMode} icon="cards" onPress={onSwipe} />}
        {blurry && all.length > 0 && <Chip title={t.selectAll} on={all.every((a) => picked.has(a.id))} onPress={() => add(all)} />}
      </ScrollView>
      <FlatList data={items} keyExtractor={(a) => a.id} extraData={picked} numColumns={columns} contentContainerStyle={s.grid} columnWrapperStyle={{ gap: 8 }} initialNumToRender={18} windowSize={7}
        renderItem={({ item }) => {
          const on = picked.has(item.id);
          return (
            <View style={{ flex: 1, maxWidth: blurry ? '49%' : '32%' }}>
              <Tile asset={item} selected={on} label={describe(item)} onPress={() => toggle(item.id)} onLongPress={() => setZoom(item)}>
                {on && <View style={[s.corner, { backgroundColor: c.pink }]}><Icon name="delete" size={18} color={c.ink} /></View>}
              </Tile>
              {blurry && (
                <Pressable accessibilityRole="button" accessibilityLabel={`${t.view}: ${describe(item)}`} onPress={() => setZoom(item)} style={s.look}>
                  <View style={[s.zoomHint, { bottom: 8, end: 8, padding: 5 }]}><Icon name="magnify-plus-outline" size={22} color="#fff" /></View>
                </Pressable>
              )}
            </View>
          );
        }} />
      <View style={s.footer}>
        {!!note && <Txt center>{note}</Txt>}
        {blurry && !any ? <Button title={t.keepAll} icon="heart" color={c.green} onPress={() => onDecide(items, [])} />
          : <Button title={t.selectN(chosen.length, size(sumBytes(chosen)))} icon="delete" disabled={!any} onPress={() => onDecide([], chosen)} />}
        {blurry && any && chosen.length < items.length && (
          <Pressable accessibilityRole="button" onPress={() => onDecide(items.filter((a) => !picked.has(a.id)), chosen)} style={s.link}><Txt bold center>{t.tossKeepRest}</Txt></Pressable>
        )}
      </View>
      <Viewer asset={zoom} onClose={() => setZoom(null)} />
    </View>
  );
}

const Chip = ({ title, icon, on, onPress }: { title: string; icon?: 'close' | 'cards'; on?: boolean; onPress: () => void }) => (
  <Chunky radius={16} depth={3} color={on ? c.orange : c.card} onPress={onPress} label={title} face={{ minHeight: 45, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 16 }}>
    {icon && <Icon name={icon} size={18} />}<Txt bold size={15}>{title}</Txt>
  </Chunky>
);
