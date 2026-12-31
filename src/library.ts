import { requireNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';
import { parseScan } from './logic';
import type { Access, Scan } from './types';

type Native = {
  scan(): Promise<string>;
  fingerprints(uris: string[]): Promise<string>;
  digests(uris: string[]): Promise<string>;
  trash(uris: string[]): Promise<boolean>;
  restore(uris: string[]): Promise<boolean>;
  deleteForever(uris: string[]): Promise<boolean>;
};
const PhotoBox = requireNativeModule<Native>('PhotoBox');
const P = PermissionsAndroid.PERMISSIONS;
const api = Number(Platform.Version);

export async function checkAccess(): Promise<Access> {
  const has = (p: (typeof P)[keyof typeof P]) => PermissionsAndroid.check(p);
  if (api < 33) return (await has(P.READ_EXTERNAL_STORAGE)) ? 'full' : 'none';
  if ((await has(P.READ_MEDIA_IMAGES)) && (await has(P.READ_MEDIA_VIDEO))) return 'full';
  if (api >= 34 && (await has(P.READ_MEDIA_VISUAL_USER_SELECTED))) return 'partial';
  return 'none';
}

export async function requestAccess(): Promise<Access> {
  const wanted =
    api < 33 ? [P.READ_EXTERNAL_STORAGE]
    : api < 34 ? [P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO]
    : [P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO, P.READ_MEDIA_VISUAL_USER_SELECTED];
  const result = await PermissionsAndroid.requestMultiple(wanted);
  const access = await checkAccess();
  if (access === 'none' && result[wanted[0]] === 'never_ask_again') return 'blocked';
  return access;
}

export const scan = async (): Promise<Scan> => parseScan(await PhotoBox.scan());

export type PrintRow = [string, number, number, number, number, number];
export const fingerprints = async (uris: string[]): Promise<(PrintRow | null)[]> => JSON.parse(await PhotoBox.fingerprints(uris));
export const digests = async (uris: string[]): Promise<(string | null)[]> => JSON.parse(await PhotoBox.digests(uris));

// Each call resolves false when the person declines Android's own dialog.
export const trash = (uris: string[]) => PhotoBox.trash(uris);
export const restore = (uris: string[]) => PhotoBox.restore(uris);
export const deleteForever = (uris: string[]) => PhotoBox.deleteForever(uris);
