import type { Asset, Group, OpenGroup, Print } from './types.ts';

const MINUTE = 60_000;
const BURST_GAP = 2 * MINUTE;
// Out of 256 bits. A resized or re-sent copy differs by a handful; two frames of one moment by a few dozen.
const COPY_BITS = 10;
const BURST_BITS = 40;
const BURST_SPAN_BITS = 56;
// Only suggest tossing a frame that is really close to the one that stays.
const SUGGEST_BITS = 24;
// Dark or blank pictures have no pattern to compare, so any two of them would look alike.
const MIN_CONTRAST = 8;

// Measured on real photos: sharp ones score 80 and up, visibly blurred ones nearly always under 20.
const SHARP_ENOUGH = 20;
const TOO_DARK = 14;
// Fireworks or a moon are dark on average but full of crisp detail.
const CRISP = 80;

/** Blurred, blank or almost black photos, worst first. Favourites and screenshots are never suggested. */
export function findUnclear(assets: Asset[], prints: Map<string, Print>): Asset[] {
  const bad = (p?: Print) => !!p && (p.sharp < SHARP_ENOUGH || (p.sharp < CRISP && Math.max(...p.rgb) < TOO_DARK));
  return assets
    .filter((a) => !a.video && !a.favorite && !isScreenshot(a) && bad(prints.get(a.id)))
    .sort((a, b) => prints.get(a.id)!.sharp - prints.get(b.id)!.sharp);
}

export const isScreenshot = (a: Asset) => /screenshot|screen_?record/i.test(a.path);

export function parsePrint(row: [string, number, number, number, number, number] | null): Print | null {
  if (!row) return null;
  const words = new Uint32Array(8);
  for (let i = 0; i < 8; i++) words[i] = parseInt(row[0].slice(i * 8, i * 8 + 8), 16);
  return { words, sharp: row[1], contrast: row[2], rgb: [row[3], row[4], row[5]] };
}

