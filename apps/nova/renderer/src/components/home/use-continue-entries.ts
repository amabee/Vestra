import { useEffect, useRef, useState } from "react";
import { useMutation, useQueries } from "@tanstack/react-query";
import { mediaKey, type MediaItem, type WatchProgress } from "@vestra/types";
import { useNavigate } from "react-router";

import { screenDetailsHref } from "@/components/media/anime-command";
import { animeDetailLink } from "@/components/media/anime-hub-cards";
import {
  useMangaSources,
  useRecentManga,
} from "@/components/manga/use-recent-manga";
import { bridge } from "@/lib/bridge";
import { CoverLookups } from "@/lib/cover-lookups";
import { usePlayer } from "@/lib/player-store";
import { ReaderImages } from "@/lib/reader-images";
import type { useContinueShelf } from "@/lib/use-continue-shelf";
import type { ContinueTarget } from "../../../../shared/continue-shelf";
import type { MangaBook } from "../../../../shared/manga";

export interface MangaArtwork {
  book: MangaBook;
  source: string;
  images: ReaderImages;
  lookups: CoverLookups;
}

/** One title the user is part-way through, whatever kind of media it is. */
export interface ContinueEntry {
  key: string;
  kind: "anime" | "movie" | "tv" | "manga";
  title: string;
  updatedAt: number;
  percent: number | null;
  /** Second line on a card: "Episode 6, 10 min left". */
  detail: string;
  /** The same fact as a sentence, for the large title. */
  sentence: string;
  /** The main button: "Resume episode 6". */
  action: string;
  /** Accessible name of the artwork button. */
  label: string;
  /** Restores focus and scroll position on Back. */
  returnKey?: string;
  detailsHref?: string;
  item?: MediaItem;
  manga?: MangaArtwork;
  target: ContinueTarget;
  /** False when the source it plays from is missing. */
  playable: boolean;
  pending: boolean;
  error?: string;
  resume: () => void;
}

function minutesLeft(progress: WatchProgress) {
  if (!progress.durationSeconds) return null;
  return Math.max(
    1,
    Math.round((progress.durationSeconds - progress.positionSeconds) / 60),
  );
}

export function watchWording(
  kind: "anime" | "movie" | "tv",
  entry: WatchProgress,
) {
  const left = minutesLeft(entry);
  const number = entry.episodeNumber;
  const what =
    kind === "movie"
      ? "Film"
      : number != null
        ? `Episode ${number}`
        : "Episode in progress";
  return {
    detail: left === null ? what : `${what}, ${left} min left`,
    sentence:
      left === null
        ? what
        : `${left} ${left === 1 ? "minute" : "minutes"} left${kind !== "movie" && number != null ? ` in episode ${number}` : ""}`,
    action:
      kind !== "movie" && number != null
        ? `Resume episode ${number}`
        : "Resume",
  };
}

