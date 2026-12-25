import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ExternalLink,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { formatDuration } from "@vestra/core/format";
import {
  mediaKey,
  parseMediaKey,
  type MediaItem,
  type MediaRef,
  type PlaybackSource,
  type WatchlistStatus,
} from "@vestra/types";

import { ReportProblem } from "@/components/report-problem";
import { bridge } from "@/lib/bridge";
import {
  screenProviderQueue,
  sourceRecoveryResume,
} from "@/lib/playback-recovery";
import { usePlayer } from "@/lib/player-store";
import {
  keys,
  useBookmarks,
  useLibrary,
  useLibraryUpdates,
  useProgress,
  useSettings,
  useWatchlist,
} from "@/lib/queries";
import {
  rememberedShowProvider,
  rememberShowProvider,
} from "@/lib/show-provider";
import { mediaBannerPresentation } from "../../../../shared/media-appearance";
import { playbackIssue } from "../../../../shared/playback-errors";
import { CineHero, CineTitle } from "./cine-hero";
import { ListMenu } from "./list-menu";
import { screenPosterUrl } from "./screen-artwork";
import {
  EpisodeRows,
  EpisodeTiles,
  MIN_PROGRESS,
  type EpisodeHandlers,
  type EpisodeView,
} from "./screen-episodes";
import { PosterShelf } from "./screen-shelves";
import "./anime-hub.css";
import "./anime-details.css";
import "@/styles/cinema.css";
import "./screen.css";

/** Episodes drawn at once; the rest wait behind a button. */
const EPISODE_PAGE = 120;

const viewKey = "vestra-episode-view";
/** Shared with anime. Null until the user has picked one. */
function savedView(): "tiles" | "list" | null {
  try {
    const value = localStorage.getItem(viewKey);
    return value === "tiles" || value === "list" ? value : null;
  } catch {
    return null;
  }
}

function isInAppPlayback(source: PlaybackSource): boolean {
  return source.kind === "file" || source.kind === "stream";
}

type EpisodeFilter = "all" | "unwatched" | "bookmarked";

/**
 * A film or TV show.
 *
 * The ref is carried in the URL rather than in navigation state, so a reload,
 * or a link, resolves to the same page.
 */
