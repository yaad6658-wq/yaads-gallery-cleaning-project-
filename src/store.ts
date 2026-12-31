import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { emptySave } from './logic';
import type { Saved } from './types';

const KEY = 'tossy.v1';

export function useSaved() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const writing = useRef(Promise.resolve());

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => setSaved({ ...emptySave(), ...(raw ? JSON.parse(raw) : {}) }))
      .catch(() => setSaved(emptySave()));
  }, []);

  // Short delay so fast swiping doesn't rewrite the file on every card.
  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => {
      writing.current = writing.current.then(() => AsyncStorage.setItem(KEY, JSON.stringify(saved))).catch(() => {});
    }, 250);
    return () => clearTimeout(id);
  }, [saved]);

  const update = useCallback((fn: (s: Saved) => Saved) => setSaved((s) => (s ? fn(s) : s)), []);
  return [saved, update] as const;
}
