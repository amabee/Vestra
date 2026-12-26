import { z } from "zod";

import { MAX_RECENT_SEARCHES, STORAGE_KEYS } from "@vestra/config/constants";
import {
  episodeBookmarkSchema,
  historyEntrySchema,
  isSameMedia,
  localMediaFileSchema,
  mediaKey,
  recentSearchSchema,
  settingsSchema,
  recoverSettings,
  watchProgressSchema,
  watchlistEntrySchema,
  type EpisodeBookmark,
  type HistoryEntry,
  type LocalMediaFile,
  type MediaItem,
  type MediaRef,
  type RecentSearch,
  type Settings,
  type WatchProgress,
  type WatchlistEntry,
  type WatchlistStatus,
} from "@vestra/types";

import {
  editDocument,
  readDocument,
  writeDocument,
  type StorageDriver,
} from "./driver";

/**
 * Document-level repositories over a StorageDriver.
 *
 * Each collection is one JSON document. That keeps reads trivial and is a fine
 * fit for a personal library; swapping in SQLite later only changes this file.
 */

/* -----------------------------------------------------------------------------
 * Document schemas
 * -------------------------------------------------------------------------- */

const watchlistDocSchema = z.object({
  version: z.literal(1).default(1),
  entries: z.array(watchlistEntrySchema).default([]),
});

const historyDocSchema = z.object({
  version: z.literal(1).default(1),
  entries: z.array(historyEntrySchema).default([]),
});

const progressDocSchema = z.object({
  version: z.literal(1).default(1),
  /** Keyed by `mediaKey(ref)` plus an optional `#episodeId` suffix. */
  entries: z.record(z.string(), watchProgressSchema).default({}),
});

const bookmarksDocSchema = z.object({
  version: z.literal(1).default(1),
  /** Keyed exactly as progress is, so the two line up per episode. */
  entries: z.record(z.string(), episodeBookmarkSchema).default({}),
});

const localLibraryDocSchema = z.object({
  version: z.literal(1).default(1),
  files: z.array(localMediaFileSchema).default([]),
});

const recentSearchesDocSchema = z.object({
  version: z.literal(1).default(1),
  entries: z.array(recentSearchSchema).default([]),
});

const EMPTY_WATCHLIST = { version: 1 as const, entries: [] };
const EMPTY_HISTORY = { version: 1 as const, entries: [] };
const EMPTY_PROGRESS = {
  version: 1 as const,
  entries: {} as Record<string, WatchProgress>,
};
const EMPTY_BOOKMARKS = {
  version: 1 as const,
  entries: {} as Record<string, EpisodeBookmark>,
};
const EMPTY_LIBRARY = { version: 1 as const, files: [] };
const EMPTY_SEARCHES = { version: 1 as const, entries: [] };

/** Progress is tracked per episode for series, per item for everything else. */
export function progressKey(
  ref: MediaRef,
  episodeId: string | null = null,
): string {
  return episodeId ? `${mediaKey(ref)}#${episodeId}` : mediaKey(ref);
}

/* =============================================================================
 * Settings
 * ========================================================================== */

export async function getSettings(driver: StorageDriver): Promise<Settings> {
  try {
    return recoverSettings(await driver.read(STORAGE_KEYS.settings));
  } catch {
    return settingsSchema.parse({});
  }
}

export async function saveSettings(
  driver: StorageDriver,
  settings: Settings,
): Promise<Settings> {
  return writeDocument(driver, STORAGE_KEYS.settings, settingsSchema, settings);
}

/**
 * Change the stored settings as one step.
 *
 * Unlike `getSettings`, this refuses to continue when the file cannot be read,
 * so a passing disk error never saves the defaults over someone's settings.
 */
export async function editSettings(
  driver: StorageDriver,
  change: (current: Settings) => Settings,
): Promise<Settings> {
  // Settings recover field by field, so the raw document is accepted here and
  // the result is still validated before it is written.
  let saved = settingsSchema.parse({});
  await editDocument<unknown>(
    driver,
    STORAGE_KEYS.settings,
    z.unknown(),
    {},
    async (raw) => {
      if (!settingsSchema.safeParse(raw).success)
        await driver.preserve?.(STORAGE_KEYS.settings);
      saved = settingsSchema.parse(change(recoverSettings(raw)));
      return saved;
    },
  );
  return saved;
}

/** Shallow-merge a partial update into the stored settings. */
export async function updateSettings(
  driver: StorageDriver,
  patch: Partial<Settings>,
): Promise<Settings> {
  return editSettings(driver, (current) => ({ ...current, ...patch }));
}

