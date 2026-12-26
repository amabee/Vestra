import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { mediaKey, type MediaItem } from "@vestra/types";

import type {
  useAnimeHub,
  useAnimeHubActions,
} from "@/components/media/anime-hub-context";
import { animeHomeModel } from "@/components/media/anime-hub-model";
import { playlistKey } from "@/components/media/playlist-picker";
import { bridge } from "@/lib/bridge";
import { rememberedShowProvider } from "@/lib/show-provider";
import {
  useHistory,
  useProgress,
  useSettings,
  useWatchlist,
} from "@/lib/queries";
import { useContinueShelf } from "@/lib/use-continue-shelf";
import { useContinueEntries } from "./use-continue-entries";

/**
 * The user's lists, history and progress, and what is part-way through.
 * Home shows the latest of it; Library asks for all of it with `full`.
 */
export function useMyMedia({
  hub,
  controls,
  origin,
  full = false,
}: {
  hub: Pick<
    ReturnType<typeof useAnimeHub>,
    "sources" | "hasLocal" | "provider"
  >;
  controls: ReturnType<typeof useAnimeHubActions>;
  /** Where Back returns to from a title opened here. */
  origin: "home" | "library";
  full?: boolean;
}) {
  const { data: settings } = useSettings();
  const continueShelf = useContinueShelf();
  const watchlist = useWatchlist(),
    history = useHistory(),
    progress = useProgress();
  const lists = useQuery({
    queryKey: playlistKey,
    queryFn: bridge.playlists.list,
  });
  const loading =
    watchlist.isPending ||
    history.isPending ||
    progress.isPending ||
    lists.isPending;
  const failure =
    watchlist.error || history.error || progress.error || lists.error;
  const known = new Set([
    ...(watchlist.data ?? []).map((row) => mediaKey(row.ref)),
    ...(history.data ?? []).map((row) => mediaKey(row.ref)),
    ...(lists.data ?? []).flatMap((list) =>
      list.items.map((row) => mediaKey(row.item)),
    ),
  ]);
  const untracked = Object.values(progress.data ?? {})
    .filter(
      (row) =>
        row.ref.kind === "anime" &&
        row.percent >= 0.01 &&
        !known.has(mediaKey(row.ref)),
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const missingIds = [
    ...new Set(
      untracked
        .filter(
          (row) =>
            row.ref.source === "anilist" && /^[1-9]\d*$/.test(row.ref.sourceId),
        )
        .map((row) => Number(row.ref.sourceId)),
    ),
  ].slice(0, 24);
  const recovery = useQuery({
    queryKey: ["anime-history-titles", missingIds],
    queryFn: () => bridge.anime.snapshots(missingIds),
    enabled: !loading && !failure && missingIds.length > 0,
    staleTime: 300000,
    retry: false,
  });
  const model = useMemo(
    () =>
      animeHomeModel(
        watchlist.data ?? [],
        history.data ?? [],
        lists.data ?? [],
        progress.data ?? {},
        recovery.data ?? [],
      ),
    [watchlist.data, history.data, lists.data, progress.data, recovery.data],
  );
  const continueWatching = model.continueWatching.filter(
    (row) =>
      !continueShelf.hidden(
        { kind: "anime", ref: { ...row.item, kind: "anime" } },
        row.progress?.updatedAt ?? 0,
      ),
  );
  const playing = (item: MediaItem) =>
    controls.actions.isPending &&
    mediaKey(controls.actions.variables.item) === mediaKey(item);
  // A title keeps playing from the source it was last watched on.
  const providerFor = (item: MediaItem) =>
    rememberedShowProvider(item) ?? hub.provider;
  const canPlay = (item: MediaItem) => {
    if (hub.sources.isPending) return true;
    const provider = providerFor(item);
    return provider === "local"
      ? hub.hasLocal
      : !!hub.sources.data?.some((source) => source.id === provider);
  };
  const play = (item: MediaItem) =>
    controls.actions.mutate({ item, provider: providerFor(item) });
  const progressPending =
    loading || (!failure && missingIds.length > 0 && recovery.isPending);
  const inProgress = useContinueEntries({
    anime: continueWatching,
    provider: hub.provider,
    playAnime: play,
    canPlayAnime: canPlay,
    animePending: playing,
    animeError: (item) =>
      controls.actions.error &&
      mediaKey(controls.actions.variables.item) === mediaKey(item)
        ? controls.actions.error.message
        : undefined,
    progress: progress.data,
    snapshots: [
      ...(watchlist.data ?? []).map((row) => row.snapshot),
      ...(history.data ?? []).map((row) => row.snapshot).reverse(),
    ],
    loading: watchlist.isPending || history.isPending || progress.isPending,
    showAdult: settings?.privacy.showAdultContent === true,
    alphabetical: settings?.appearance.continueWatchingSort === "alphabetical",
    shelf: continueShelf,
    origin,
    full,
  });

  return {
    continueShelf,
    watchlist,
    history,
    progress,
    lists,
    loading,
    failure,
    untracked,
    recovery,
    model,
    playing,
    play,
    providerFor,
    canPlay,
    progressPending,
    inProgress,
  };
}
