import { useCallback, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { mediaKey, type MediaItem } from "@vestra/types";
import { bridge } from "@/lib/bridge";
import { useSettings, keys } from "@/lib/queries";

/** Session-owned snapshots prevent cleanup from saving a replacement episode. */
export function usePlaybackPersistence(input: {
  item: MediaItem | null;
  episodeId: string | null;
  episodeNumber: number | null;
  seasonNumber?: number | null;
  sessionId: number;
  position: number;
  duration: number;
  ready: boolean;
  carriedProgress?: { position: number; duration: number };
}) {
  const cache = useQueryClient();
  const { data: settings } = useSettings();
  const {
    item,
    episodeId,
    episodeNumber,
    seasonNumber,
    sessionId,
    position,
    duration,
    ready,
  } = input;
  const snapshot = useMemo(
    () => ({
      item,
      episodeId,
      episodeNumber,
      seasonNumber,
      position: input.carriedProgress?.position ?? 0,
      duration: input.carriedProgress?.duration ?? 0,
      checkedList: false,
    }),
    [item, episodeId, sessionId],
  );
  if (
    ready &&
    duration > 0 &&
    Number.isFinite(duration) &&
    !(snapshot.duration > 0 && position === 0 && input.carriedProgress)
  ) {
    snapshot.position = position;
    snapshot.duration = duration;
  }
  const persist = useCallback(() => {
    const {
      item: current,
      position: at,
      duration: total,
      episodeId,
      episodeNumber,
      seasonNumber,
    } = snapshot;
    if (!current || total <= 0 || at <= 0) return;
    const progress = {
      percent: Math.min(1, at / total),
      completed: at / total >= (settings?.playback.markWatchedAt ?? 0.9),
    };
    void (
      settings?.playback.autoUpdateProgress === false
        ? Promise.resolve(progress)
        : bridge.progress.save({
            ref: current,
            episodeId,
            episodeNumber,
            seasonNumber,
            positionSeconds: at,
            durationSeconds: total,
          })
    )
      .then(async (saved) => {
        try {
          if (settings?.privacy.trackHistory !== false)
            await bridge.history.add({
              item: current,
              episodeId,
              episodeNumber,
              positionSeconds: at,
              completed: saved.completed,
            });
          if (
            settings?.playback.autoUpdateProgress !== false &&
            !snapshot.checkedList &&
            saved.percent >= 0.01
          ) {
            const list = await bridge.watchlist.list();
            if (
              list.find((row) => mediaKey(row.ref) === mediaKey(current))
                ?.status === "planned"
            ) {
              await bridge.watchlist.add(current, "watching", true);
              void cache.invalidateQueries({ queryKey: keys.watchlist });
            }
            snapshot.checkedList = true;
          }
        } finally {
          void cache.invalidateQueries({ queryKey: ["continue-shelf"] });
          void cache.invalidateQueries({ queryKey: keys.progress });
          void cache.invalidateQueries({ queryKey: keys.history });
        }
      })
      .catch(() => undefined);
  }, [snapshot, cache, settings]);
  useEffect(() => {
    if (!item) return;
    const timer = setInterval(persist, 15000);
    return () => {
      clearInterval(timer);
      persist();
    };
  }, [item, persist]);
  return persist;
}