/* =============================================================================
 * Watchlist
 * ========================================================================== */

export async function getWatchlist(
  driver: StorageDriver,
): Promise<WatchlistEntry[]> {
  const doc = await readDocument(
    driver,
    STORAGE_KEYS.watchlist,
    watchlistDocSchema,
    EMPTY_WATCHLIST,
  );
  return doc.entries;
}

export async function isInWatchlist(
  driver: StorageDriver,
  ref: MediaRef,
): Promise<boolean> {
  const entries = await getWatchlist(driver);
  return entries.some((entry) => isSameMedia(entry.ref, ref));
}

/** Change the saved list as one step. Return null to leave it as it is. */
async function editWatchlist(
  driver: StorageDriver,
  change: (entries: WatchlistEntry[]) => WatchlistEntry[] | null,
): Promise<WatchlistEntry[]> {
  const doc = await editDocument(
    driver,
    STORAGE_KEYS.watchlist,
    watchlistDocSchema,
    EMPTY_WATCHLIST,
    (current) => {
      const entries = change(current.entries);
      return entries && { version: 1 as const, entries };
    },
  );
  return doc.entries;
}

const refOf = (item: MediaItem): MediaRef => ({
  source: item.source,
  kind: item.kind,
  sourceId: item.sourceId,
});

function withEntry(
  entries: WatchlistEntry[],
  item: MediaItem,
  status: WatchlistStatus,
): WatchlistEntry[] {
  const now = Date.now();
  const ref = refOf(item);

  return entries.some((entry) => isSameMedia(entry.ref, ref))
    ? entries.map((entry) =>
        isSameMedia(entry.ref, ref)
          ? { ...entry, status, snapshot: item, updatedAt: now }
          : entry,
      )
    : [
        {
          ref,
          snapshot: item,
          status,
          addedAt: now,
          updatedAt: now,
          userRating: null,
          notes: null,
        },
        ...entries,
      ];
}

export function addToWatchlist(
  driver: StorageDriver,
  item: MediaItem,
  status: WatchlistStatus = "planned",
): Promise<WatchlistEntry[]> {
  return editWatchlist(driver, (entries) => withEntry(entries, item, status));
}

export function removeFromWatchlist(
  driver: StorageDriver,
  ref: MediaRef,
): Promise<WatchlistEntry[]> {
  return editWatchlist(driver, (entries) =>
    entries.filter((entry) => !isSameMedia(entry.ref, ref)),
  );
}

/** Add when absent, remove when present. Returns the resulting membership. */
export async function toggleWatchlist(
  driver: StorageDriver,
  item: MediaItem,
): Promise<{ inWatchlist: boolean; entries: WatchlistEntry[] }> {
  const ref = refOf(item);
  let inWatchlist = false;
  const entries = await editWatchlist(driver, (current) => {
    const kept = current.filter((entry) => !isSameMedia(entry.ref, ref));
    inWatchlist = kept.length === current.length;
    return inWatchlist ? withEntry(current, item, "planned") : kept;
  });
  return { inWatchlist, entries };
}

/* =============================================================================
 * Watch progress
 * ========================================================================== */

export async function getAllProgress(
  driver: StorageDriver,
): Promise<Record<string, WatchProgress>> {
  const doc = await readDocument(
    driver,
    STORAGE_KEYS.progress,
    progressDocSchema,
    EMPTY_PROGRESS,
  );
  return doc.entries;
}

/** Change saved positions as one step. Return false to leave them as they are. */
async function editProgress(
  driver: StorageDriver,
  change: (entries: Record<string, WatchProgress>) => boolean | void,
): Promise<void> {
  await editDocument(
    driver,
    STORAGE_KEYS.progress,
    progressDocSchema,
    EMPTY_PROGRESS,
    (doc) => (change(doc.entries) === false ? null : doc),
  );
}

export async function getProgress(
  driver: StorageDriver,
  ref: MediaRef,
  episodeId: string | null = null,
): Promise<WatchProgress | null> {
  const entries = await getAllProgress(driver);
  return entries[progressKey(ref, episodeId)] ?? null;
}

export interface SaveProgressInput {
  ref: MediaRef;
  episodeId?: string | null;
  episodeNumber?: number | null;
  seasonNumber?: number | null;
  positionSeconds: number;
  durationSeconds: number;
  /** Fraction of runtime after which the item counts as watched. */
  markWatchedAt?: number;
}

