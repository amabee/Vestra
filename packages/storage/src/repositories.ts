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

import { readDocument, writeDocument, type StorageDriver } from "./driver";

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
const EMPTY_PROGRESS = { version: 1 as const, entries: {} };
const EMPTY_BOOKMARKS = { version: 1 as const, entries: {} };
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

/** Shallow-merge a partial update into the stored settings. */
export async function updateSettings(
  driver: StorageDriver,
  patch: Partial<Settings>,
): Promise<Settings> {
  const current = await getSettings(driver);
  return saveSettings(driver, { ...current, ...patch });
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

export async function addToWatchlist(
  driver: StorageDriver,
  item: MediaItem,
  status: WatchlistStatus = "planned",
): Promise<WatchlistEntry[]> {
  const entries = await getWatchlist(driver);
  const now = Date.now();
  const ref: MediaRef = {
    source: item.source,
    kind: item.kind,
    sourceId: item.sourceId,
  };

  const existing = entries.find((entry) => isSameMedia(entry.ref, ref));

  const next: WatchlistEntry[] = existing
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

  await writeDocument(driver, STORAGE_KEYS.watchlist, watchlistDocSchema, {
    version: 1,
    entries: next,
  });

  return next;
}

export async function removeFromWatchlist(
  driver: StorageDriver,
  ref: MediaRef,
): Promise<WatchlistEntry[]> {
  const entries = await getWatchlist(driver);
  const next = entries.filter((entry) => !isSameMedia(entry.ref, ref));

  await writeDocument(driver, STORAGE_KEYS.watchlist, watchlistDocSchema, {
    version: 1,
    entries: next,
  });

  return next;
}

/** Add when absent, remove when present. Returns the resulting membership. */
export async function toggleWatchlist(
  driver: StorageDriver,
  item: MediaItem,
): Promise<{ inWatchlist: boolean; entries: WatchlistEntry[] }> {
  const ref: MediaRef = {
    source: item.source,
    kind: item.kind,
    sourceId: item.sourceId,
  };

  if (await isInWatchlist(driver, ref)) {
    return {
      inWatchlist: false,
      entries: await removeFromWatchlist(driver, ref),
    };
  }

  return { inWatchlist: true, entries: await addToWatchlist(driver, item) };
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

  const entries = await getAllProgress(driver);
  const known = entries[progressKey(ref, episodeId)];
  const knownEpisode = input.episodeNumber ?? known?.episodeNumber;
  const knownSeason = input.seasonNumber ?? known?.seasonNumber;
  const entry: WatchProgress = {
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

  entries[progressKey(ref, episodeId)] = entry;

  await writeDocument(driver, STORAGE_KEYS.progress, progressDocSchema, {
    version: 1,
    entries,
  });

  return entry;
}

export async function clearProgress(
  driver: StorageDriver,
  ref: MediaRef,
  episodeId: string | null = null,
): Promise<void> {
  const entries = await getAllProgress(driver);
  delete entries[progressKey(ref, episodeId)];

  await writeDocument(driver, STORAGE_KEYS.progress, progressDocSchema, {
    version: 1,
    entries,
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
  const entries = await getBookmarks(driver);
  const key = progressKey(ref, episodeId);
  const bookmarked = entries[key] === undefined;

  if (bookmarked) {
    entries[key] = { ref, episodeId, createdAt: Date.now() };
  } else {
    delete entries[key];
  }

  await writeDocument(driver, STORAGE_KEYS.bookmarks, bookmarksDocSchema, {
    version: 1,
    entries,
  });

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

  const progress = await getAllProgress(driver);
  const bookmarks = await getBookmarks(driver);

  let movedProgress = 0;
  let movedBookmarks = 0;

  for (const { episodeId, from, to } of moves) {
    const oldKey = progressKey(from, episodeId);
    const newKey = progressKey(to, episodeId);
    if (oldKey === newKey) continue;

    const entry = progress[oldKey];
    if (entry && progress[newKey] === undefined) {
      progress[newKey] = { ...entry, ref: to };
      delete progress[oldKey];
      movedProgress += 1;
    }

    const bookmark = bookmarks[oldKey];
    if (bookmark && bookmarks[newKey] === undefined) {
      bookmarks[newKey] = { ...bookmark, ref: to };
      delete bookmarks[oldKey];
      movedBookmarks += 1;
    }
  }

  if (movedProgress > 0) {
    await writeDocument(driver, STORAGE_KEYS.progress, progressDocSchema, {
      version: 1,
      entries: progress,
    });
  }

  if (movedBookmarks > 0) {
    await writeDocument(driver, STORAGE_KEYS.bookmarks, bookmarksDocSchema, {
      version: 1,
      entries: bookmarks,
    });
  }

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

  const entries = await getHistory(driver);

  // Collapse repeat views of the same episode into a single, most-recent row.
  const deduped = entries.filter(
    (existing) =>
      !(isSameMedia(existing.ref, ref) && existing.episodeId === episodeId),
  );

  const next = [entry, ...deduped].slice(0, MAX_HISTORY_ENTRIES);

  await writeDocument(driver, STORAGE_KEYS.history, historyDocSchema, {
    version: 1,
    entries: next,
  });

  return next;
}

export async function clearHistory(driver: StorageDriver): Promise<void> {
  await writeDocument(driver, STORAGE_KEYS.history, historyDocSchema, {
    version: 1,
    entries: [],
  });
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

export async function saveLocalFiles(
  driver: StorageDriver,
  files: LocalMediaFile[],
): Promise<LocalMediaFile[]> {
  const doc = await writeDocument(
    driver,
    STORAGE_KEYS.localLibrary,
    localLibraryDocSchema,
    { version: 1, files },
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

  const entries = await getRecentSearches(driver);
  const deduped = entries.filter(
    (entry) => entry.query.toLowerCase() !== trimmed.toLowerCase(),
  );

  const next = [{ query: trimmed, searchedAt: Date.now() }, ...deduped].slice(
    0,
    MAX_RECENT_SEARCHES,
  );

  await writeDocument(
    driver,
    STORAGE_KEYS.recentSearches,
    recentSearchesDocSchema,
    {
      version: 1,
      entries: next,
    },
  );

  return next;
}

export async function clearRecentSearches(
  driver: StorageDriver,
): Promise<void> {
  await writeDocument(
    driver,
    STORAGE_KEYS.recentSearches,
    recentSearchesDocSchema,
    {
      version: 1,
      entries: [],
    },
  );
}
