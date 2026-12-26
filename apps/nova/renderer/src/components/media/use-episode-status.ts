import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mediaKey, type MediaRef } from "@vestra/types";
import { useMemo } from "react";
import { bridge } from "@/lib/bridge";
import { keys, useBookmarks, useProgress } from "@/lib/queries";
import { watchLookup, type EpisodeRow } from "../../../../shared/episodes";

const sourceId = (row: EpisodeRow) =>
  row.entry?.fileId ?? row.entry?.progressId ?? null;

/**
 * Watched and bookmarked, per episode rather than per source.
 *
 * Both work before any source is installed, and keep working when a different
 * source plays the next episode.
 */
export function useEpisodeStatus(ref: MediaRef | null, oneSeason: boolean) {
  const cache = useQueryClient();
  const progress = useProgress();
  const bookmarks = useBookmarks();
  const identity = ref ? mediaKey(ref) : "";
  const saved = useMemo(
    () =>
      Object.values(progress.data ?? {}).filter(
        (row) => row.ref && mediaKey(row.ref) === identity,
      ),
    [progress.data, identity],
  );
  const watchOf = useMemo(
    () => watchLookup(saved, oneSeason),
    [saved, oneSeason],
  );
  /** Every id a bookmark for this episode may be stored under. */
  const marks = (row: EpisodeRow) => {
    const id = sourceId(row);
    return (row.number == null ? [id] : id ? [row.key, id] : [row.key]).filter(
      (each) => bookmarks.data?.[each ? `${identity}#${each}` : identity],
    );
  };

  const mark = useMutation({
    mutationFn: ({ rows, watched }: { rows: EpisodeRow[]; watched: boolean }) =>
      Promise.all(
        rows.map((row) => {
          const known = watchOf(row);
          const seconds =
            (known && known.durationSeconds > 1
              ? known.durationSeconds
              : null) ??
            row.info?.durationSeconds ??
            1;
          return bridge.progress.save({
            ref: ref!,
            episodeId: sourceId(row) ?? (row.number == null ? null : row.key),
            episodeNumber: row.number,
            seasonNumber: row.number == null ? null : row.season,
            positionSeconds: watched ? seconds : 0,
            durationSeconds: seconds,
          });
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.progress }),
  });
  const bookmark = useMutation({
    mutationFn: async (row: EpisodeRow) => {
      const existing = marks(row);
      for (const episodeId of existing.length
        ? existing
        : [row.number == null ? sourceId(row) : row.key])
        await bridge.bookmarks.toggle({ ref: ref!, episodeId });
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.bookmarks }),
  });
  return {
    saved,
    watchOf,
    isBookmarked: (row: EpisodeRow) => marks(row).length > 0,
    mark,
    bookmark,
    pending: progress.isPending || bookmarks.isPending,
    failed: !!(progress.error || bookmarks.error),
    retry: () => {
      void progress.refetch();
      void bookmarks.refetch();
    },
  };
}
export type EpisodeStatus = ReturnType<typeof useEpisodeStatus>;
