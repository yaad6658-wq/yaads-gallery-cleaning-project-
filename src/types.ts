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
};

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

export type PileKind = 'quick' | 'whatsapp' | 'screenshots' | 'videos' | 'month';
export type Pile = { key: string; kind: PileKind; assets: Asset[]; left: number; bytes: number; date?: number };
