export type Asset = {
  id: string; // "i12" for photos, "v12" for videos: MediaStore numbers them separately
  uri: string;
  video: boolean;
  width: number;
  height: number;
  bytes: number;
  date: number;
  duration: number;
  path: string;
  favorite: boolean;
  modified: number; // Changes when the file is edited, so old analysis is thrown away
};

/** What the on-device analysis knows about a photo. */
export type Print = { words: Uint32Array; sharp: number; contrast: number; rgb: [number, number, number] };
/** Photos that belong together, best first. */
export type Group = { key: string; kind: 'same' | 'similar'; items: Asset[]; prints: Map<string, Print> };
/** A group as it stands right now: only live, undecided-about photos, and which of them the app suggests tossing. */
export type OpenGroup = { key: string; kind: Group['kind']; items: Asset[]; suggest: Asset[] };

export type Scan = { live: Asset[]; trashed: Asset[] };

export type Access = 'full' | 'partial' | 'none' | 'blocked';
export type Dir = 'keep' | 'toss';

export type BinItem = Asset & { tossedAt: number };

export type Saved = {
  kept: string[];
  pending: string[];
  bin: BinItem[];
  reviewed: number;
  tossed: number;
  bytes: number;
  streak: number;
  lastDay: string;
};

export type PileKind = 'quick' | 'whatsapp' | 'screenshots' | 'videos' | 'month' | 'blurry' | 'today';
export type Pile = { key: string; kind: PileKind; assets: Asset[]; left: number; bytes: number; date?: number };
