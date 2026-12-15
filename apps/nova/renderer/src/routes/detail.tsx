import { Tabs } from "@base-ui/react/tabs";
import { MediaCommand } from "@/components/media/anime-command";
import {
  MediaBanner,
  MediaPageBackground,
} from "@/components/media/media-banner";
import "@/components/media/anime-details.css";
import "@/components/media/screen-details.css";
import { AnimePoster } from "@/components/media/anime-hub-cards";
import { screenPosterUrl } from "@/components/media/screen-artwork";
import { AnimeDetails } from "@/components/media/anime-details";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDuration } from "@vestra/core/format";
import {
  mediaKey,
  parseMediaKey,
  type MediaItem,
  type MediaRef,
  type PlaybackSource,
  type WatchProgress,
} from "@vestra/types";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  Loader2,
  Play,
  RotateCcw,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import { Notice, Page, SectionRule } from "@/components/layout/page";
import { bridge } from "@/lib/bridge";
import {
  rememberedShowProvider,
  rememberShowProvider,
} from "@/lib/show-provider";
import { usePlayer } from "@/lib/player-store";
import { ReportProblem } from "@/components/report-problem";
import { playbackIssue } from "../../../shared/playback-errors";
import { sourceRecoveryResume, tvProviderQueue } from "@/lib/playback-recovery";
import {
  keys,
  useBookmarks,
  useLibrary,
  useLibraryUpdates,
  useProgress,
  useWatchlist,
} from "@/lib/queries";

/** Below this an entry is an accidental open, not somewhere to return to. */
const MIN_PROGRESS = 0.01;

function isInAppPlayback(source: PlaybackSource): boolean {
  return source.kind === "file" || source.kind === "stream";
}

type EpisodeFilter = "all" | "unwatched" | "bookmarked";

interface EpisodeView {
  source: PlaybackSource;
  /** Index into the play queue — not the episode number. */
  index: number;
  /** Storage key shared by progress and bookmarks. */
  key: string;
  watch: WatchProgress | null;
  bookmarked: boolean;
  title: string;
  number: string;
  /** Runtime of the file itself, once it has been read. */
  runtimeSeconds: number | null;
  /** Still frame URL, or null until one has been taken. */
  still: string | null;
}

/**
 * Detail view.
 *
 * Reached from any catalogue row. The ref is carried in the URL rather than in
 * navigation state so a reload, or a link, resolves to the same page — state
 * would be gone on both.
 */
export function DetailRoute() {
  const { source, kind, id } = useParams();
  const [params] = useSearchParams();
  return kind === "anime" && params.get("files") !== "1" ? (
    <AnimeDetails />
  ) : (
    <MediaDetailsRoute
      key={kind === "tv" ? JSON.stringify([source, id]) : undefined}
    />
  );
}

