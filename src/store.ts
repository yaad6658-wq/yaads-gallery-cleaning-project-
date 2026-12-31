import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { emptySave } from './logic';
import type { Saved } from './types';

// Android can't read back a stored value over about 2 MB, so the save is split across several keys.
const KEY = 'tossy.v1';
const PART = 400_000;
const partKey = (i: number) => (i ? `${KEY}.${i}` : KEY);

async function read(): Promise<Saved> {
  const count = Number((await AsyncStorage.getItem(`${KEY}.count`)) ?? 0);
  if (!count) return emptySave();
  let raw = '';
  for (let i = 0; i < count; i++) raw += (await AsyncStorage.getItem(partKey(i))) ?? '';
  return { ...emptySave(), ...JSON.parse(raw) };
}

// multiSet is one transaction: either the whole save lands or none of it.
function write(saved: Saved) {
  const raw = JSON.stringify(saved);
  const pairs: [string, string][] = [];
  for (let i = 0; i * PART < raw.length; i++) pairs.push([partKey(i), raw.slice(i * PART, (i + 1) * PART)]);
  return AsyncStorage.multiSet([...pairs, [`${KEY}.count`, String(pairs.length)]]);
}

export function useSaved() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [failed, setFailed] = useState(false);
  const writing = useRef<Promise<void>>(Promise.resolve());
  const lastBin = useRef<Saved['bin'] | null>(null);

  // On a read error nothing is loaded, so nothing can be written over the real data.
  const load = useCallback(() => {
    setFailed(false);
    read().then(setSaved, () => setFailed(true));
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    if (!saved) return;
    const save = () => {
      writing.current = writing.current.then(() => write(saved)).catch(() => {});
    };
    // Bin changes are saved at once. Swipes wait a moment so fast swiping doesn't write on every card.
    if (lastBin.current !== saved.bin) {
      lastBin.current = saved.bin;
      save();
      return;
    }
    const id = setTimeout(save, 250);
    return () => clearTimeout(id);
  }, [saved]);

  const update = useCallback((fn: (s: Saved) => Saved) => setSaved((s) => (s ? fn(s) : s)), []);
  return [saved, update, failed, load] as const;
}
