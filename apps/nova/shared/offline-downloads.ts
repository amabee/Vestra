import type { MediaItem, PlaybackSource } from "@vestra/types";

export const OFFLINE_MANGA_SOURCE = "local-downloads";

export interface OfflineDownloadFile {
  id: string;
  name: string;
  kind: "video" | "manga";
  sizeBytes: number;
  available: boolean;
}

export interface OfflineDownload {
  hash: string;
  title: string;
  files: OfflineDownloadFile[];
}

export interface OfflineVideo {
  item: MediaItem;
  source: PlaybackSource;
  startAt: number;
}
