import { Fredoka_400Regular } from '@expo-google-fonts/fredoka/400Regular';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, Platform, ToastAndroid, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { hebrew, t } from './src/i18n';
import * as library from './src/library';
import { buildPiles, chunk, decide, deletable, leaveBin, moveToBin, nextRound, reconcile, rescue, undecide } from './src/logic';
import { Ask, Bin, Done, Home, Notice, pileName, Review, Swipe, Welcome } from './src/screens';
import { useSaved } from './src/store';
import type { Access, Asset, BinItem, Pile, Saved, Scan } from './src/types';
import { Button, c } from './src/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Android refuses requests with more than 2,000 items; smaller batches also keep its dialog quick.
const BATCH = 500;

type Screen =
  | { name: 'home' }
  | { name: 'swipe'; round: Asset[]; pile: Pile }
  | { name: 'review'; pile?: Pile }
  | { name: 'done'; count: number; bytes: number; pile?: Pile; message?: string }
  | { name: 'bin' };

export default function App() {
  const [fonts, fontError] = useFonts({ Fredoka_400Regular, Fredoka_600SemiBold });
  const [saved, update, storeFailed, reload] = useSaved();
  const [access, setAccess] = useState<Access | null>(null);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [again, setAgain] = useState<Pile | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const busyRef = useRef(false);
  const lastBack = useRef(0);

  const refresh = useCallback(async (level: Access) => {
    try {
      const scan = await library.scan();
      setAssets(scan.live);
      setFailed(false);
      update((s) => reconcile(s, scan, level === 'full', Date.now()));
    } catch {
      setFailed(true);
    }
  }, [update]);

  const loaded = saved !== null;
  const sync = useCallback(async () => {
    const level = await library.checkAccess();
    setAccess((old) => (level === 'none' && old === 'blocked' ? old : level));
    if (level !== 'none') await refresh(level);
  }, [refresh]);

  useEffect(() => {
    if (!loaded) return;
    sync();
    // Photos may have changed while the app was in the background.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !busyRef.current) sync();
    });
    return () => sub.remove();
  }, [loaded, sync]);

  const ready = (fonts || !!fontError) && (storeFailed || (loaded && access !== null));
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  const go = useCallback((next: Screen) => {
    setMessage(undefined);
    setScreen(next);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen.name === 'home') return false;
      // A swipe that starts at the screen edge also triggers Back, so a round needs it twice.
      if (screen.name === 'swipe' && Date.now() - lastBack.current > 2000) {
        lastBack.current = Date.now();
        ToastAndroid.show(t.backAgain, ToastAndroid.SHORT);
        return true;
      }
      if (!busyRef.current) go({ name: 'home' });
      return true;
    });
    return () => sub.remove();
  }, [screen.name, go]);

  const decided = useMemo(() => new Set([...(saved?.kept ?? []), ...(saved?.pending ?? [])]), [saved?.kept, saved?.pending]);
  const liveIds = useMemo(() => new Set(assets?.map((a) => a.id)), [assets]);
  const onHome = screen.name === 'home';
  const piles = useMemo(() => (onHome && assets ? buildPiles(assets, decided) : null), [onHome, assets, decided]);
  const pending = useMemo(() => {
    const ids = new Set(saved?.pending);
    return (assets ?? []).filter((a) => ids.has(a.id));
  }, [assets, saved?.pending]);

  if (!ready || (!saved && !storeFailed)) return null;

  const start = (pile: Pile, seen = decided) => {
    const round = nextRound({ ...pile, assets: pile.assets.filter((a) => liveIds.has(a.id)) }, seen);
    if (round.length) go({ name: 'swipe', round, pile });
    else if (pile.assets.length) setAgain(pile);
    else go({ name: 'home' });
  };

  /** Runs one of Android's confirmation dialogs and reports what truly happened by looking at the library again. */
  const act = async <T extends Asset>(items: T[], run: (uris: string[]) => Promise<boolean>) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setMessage(undefined);
    const accepted: T[] = [];
    let error = false;
    try {
      for (const part of chunk(items, BATCH)) {
        if (!(await run(part.map((a) => a.uri)))) break;
        accepted.push(...part);
      }
    } catch {
      error = true;
    }
    let scan: Scan | null = null;
    try {
      scan = await library.scan();
      setAssets(scan.live);
    } catch {
      // Fall back to trusting the dialog result.
    }
    busyRef.current = false;
    setBusy(false);
    const live = scan && new Set(scan.live.map((a) => a.id));
    return { accepted, error, isLive: (a: Asset) => live?.has(a.id) };
  };

  const tossAll = async (pile?: Pile) => {
    const r = await act(pending, library.trash);
    if (!r) return;
    const gone = r.accepted.filter((a) => !r.isLive(a));
    if (gone.length) update((s) => moveToBin(s, gone, Date.now()));
    if (!gone.length) return setMessage(r.error || r.accepted.length ? t.failed : t.declined);
    const left = pending.length - gone.length;
    go({ name: 'done', count: gone.length, bytes: gone.reduce((n, a) => n + a.bytes, 0), pile, message: left ? t.partlyTossed(left) : undefined });
  };

  const restore = async (items: BinItem[]) => {
    const r = await act(items, library.restore);
    if (!r) return;
    const back = r.accepted.filter((a) => r.isLive(a) !== false);
    if (back.length) update((s) => leaveBin(s, back, true));
    setMessage(back.length < r.accepted.length || r.error ? t.notBack : back.length ? t.restored : undefined);
  };

  const deleteForever = async (items: BinItem[]) => {
    if (busyRef.current) return;
    // Look first: something restored from another app is a live photo again and must not be touched.
    let safe: BinItem[];
    try {
      const scan = await library.scan();
      safe = deletable(items, scan, access === 'full');
      update((s) => reconcile(s, scan, access === 'full', Date.now()));
    } catch {
      return setMessage(t.failed);
    }
    if (!safe.length) return setMessage(access === 'full' ? undefined : t.cantDelete);
    const r = await act(safe, library.deleteForever);
    if (!r) return;
    if (r.accepted.length) update((s) => leaveBin(s, r.accepted, false));
    setMessage(r.accepted.length ? t.gone : r.error ? t.failed : undefined);
  };

  const allow = async (more = false) => {
    const level = await library.requestAccess();
    setAccess(level);
    if (level === 'full' || level === 'partial') await refresh(level);
    if (more && level === 'partial') Linking.openSettings();
  };

  const body = (saved: Saved) => {
    if (access === 'none' || access === 'blocked') return <Welcome access={access} onAllow={() => allow()} />;
    if (failed && !assets) return <Notice icon="alert-circle-outline" title={t.scanError}><Button title={t.retry} onPress={sync} /></Notice>;
    if (!assets) return <Notice title={t.loading} />;
    switch (screen.name) {
      case 'swipe':
        return (
          <Swipe key={screen.round[0].id} round={screen.round}
            onDecide={(id, dir) => update((s) => decide(s, id, dir, Date.now()))}
            onUndo={(id) => update((s) => undecide(s, id))}
            onClose={() => go({ name: 'home' })}
            onFinish={() => go(pending.length ? { name: 'review', pile: screen.pile } : { name: 'done', count: 0, bytes: 0, pile: screen.pile })} />
        );
      case 'review':
        return (
          <Review items={pending} busy={busy} message={message} onToss={() => tossAll(screen.pile)} onClose={() => go({ name: 'home' })}
            onRescue={(a) => {
              update((s) => rescue(s, a.id));
              if (pending.length === 1) go({ name: 'done', count: 0, bytes: 0, pile: screen.pile });
              else setMessage(t.saved);
            }} />
        );
      case 'done': {
        const pile = screen.pile;
        const more = !!pile && pile.assets.some((a) => !decided.has(a.id) && liveIds.has(a.id));
        return <Done count={screen.count} bytes={screen.bytes} message={screen.message} canContinue={more}
          onNext={() => pile && start(pile)} onHome={() => go({ name: 'home' })} onBin={() => go({ name: 'bin' })} />;
      }
      case 'bin':
        return <Bin items={saved.bin} busy={busy} message={message} now={Date.now()} onRestore={restore} onDelete={deleteForever} onClose={() => go({ name: 'home' })} />;
      default:
        return piles && <Home saved={saved} waiting={pending.length} piles={piles} access={access!} now={Date.now()} onPile={(p) => start(p)}
          onReview={() => go({ name: 'review' })} onBin={() => go({ name: 'bin' })} onAllowAll={() => allow(true)} />;
    }
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <SafeAreaView style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ flex: 1, width: '100%', maxWidth: 560, direction: hebrew ? 'rtl' : 'ltr' }} {...(Platform.OS === 'web' ? { dir: hebrew ? 'rtl' : 'ltr' } : null)}>
            {saved ? body(saved) : <Notice icon="alert-circle-outline" title={t.storeError}><Button title={t.retry} onPress={reload} /></Notice>}
            <Ask open={!!again} title={again ? t.again(pileName(again)) : ''} yes={t.againYes} onNo={() => setAgain(null)}
              onYes={() => {
                const pile = again!;
                setAgain(null);
                // Going again forgets "keep" for this pile only. Items already marked for tossing stay marked.
                const ids = new Set(pile.assets.map((a) => a.id));
                const waiting = new Set(saved?.pending);
                if (pile.assets.every((a) => waiting.has(a.id))) return go({ name: 'review' });
                update((s) => ({ ...s, kept: s.kept.filter((x) => !ids.has(x)) }));
                start(pile, new Set([...decided].filter((x) => !ids.has(x) || waiting.has(x))));
              }} />
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