export function useContinueEntries({
  anime,
  provider,
  playAnime,
  canPlayAnime,
  animePending,
  animeError,
  progress,
  snapshots,
  loading,
  showAdult,
  alphabetical,
  shelf,
  origin,
  full,
}: {
  anime: { item: MediaItem; progress?: WatchProgress }[];
  provider: string;
  playAnime: (item: MediaItem) => void;
  canPlayAnime: (item: MediaItem) => boolean;
  animePending: (item: MediaItem) => boolean;
  animeError: (item: MediaItem) => string | undefined;
  progress: Record<string, WatchProgress> | undefined;
  snapshots: MediaItem[];
  loading: boolean;
  showAdult: boolean;
  alphabetical: boolean;
  shelf: ReturnType<typeof useContinueShelf>;
  origin: "home" | "library";
  full: boolean;
}) {
  const navigate = useNavigate();

  /* Films and TV shows */
  const titles = new Map(snapshots.map((item) => [mediaKey(item), item]));
  const latest = new Map<
    string,
    { entry: WatchProgress; target: ContinueTarget }
  >();
  for (const entry of Object.values(progress ?? {}).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  )) {
    if (entry.ref.kind !== "movie" && entry.ref.kind !== "tv") continue;
    if (entry.completed || entry.positionSeconds <= 0) continue;
    const key = mediaKey(entry.ref);
    if (latest.has(key)) continue;
    const { ref } = entry;
    const target: ContinueTarget =
      ref.kind === "movie"
        ? { kind: "movie", ref: { ...ref, kind: "movie" } }
        : { kind: "tv", ref: { ...ref, kind: "tv" } };
    if (!shelf.hidden(target, entry.updatedAt))
      latest.set(key, { entry, target });
  }
  const screens = [...latest].slice(0, full ? 120 : 24);
  const missing = screens.filter(([key]) => !titles.has(key));
  const recovered = useQueries({
    queries: missing.map(([, { entry }]) => ({
      queryKey: [
        "details",
        entry.ref.source,
        entry.ref.kind,
        entry.ref.sourceId,
      ],
      queryFn: () => bridge.media.details(entry.ref),
      enabled: !loading,
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  for (const [index, [key]] of missing.entries()) {
    const details = recovered[index]?.data;
    if (details) titles.set(key, details);
  }
  const resumeScreen = useMutation({
    mutationFn: async (entry: WatchProgress) => {
      const queue = (await bridge.media.resolvePlayback(entry.ref)).filter(
        (source) => source.kind === "file" || source.kind === "stream",
      );
      const matchesSavedId = (source: (typeof queue)[number]) =>
        (source.fileId ?? source.progressId ?? null) === entry.episodeId;
      const index = queue.findIndex(matchesSavedId);
      if (
        index < 0 ||
        queue.some(
          (source, candidate) => candidate > index && matchesSavedId(source),
        ) ||
        (entry.episodeId === null && entry.ref.kind === "tv")
      )
        throw Error(
          "The saved playback source is unavailable. Open the title to play it from another one.",
        );
      return { queue, index };
    },
  });
  function playScreen(item: MediaItem, entry: WatchProgress) {
    const { sessionId } = usePlayer.getState();
    resumeScreen.mutate(entry, {
      onSuccess: ({ queue, index }) => {
        const player = usePlayer.getState();
        if (player.sessionId === sessionId)
          player.open(item, queue, index, entry.positionSeconds);
      },
    });
  }

  /* Manga */
  const sources = useMangaSources();
  const recent = useRecentManga(sources.data ?? [], shelf);
  const [images] = useState(
    () => new ReaderImages((handle) => bridge.manga.image(handle)),
  );
  const [lookups] = useState(() => new CoverLookups());
  const lease = useRef(0);
  useEffect(() => {
    const current = ++lease.current;
    return () =>
      queueMicrotask(() => {
        if (lease.current === current) {
          images.dispose();
          lookups.dispose();
        }
      });
  }, [images, lookups]);

  const entries: ContinueEntry[] = [];
  for (const row of anime) {
    if (!row.progress || (!showAdult && row.item.isAdult === true)) continue;
    entries.push({
      key: mediaKey(row.item),
      kind: "anime",
      title: row.item.title,
      updatedAt: row.progress.updatedAt,
      percent: row.progress.percent,
      ...watchWording("anime", row.progress),
      label: `Resume ${row.item.title}`,
      detailsHref: animeDetailLink(row.item, provider),
      item: row.item,
      target: { kind: "anime", ref: { ...row.item, kind: "anime" } },
      playable: canPlayAnime(row.item),
      pending: animePending(row.item),
      error: animeError(row.item),
      resume: () => playAnime(row.item),
    });
  }
  for (const [key, { entry, target }] of screens) {
    const item = titles.get(key);
    if (!item || (!showAdult && item.isAdult === true)) continue;
    const kind = entry.ref.kind === "movie" ? "movie" : "tv";
    const mine =
      !!resumeScreen.variables && mediaKey(resumeScreen.variables.ref) === key;
    entries.push({
      key,
      kind,
      title: item.title,
      updatedAt: entry.updatedAt,
      percent: entry.percent,
      ...watchWording(kind, entry),
      label: `Resume ${item.title}`,
      returnKey: `${origin}-title:${key}`,
      detailsHref: screenDetailsHref(item),
      item,
      target,
      playable: true,
      pending: mine && resumeScreen.isPending,
      error: mine ? resumeScreen.error?.message : undefined,
      resume: () => playScreen(item, entry),
    });
  }
  for (const { source, book, progress: reading } of recent.data.entries.slice(
    0,
    full ? undefined : 12,
  )) {
    const key = JSON.stringify([source, book.id]);
    entries.push({
      key: `manga:${key}`,
      kind: "manga",
      title: book.title,
      updatedAt: Date.parse(reading.updatedAt) || 0,
      percent: null,
      detail: `Manga, page ${reading.page + 1}`,
      sentence: `You stopped on page ${reading.page + 1}`,
      action: "Continue reading",
      label: `Continue reading ${book.title}`,
      returnKey: `${origin}-manga:${key}`,
      manga: { book, source, images, lookups },
      target: { kind: "manga", source, book: book.id },
      playable: true,
      pending: false,
      resume: () => {
        const params = new URLSearchParams({
          source,
          bookSource: source,
          book: book.id,
          title: book.title.slice(0, 500),
          read: "1",
          resume: "1",
        });
        void navigate(`/manga?${params}`, { state: { mangaParent: origin } });
      },
    });
  }
  entries.sort((a, b) => b.updatedAt - a.updatedAt);
  // The large title is always the most recent one; the preference orders the rest.
  if (alphabetical && entries.length > 2)
    entries.splice(
      1,
      entries.length - 1,
      ...entries.slice(1).sort((a, b) => a.title.localeCompare(b.title)),
    );

  return {
    entries,
    images,
    lookups,
    isPending:
      shelf.isPending || loading || recovered.some((query) => query.isLoading),
    failed:
      recovered.some((query) => query.isError) ||
      !!sources.error ||
      !!recent.error,
    retry: () => {
      for (const query of recovered) if (query.isError) void query.refetch();
      if (sources.error) void sources.refetch();
      if (recent.error) void recent.refetch();
    },
  };
}
