import type { MediaItem, PlaybackSource } from "@vestra/types";

export const OFFLINE_MANGA_SOURCE = "local-downloads";

export interface OfflineDownloadFile {
  id: string;
  name: string;
  kind: "video" | "manga";
  sizeBytes: number;
  available: boolean;
  /** What deleting it frees. 0 when the file is gone, or its drive is. */
  bytesOnDisk: number;
}

export interface OfflineDownload {
  hash: string;
  title: string;
  /** qBittorrent holds these files, so it has to be the one to delete them. */
  torrent: boolean;
  files: OfflineDownloadFile[];
}

export interface OfflineRemoval {
  hash: string;
  /** Leave out for everything saved under this entry. */
  files?: string[];
  /** Take it off the list and leave the files where they are. */
  keepFiles?: boolean;
}

export interface OfflineRemoved {
  removed: number;
  freedBytes: number;
  /** Files that could not be deleted, and so are still listed. */
  failed: { name: string; reason: string }[];
}

export interface OfflineVideo {
  item: MediaItem;
  source: PlaybackSource;
  startAt: number;
}