export async function saveProgress(
  driver: StorageDriver,
  input: SaveProgressInput,
): Promise<WatchProgress> {
  const {
    ref,
    episodeId = null,
    positionSeconds,
    durationSeconds,
    markWatchedAt = 0.9,
  } = input;

  const percent =
    durationSeconds > 0
      ? Math.min(1, Math.max(0, positionSeconds / durationSeconds))
      : 0;

  const key = progressKey(ref, episodeId);
  let entry!: WatchProgress;

  await editProgress(driver, (entries) => {
    const known = entries[key];
    const knownEpisode = input.episodeNumber ?? known?.episodeNumber;
    const knownSeason = input.seasonNumber ?? known?.seasonNumber;
    entry = {
      ...(knownEpisode != null ? { episodeNumber: knownEpisode } : {}),
      ...(knownSeason != null ? { seasonNumber: knownSeason } : {}),
      ref,
      episodeId,
      positionSeconds: Math.max(0, positionSeconds),
      durationSeconds: Math.max(0, durationSeconds),
      percent,
      completed: percent >= markWatchedAt,
      updatedAt: Date.now(),
    };
    entries[key] = entry;
  });

  return entry;
}

export async function clearProgress(
  driver: StorageDriver,
  ref: MediaRef,
  episodeId: string | null = null,
): Promise<void> {
  const key = progressKey(ref, episodeId);
  await editProgress(driver, (entries) => {
    if (entries[key] === undefined) return false;
    delete entries[key];
  });
}

/* =============================================================================
 * Episode bookmarks
 * ========================================================================== */

export async function getBookmarks(
  driver: StorageDriver,
): Promise<Record<string, EpisodeBookmark>> {
  const doc = await readDocument(
    driver,
    STORAGE_KEYS.bookmarks,
    bookmarksDocSchema,
    EMPTY_BOOKMARKS,
  );
  return doc.entries;
}

/**
 * Flag or unflag one episode.
 *
 * A toggle rather than separate add/remove calls: the caller is a single
 * button whose meaning depends on state the store already holds, and asking
 * it to decide invites the two to disagree under a double click.
 */
export async function toggleBookmark(
  driver: StorageDriver,
  ref: MediaRef,
  episodeId: string | null = null,
): Promise<{ bookmarked: boolean; entries: Record<string, EpisodeBookmark> }> {
  const key = progressKey(ref, episodeId);
  let bookmarked = false;

  const { entries } = await editDocument(
    driver,
    STORAGE_KEYS.bookmarks,
    bookmarksDocSchema,
    EMPTY_BOOKMARKS,
    (doc) => {
      bookmarked = doc.entries[key] === undefined;
      if (bookmarked)
        doc.entries[key] = { ref, episodeId, createdAt: Date.now() };
      else delete doc.entries[key];
      return doc;
    },
  );

  return { bookmarked, entries };
}

/**
 * Re-file progress and bookmarks after a library file changes identity.
 *
 * Both are keyed by media ref plus file id. Re-identifying a file therefore
 * strands everything recorded against it — a fully watched season reappears as
 * untouched, with no indication anything was lost. The file id half of the key
 * does not change, so the entries can simply be moved.
 *
 * An entry already present at the destination wins; it describes the file
 * under its current identity, and is newer than whatever is being moved.
 */
export async function remapEpisodeKeys(
  driver: StorageDriver,
  moves: readonly { episodeId: string; from: MediaRef; to: MediaRef }[],
): Promise<{ progress: number; bookmarks: number }> {
  if (moves.length === 0) return { progress: 0, bookmarks: 0 };

  /** Move entries to their new keys and count them. */
  const move = <T extends { ref: MediaRef }>(entries: Record<string, T>) => {
    let moved = 0;
    for (const { episodeId, from, to } of moves) {
      const oldKey = progressKey(from, episodeId);
      const newKey = progressKey(to, episodeId);
      const entry = entries[oldKey];
      if (oldKey === newKey || !entry || entries[newKey] !== undefined)
        continue;
      entries[newKey] = { ...entry, ref: to };
      delete entries[oldKey];
      moved += 1;
    }
    return moved;
  };

  let movedProgress = 0;
  let movedBookmarks = 0;

  await editProgress(driver, (entries) => {
    movedProgress = move(entries);
    if (movedProgress === 0) return false;
  });
  await editDocument(
    driver,
    STORAGE_KEYS.bookmarks,
    bookmarksDocSchema,
    EMPTY_BOOKMARKS,
    (doc) => {
      movedBookmarks = move(doc.entries);
      return movedBookmarks > 0 ? doc : null;
    },
  );

  return { progress: movedProgress, bookmarks: movedBookmarks };
}