export function ScreenDetails() {
  const { source, kind, id } = useParams();
  const navigate = useNavigate();
  const page = useRef<HTMLElement>(null);
  const primaryAction = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const main = page.current?.closest("main");
    if ((kind === "movie" || kind === "tv") && main) main.scrollTop = 0;
  }, [kind, source, id]);
  const [params, setParams] = useSearchParams();
  const ref = parseMediaKey(`${source}:${kind}:${id}`);
  const isScreen = kind === "movie" || kind === "tv";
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
    primaryAction.current?.focus();
  }, [choosingProvider, streamingProviders.isPending, titleKey]);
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
      if (!isScreen || !selectedSource) return queue;
      return [
        ...screenProviderQueue(queue, selectedSource),
        ...(selectedSource === "builtin"
          ? queue.filter((entry) => entry.kind === "external")
          : []),
      ];
    },
    enabled: ref !== null,
  });

  const localScreen = useQuery({
    queryKey: ["screen-local-files", isScreen ? titleKey : null],
    queryFn: () => bridge.media.resolvePlayback(ref as MediaItem, "builtin"),
    enabled: isScreen && !!ref,
    staleTime: 30000,
    retry: false,
  });

  const queryClient = useQueryClient();
  const progress = useProgress();
  const bookmarks = useBookmarks();
  const library = useLibrary();
  const watchlist = useWatchlist();
  const [episodeSearch, setEpisodeSearch] = useState("");
  const [filter, setFilter] = useState<EpisodeFilter>("all");
  const [findOpen, setFindOpen] = useState(false);
  const [limit, setLimit] = useState(EPISODE_PAGE);
  const [chosenView, setChosenView] = useState(savedView);
  const [expanded, setExpanded] = useState(false);
  const { data: settings } = useSettings();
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

  const listed = watchlist.data?.find((row) => mediaKey(row.ref) === baseKey);
  const changeList = useMutation({
    mutationFn: async (status: WatchlistStatus | null) => {
      if (status === null) await bridge.watchlist.remove(ref!);
      else if (details.data) await bridge.watchlist.add(details.data, status);
      else throw Error("Title information is unavailable.");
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
        named:
          entry.episode == null ||
          !!metadata?.title ||
          (!!entry.label && !/^(ep(isode)?\.?\s*)?\d+$/i.test(entry.label)),
        number: String(entry.episode ?? index + 1),
        overview: metadata?.overview ?? null,
        runtimeSeconds:
          file?.durationSeconds ?? metadata?.durationSeconds ?? null,
        still:
          file?.thumbnailPath && entry.fileId
            ? `vestra-media://thumb/${encodeURIComponent(entry.fileId)}`
            : (metadata?.still ?? null),
      };
    });
  }, [
    sources.data,
    details.data,
    progress.data,
    bookmarks.data,
    library.data,
    baseKey,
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
  }, [continueFromShelf, episodes, seasonEpisodes]);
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

  const playEpisode = (entry: EpisodeView, startAt: number | null) => {
    const provider =
      entry.source.kind === "file"
        ? "builtin"
        : (entry.source.streamingProvider ?? selectedSource);
    if (isScreen && ref && provider) {
      rememberShowProvider(ref, provider);
      // Keep the current queue during playback, including its position.
      if (!selectedSource) setPickedProvider({ key: titleKey, id: provider });
    }
    const playable =
      kind === "movie"
        ? [entry.source]
        : isScreen && provider
          ? screenProviderQueue(
              episodes.map((each) => each.source),
              provider,
            )
          : episodes.map((each) => each.source);
    open(
      (details.data ?? ref) as MediaItem,
      playable,
      playable.indexOf(entry.source),
      startAt,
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
      .slice(0, limit)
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
  const showSeasons =
    kind !== "movie" && (groups.length > 1 || (groups[0]?.season ?? 1) !== 1);

  // Somewhere to pick up from, as opposed to somewhere to start.
  const resumeFrom =
    resume?.watch &&
    !resume.watch.completed &&
    resume.watch.percent >= MIN_PROGRESS
      ? resume.watch
      : null;

  if (!ref)
    return (
      <div className="cine-page anime-details">
        <div className="cine-heading">
          <h1>This link is not valid</h1>
        </div>
        <div className="cine-sections">
          <Link className="cine-link w-fit" to="/films">
            Browse films
          </Link>
        </div>
      </div>
    );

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
      : currentProvider && !streamingProviders.isPending
        ? "a source that is no longer installed"
        : null);
  const openScreenSources =
    isScreen &&
    !!data &&
    (!resume || choosingProvider) &&
    (!!streamingProviders.data?.length ||
      localScreen.data?.some((entry) => entry.kind === "file"));
  const resumePosition = recovery?.startAt ?? resumeFrom?.positionSeconds ?? 0;

  const banner =
    settings && mediaBannerPresentation(settings.appearance, !!backdrop);
  const film = kind === "movie";
  const waiting = sources.isPending && !openScreenSources;
  const nothingInstalled =
    isScreen &&
    !resume &&
    !openScreenSources &&
    !sources.isPending &&
    streamingProviders.data?.length === 0;
  const several = !film && seasons.length > 1;
  const which =
    resume?.source.episode == null
      ? (resume?.title ?? "")
      : several
        ? `season ${resume.source.season ?? 1}, episode ${resume.source.episode}`
        : `episode ${resume.source.episode}`;
  const playLabel = openScreenSources
    ? "Open player"
    : waiting
      ? "Finding a source…"
      : resumeFrom || recovery
        ? film
          ? "Resume film"
          : `Resume ${which}`
        : film || !resume
          ? "Watch now"
          : `Play ${which}`;
  const watchedCount = episodes.filter(
    (entry) => entry.watch?.completed,
  ).length;
  const filtering = !!episodeSearch.trim() || filter !== "all";
  // Bare numbers read best as tiles; titles and stills need the room of a list.
  const view =
    film || episodes.some((entry) => entry.source.episode == null)
      ? "list"
      : (chosenView ??
        (episodes.some((entry) => entry.named || entry.still)
          ? "list"
          : "tiles"));
  const chooseView = (next: "tiles" | "list") => {
    setChosenView(next);
    try {
      localStorage.setItem(viewKey, next);
    } catch {
      // The choice still applies until the page closes.
    }
  };
  const handlers: EpisodeHandlers = {
    onPlay: playEpisode,
    onBookmark: (entry) =>
      toggleBookmark.mutate(entry.source.fileId ?? entry.source.progressId),
    onWatched: (entry, watched) => setWatched.mutate({ entry, watched }),
  };
  const blurred =
    data?.isAdult === true && settings?.privacy.blurAdultContent !== false;
  const catalogueSeasons =
    data?.seasons.filter((season) => season.episodes.length > 0) ?? [];
  const sectionTitle = film
    ? episodes.length > 1
      ? "Versions"
      : "Playback"
    : "Episodes";

  return (
    <article
      ref={page}
      className="anime-details cine-page screen-details"
      data-adult-blurred={blurred ? "true" : undefined}
    >
      <CineHero
        label={data?.title ?? (film ? "Film" : "TV show")}
        backdrop={banner?.hidden ? null : backdrop}
        poster={
          banner?.hidden ? null : screenPosterUrl(data?.images.poster ?? null)
        }
        blurred={banner?.blurred || blurred}
        opacity={
          settings &&
          settings.appearance.bannerOpacity * (banner?.dimmed ? 0.05 : 1)
        }
        position={settings?.appearance.bannerPosition}
        size={banner?.size}
      >
        <button
          type="button"
          className="cine-back"
          onClick={() => void navigate(-1)}
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Back
        </button>
        {details.isPending ? (
          <div
            className="cine-hero-loading w-full"
            role="status"
            aria-label="Loading title"
          >
            <span className="block" />
            <span className="block" />
          </div>
        ) : (
          <CineTitle>{data?.title ?? "Title unavailable"}</CineTitle>
        )}
        {details.error && (
          <p className="cine-hero-error" role="alert">
            {details.error.message}{" "}
            <button
              type="button"
              className="cine-more-text"
              onClick={() => void details.refetch()}
            >
              Retry title
            </button>
          </p>
        )}
        {data?.overview && (
          <>
            <p
              className={`cine-lead ${expanded ? "" : "cine-clamp"}`}
              data-selectable
            >
              {data.overview}
            </p>
            {data.overview.length > 210 && (
              <button
                type="button"
                className="cine-more-text"
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? "Show less" : "Read more"}
              </button>
            )}
          </>
        )}
        <div className="cine-hero-foot">
          <div className="cine-actions">
            {nothingInstalled ? (
              <Link className="cine-pill" to="/extensions">
                <Plus size={20} aria-hidden="true" />
                Add a {film ? "film" : "TV"} source
              </Link>
            ) : (
              <button
                type="button"
                className="cine-pill"
                ref={primaryAction}
                disabled={(!resume && !openScreenSources) || waiting}
                onClick={() => {
                  if (openScreenSources && data) open(data, []);
                  else if (resume) playEpisode(resume, resumePosition);
                }}
              >
                {!waiting && (
                  <Play size={20} className="fill-current" aria-hidden="true" />
                )}
                {playLabel}
              </button>
            )}
            {data && (
              <ListMenu
                status={listed?.status}
                busy={changeList.isPending || watchlist.isPending}
                onChange={(status) => changeList.mutate(status)}
              />
            )}
          </div>
          {data && (
            <div className="cine-hero-facts">
              {!!data.genres.length && (
                <p>
                  {data.genres
                    .slice(0, 3)
                    .map((genre) => genre.name)
                    .join(", ")}
                </p>
              )}
              <p>
                {[
                  data.year,
                  film
                    ? !!data.durationSeconds &&
                      formatDuration(data.durationSeconds)
                    : several && `${seasons.length} seasons`,
                  data.certification,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {!settings?.privacy.hideAudienceScores &&
                data.rating.score !== null && (
                  <p>{Math.round(data.rating.score)}% score</p>
                )}
            </div>
          )}
        </div>
        {recoveringEpisode && !sources.isPending && !recovery && (
          <p className="cine-lead" role="status">
            This source doesn’t have the episode you were watching. Open the
            player to try another one, or pick an episode below.
          </p>
        )}
        {changeList.error && (
          <p role="alert" className="cine-hero-error">
            {changeList.error.message}
          </p>
        )}
      </CineHero>

      <div className="cine-sections">
        <section
          id="screen-episodes"
          className="cine-section"
          aria-labelledby="screen-episodes-title"
        >
          <div className="cine-section-head">
            <h2 id="screen-episodes-title">{sectionTitle}</h2>
            {episodes.length > 1 && !film && (
              <p className="cine-quiet">
                {watchedCount} of {episodes.length} watched
              </p>
            )}
            <div className="cine-section-tools">
              {providerLabel && (
                <p className="cine-source screen-playing-from">
                  <span>
                    Playing from <strong>{providerLabel}</strong>
                  </span>
                </p>
              )}
              {several && (
                <label className="cine-source">
                  <span className="sr-only">Season</span>
                  <select
                    aria-label="Episode season"
                    value={seasonFilter}
                    onChange={(event) => {
                      selectSeason(event.target.value);
                      setLimit(EPISODE_PAGE);
                    }}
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
              {!film && episodes.length > 1 && (
                <button
                  type="button"
                  className="cine-tool"
                  aria-label="Find or filter episodes"
                  title="Find or filter episodes"
                  aria-expanded={findOpen || filtering}
                  onClick={() => setFindOpen((value) => !value)}
                >
                  <Search size={18} aria-hidden="true" />
                </button>
              )}
              {!film &&
                episodes.length > 0 &&
                episodes.every((entry) => entry.source.episode != null) && (
                  <>
                    <button
                      type="button"
                      className="cine-tool"
                      aria-label="Show episodes as tiles"
                      title="Show as tiles"
                      aria-pressed={view === "tiles"}
                      onClick={() => chooseView("tiles")}
                    >
                      <LayoutGrid size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="cine-tool"
                      aria-label="Show episodes as a list"
                      title="Show as a list"
                      aria-pressed={view === "list"}
                      onClick={() => chooseView("list")}
                    >
                      <List size={18} aria-hidden="true" />
                    </button>
                  </>
                )}
            </div>
          </div>

          {sources.isPending ? (
            <div
              className="cine-episodes"
              role="status"
              aria-label={film ? "Finding a source" : "Loading episodes"}
            >
              {Array.from({ length: film ? 3 : 12 }, (_, index) => (
                <div className="cine-episode-skeleton" key={index} />
              ))}
            </div>
          ) : sources.error ? (
            <div className="anime-message" role="alert">
              <h3>{playbackIssue(sources.error).title}</h3>
              <p>{sources.error.message}</p>
              <div className="screen-remedies">
                <button
                  type="button"
                  className="anime-subtle-button"
                  onClick={() => void sources.refetch()}
                >
                  Retry
                </button>
                <ReportProblem
                  area="Movies and Series source matching"
                  source={selectedSource ?? source}
                  error={sources.error}
                />
                {isScreen && (
                  <Link
                    to={`${film ? "/films" : "/series"}?${new URLSearchParams({ source: selectedSource ?? source ?? "" })}`}
                  >
                    Browse this source
                  </Link>
                )}
              </div>
            </div>
          ) : !sources.data?.length ? (
            <div className="anime-message">
              <h3>Nothing can play this yet</h3>
              <p>
                {selectedSource && selectedSource !== "builtin"
                  ? "This source has no video for the title. Open the player to try another one."
                  : "None of your files match it, and no installed source carries it."}
              </p>
            </div>
          ) : (
            <>
              {episodes.length > 1 && (findOpen || filtering) && (
                <div className="cine-filters">
                  <input
                    type="search"
                    className="screen-episode-search"
                    aria-label="Search episodes"
                    placeholder="Episode number or title"
                    value={episodeSearch}
                    onChange={(event) => setEpisodeSearch(event.target.value)}
                  />
                  <select
                    aria-label="Show"
                    value={filter}
                    onChange={(event) =>
                      setFilter(event.target.value as EpisodeFilter)
                    }
                  >
                    <option value="all">All episodes</option>
                    <option value="unwatched">Unwatched</option>
                    <option value="bookmarked">Bookmarked</option>
                  </select>
                </div>
              )}
              {(setWatched.error || toggleBookmark.error) && (
                <p role="alert" className="cine-notice">
                  {(setWatched.error ?? toggleBookmark.error)?.message}
                </p>
              )}
              {episodes.length > 0 && visible.length === 0 && (
                <div className="anime-message">
                  <h3>
                    {episodeSearch.trim()
                      ? "No episodes match your search"
                      : filter === "bookmarked"
                        ? "No episodes bookmarked yet"
                        : "Every episode has been watched"}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEpisodeSearch("");
                      setFilter("all");
                    }}
                  >
                    Show all episodes
                  </button>
                </div>
              )}
              {groups.map((group) => (
                <div
                  key={group.season}
                  className={showSeasons ? "screen-season" : undefined}
                >
                  {showSeasons && (
                    <h3>
                      {group.season === 0
                        ? "Specials"
                        : `Season ${group.season}`}
                      <span>
                        {group.items.length}{" "}
                        {group.items.length === 1 ? "episode" : "episodes"}
                      </span>
                    </h3>
                  )}
                  {view === "tiles" ? (
                    <EpisodeTiles
                      entries={group.items}
                      next={resume}
                      {...handlers}
                    />
                  ) : (
                    <EpisodeRows
                      entries={group.items}
                      artwork={backdrop}
                      film={film}
                      hideSummary={settings?.appearance.hideEpisodeSummary}
                      {...handlers}
                    />
                  )}
                </div>
              ))}
              {visible.length > limit && (
                <button
                  type="button"
                  className="anime-load-more"
                  onClick={() => setLimit((value) => value + EPISODE_PAGE)}
                >
                  Show more episodes ({visible.length - limit} remaining)
                </button>
              )}
              {externals.length > 0 && (
                <ul className="screen-links" aria-label="Other places to watch">
                  {externals.map((link) => (
                    <li key={link.locator}>
                      <button
                        type="button"
                        className="anime-subtle-button"
                        onClick={() =>
                          void bridge.shell.openExternal(link.locator)
                        }
                      >
                        <ExternalLink size={16} aria-hidden="true" />
                        Open {link.label ?? "in your browser"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        {!!data?.cast.length && (
          <section className="cine-section" aria-labelledby="screen-cast-title">
            <div className="cine-section-head">
              <h2 id="screen-cast-title">Cast</h2>
            </div>
            <ul className="cine-cast">
              {data.cast.map((person) => (
                <li key={person.id}>
                  {person.image ? (
                    <img
                      src={person.image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="cine-cast-empty">
                      <Users size={22} aria-hidden="true" />
                    </span>
                  )}
                  <div>
                    <strong>{person.name}</strong>
                    {person.role && <span>{person.role}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data && (
          <PosterShelf
            id="related"
            title="You may also like"
            items={data.related.filter(
              (item) =>
                !item.isAdult || settings?.privacy.showAdultContent === true,
            )}
          />
        )}

        {data && (
          <section
            className="cine-section"
            aria-labelledby="screen-about-title"
          >
            <h2 id="screen-about-title">About</h2>
            {data.tagline && <p className="cine-quiet mt-2">{data.tagline}</p>}
            <dl className="cine-about">
              {[
                [
                  "Original title",
                  data.originalTitle !== data.title && data.originalTitle,
                ],
                ["Format", film ? "Film" : "Series"],
                ["Released", data.year],
                [
                  "Seasons",
                  catalogueSeasons.length || (several && seasons.length),
                ],
                ["Episodes", !film && episodes.length],
                [
                  film ? "Runtime" : "Episode length",
                  !!data.durationSeconds &&
                    formatDuration(data.durationSeconds),
                ],
                ["Genres", data.genres.map((genre) => genre.name).join(", ")],
                ["Studio", data.studios.join(", ")],
                ["Country", data.countries.join(", ")],
                ["Languages", data.languages.join(", ")],
                ["Rating", data.certification],
              ]
                .filter((row) => !!row[1])
                .map(([term, value]) => (
                  <div key={String(term)}>
                    <dt>{term}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
            </dl>
            {/* The provider's full listing, including episodes nothing here
                can play. Kept apart from the playable ones above. */}
            {catalogueSeasons.length > 0 && (
              <details className="screen-listing">
                <summary>Full episode listing</summary>
                {catalogueSeasons.map((season) => (
                  <div key={season.id}>
                    <h3>
                      {season.seasonNumber === 0
                        ? "Specials"
                        : `Season ${season.seasonNumber}`}
                    </h3>
                    <ol>
                      {season.episodes.map((episode) => (
                        <li key={episode.id}>
                          <span>{episode.episodeNumber}</span>
                          <span>
                            {episode.title ??
                              `Episode ${episode.episodeNumber}`}
                          </span>
                          {!!episode.durationSeconds && (
                            <span>
                              {formatDuration(episode.durationSeconds)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </details>
            )}
          </section>
        )}
      </div>
    </article>
  );
}