function bits(n: number) {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
export function distance(a: Print, b: Print) {
  let d = 0;
  for (let i = 0; i < 8; i++) d += bits(a.words[i] ^ b.words[i]);
  return d;
}
const colorGap = (a: Print, b: Print) => Math.max(...a.rgb.map((v, i) => Math.abs(v - b.rgb[i])));
const sameShape = (a: Asset, b: Asset) => {
  const ra = a.width / a.height;
  const rb = b.width / b.height;
  // Some apps store a rotated size, so either orientation counts.
  return Math.abs(ra - rb) < 0.03 * ra || Math.abs(ra - 1 / rb) < 0.03 * ra;
};

/** Only files of the same type and size can be byte-for-byte equal, so only those are worth reading in full. */
export function digestCandidates(assets: Asset[]): Asset[] {
  const count = new Map<string, number>();
  const key = (a: Asset) => `${a.video}:${a.bytes}`;
  for (const a of assets) if (a.bytes > 0) count.set(key(a), (count.get(key(a)) ?? 0) + 1);
  return assets.filter((a) => (count.get(key(a)) ?? 0) > 1);
}

/** The best one first: favourite, then resolution, sharpness, and being the camera's original. */
export function rank(items: Asset[], prints: Map<string, Print>): Asset[] {
  const pixels = Math.max(1, ...items.map((a) => a.width * a.height));
  const sharp = Math.max(1, ...items.map((a) => prints.get(a.id)?.sharp ?? 0));
  const bytes = Math.max(1, ...items.map((a) => a.bytes));
  const score = (a: Asset) =>
    (a.favorite ? 1000 : 0) + (40 * a.width * a.height) / pixels + (40 * (prints.get(a.id)?.sharp ?? 0)) / sharp +
    (/^DCIM\/Camera/i.test(a.path) ? 10 : 0) + (5 * a.bytes) / bytes;
  return [...items].sort((a, b) => score(b) - score(a) || a.date - b.date || (a.id < b.id ? -1 : 1));
}

const groupKey = (items: Asset[]) => items.map((a) => a.id).sort().join(',');

/** Lets the caller keep the app responsive: called often, may pause, returns true to give up. */
export type Breath = () => Promise<boolean> | boolean;

/** Finds every group in the library. Slow on big libraries, and independent of what was decided so far. */
export async function findGroups(assets: Asset[], digests: Map<string, string>, prints: Map<string, Print>, breath: Breath = () => false): Promise<Group[] | null> {
  const make = (kind: Group['kind'], list: Asset[]): Group => ({ key: groupKey(list), kind, items: rank(list, prints), prints });

  const byDigest = new Map<string, Asset[]>();
  for (const a of assets) {
    const d = digests.get(a.id);
    if (!d) continue;
    const list = byDigest.get(`${a.bytes}:${d}`);
    if (list) list.push(a);
    else byDigest.set(`${a.bytes}:${d}`, [a]);
  }
  const same = [...byDigest.values()].filter((l) => l.length > 1).map((l) => make('same', l));

  // One picture stands in for each set of identical files, so the same decision is never asked twice.
  const spare = new Set(same.flatMap((g) => g.items.slice(1).map((a) => a.id)));
  const photos = assets
    .filter((a) => !a.video && !spare.has(a.id) && !isScreenshot(a) && (prints.get(a.id)?.contrast ?? 0) >= MIN_CONTRAST)
    .sort((a, b) => a.date - b.date);
  const print = photos.map((a) => prints.get(a.id)!);
  const parent = photos.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const join = (a: number, b: number) => (parent[root(b)] = root(a));

  // Bursts: compared with the previous frame and with the first, so a slow pan doesn't chain into one huge group.
  let first = 0;
  for (let i = 1; i < photos.length; i++) {
    const near = photos[i].date - photos[i - 1].date <= BURST_GAP && distance(print[i], print[i - 1]) <= BURST_BITS &&
      distance(print[i], print[first]) <= BURST_SPAN_BITS && colorGap(print[i], print[i - 1]) <= 30;
    if (near) join(first, i);
    else first = i;
  }

  // Re-saved copies from any date. Two hashes 10 bits apart must agree on at least 6 of their 16 slices,
  // so comparing only photos that share a slice finds every copy without checking every pair.
  for (let band = 0; band < 16; band++) {
    const buckets = new Map<number, number[]>();
    for (let i = 0; i < photos.length; i++) {
      if (i % 200 === 0 && (await breath())) return null;
      const slice = (print[i].words[band >> 1] >>> (band & 1 ? 0 : 16)) & 0xffff;
      const list = buckets.get(slice);
      if (!list) buckets.set(slice, [i]);
      // Very common slices (plain skies, white pages) carry no information; the other slices still catch real copies.
      else if (list.length < 40) {
        for (const j of list) {
          if (root(i) !== root(j) && distance(print[i], print[j]) <= COPY_BITS && colorGap(print[i], print[j]) <= 12 && sameShape(photos[i], photos[j])) join(j, i);
        }
        list.push(i);
      }
    }
  }

  const clusters = new Map<number, Asset[]>();
  photos.forEach((a, i) => {
    const list = clusters.get(root(i));
    if (list) list.push(a);
    else clusters.set(root(i), [a]);
  });
  const similar: Group[] = [];
  for (const list of clusters.values()) {
    // Many small steps can chain far apart, so everything must also resemble the best one directly.
    for (let rest = rank(list, prints); rest.length > 1; ) {
      const best = prints.get(rest[0].id)!;
      const near = rest.filter((a) => distance(best, prints.get(a.id)!) <= BURST_SPAN_BITS);
      if (near.length > 1) similar.push(make('similar', near));
      const taken = new Set(near);
      rest = rest.filter((a) => !taken.has(a));
    }
  }
  return [...same, ...similar];
}

/**
 * What is still worth asking, given the photos that exist and the decisions made up to this moment.
 * A photo the person already chose to keep is never suggested for tossing, and always counts as the one that stays.
 */
export function openGroups(groups: Group[], live: Set<string>, pending: Set<string>, kept: Set<string>): OpenGroup[] {
  const open = groups.flatMap((g): OpenGroup[] => {
    const items = g.items.filter((a) => live.has(a.id) && !pending.has(a.id));
    if (items.length < 2 || items.every((a) => kept.has(a.id))) return [];
    const mine = items.findIndex((a) => kept.has(a.id));
    const ordered = g.kind === 'same' && mine > 0 ? [items[mine], ...items.filter((_, i) => i !== mine)] : items;
    const at = g.kind === 'same' ? 0 : Math.max(0, mine);
    const stays = g.prints.get(ordered[at].id);
    const suggest = ordered.slice(at + 1).filter((a) => !a.favorite && !kept.has(a.id) &&
      (g.kind === 'same' || (!!stays && distance(stays, g.prints.get(a.id)!) <= SUGGEST_BITS)));
    // Something already stays and nothing is clearly spare: not worth interrupting for.
    if (mine >= 0 && !suggest.length) return [];
    return [{ key: g.key, kind: g.kind, items: ordered, suggest }];
  });
  const weight = (g: OpenGroup) => g.suggest.reduce((n, a) => n + a.bytes, 0);
  return open.sort((a, b) => Number(b.kind === 'same') - Number(a.kind === 'same') || weight(b) - weight(a));
}
