// Fake library so the whole interface can be exercised in a browser. Never bundled into the phone app.
import type { Access, Asset, Scan } from './types';

const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const count = Number(q.get('n') ?? 140);
let access: Access = (q.get('access') as Access) ?? 'none';
const next: Access = (q.get('grant') as Access) ?? 'full';

const skies = [['#ff9a76', '#ffd8a8'], ['#4facfe', '#c2e9fb'], ['#3b2667', '#bc78ec'], ['#11998e', '#a8ff78'], ['#f7797d', '#fbd786'], ['#0f2027', '#4b86a4']];
function picture(i: number, w: number, h: number, id = i, blur = 0) {
  const [a, b] = skies[i % skies.length];
  const y = h * (0.55 + (i % 4) * 0.05);
  return 'data:image/svg+xml,' + encodeURIComponent(
    `<!--${id}--><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="filter:blur(${blur}px)"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * (0.25 + (i % 5) * 0.12)}" cy="${h * 0.28}" r="${w * 0.1}" fill="#fff6d6"/><path d="M0 ${y} L${w * 0.3} ${y - h * 0.18} L${w * 0.55} ${y} L${w * 0.78} ${y - h * 0.25} L${w} ${y} V${h} H0Z" fill="#23153c" opacity=".55"/><path d="M0 ${y + h * 0.1} Q${w * 0.5} ${y - h * 0.05} ${w} ${y + h * 0.12} V${h} H0Z" fill="#23153c" opacity=".8"/></svg>`);
}
const blurred = (i: number) => i % 13 === 6 && i > 50;
let library: Asset[] = Array.from({ length: count }, (_, i) => {
  const video = i % 9 === 4 && !(i >= 20 && i < 30) && !(i >= 40 && i < 44);
  const same = i >= 20 && i < 30;
  const burst = i >= 40 && i < 44;
  const look = same ? 20 : burst ? 40 : i;
  const [width, height] = look % 3 === 1 ? [1600, 1200] : [1200, 1600];
  return {
    id: (video ? 'v' : 'i') + i, uri: picture(look, width, height, i, blurred(i) ? 40 : 0), video, width, height,
    favorite: i === 3, modified: 1,
    bytes: same ? 4.2e6 : video ? 4e7 + i * 3e6 : 1.8e6 + (i % 7) * 6e5,
    date: i === 100 ? new Date(new Date().getFullYear() - 2, new Date().getMonth(), new Date().getDate(), 12).getTime() : Date.now() - (burst ? 40 * 1.4 * 86400000 + i * 1000 : i * 1.4 * 86400000), duration: video ? 8000 + i * 900 : 0,
    path: same || burst || i === 100 ? 'DCIM/Camera/' : i % 5 === 0 ? 'Pictures/Screenshots/' : i % 4 === 0 ? 'Android/media/com.whatsapp/WhatsApp Images/' : 'DCIM/Camera/',
  };
});
const known = new Map(library.map((a, i) => [a.uri, i]));
export async function fingerprints(uris: string[]) {
  await wait(20);
  return uris.map((u) => {
    const i = known.get(u)!;
    const look = i >= 40 && i < 44 ? 40 : i;
    let x = look * 7919 + 1;
    const hash = Array.from({ length: 64 }, () => ((x = (x * 48271) % 2147483647) % 16).toString(16)).join('');
    return [hash, blurred(i) ? 5 : 500 + (i % 4) * 100, 40, 90, 90, 90] as [string, number, number, number, number, number];
  });
}
export async function digests(uris: string[]) {
  await wait(20);
  return uris.map((u) => { const i = known.get(u)!; return i >= 20 && i < 30 ? 'same' : 'd' + i; });
}
const bin = new Map<string, Asset>();
const answer = () => q.get('deny') !== '1';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const checkAccess = async () => access;
export const requestAccess = async () => (access = next);
export const scan = async (): Promise<Scan> => { await wait(150); return { live: [...library], trashed: [...bin.values()] }; };
export async function trash(uris: string[]) {
  await wait(150);
  if (!answer()) return false;
  const s = new Set(uris);
  library.filter((a) => s.has(a.uri)).forEach((a) => bin.set(a.id, a));
  library = library.filter((a) => !bin.has(a.id));
  return true;
}
export async function restore(uris: string[]) {
  if (!answer()) return false;
  for (const [id, a] of bin) if (uris.includes(a.uri)) { bin.delete(id); library.push(a); }
  return true;
}
export async function deleteForever(uris: string[]) {
  if (!answer()) return false;
  for (const [id, a] of bin) if (uris.includes(a.uri)) bin.delete(id);
  return true;
}
