import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/logic.ts';
import type { Asset } from '../src/types.ts';

const now = new Date(2026, 5, 15, 10).getTime();
const mk = (n: number, o: Partial<Asset> = {}): Asset => ({
  id: 'i' + n, uri: 'content://i/' + n, video: false, width: 1, height: 1, bytes: 1e6, date: now - n * 86400000, duration: 0, path: 'DCIM/', favorite: false, modified: 1, ...o,
});
const live = (...a: Asset[]) => ({ live: a, trashed: [] });

test('parseScan keeps photo and video ids apart and sorts newest first', () => {
  const a = L.parseScan(JSON.stringify({ live: [[0, 5, 'a', 1, 1, 9, 100, 0, 'x', 0, 1], [1, 5, 'b', 1, 1, 9, 200, 3, 'y', 1, 1]], trashed: [] })).live;
  assert.deepEqual(a.map((x) => x.id), ['v5', 'i5']);
});
test('piles: groups, order, and what is left', () => {
  const list = [mk(1), mk(2, { path: 'Pictures/Screenshots/' }), mk(3, { id: 'v3', video: true, bytes: 5 }), mk(4, { id: 'v4', video: true, bytes: 50 }), mk(40, { path: 'Android/media/com.whatsapp/x' })];
  const { special, months } = L.buildPiles(list, new Set(['i1']));
  assert.deepEqual(special.map((p) => p.kind), ['quick', 'videos', 'whatsapp', 'screenshots']);
  assert.deepEqual(special[1].assets.map((a) => a.id), ['v4', 'v3']);
  assert.equal(special[0].left, 4);
  assert.equal(months.length, 2);
});
test('round never repeats decided or duplicate items', () => {
  const list = Array.from({ length: 60 }, (_, i) => mk(i));
  const decided = new Set(list.slice(0, 20).map((a) => a.id));
  const r = L.nextRound(L.buildPiles(list, decided).special[0], decided);
  assert.equal(r.length, L.ROUND);
  assert.equal(new Set(r.map((a) => a.id)).size, L.ROUND);
  assert.ok(r.every((a) => !decided.has(a.id)));
});
test('undo exactly reverses keep and toss lists', () => {
  const s = L.emptySave();
  for (const d of ['keep', 'toss'] as const) {
    const u = L.undecide(L.decide(s, 'i1', d, now), 'i1');
    assert.deepEqual([u.kept, u.pending, u.reviewed], [[], [], 0]);
  }
});
test('only tossed items are pending, and rescuing removes them', () => {
  let s = L.decide(L.decide(L.emptySave(), 'i1', 'keep', now), 'i2', 'toss', now);
  assert.deepEqual(s.pending, ['i2']);
  s = L.rescue(s, 'i2');
  assert.deepEqual([s.pending, s.kept], [[], ['i1', 'i2']]);
});
test('streak grows on consecutive days and resets after a gap', () => {
  let s = L.decide(L.emptySave(), 'a', 'keep', now);
  s = L.decide(s, 'b', 'keep', now);
  assert.equal(s.streak, 1);
  s = L.decide(s, 'c', 'keep', now + 86400000);
  assert.equal(s.streak, 2);
  assert.equal(L.liveStreak(s, now + 4 * 86400000), 0);
  assert.equal(L.decide(s, 'd', 'keep', now + 5 * 86400000).streak, 1);
});
test('bin totals go up on toss, back on restore, and stay on permanent delete', () => {
  const s = L.moveToBin({ ...L.emptySave(), pending: ['i1', 'i2'] }, [mk(1), mk(2)], now);
  assert.deepEqual([s.pending.length, s.bin.length, s.bytes], [0, 2, 2e6]);
  const r = L.leaveBin(s, [s.bin[0]], true);
  assert.deepEqual([r.bin.length, r.bytes, r.kept], [1, 1e6, ['i1']]);
  assert.equal(L.leaveBin(s, s.bin, false).bytes, 2e6);
});
test('reconcile drops missing items only when all photos are visible', () => {
  const s = { ...L.emptySave(), kept: ['i1', 'i9'], pending: ['i2', 'i8'] };
  assert.deepEqual(L.reconcile(s, live(mk(1), mk(2)), true, now).pending, ['i2']);
  assert.deepEqual(L.reconcile(s, live(mk(1), mk(2)), false, now).pending, ['i2', 'i8']);
});
test('bin expires after 30 days and drops items restored elsewhere', () => {
  const s = L.moveToBin(L.emptySave(), [mk(1), mk(2)], now);
  assert.equal(L.daysLeft(s.bin[0], now), 30);
  assert.equal(L.reconcile(s, live(mk(1)), true, now).bin.length, 1);
  assert.equal(L.reconcile(s, live(), true, now + 31 * 86400000).bin.length, 0);
});
test('formatting', () => {
  assert.deepEqual([0, 500, 2.5e6, 48e6, 3.21e9].map(L.formatBytes), ['0 KB', '1 KB', '2.5 MB', '48 MB', '3.2 GB']);
  assert.deepEqual([5000, 65000, 3661000].map(L.formatDuration), ['0:05', '1:05', '1:01:01']);
  assert.deepEqual(L.chunk([1, 2, 3], 2), [[1, 2], [3]]);
});

test('photos trashed while the app was killed are recovered into the bin', () => {
  const s = { ...L.emptySave(), pending: ['i1', 'i2'] };
  const r = L.reconcile(s, { live: [mk(2)], trashed: [mk(1), mk(7)] }, true, now);
  assert.deepEqual([r.pending, r.bin.map((b) => b.id)], [['i2'], ['i1']]);
});
test('permanent delete never includes a photo that is, or might be, back in the library', () => {
  const bin = L.moveToBin(L.emptySave(), [mk(1), mk(2), mk(3)], now).bin;
  const scan = { live: [mk(1)], trashed: [mk(2)] };
  assert.deepEqual(L.deletable(bin, scan, true).map((b) => b.id), ['i2', 'i3']);
  assert.deepEqual(L.deletable(bin, scan, false).map((b) => b.id), ['i2']);
});

test('quick round leaves favourites out; on this day skips this year and WhatsApp', () => {
  const past = new Date(2023, 5, 15).getTime();
  const list = [mk(0), mk(1, { favorite: true }), mk(2, { date: past }), mk(3, { date: past, path: 'Android/media/com.whatsapp/' })];
  const { special } = L.buildPiles(list, new Set(), [], now);
  assert.deepEqual(special.find((p) => p.kind === 'quick')!.assets.map((a) => a.id), ['i0', 'i2', 'i3']);
  assert.deepEqual(special.find((p) => p.kind === 'today')!.assets.map((a) => a.id), ['i2']);
});
test('deciding many at once moves each item to exactly one list', () => {
  const s = L.decideMany({ ...L.emptySave(), kept: ['a', 'b'], pending: ['c'] }, ['a', 'c'], ['b', 'd'], now);
  assert.deepEqual([[...s.kept].sort(), [...s.pending].sort(), s.reviewed, s.streak], [['a', 'c'], ['b', 'd'], 4, 1]);
});
test('undoing a group choice restores exactly what was there', () => {
  const before = { ...L.emptySave(), kept: ['a', 'z'], pending: ['y'], reviewed: 3 };
  const after = L.undoMany(L.decideMany(before, ['a', 'b'], ['c'], now), ['a', 'b', 'c'], ['a']);
  assert.deepEqual([[...after.kept].sort(), after.pending, after.reviewed], [['a', 'z'], ['y'], 3]);
});
