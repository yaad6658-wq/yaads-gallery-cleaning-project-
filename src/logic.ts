import type { Asset, BinItem, Dir, Pile, PileKind, Saved, Scan } from './types.ts';

export const ROUND = 25;
export const BIN_DAYS = 30;
const DAY = 86_400_000;

export const emptySave = (): Saved => ({
  kept: [], pending: [], bin: [], reviewed: 0, tossed: 0, bytes: 0, streak: 0, lastDay: '',
});

type Row = [number, number, string, number, number, number, number, number, string, number, number];
export function parseScan(json: string): Scan {
  const { live, trashed } = JSON.parse(json) as { live: Row[]; trashed: Row[] };
  return { live: toAssets(live), trashed: toAssets(trashed) };
}
const toAssets = (rows: Row[]): Asset[] =>
  rows
    .map(([v, id, uri, width, height, bytes, date, duration, path, favorite, modified]) => ({
      id: (v ? 'v' : 'i') + id, uri, video: !!v, width, height, bytes, date, duration, path, favorite: !!favorite, modified,
    }))
    .sort((a, b) => b.date - a.date);

export const monthKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const dayKey = (ms: number) => `${monthKey(ms)}-${String(new Date(ms).getDate()).padStart(2, '0')}`;

export function buildPiles(assets: Asset[], decided: Set<string>, unclear: Asset[] = [], now = Date.now()): { special: Pile[]; months: Pile[] } {
  const make = (key: string, kind: PileKind, list: Asset[], date?: number): Pile => {
    let left = 0;
    let bytes = 0;
    for (const a of list) {
      bytes += a.bytes;
      if (!decided.has(a.id)) left++;
    }
    return { key, kind, assets: list, left, bytes, date };
  };
  const months = new Map<string, Asset[]>();
  for (const a of assets) {
    const k = monthKey(a.date);
    const list = months.get(k);
    if (list) list.push(a);
    else months.set(k, [a]);
  }
  const special = [
    // Favourites are left out of the piles that suggest what to look at.
    make('quick', 'quick', assets.filter((a) => !a.favorite)),
    make('videos', 'videos', assets.filter((a) => a.video).sort((a, b) => b.bytes - a.bytes)),
    make('whatsapp', 'whatsapp', assets.filter((a) => /whatsapp/i.test(a.path))),
    make('screenshots', 'screenshots', assets.filter((a) => /screenshot/i.test(a.path))),
    make('blurry', 'blurry', unclear),
    make('today', 'today', onThisDay(assets, now)),
  ].filter((p) => p.assets.length > 0);
  return {
    special,
    months: [...months].map(([k, list]) => make(k, 'month', list, list[0].date)),
  };
}

/** Same day in earlier years. WhatsApp files are skipped because their dates are often when they were saved. */
export function onThisDay(assets: Asset[], now: number): Asset[] {
  const d = new Date(now);
  return assets.filter((a) => {
    const x = new Date(a.date);
    return x.getDate() === d.getDate() && x.getMonth() === d.getMonth() && x.getFullYear() < d.getFullYear() && !/whatsapp/i.test(a.path);
  });
}

export function nextRound(pile: Pile, decided: Set<string>, random: () => number = Math.random): Asset[] {
  const open = pile.assets.filter((a) => !decided.has(a.id));
  if (pile.kind === 'quick') {
    // Partial Fisher-Yates: only shuffle as many as the round needs.
    for (let i = 0; i < Math.min(ROUND, open.length); i++) {
      const j = i + Math.floor(random() * (open.length - i));
      [open[i], open[j]] = [open[j], open[i]];
    }
  }
  return open.slice(0, ROUND);
}

export function decide(s: Saved, id: string, dir: Dir, now: number): Saved {
  const today = dayKey(now);
  const streak = s.lastDay === today ? s.streak : s.lastDay === dayKey(previousDay(now)) ? s.streak + 1 : 1;
  return {
    ...s,
    kept: dir === 'keep' ? [...s.kept, id] : s.kept,
    pending: dir === 'toss' ? [...s.pending, id] : s.pending,
    reviewed: s.reviewed + 1,
    streak,
    lastDay: today,
  };
}

/** One decision about many items at once: a group of similar photos, or a selection in the grid. */
export function decideMany(s: Saved, keep: string[], toss: string[], now: number): Saved {
  if (!keep.length && !toss.length) return s;
  const out = new Set(toss);
  const stay = new Set(keep.filter((id) => !out.has(id)));
  const day = decide(s, '', 'keep', now); // Only for the streak
  return {
    ...s,
    kept: [...s.kept.filter((id) => !out.has(id) && !stay.has(id)), ...stay],
    pending: [...s.pending.filter((id) => !stay.has(id) && !out.has(id)), ...out],
    reviewed: s.reviewed + stay.size + out.size,
    streak: day.streak,
    lastDay: day.lastDay,
  };
}