/* =============================================================================
 * History
 * ========================================================================== */

const MAX_HISTORY_ENTRIES = 500;

export async function getHistory(
  driver: StorageDriver,
): Promise<HistoryEntry[]> {
  const doc = await readDocument(
    driver,
    STORAGE_KEYS.history,
    historyDocSchema,
    EMPTY_HISTORY,
  );
  return doc.entries;
}

export async function addHistoryEntry(
  driver: StorageDriver,
  input: {
    item: MediaItem;
    episodeId?: string | null;
    episodeNumber?: number | null;
    positionSeconds?: number;
    completed?: boolean;
  },
): Promise<HistoryEntry[]> {
  const {
    item,
    episodeId = null,
    positionSeconds = 0,
    completed = false,
  } = input;
  const ref: MediaRef = {
    source: item.source,
    kind: item.kind,
    sourceId: item.sourceId,
  };
  const now = Date.now();

  const entry: HistoryEntry = {
    ...(input.episodeNumber != null
      ? { episodeNumber: input.episodeNumber }
      : {}),
    id: `${progressKey(ref, episodeId)}@${now}`,
    ref,
    snapshot: item,
    episodeId,
    watchedAt: now,
    positionSeconds,
    completed,
  };

  const doc = await editDocument(
    driver,
    STORAGE_KEYS.history,
    historyDocSchema,
    EMPTY_HISTORY,
    ({ entries }) => {
      // Collapse repeat views of the same episode into a single, most-recent row.
      const deduped = entries.filter(
        (existing) =>
          !(isSameMedia(existing.ref, ref) && existing.episodeId === episodeId),
      );
      return {
        version: 1 as const,
        entries: [entry, ...deduped].slice(0, MAX_HISTORY_ENTRIES),
      };
    },
  );
  return doc.entries;
}

export async function clearHistory(driver: StorageDriver): Promise<void> {
  await editDocument(
    driver,
    STORAGE_KEYS.history,
    historyDocSchema,
    EMPTY_HISTORY,
    () => EMPTY_HISTORY,
  );
}

/* =============================================================================
 * Local library
 * ========================================================================== */

export async function getLocalFiles(
  driver: StorageDriver,
): Promise<LocalMediaFile[]> {
  const doc = await readDocument(
    driver,
    STORAGE_KEYS.localLibrary,
    localLibraryDocSchema,
    EMPTY_LIBRARY,
  );
  return doc.files;
}

/**
 * Change the local library as one step.
 *
 * Scans, matching and thumbnails all run for a long time. Each does its slow
 * work first and then applies only its own result to the list as it is now.
 */
export async function editLocalFiles(
  driver: StorageDriver,
  change: (files: LocalMediaFile[]) => LocalMediaFile[],
): Promise<LocalMediaFile[]> {
  const doc = await editDocument(
    driver,
    STORAGE_KEYS.localLibrary,
    localLibraryDocSchema,
    EMPTY_LIBRARY,
    ({ files }) => ({ version: 1 as const, files: change(files) }),
  );
  return doc.files;
}

/* =============================================================================
 * Recent searches
 * ========================================================================== */

export async function getRecentSearches(
  driver: StorageDriver,
): Promise<RecentSearch[]> {
  const doc = await readDocument(
    driver,
    STORAGE_KEYS.recentSearches,
    recentSearchesDocSchema,
    EMPTY_SEARCHES,
  );
  return doc.entries;
}

export async function addRecentSearch(
  driver: StorageDriver,
  query: string,
): Promise<RecentSearch[]> {
  const trimmed = query.trim();
  if (trimmed.length === 0) return getRecentSearches(driver);

  const doc = await editDocument(
    driver,
    STORAGE_KEYS.recentSearches,
    recentSearchesDocSchema,
    EMPTY_SEARCHES,
    ({ entries }) => {
      const deduped = entries.filter(
        (entry) => entry.query.toLowerCase() !== trimmed.toLowerCase(),
      );
      return {
        version: 1 as const,
        entries: [{ query: trimmed, searchedAt: Date.now() }, ...deduped].slice(
          0,
          MAX_RECENT_SEARCHES,
        ),
      };
    },
  );
  return doc.entries;
}

export async function clearRecentSearches(
  driver: StorageDriver,
): Promise<void> {
  await editDocument(
    driver,
    STORAGE_KEYS.recentSearches,
    recentSearchesDocSchema,
    EMPTY_SEARCHES,
    () => EMPTY_SEARCHES,
  );
}