function MediaDetailsRoute() {
  const { source, kind, id } = useParams();
  const navigate = useNavigate();
  const page = useRef<HTMLDivElement>(null);
  const providerOptions = useRef<HTMLDetailsElement>(null);
  const primaryAction = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const main = page.current?.closest("main");
    if ((kind === "movie" || kind === "tv") && main) main.scrollTop = 0;
  }, [kind, source, id]);
  const [params, setParams] = useSearchParams();
  const ref = parseMediaKey(`${source}:${kind}:${id}`);
  const isTv = kind === "tv";
  const isScreen = kind === "movie" || isTv;
  const [pickedProvider, setPickedProvider] = useState<{
    key: string;
    id: string;
  }>();
  const titleKey = ref ? mediaKey(ref) : "";
  const selectedSource =
    (params.get("source") || undefined) ??
    (isScreen && ref
      ? ((pickedProvider?.key === titleKey ? pickedProvider.id : undefined) ??
        rememberedShowProvider(ref) ??
        (ref.source.startsWith("ext-") ? ref.source : undefined))
      : undefined);
  const streamingProviders = useQuery({
    queryKey: ["screen-sources", kind],
    queryFn: () => bridge.screen.sources(kind as "movie" | "tv"),
    enabled: kind === "movie" || kind === "tv",
  });
  const choosingProvider = isScreen && params.get("chooseSource") === "1";
  useLayoutEffect(() => {
    if (!choosingProvider || streamingProviders.isPending) return;
    if (kind === "tv") {
      primaryAction.current?.focus();
      return;
    }
    const options = providerOptions.current;
    if (options) options.open = true;
    options?.scrollIntoView({ block: "nearest" });
    options
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
  }, [choosingProvider, streamingProviders.isPending, titleKey, kind]);
  const open = usePlayer((state) => state.open);

  const details = useQuery({
    queryKey: ["details", source, kind, id],
    queryFn: () => bridge.media.details(ref as MediaItem),
    enabled: ref !== null,
  });

  const sources = useQuery({
    queryKey: ["playback", source, kind, id, selectedSource],
    queryFn: async () => {
      const queue = await bridge.media.resolvePlayback(
        ref as MediaItem,
        selectedSource,
      );
      if (kind === "tv" && selectedSource) {
        return [
          ...tvProviderQueue(queue, selectedSource),
          ...(selectedSource === "builtin"
            ? queue.filter((entry) => entry.kind === "external")
            : []),
        ];
      }
      if (!isScreen || !selectedSource || selectedSource === "builtin")
        return queue;
      return queue.filter(
        (entry) =>
          entry.kind === "stream" && entry.streamingProvider === selectedSource,
      );
    },
    enabled: ref !== null,
  });

  const localTv = useQuery({
    queryKey: ["tv-local-files", kind === "tv" ? titleKey : null],
    queryFn: () => bridge.media.resolvePlayback(ref as MediaItem, "builtin"),
    enabled: kind === "tv" && !!ref,
    staleTime: 30000,
    retry: false,
  });

  const start = useMutation({
    mutationFn: async (
      playback: PlaybackSource & { qualityLocator?: string },
    ) => {
      // Deep links belong in a browser; extension streams stay in the player.
      if (playback.kind === "external") {
        await bridge.shell.openExternal(playback.locator);
        return;
      }

      // Hand the player every in-app source, not just the chosen one, so it can
      // move to the next episode without coming back here for the list. The
      // adapter already returns them ordered by season and episode.
      const playable = (sources.data ?? []).filter(isInAppPlayback);
      const index = playable.findIndex(
        (source) => source.locator === playback.locator,
      );

      open(
        (details.data ?? ref) as MediaItem,
        playable.length > 0 ? playable : [playback],
        index < 0 ? 0 : index,
        null,
        playback.qualityLocator
          ? { [playback.locator]: playback.qualityLocator }
          : {},
      );
    },
  });

  /* ---------------------------------------------------------------------- *
   * Episodes
   * ---------------------------------------------------------------------- */

  const queryClient = useQueryClient();
  const progress = useProgress();
  const bookmarks = useBookmarks();
  const library = useLibrary();
  const watchlist = useWatchlist();
  const [episodeSearch, setEpisodeSearch] = useState("");
  const [filter, setFilter] = useState<EpisodeFilter>("all");
  const baseKey = ref ? mediaKey(ref) : "";
  const seasonKey =
    kind === "tv" && baseKey ? `vestra:season:${baseKey}` : null;
  const [selectedSeason, setSelectedSeason] = useState(() => {
    if (seasonKey) {
      try {
        return localStorage.getItem(seasonKey) ?? "all";
      } catch {
        // Browsing and playback also work in sessions with storage disabled.
      }
    }
    return "all";
  });
  function selectSeason(value: string) {
    setSelectedSeason(value);
    if (!seasonKey) return;
    try {
      if (value === "all") localStorage.removeItem(seasonKey);
      else localStorage.setItem(seasonKey, value);
    } catch {
      // The selection remains active for the current view.
    }
  }

  // Runtimes and stills are read in the background, so this page has to be
  // told when they land rather than only reading them once on mount.
  useLibraryUpdates();

  const savedToList = watchlist.data?.some(
    (row) => mediaKey(row.ref) === baseKey,
  );
  const saveTitle = useMutation({
    mutationFn: () => {
      if (!details.data) throw Error("Title information is unavailable.");
      return bridge.watchlist.add(details.data, "planned");
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: keys.watchlist }),
  });

  /**
   * Everything the list needs about each playable file, in one pass.
   *
   * Progress and bookmarks are stored under the same key, so they are looked
   * up together rather than threaded separately through the card.
   */
  const episodes = useMemo<EpisodeView[]>(() => {
    const local = (sources.data ?? []).filter(isInAppPlayback);

    // Real episode titles, where the provider has them. TMDb does; AniList
    // returns no per-episode data at all, so for anime this stays empty and
    // the generated "Ep 3" is what shows.
    const catalogue = new Map<
      string,
      NonNullable<typeof details.data>["seasons"][number]["episodes"][number]
    >();
    for (const season of details.data?.seasons ?? []) {
      for (const episode of season.episodes) {
        catalogue.set(
          `${season.seasonNumber}:${episode.episodeNumber}`,
          episode,
        );
      }
    }

    // Runtime and still come from the library record rather than the playback
    // source: they are properties of the file, are filled in long after it was
    // indexed, and only local sources have them at all.
    const byFileId = new Map(
      (library.data ?? []).map((file) => [file.id, file]),
    );

    return local.map((entry, index) => {
      const progressId = entry.fileId ?? entry.progressId;
      const key = progressId ? `${baseKey}#${progressId}` : baseKey;
      const metadata =
        entry.episode == null
          ? undefined
          : catalogue.get(`${entry.season ?? 1}:${entry.episode}`);

      const file = entry.fileId ? byFileId.get(entry.fileId) : undefined;

      return {
        source: entry,
        index,
        key,
        watch: progress.data?.[key] ?? null,
        bookmarked: bookmarks.data?.[key] !== undefined,
        title:
          metadata?.title ??
          (entry.episode == null
            ? (entry.label ?? entry.fileName ?? "Untitled")
            : (entry.label ?? `Episode ${entry.episode}`)),
        number: String(entry.episode ?? index + 1).padStart(2, "0"),
        runtimeSeconds:
          file?.durationSeconds ?? metadata?.durationSeconds ?? null,
        still:
          file?.thumbnailPath && entry.fileId
            ? `vestra-media://thumb/${encodeURIComponent(entry.fileId)}`
            : (metadata?.still ??
              (isTv ? (details.data?.images.backdrop ?? null) : null)),
      };
    });
  }, [
    sources.data,
    details.data,
    progress.data,
    bookmarks.data,
    library.data,
    baseKey,
    isTv,
  ]);

  const externals = (sources.data ?? []).filter(
    (entry) => entry.kind === "external",
  );

  const seasons = [
    ...new Set(episodes.map((entry) => entry.source.season ?? 1)),
  ].sort((a, b) => a - b);
  const seasonFilter = seasons.some((value) => String(value) === selectedSeason)
    ? selectedSeason
    : "all";
  const seasonEpisodes = useMemo(
    () =>
      seasonFilter === "all"
        ? episodes
        : episodes.filter(
            (entry) => String(entry.source.season ?? 1) === seasonFilter,
          ),
    [episodes, seasonFilter],
  );

  /**
   * Where "Continue" goes.
   *
   * Prefer the most recently started unfinished episode in the chosen season.
   * With all seasons selected, consider the entire queue.
   */
  const continueFromShelf = kind === "tv" && params.get("continue") === "1";
  const normalResume = useMemo(() => {
    const candidates = continueFromShelf ? episodes : seasonEpisodes;
    const started = candidates
      .filter(
        (entry) =>
          entry.watch &&
          !entry.watch.completed &&
          entry.watch.percent >= MIN_PROGRESS,
      )
      .sort((a, b) => (b.watch?.updatedAt ?? 0) - (a.watch?.updatedAt ?? 0));

    return (
      started[0] ?? candidates.find((entry) => !entry.watch?.completed) ?? null
    );
  }, [continueFromShelf, episodes, isTv, seasonEpisodes]);
  const recoveringEpisode = isScreen && params.has("resumeEpisode");
  const recovery = recoveringEpisode
    ? sourceRecoveryResume(
        params,
        episodes.map((entry) => entry.source),
      )
    : null;
  const resume = recoveringEpisode
    ? recovery
      ? episodes[recovery.index]
      : null
    : normalResume;

  const playEpisode = (
    entry: EpisodeView,
    startAt: number | null,
    qualityLocator?: string,
  ) => {
    const provider =
      (kind === "tv" ? entry.source.streamingProvider : selectedSource) ??
      entry.source.streamingProvider ??
      selectedSource ??
      (entry.source.kind === "file" ? "builtin" : undefined);
    if (isScreen && ref && provider) {
      rememberShowProvider(ref, provider);
      // Keep the current queue during playback, including its position.
      if (!selectedSource) setPickedProvider({ key: titleKey, id: provider });
    }
    const queue = !isScreen
      ? episodes
      : kind === "tv" && provider
        ? episodes.filter((each) =>
            provider === "builtin"
              ? each.source.kind === "file"
              : each.source.streamingProvider === provider,
          )
        : provider === "builtin"
          ? episodes.filter((each) => !each.source.streamingProvider)
          : provider
            ? episodes.filter(
                (each) =>
                  each.source.kind === "stream" &&
                  (!each.source.streamingProvider ||
                    each.source.streamingProvider === provider),
              )
            : episodes;
    open(
      (details.data ?? ref) as MediaItem,
      queue.map((each) => each.source),
      queue.indexOf(entry),
      startAt,
      qualityLocator ? { [entry.source.locator]: qualityLocator } : {},
    );
    if (recoveringEpisode || choosingProvider) {
      const next = new URLSearchParams(params);
      for (const key of [
        "chooseSource",
        "resumeEpisode",
        "resumeSeason",
        "resumeAt",
      ])
        next.delete(key);
      setParams(next, { replace: true });
    }
  };

  const toggleBookmark = useMutation({
    mutationFn: (episodeId: string | null | undefined) =>
      bridge.bookmarks.toggle({
        ref: ref as MediaRef,
        episodeId: episodeId ?? null,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: keys.bookmarks }),
  });

  /**
   * Mark an episode watched or unwatched by hand.
   *
   * Completion is derived from position over duration, so a runtime is needed.
   * The file's own runtime is used where it is known, falling back to whatever
   * playback last recorded, and finally to a single second — enough to set the
   * flag, and never shown, because a finished episode displays no time.
   */
  const setWatched = useMutation({
    mutationFn: async (input: { entry: EpisodeView; watched: boolean }) => {
      const seconds =
        input.entry.runtimeSeconds ?? input.entry.watch?.durationSeconds ?? 1;

      await bridge.progress.save({
        ref: ref as MediaRef,
        episodeId: input.entry.source.fileId ?? input.entry.source.progressId,
        episodeNumber: input.entry.source.episode ?? null,
        positionSeconds: input.watched ? seconds : 0,
        durationSeconds: seconds,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.progress }),
  });

  const visible = seasonEpisodes
    .filter((entry) =>
      `${entry.title} ${entry.source.episode ?? ""}`
        .toLowerCase()
        .includes(episodeSearch.trim().toLowerCase()),
    )
    .filter((entry) =>
      filter === "unwatched"
        ? !entry.watch?.completed
        : filter === "bookmarked"
          ? entry.bookmarked
          : true,
    );

  /**
   * Episodes grouped under their season.
   *
   * A library that has both seasons of a show matched to one entry would
   * otherwise show two runs of 01–12 with nothing to tell them apart, and the
   * season had to be repeated on every single row to compensate.
   */
  const groups = [
    ...visible
      .reduce((map, entry) => {
        const season = entry.source.season ?? 1;
        map.set(season, [...(map.get(season) ?? []), entry]);
        return map;
      }, new Map<number, EpisodeView[]>())
      .entries(),
  ]
    .sort(([a], [b]) => a - b)
    .map(([season, items]) => ({ season, items }));

  // Worth naming only when it is not simply "season one of one".
  const showSeasons = groups.length > 1 || (groups[0]?.season ?? 1) !== 1;

  // Somewhere to pick up from, as opposed to somewhere to start.
  const resumeFrom =
    resume?.watch &&
    !resume.watch.completed &&
    resume.watch.percent >= MIN_PROGRESS
      ? resume.watch
      : null;

  if (!ref) {
    return (
      <Page>
        <Notice
          title="Unreadable link"
          body="That media reference is not valid."
        />
      </Page>
    );
  }

  const data = details.data;
  const backdrop = data?.images.backdrop ?? null;
  const currentProvider = selectedSource ?? resume?.source.streamingProvider;
  const activeProvider = streamingProviders.data?.find(
    (entry) => entry.id === currentProvider,
  );
  const providerLabel =
    activeProvider?.name ??
    (currentProvider === "builtin" || resume?.source.kind === "file"
      ? "Local files"
      : currentProvider
        ? "Selected provider unavailable"
        : "Available sources");
  const canChangeProvider =
    kind === "movie" &&
    (!!streamingProviders.data?.length ||
      (currentProvider && currentProvider !== "builtin"));
  const openTvSources =
    kind === "tv" &&
    !!data &&
    (!resume || choosingProvider) &&
    (!!streamingProviders.data?.length ||
      localTv.data?.some((entry) => entry.kind === "file"));
  const resumePosition =
    recovery?.startAt ??
    (resumeFrom ? Math.floor(resumeFrom.positionSeconds) : 0);

  const titleFacts = (
    <dl className="anime-facts">
      <div>
        <dt>Format</dt>
        <dd>{kind === "movie" ? "Movie" : "Series"}</dd>
      </div>
      {data?.year && (
        <div>
          <dt>Released</dt>
          <dd>{data.year}</dd>
        </div>
      )}
      {!!episodes.length && (
        <div>
          <dt>{kind === "movie" ? "Available versions" : "Episodes"}</dt>
          <dd>{episodes.length}</dd>
        </div>
      )}
      {seasons.length > 1 && (
        <div>
          <dt>Seasons</dt>
          <dd>{seasons.length}</dd>
        </div>
      )}
      {!!data?.durationSeconds && (
        <div>
          <dt>Runtime</dt>
          <dd>{formatDuration(data.durationSeconds)}</dd>
        </div>
      )}
      {!!data?.countries.length && (
        <div>
          <dt>Country</dt>
          <dd>{data.countries.join(", ")}</dd>
        </div>
      )}
      {!!data?.studios.length && (
        <div>
          <dt>Studio</dt>
          <dd>{data.studios.join(", ")}</dd>
        </div>
      )}
    </dl>
  );
  const titleNavigation = (
    <nav className="anime-navigation" aria-label="Title navigation">
      <button
        type="button"
        className="anime-text-button"
        onClick={() => void navigate(-1)}
      >
        <ArrowLeft size={16} /> Back
      </button>
      <Link
        className="anime-text-link"
        to={kind === "movie" ? "/films" : "/series"}
      >
        Browse {kind === "movie" ? "movies" : "series"}
      </Link>
      {(kind === "movie" || kind === "tv") && <MediaCommand kind={kind} />}
    </nav>
  );

  return (
    <div
      ref={page}
      className={`anime-details nova-media-page screen-details${isTv ? " anime-show-details tv-show-details" : ""}`}
    >
      <MediaPageBackground image={backdrop ?? data?.images.poster} />
      {!isTv && titleNavigation}
      <header className="anime-hero" data-has-backdrop={!!backdrop}>
        <MediaBanner
          className="anime-backdrop"
          backdrop={backdrop}
          fallback={data?.images.poster}
        />
        {isTv && titleNavigation}
        <div className="anime-hero-body">
          {!isTv && (
            <div className="anime-poster-column">
              <div className="anime-poster">
                {data ? (
                  <AnimePoster
                    item={{
                      ...data,
                      images: {
                        ...data.images,
                        poster: screenPosterUrl(data.images.poster),
                      },
                    }}
                  />
                ) : (
                  <div
                    className="screen-cover-placeholder"
                    aria-label="Loading cover"
                  />
                )}
              </div>
              {episodes.length > 0 && (
                <div className="anime-series-progress">
                  <div>
                    <span>Viewing progress</span>
                    <span>
                      {
                        episodes.filter((entry) => entry.watch?.completed)
                          .length
                      }{" "}
                      / {episodes.length}
                    </span>
                  </div>
                  <progress
                    aria-label="Completed titles"
                    max={episodes.length}
                    value={
                      episodes.filter((entry) => entry.watch?.completed).length
                    }
                  />
                </div>
              )}
            </div>
          )}
          <div className="anime-introduction">
            <p className="anime-alternative">
              {kind === "movie" ? "Movie" : "TV series"}
            </p>
            {details.isPending ? (
              <div
                className="anime-skeleton anime-title-skeleton"
                aria-label="Loading title"
              />
            ) : (
              <h1>{data?.title ?? "Title unavailable"}</h1>
            )}
            {details.error && (
              <div className="anime-message" role="alert">
                <p>{details.error.message}</p>
                <button
                  className="anime-text-button"
                  onClick={() => void details.refetch()}
                >
                  Retry title
                </button>
              </div>
            )}
            {data?.tagline && (
              <p className="anime-alternative">{data.tagline}</p>
            )}
            <MetaRow data={data} />
            {!!data?.genres.length && (
              <ul className="anime-genres" aria-label="Genres">
                {data.genres.map((genre) => (
                  <li key={genre.id ?? genre.name}>{genre.name}</li>
                ))}
              </ul>
            )}
            {data?.overview && (
              <div className="anime-synopsis" data-selectable>
                <p className={isTv ? "anime-clamp" : undefined}>
                  {data.overview}
                </p>
              </div>
            )}
            <div className="anime-actions">
              <div className={isTv ? "anime-playback-action" : "contents"}>
                <button
                  className="anime-primary"
                  ref={primaryAction}
                  disabled={
                    (!resume && !openTvSources) ||
                    (sources.isPending && !openTvSources)
                  }
                  onClick={() => {
                    if (openTvSources && data) open(data, []);
                    else if (resume) playEpisode(resume, resumePosition);
                  }}
                >
                  {sources.isPending ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Play size={17} className="fill-current" />
                  )}
                  {openTvSources
                    ? "Open player"
                    : sources.isPending
                      ? "Loading playback..."
                      : resumeFrom || recovery
                        ? `Resume ${resume?.title ?? ""}`
                        : kind === "movie"
                          ? "Watch movie"
                          : isTv
                            ? "Watch now"
                            : "Start watching"}
                </button>
                {isTv && (
                  <span className="anime-playback-provider">
                    <strong>{providerLabel}</strong>
                  </span>
                )}
              </div>
              {isScreen && (
                <button
                  className="btn btn-sm"
                  disabled={
                    !data ||
                    watchlist.isPending ||
                    !!savedToList ||
                    saveTitle.isPending
                  }
                  onClick={() => saveTitle.mutate()}
                >
                  <Bookmark size={15} aria-hidden="true" />
                  {savedToList
                    ? "Saved to your list"
                    : isTv
                      ? "Add to library"
                      : "Plan to watch"}
                </button>
              )}
              {!isTv && (
                <a className="anime-text-link" href="#screen-episodes">
                  {kind === "movie" ? "Playback options" : "Browse episodes"}
                </a>
              )}
            </div>
            {isScreen &&
              (!isTv ||
                (recoveringEpisode && !sources.isPending && !recovery)) && (
                <div className="screen-active-provider">
                  {!isTv && (
                    <span>
                      Provider · <strong>{providerLabel}</strong>
                    </span>
                  )}
                  {canChangeProvider && (
                    <button
                      type="button"
                      className="anime-text-button"
                      aria-controls="screen-provider-picker"
                      onClick={() => {
                        const picker = providerOptions.current;
                        if (!picker) return;
                        picker.open = !picker.open;
                        if (picker.open)
                          picker
                            .querySelector<HTMLButtonElement>(
                              "[aria-pressed=true], button",
                            )
                            ?.focus();
                      }}
                    >
                      Change source
                    </button>
                  )}
                  {recoveringEpisode && !sources.isPending && !recovery && (
                    <p role="status">
                      This provider doesn’t have the requested episode. Open the
                      player to try another source, or select an episode below.
                    </p>
                  )}
                </div>
              )}
            {saveTitle.error && (
              <p role="alert" className="anime-error">
                {saveTitle.error.message}
              </p>
            )}
          </div>
        </div>
      </header>
      {!isTv && (
        <section className="anime-information" aria-label="Title information">
          {titleFacts}
        </section>
      )}
      <div
        className={`anime-body screen-details-body${isTv ? " anime-show-content" : ""}`}
      >
        <div className="min-w-0">
          {canChangeProvider && (
            <details
              ref={providerOptions}
              className="screen-streaming-providers"
              aria-label="Streaming providers"
              id="screen-provider-picker"
            >
              <summary className="meta">Playback sources</summary>
              <div className="screen-provider-options">
                {[
                  ...(streamingProviders.data ?? []),
                  { id: "builtin", name: "Local files & links" },
                ].map((provider) => (
                  <button
                    className="btn btn-sm"
                    key={provider.id}
                    aria-pressed={(selectedSource ?? source) === provider.id}
                    onClick={() => {
                      rememberShowProvider(ref, provider.id);
                      setEpisodeSearch("");
                      setParams(
                        (current) => {
                          const next = new URLSearchParams(current);
                          next.set("source", provider.id);
                          next.delete("chooseSource");
                          return next;
                        },
                        { replace: true },
                      );
                    }}
                  >
                    {provider.name}
                  </button>
                ))}
              </div>
              <p className="screen-provider-note">
                Availability and episode lists vary by provider.
              </p>
              {streamingProviders.data?.find(
                (provider) => provider.id === (selectedSource ?? source),
              )?.catalogueSource && (
                <p className="screen-provider-note">
                  Episodes are listed from the catalogue. This provider checks
                  playback availability when you press Play.
                </p>
              )}
            </details>
          )}
          <section id="screen-episodes" className="screen-episode-section">
            <SectionRule
              label={
                episodes.length > 0 && kind !== "movie"
                  ? "Episodes"
                  : "Play from"
              }
              count={sources.data?.length}
              trailing={
                episodes.length > 1 ? (
                  <span className="meta">
                    {episodes.filter((entry) => entry.watch?.completed).length}{" "}
                    watched
                  </span>
                ) : null
              }
            />

            {sources.isPending ? (
              <div className="py-6">
                <Loader2 className="size-5 animate-spin text-base-content/40" />
              </div>
            ) : sources.error ? (
              <div>
                <Notice
                  title={playbackIssue(sources.error).title}
                  body={(sources.error as Error).message}
                />
                <button
                  className="btn btn-sm mt-3"
                  onClick={() => void sources.refetch()}
                >
                  Retry episodes
                </button>
                <ReportProblem
                  area="Movies and Series source matching"
                  source={selectedSource ?? source}
                  error={sources.error}
                />
                {(kind === "movie" || kind === "tv") && (
                  <Link
                    className="btn btn-sm"
                    to={`${kind === "movie" ? "/films" : "/series"}?${new URLSearchParams({ source: selectedSource ?? source ?? "" })}`}
                  >
                    Browse this source
                  </Link>
                )}
              </div>
            ) : (sources.data ?? []).length === 0 ? (
              <>
                <Notice
                  title="No matching playback source"
                  body={
                    kind === "anime"
                      ? "The catalogue name may differ from your streaming provider's title, or the provider may not carry it."
                      : selectedSource && selectedSource !== "builtin"
                        ? kind === "tv"
                          ? "The selected provider has no playable episodes for this title. Open the player to try another source."
                          : "The selected provider has no playable episodes for this title. Choose another source above to keep watching."
                        : "Nothing you own or have configured can play this."
                  }
                />
                {kind === "anime" && (
                  <Link
                    className="btn btn-primary mt-4"
                    to={
                      selectedSource
                        ? `/anime?${new URLSearchParams({ source: selectedSource })}`
                        : "/anime"
                    }
                  >
                    Search your streaming sources
                  </Link>
                )}
              </>
            ) : (
              <div>
                {episodes.length > 0 ? (
                  <div className="mb-4 mt-4 flex flex-wrap items-center gap-3">
                    {resume ? (
                      <button
                        type="button"
                        onClick={() => playEpisode(resume, resumePosition)}
                        className="flex items-center gap-2 rounded-field bg-primary px-4 py-2 text-xs font-medium text-primary-content transition-opacity hover:opacity-90"
                      >
                        <Play className="size-3.5 fill-current" />
                        <span>
                          {resumeFrom || recovery ? "Resume" : "Play"}{" "}
                          {resume.title}
                        </span>
                        {resumeFrom ? (
                          <span className="opacity-70">
                            {formatDuration(
                              Math.max(
                                0,
                                resumeFrom.durationSeconds -
                                  resumeFrom.positionSeconds,
                              ),
                            )}{" "}
                            left
                          </span>
                        ) : null}
                      </button>
                    ) : null}

                    {episodes.length > 1 ? (
                      <div className="flex items-center gap-1">
                        {(["all", "unwatched", "bookmarked"] as const).map(
                          (value) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setFilter(value)}
                              className={`rounded-field border px-2.5 py-1 text-xs capitalize transition-colors ${
                                filter === value
                                  ? "border-primary/50 bg-primary/10 text-primary"
                                  : "rule text-base-content/60 hover:bg-base-200"
                              }`}
                            >
                              {value}
                            </button>
                          ),
                        )}
                      </div>
                    ) : null}
                    {episodes.length > 1 && (
                      <input
                        className="input input-sm screen-episode-search"
                        aria-label="Search episodes"
                        placeholder="Find an episode..."
                        value={episodeSearch}
                        onChange={(event) =>
                          setEpisodeSearch(event.target.value)
                        }
                      />
                    )}
                    {seasons.length > 1 && (
                      <label className="flex items-center gap-2 text-xs">
                        Season
                        <select
                          aria-label="Episode season"
                          className="select select-sm"
                          value={seasonFilter}
                          onChange={(event) => selectSeason(event.target.value)}
                        >
                          <option value="all">All seasons</option>
                          {seasons.map((season) => (
                            <option key={season} value={season}>
                              {season === 0 ? "Specials" : `Season ${season}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                ) : null}

                {episodes.length > 0 && visible.length === 0 ? (
                  <Notice
                    title="Nothing here"
                    body={
                      episodeSearch.trim()
                        ? "No episodes match your search."
                        : filter === "bookmarked"
                          ? "No episodes bookmarked yet."
                          : "Every episode has been watched."
                    }
                  />
                ) : null}

                <div className="space-y-5">
                  {groups.map((group) => (
                    <div key={group.season} className="space-y-2">
                      {showSeasons ? (
                        <h3 className="screen-season-heading">
                          {group.season === 0
                            ? "Specials"
                            : `Season ${group.season}`}
                          <small>
                            {group.items.length}{" "}
                            {group.items.length === 1 ? "episode" : "episodes"}
                          </small>
                        </h3>
                      ) : null}

                      {group.items.map((entry) => (
                        <EpisodeCard
                          key={entry.source.locator}
                          entry={entry}
                          busy={start.isPending}
                          onPlay={(startAt, qualityLocator) =>
                            playEpisode(entry, startAt, qualityLocator)
                          }
                          onBookmark={() =>
                            toggleBookmark.mutate(
                              entry.source.fileId ?? entry.source.progressId,
                            )
                          }
                          onWatched={(watched) =>
                            setWatched.mutate({ entry, watched })
                          }
                        />
                      ))}
                    </div>
                  ))}
                </div>

                {/* Deep links out to the provider, kept plain — they are not
                  episodes and should not look like them. */}
                {externals.map((playback) => (
                  <SourceRow
                    key={`${playback.kind}-${playback.locator}`}
                    playback={playback}
                    busy={start.isPending}
                    onPlay={(qualityLocator) =>
                      start.mutate({ ...playback, qualityLocator })
                    }
                  />
                ))}
              </div>
            )}
          </section>

          {data && data.seasons.length > 0 ? (
            <section className="mt-10">
              {/* The provider's full listing, including episodes with no local
                file. Named apart from the playable list above so the page does
                not carry two headings that both say "Episodes". */}
              <details className="screen-catalogue-episodes">
                <summary>Full episode catalogue</summary>
                {data.seasons.map((season) => (
                  <div key={season.id} className="mt-4">
                    <p className="meta mb-1">
                      Season {season.seasonNumber} · {season.episodes.length}{" "}
                      episodes
                    </p>
                    {season.episodes.map((episode) => (
                      <div
                        key={episode.id}
                        className="grid grid-cols-[3rem_1fr_auto] items-center gap-4 border-b rule px-2 py-2.5"
                      >
                        <span className="index-mark text-right tabular-nums">
                          {String(episode.episodeNumber).padStart(2, "0")}
                        </span>
                        <span className="truncate text-sm">
                          {episode.title ?? `Episode ${episode.episodeNumber}`}
                        </span>
                        <span className="meta">
                          {episode.durationSeconds
                            ? formatDuration(episode.durationSeconds)
                            : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </details>
            </section>
          ) : null}
        </div>
        {isTv && data && (
          <aside className="anime-information" aria-label="Show information">
            <Tabs.Root defaultValue={data.overview ? "about" : "details"}>
              <Tabs.List
                className="anime-about-controls"
                aria-label="Show information"
              >
                <Tabs.Tab value="about">About</Tabs.Tab>
                {!!data.cast.length && <Tabs.Tab value="cast">Cast</Tabs.Tab>}
                <Tabs.Tab value="details">Details</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="about">
                <p className="anime-about-summary">
                  {data.overview ?? "Synopsis unavailable."}
                </p>
              </Tabs.Panel>
              <Tabs.Panel value="cast" className="anime-characters">
                <ul>
                  {data.cast.map((person) => (
                    <li key={person.id}>
                      {person.image && (
                        <img
                          src={person.image}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <div>
                        <strong>{person.name}</strong>
                        {person.role && <span>{person.role}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              </Tabs.Panel>
              <Tabs.Panel value="details">{titleFacts}</Tabs.Panel>
            </Tabs.Root>
          </aside>
        )}
      </div>
    </div>
  );
}

function MetaRow({
  data,
}: {
  data:
    | {
        year: number | null;
        isSeries: boolean;
        rating: { score: number | null };
        certification: string | null;
        studios: string[];
      }
    | null
    | undefined;
}) {
  if (!data) return null;

  const parts: string[] = [];
  if (data.year) parts.push(String(data.year));
  parts.push(data.isSeries ? "Series" : "Film");
  if (data.rating.score !== null)
    parts.push(`${Math.round(data.rating.score)}%`);
  if (data.certification) parts.push(data.certification);
  if (data.studios[0]) parts.push(data.studios[0]);

  return <p className="meta mt-3">{parts.join(" · ")}</p>;
}

/**
 * One playable episode.
 *
 * A card rather than a table row: an episode carries more than a name now —
 * how far in you are, whether it is finished, whether you flagged it — and
 * those do not fit on one line without becoming a wall of text.
 */
function EpisodeCard({
  entry,
  busy,
  onPlay,
  onBookmark,
  onWatched,
}: {
  entry: EpisodeView;
  busy: boolean;
  onPlay: (startAt: number | null, qualityLocator?: string) => void;
  onBookmark: () => void;
  onWatched: (watched: boolean) => void;
}) {
  const { watch } = entry;
  const watched = watch?.completed ?? false;
  const partial = Boolean(watch && !watched && watch.percent >= MIN_PROGRESS);
  const remaining = watch
    ? Math.max(0, watch.durationSeconds - watch.positionSeconds)
    : 0;

  return (
    <article
      className="screen-episode-row group flex flex-wrap items-center gap-4 rounded-box border rule px-4 py-3 transition-colors sm:flex-nowrap"
      data-watched={watched || undefined}
    >
      {/* The still replaces the index once one exists, so the row keeps its
          shape whether or not the file has been read yet. */}
      <div className="relative w-16 shrink-0 overflow-hidden rounded-selector bg-base-300 sm:w-24">
        <div className="aspect-video">
          {entry.still ? (
            <img
              src={entry.still}
              alt=""
              loading="lazy"
              className={`size-full object-cover ${watched ? "opacity-50" : ""}`}
            />
          ) : (
            <span
              className={`index-mark grid size-full place-items-center tabular-nums ${
                watched ? "text-base-content/25" : "text-base-content/50"
              }`}
            >
              {entry.number}
            </span>
          )}
        </div>

        {entry.still ? (
          <span className="absolute left-1 top-1 rounded-selector bg-base-100/80 px-1 text-[10px] font-mono tabular-nums text-base-content/70">
            {entry.number}
          </span>
        ) : null}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p
            className={`truncate text-sm ${watched ? "text-base-content/50" : ""}`}
          >
            {entry.title}
          </p>
          {watched ? (
            <Check className="size-3.5 shrink-0 text-success" />
          ) : null}
          {entry.bookmarked ? (
            <Bookmark className="size-3.5 shrink-0 fill-current text-primary" />
          ) : null}
          {entry.runtimeSeconds ? (
            <span className="meta shrink-0">
              {formatDuration(entry.runtimeSeconds)}
            </span>
          ) : null}
        </div>

        {entry.source.fileName && entry.source.fileName !== entry.title ? (
          <p className="filename truncate" title={entry.source.fileName}>
            {entry.source.fileName}
          </p>
        ) : null}

        {partial ? (
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-base-content/10">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.round((watch?.percent ?? 0) * 100)}%` }}
              />
            </div>
            <span className="meta shrink-0">
              {formatDuration(remaining)} left
            </span>
          </div>
        ) : null}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <CardAction
          label={
            entry.bookmarked
              ? `Remove bookmark from ${entry.title}`
              : `Bookmark ${entry.title}`
          }
          active={entry.bookmarked}
          onClick={onBookmark}
        >
          <Bookmark
            className={`size-4 ${entry.bookmarked ? "fill-current" : ""}`}
          />
        </CardAction>

        <CardAction
          label={
            watched
              ? `Mark ${entry.title} unwatched`
              : `Mark ${entry.title} watched`
          }
          active={watched}
          onClick={() => onWatched(!watched)}
        >
          <Check className="size-4" />
        </CardAction>

        {partial ? (
          <CardAction
            label={`Start ${entry.title} over`}
            onClick={() => onPlay(0)}
          >
            <RotateCcw className="size-4" />
          </CardAction>
        ) : null}

        <button
          type="button"
          disabled={busy}
          aria-label={`${partial ? "Resume" : "Play"} ${entry.title}`}
          onClick={() =>
            onPlay(partial ? Math.floor(watch?.positionSeconds ?? 0) : 0)
          }
          className="ml-1 flex items-center gap-2 rounded-field border border-primary/40 px-3 py-1.5 text-xs text-primary transition-colors hover:bg-primary hover:text-primary-content"
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Play className="size-3.5 fill-current" />
          )}
          {partial ? "Resume" : "Play"}
        </button>
      </div>
    </article>
  );
}

/** A small square icon control on an episode card. */
function CardAction({
  label,
  active = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`grid size-8 place-items-center rounded-field transition-colors ${
        active
          ? "text-primary hover:bg-primary/10"
          : "text-base-content/35 hover:bg-base-200 hover:text-base-content/80"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * One playable source.
 *
 * Adapters are already ranked by priority in the registry — an owned local file
 * outranks a licensed stream, which outranks an external link — so the order
 * here is meaningful and is left alone.
 */
function SourceRow({
  playback,
  index,
  busy,
  onPlay,
}: {
  playback: PlaybackSource;
  index?: number;
  busy: boolean;
  onPlay: (qualityLocator?: string) => void;
}) {
  const external = playback.locator.startsWith("http");

  return (
    <div className="group flex items-center gap-4 border-b rule px-2 py-3 transition-colors hover:bg-base-200/50">
      {index !== undefined ? (
        <span className="index-mark w-8 shrink-0 text-right tabular-nums">
          {String(index + 1).padStart(2, "0")}
        </span>
      ) : null}

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{playback.label ?? playback.kind}</p>
        <p className="meta">
          {playback.kind}
          {playback.mimeType ? ` · ${playback.mimeType}` : ""}
        </p>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => onPlay()}
        className="flex items-center gap-2 rounded-field border border-primary/40 px-3 py-1.5 text-xs text-primary transition-colors hover:bg-primary hover:text-primary-content"
      >
        {busy ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : external ? (
          <ExternalLink className="size-3.5" />
        ) : (
          <Play className="size-3.5 fill-current" />
        )}
        {external ? "Open" : "Play"}
      </button>
    </div>
  );
}
