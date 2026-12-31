import { useEffect, useRef, useState } from 'react';
import * as library from './library';
import { digestCandidates, findGroups, findUnclear, parsePrint } from './similar';
import { readJson, writeJson } from './store';
import type { Asset, Group, Print } from './types';

const KEY = 'tossy.analysis.v1';
const BATCH = 24;
const SAVE_EVERY = 1200;

// [file change time, result]. A null result means the file couldn't be read, so it isn't tried on every launch.
type Cache = { prints: Record<string, [number, library.PrintRow | null]>; digests: Record<string, [number, string | null]> };
export type Findings = { groups: Group[]; unclear: Asset[]; progress: number };

const nap = () => new Promise<void>((done) => setTimeout(done, 0));
const stamp = (list: Asset[]) => list.map((a) => `${a.id}:${a.modified}`).join();

/**
 * Looks through the library in small batches while `idle`, and picks up where it stopped next time.
 * Nothing runs during swiping, and results are only worked out again when the library or the analysis changed.
 */
export function useAnalysis(assets: Asset[] | null, complete: boolean, idle: boolean): Findings {
  const cache = useRef<Cache | null>(null);
  const parsed = useRef(new Map<string, [number, Print]>());
  const done = useRef(''); // The library and results the current findings were made from
  const version = useRef(0);
  const [found, setFound] = useState<Findings>({ groups: [], unclear: [], progress: 0 });

  useEffect(() => {
    if (!assets || !idle) return;
    let stop = false;
    const contents = stamp(assets);

    const compare = async () => {
      const key = `${version.current}|${contents}`;
      if (done.current === key) return;
      const { prints, digests } = cache.current!;
      let since = Date.now();
      // Give the screen a turn every few milliseconds, because a big library takes a while to compare.
      const breath = async () => {
        if (Date.now() - since > 10) {
          await nap();
          since = Date.now();
        }
        return stop;
      };
      const fresh = new Map<string, Print>();
      const sums = new Map<string, string>();
      for (let i = 0; i < assets.length; i++) {
        if (i % 100 === 0 && (await breath())) return;
        const a = assets[i];
        const p = prints[a.id];
        if (p?.[1] && p[0] === a.modified) {
          const old = parsed.current.get(a.id);
          const print = old?.[0] === a.modified ? old[1] : parsePrint(p[1])!;
          parsed.current.set(a.id, [a.modified, print]);
          fresh.set(a.id, print);
        }
        const d = digests[a.id];
        if (d?.[1] && d[0] === a.modified) sums.set(a.id, d[1]);
      }
      const groups = await findGroups(assets, sums, fresh, breath);
      if (!groups || stop) return;
      done.current = key;
      const unclear = findUnclear(assets, fresh);
      setFound((f) => ({ ...f, groups, unclear }));
    };

    const run = async () => {
      if (!cache.current) {
        // This is only a cache: if it can't be read, the photos are simply looked at again.
        const old = (await readJson<Cache>(KEY).catch(() => null)) ?? { prints: {}, digests: {} };
        // A file that couldn't be read last time gets another chance on each launch.
        for (const part of [old.prints, old.digests]) for (const id in part) if (!part[id][1]) delete part[id];
        cache.current = old;
      }
      const { prints, digests } = cache.current;
      const photos = assets.filter((a) => !a.video);
      const newPrints = photos.filter((a) => prints[a.id]?.[0] !== a.modified);
      const newDigests = digestCandidates(assets).filter((a) => digests[a.id]?.[0] !== a.modified);
      const total = photos.length + newDigests.length;
      let left = newPrints.length + newDigests.length;
      let unsaved = 0;
      const save = async () => {
        unsaved = 0;
        // With partial access a missing photo may just be hidden, so its result is kept.
        if (complete) {
          const live = new Set(assets.map((a) => a.id));
          for (const part of [prints, digests]) for (const id in part) if (!live.has(id)) delete part[id];
          for (const id of parsed.current.keys()) if (!live.has(id)) parsed.current.delete(id);
        }
        await writeJson(KEY, cache.current).catch(() => {});
      };
      const step = (n: number) => {
        left -= n;
        unsaved += n;
        if (n) version.current++;
        const progress = total ? 1 - left / total : 1;
        setFound((f) => (f.progress === progress ? f : { ...f, progress }));
      };
      step(0);
      if (left < total) await compare();
      // Identical files first: they are quick to find and the easiest win.
      for (let i = 0; i < newDigests.length && !stop; i += BATCH) {
        const part = newDigests.slice(i, i + BATCH);
        const rows = await library.digests(part.map((a) => a.uri));
        part.forEach((a, j) => (digests[a.id] = [a.modified, rows[j]]));
        step(part.length);
      }
      if (newDigests.length && !stop) await compare();
      for (let i = 0; i < newPrints.length && !stop; i += BATCH) {
        const part = newPrints.slice(i, i + BATCH);
        const rows = await library.fingerprints(part.map((a) => a.uri));
        part.forEach((a, j) => (prints[a.id] = [a.modified, rows[j]]));
        step(part.length);
        if (unsaved >= SAVE_EVERY) {
          await save();
          await compare();
        }
      }
      if (unsaved) await save();
      if (!stop) await compare();
    };
    run().catch(() => {}); // Finding duplicates is a bonus; the rest of the app works without it.
    return () => {
      stop = true;
    };
  }, [assets, complete, idle]);

  return found;
}
