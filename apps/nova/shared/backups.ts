export const BACKUP_PARTS = [
  "lists",
  "progress",
  "extensions",
  "settings",
] as const;
export type BackupPart = (typeof BACKUP_PARTS)[number];
/** "before" is the copy made just before a restore, so it can be undone. */
export type BackupKind = "auto" | "manual" | "before";

export interface BackupCounts {
  titles: number;
  playlists: number;
  /** Episodes, films and chapters with a saved position. */
  places: number;
  extensions: number;
}
export interface BackupInfo {
  id: string;
  createdAt: number;
  kind: BackupKind;
  counts: BackupCounts;
}
export interface BackupOverview {
  /** Newest first. */
  backups: BackupInfo[];
  now: BackupCounts;
  /** Things are exactly as in the newest copy, or the one just restored. */
  current: boolean;
  /** The last automatic copy could not be made. */
  failed: boolean;
  /** What happened if this session started by restoring a copy. */
  restored:
    | {
        ok: true;
        id: string;
        createdAt: number;
        undoId: string;
        parts: BackupPart[];
      }
    | { ok: false; createdAt: number }
    | null;
}
