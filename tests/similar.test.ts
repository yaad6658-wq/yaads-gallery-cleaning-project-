import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/similar.ts';
import type { Asset, Print } from '../src/types.ts';

const T = new Date(2026, 5, 15, 10).getTime();
const mk = (id: string, o: Partial<Asset> = {}): Asset => ({
  id, uri: id, video: false, width: 3000, height: 4000, bytes: 3e6, date: T, duration: 0, path: 'DCIM/Camera/', favorite: false, modified: 1, ...o,
});
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) >>> 0;
const base = () => Array.from({ length: 64 }, () => (rnd() % 16).toString(16)).join('');
const flip = (h: string, n: number) => {
  const c = [...h];
  for (let i = 0; i < n; i++) { const at = (i * 5) % 64; c[at] = (parseInt(c[at], 16) ^ (1 << (Math.floor((i * 5) / 64) % 4))).toString(16); }
  return c.join('');
};
const pr = (h: string, sharp = 500, contrast = 40, v = 90): Print => S.parsePrint([h, sharp, contrast, v, v, v])!;
const ids = (l: Asset[]) => l.map((a) => a.id).sort();
const none = new Set<string>();
const find = async (...a: Parameters<typeof S.findGroups>) => (await S.findGroups(...a))!;
const open = (g: Awaited<ReturnType<typeof find>>, all: Asset[], pending: string[] = [], kept: string[] = []) => S.openGroups(g, new Set(all.map((a) => a.id)), new Set(pending), new Set(kept));

