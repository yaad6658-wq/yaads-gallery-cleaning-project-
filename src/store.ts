import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { emptySave } from './logic';
import type { Saved } from './types';

// Android can't read back a stored value over about 2 MB, so the save is split across several keys.
const PART = 400_000;
const partKey = (key: string, i: number) => (i ? `${key}.${i}` : key);

export async function readJson<T>(key: string): Promise<T | null> {
  const count = Number((await AsyncStorage.getItem(`${key}.count`)) ?? 0);
  if (!count) return null;
  let raw = '';
  for (let i = 0; i < count; i++) raw += (await AsyncStorage.getItem(partKey(key, i))) ?? '';
  return JSON.parse(raw) as T;
}

// multiSet is one transaction: either the whole save lands or none of it.
export function writeJson(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  const pairs: [string, string][] = [];
  for (let i = 0; i * PART < raw.length; i++) pairs.push([partKey(key, i), raw.slice(i * PART, (i + 1) * PART)]);
  return AsyncStorage.multiSet([...pairs, [`${key}.count`, String(pairs.length)]]);
}

const KEY = 'tossy.v1';
const read = async (): Promise<Saved> => ({ ...emptySave(), ...(await readJson<Saved>(KEY)) });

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
      writing.current = writing.current.then(() => writeJson(KEY, saved)).catch(() => {});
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
