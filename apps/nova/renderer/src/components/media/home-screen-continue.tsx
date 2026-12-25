import { useMutation, useQueries } from "@tanstack/react-query";
import { formatTimecode } from "@vestra/core/format";
import { mediaKey, type MediaItem, type WatchProgress } from "@vestra/types";
import { Play } from "lucide-react";
import { Link } from "react-router";

import { AnimeCarousel, AnimePoster } from "@/components/media/anime-hub-cards";
import { screenDetailsHref } from "@/components/media/anime-command";
import { bridge } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import {
  RemoveFromContinueButton,
  type useContinueShelf,
} from "@/lib/use-continue-shelf";
import type { ContinueTarget } from "../../../../shared/continue-shelf";

const shelfDefinitions = [
  {
    kind: "movie",
    title: "Continue watching movies",
    href: "/films",
    browse: "Browse movies",
  },
  {
    kind: "tv",
    title: "Continue watching TV shows",
    href: "/series",
    browse: "Browse TV shows",
  },
] as const;

export function HomeScreenContinue({
  progress,
  snapshots,
  loading,
  showAdult,
  continueShelf,
}: {
  progress: Record<string, WatchProgress> | undefined;
  snapshots: MediaItem[];
  loading: boolean;
  showAdult: boolean;
  continueShelf: ReturnType<typeof useContinueShelf>;
}) {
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
    if (!continueShelf.hidden(target, entry.updatedAt))
      latest.set(key, { entry, target });
  }

  const shelves = shelfDefinitions.map((shelf) => ({
    ...shelf,
    entries: [...latest]
      .filter(([, { target }]) => target.kind === shelf.kind)
      .slice(0, 12),
  }));
  const missing = shelves.flatMap(({ entries }) =>
    entries.filter(([key]) => !titles.has(key)),
  );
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

  const resume = useMutation({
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
      ) {
        throw Error(
          "The saved playback source is unavailable. Open details to choose another source.",
        );
      }
      return { queue, index };
    },
  });

  function play(item: MediaItem, entry: WatchProgress) {
    const { sessionId } = usePlayer.getState();
    resume.mutate(entry, {
      onSuccess: ({ queue, index }) => {
        const player = usePlayer.getState();
        if (player.sessionId === sessionId)
          player.open(item, queue, index, entry.positionSeconds);
      },
    });
  }

  return shelves.map(({ kind, title, href, browse, entries }) => {
    const cards = entries.flatMap(([key, { entry, target }]) => {
      const item = titles.get(key);
      if (!item || (!showAdult && item.isAdult === true)) return [];
      return [
        <article className="hub-card" data-landscape="true" key={key}>
          <Link
            className="hub-card-cover"
            to={screenDetailsHref(item)}
            aria-label={`Details for ${item.title}`}
            data-screen-return={`home-details:${key}`}
          >
            <AnimePoster item={item} landscape />
            <progress
              className="hub-cover-progress"
              max={1}
              value={entry.percent}
              aria-label={`Watch progress for ${item.title}`}
            />
          </Link>
          <Link
            className="hub-card-name"
            to={screenDetailsHref(item)}
            data-screen-return={`home-title:${key}`}
          >
            {item.title}
          </Link>
          <p className="hub-card-facts">
            {kind === "tv" &&
              entry.episodeNumber != null &&
              `Episode ${entry.episodeNumber} · `}
            {formatTimecode(entry.positionSeconds)}
          </p>
          <div className="hub-card-actions">
            <button
              type="button"
              className="hub-card-play"
              aria-label={`Resume ${item.title}`}
              disabled={resume.isPending}
              onClick={() => play(item, entry)}
            >
              <Play size={14} aria-hidden="true" />
              {resume.isPending && mediaKey(resume.variables.ref) === key
                ? "Opening…"
                : "Resume"}
            </button>
          </div>
          <RemoveFromContinueButton
            title={item.title}
            disabled={continueShelf.remove.isPending}
            onClick={() => continueShelf.remove.mutate(target)}
          />
          {resume.isError && mediaKey(resume.variables.ref) === key && (
            <p className="text-sm text-error" role="alert">
              {resume.error.message}
            </p>
          )}
        </article>,
      ];
    });
    const recovering = missing.some(
      ([, { target }], index) =>
        target.kind === kind && recovered[index]?.isFetching,
    );
    const failed = missing.some(
      ([, { target }], index) =>
        target.kind === kind && recovered[index]?.isError,
    );
    return (
      <AnimeCarousel
        key={kind}
        id={`home-continue-${kind}`}
        title={title}
        loading={
          continueShelf.isPending || loading || (!cards.length && recovering)
        }
        empty={
          !cards.length ? (
            <div className="hub-empty">
              <p>
                {failed
                  ? "Some saved titles could not be loaded."
                  : "Titles you start watching appear here."}
              </p>
              <Link to={href}>{browse}</Link>
            </div>
          ) : undefined
        }
      >
        {cards}
      </AnimeCarousel>
    );
  });
}