/** Puts back how these items stood before decideMany. */
export function undoMany(s: Saved, ids: string[], wasKept: string[]): Saved {
  const back = new Set(ids);
  return {
    ...s,
    kept: [...s.kept.filter((id) => !back.has(id)), ...wasKept],
    pending: s.pending.filter((id) => !back.has(id)),
    reviewed: Math.max(0, s.reviewed - back.size),
  };
}

// Calendar arithmetic, not minus 24h, so daylight-saving changes don't break a streak.
function previousDay(ms: number) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12).getTime();
}

export const liveStreak = (s: Saved, now: number) =>
  s.lastDay === dayKey(now) || s.lastDay === dayKey(previousDay(now)) ? s.streak : 0;

export const undecide = (s: Saved, id: string): Saved => ({
  ...s,
  kept: s.kept.filter((x) => x !== id),
  pending: s.pending.filter((x) => x !== id),
  reviewed: Math.max(0, s.reviewed - 1),
});

/** The person changed their mind on the review screen. */
export const rescue = (s: Saved, id: string): Saved => ({
  ...s,
  pending: s.pending.filter((x) => x !== id),
  kept: s.kept.includes(id) ? s.kept : [...s.kept, id],
});

export const sumBytes = (list: Asset[]) => list.reduce((n, a) => n + a.bytes, 0);

export function moveToBin(s: Saved, items: Asset[], now: number): Saved {
  const ids = new Set(items.map((a) => a.id));
  return {
    ...s,
    pending: s.pending.filter((x) => !ids.has(x)),
    bin: [...items.map((a) => ({ ...a, tossedAt: now })), ...s.bin.filter((b) => !ids.has(b.id))],
    tossed: s.tossed + items.length,
    bytes: s.bytes + sumBytes(items),
  };
}

export function leaveBin(s: Saved, items: BinItem[], restored: boolean): Saved {
  const ids = new Set(items.map((a) => a.id));
  const next = { ...s, bin: s.bin.filter((b) => !ids.has(b.id)) };
  if (!restored) return next;
  return {
    ...next,
    kept: [...new Set([...s.kept, ...ids])],
    tossed: Math.max(0, s.tossed - items.length),
    bytes: Math.max(0, s.bytes - sumBytes(items)),
  };
}

/** Drops things that no longer exist, so counts never point at missing photos. */
export function reconcile(before: Saved, scan: Scan, fullAccess: boolean, now: number): Saved {
  const live = new Set(scan.live.map((a) => a.id));
  // If the app was killed while Android's dialog was open, the photos were trashed but never recorded.
  const waiting = new Set(before.pending);
  const missed = scan.trashed.filter((a) => waiting.has(a.id));
  const s = missed.length ? moveToBin(before, missed, now) : before;
  // Something visible in the library again was restored from another app.
  const bin = s.bin.filter((b) => !live.has(b.id) && daysLeft(b, now) > 0);
  // With partial access a missing photo may just be hidden from us, so keep its decision.
  if (!fullAccess) return { ...s, bin };
  return { ...s, bin, kept: s.kept.filter((x) => live.has(x)), pending: s.pending.filter((x) => live.has(x)) };
}

/**
 * Only items known not to be in the library may be deleted for good. With full access that means "not visible in it".
 * With partial access a restored photo can be invisible to us, so it must be seen in Android's trash.
 */
export function deletable(items: BinItem[], scan: Scan, fullAccess: boolean): BinItem[] {
  const live = new Set(scan.live.map((a) => a.id));
  const trashed = new Set(scan.trashed.map((a) => a.id));
  return items.filter((b) => !live.has(b.id) && (fullAccess || trashed.has(b.id)));
}

export const daysLeft = (b: BinItem, now: number) => Math.max(0, Math.ceil((b.tossedAt + BIN_DAYS * DAY - now) / DAY));

export function formatBytes(n: number): string {
  if (n < 1e6) return `${n > 0 ? Math.max(1, Math.round(n / 1e3)) : 0} KB`;
  if (n < 1e9) return `${n < 1e7 ? (n / 1e6).toFixed(1) : Math.round(n / 1e6)} MB`;
  return `${(n / 1e9).toFixed(1)} GB`;
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  const pad = (x: number) => String(x).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