test('distance counts differing bits', async () => {
  const h = base();
  assert.equal(S.distance(pr(h), pr(h)), 0);
  assert.equal(S.distance(pr(h), pr(flip(h, 9))), 9);
  assert.equal(S.distance(pr('0'.repeat(64)), pr('f'.repeat(64))), 256);
});
test('identical means equal content, not just equal size', async () => {
  const list = [mk('a'), mk('b'), mk('c'), mk('d', { bytes: 5 })];
  assert.deepEqual(ids(S.digestCandidates(list)), ['a', 'b', 'c']);
  const g = (await find(list, new Map([['a', 'x'], ['b', 'x'], ['c', 'y']]), new Map()));
  assert.deepEqual(g.map((x) => [x.kind, ids(x.items)]), [['same', ['a', 'b']]]);
});
test('a re-sent smaller copy is found on any date, and the original is the one to keep', async () => {
  const h = base();
  const list = [mk('wa', { width: 1200, height: 1600, bytes: 2e5, date: T + 9e9, path: 'Android/media/com.whatsapp/' }), mk('orig'), mk('other', { date: T - 9e9 })];
  const g = (await find(list, new Map(), new Map([['orig', pr(h)], ['wa', pr(flip(h, 6), 300)], ['other', pr(base())]])));
  assert.deepEqual(g.map((x) => x.items.map((a) => a.id)), [['orig', 'wa']]);
});
test('burst frames group only when taken close together', async () => {
  const h = base();
  const prints = new Map([['a', pr(h, 200)], ['b', pr(flip(h, 25), 900)], ['c', pr(flip(h, 50))]]);
  const g = (await find([mk('a'), mk('b', { date: T + 2000 }), mk('c', { date: T + 3e6 })], new Map(), prints));
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].items.map((a) => a.id), ['b', 'a']); // The sharper frame first
});
test('screenshots and dark or blank pictures are never called similar', async () => {
  const h = base();
  const shots = [mk('a', { path: 'Pictures/Screenshots/' }), mk('b', { path: 'Pictures/Screenshots/' }), mk('c'), mk('d')];
  assert.equal((await find(shots, new Map(), new Map([['a', pr(h)], ['b', pr(h)], ['c', pr(h, 0, 2)], ['d', pr(h, 0, 2)]]))).length, 0);
});
test('a favourite is always the one to keep', async () => {
  const h = base();
  const g = (await find([mk('big'), mk('fav', { width: 600, height: 800, bytes: 9, favorite: true })], new Map(), new Map([['big', pr(h)], ['fav', pr(h, 10)]])));
  assert.equal(g[0].items[0].id, 'fav');
});
test('two overlapping groups never toss every copy of a photo', async () => {
  const h = base();
  // a and b are the same file; c is a sharper frame of the same moment.
  const list = [mk('a'), mk('b'), mk('c', { date: T + 1000, bytes: 4e6 })];
  const g = await find(list, new Map([['a', 'x'], ['b', 'x'], ['c', 'y']]), new Map([['a', pr(h, 200)], ['b', pr(h, 200)], ['c', pr(flip(h, 12), 900)]]));
  assert.equal(g.length, 2);
  const first = open(g, list)[0];
  assert.equal(first.kind, 'same');
  const toss = first.suggest.map((a) => a.id);
  const keep = first.items.map((a) => a.id).filter((id) => !toss.includes(id));
  for (const next of open(g, list, toss, keep)) assert.ok(!next.suggest.some((a) => keep.includes(a.id)));
});
test('kept, missing and already tossed photos are respected', async () => {
  const list = [mk('a'), mk('b'), mk('c')];
  const g = await find(list, new Map([['a', 'x'], ['b', 'x'], ['c', 'x']]), new Map());
  assert.deepEqual(open(g, list)[0].suggest.length, 2);
  const kept = open(g, list, [], ['c'])[0]; // The one already kept is the one that stays
  assert.equal(kept.items[0].id, 'c');
  assert.deepEqual(ids(kept.suggest), ['a', 'b']);
  assert.equal(open(g, list, [], ['a', 'b', 'c']).length, 0);
  assert.equal(open(g, list, ['b', 'c']).length, 0); // Only one copy left: nothing to ask
  assert.equal(open(g, [mk('b')]).length, 0);
});
test('favourites are never suggested', async () => {
  const list = [mk('a', { favorite: true }), mk('b', { favorite: true }), mk('c')];
  const g = await find(list, new Map(list.map((a) => [a.id, 'x'])), new Map());
  assert.deepEqual(open(g, list)[0].suggest.map((a) => a.id), ['c']);
});
test('a long chain of small changes does not end up as one group', async () => {
  const start = '0'.repeat(64);
  const step = (n: number) => [...start].map((_, i) => { let v = 0; for (let b = 0; b < 4; b++) if (i * 4 + b < n * 10) v |= 1 << b; return v.toString(16); }).join('');
  const list = Array.from({ length: 25 }, (_, i) => mk('p' + String(i).padStart(2, '0'), { date: T + i * 864e5 }));
  const prints = new Map(list.map((a, i) => [a.id, pr(step(i))]));
  for (const g of open(await find(list, new Map(), prints), list)) for (const a of g.suggest) assert.ok(S.distance(prints.get(a.id)!, prints.get(g.items[0].id)!) <= 24);
});
test('unclear: blurred and black photos, but not favourites, screenshots or sharp ones', async () => {
  const h = base();
  const list = [mk('sharp'), mk('blur'), mk('black'), mk('fireworks'), mk('fav', { favorite: true }), mk('shot', { path: 'DCIM/Screenshots/' })];
  const p = new Map([['sharp', pr(h, 80)], ['blur', pr(h, 12)], ['black', pr(h, 30, 40, 5)], ['fireworks', pr(h, 300, 40, 5)], ['fav', pr(h, 1)], ['shot', pr(h, 1)]]);
  assert.deepEqual(S.findUnclear(list, p).map((a) => a.id), ['blur', 'black']);
});
test('20,000 photos are compared in reasonable time without false groups', async () => {
  const list = Array.from({ length: 20000 }, (_, i) => mk('p' + i, { date: T + i * 1e6 }));
  const prints = new Map(list.map((a) => [a.id, pr(base())]));
  const t0 = Date.now();
  assert.equal((await find(list, new Map(), prints)).length, 0);
  const ms = Date.now() - t0;
  console.log('20k ms', ms);
  assert.ok(ms < 4000);
});
