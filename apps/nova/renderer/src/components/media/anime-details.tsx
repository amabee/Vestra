import { PluginToolDialog } from "../plugins/PluginToolDialog";
import { animeDetailsHref, MediaCommand } from "./anime-command";
import { MediaBanner, MediaPageBackground } from "./media-banner";
import {
  preferredAnimeSource,
  rememberAnimeSource,
} from "./anime-source-preference";
import { PlaylistPicker } from "./playlist-picker";
import { AniListListControl } from "./anilist-list-control";
import { sourceRecoveryResume } from "@/lib/playback-recovery";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDuration } from "@vestra/core/format";
import {
  mediaKey,
  parseMediaKey,
  mediaDetailsSchema,
  type MediaItem,
  type PlaybackSource,
  type WatchProgress,
} from "@vestra/types";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  MessageSquareText,
  Check,
  CheckCheck,
  ExternalLink,
  Download,
  Film,
  Users,
  Music2,
  Play,
  ListPlus,
  Search,
  RotateCcw,
  Star,
  Sparkles,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { bridge } from "@/lib/bridge";
import {
  rememberedShowProvider,
  rememberShowProvider,
} from "@/lib/show-provider";
import {
  keys,
  useSettings,
  useBookmarks,
  useProgress,
  useWatchlist,
} from "@/lib/queries";
import { usePlayer } from "@/lib/player-store";
import "./anime-details.css";

/** Dropdown value for the owned local files of this anime. */
const LOCAL_SOURCE = "local";

/** Dropdown value for the deep links to the provider's own pages. */
const LINK_SOURCE = "links";

export function AnimeDetails() {
  const { source, kind, id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const detailsPage = useRef<HTMLElement>(null);
  const episodeShelf = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const main = detailsPage.current?.closest("main");
    if (main) main.scrollTop = 0;
  }, [source, id]);

  const cache = useQueryClient();
  const downloadEpisode = useMutation({
    mutationFn: (
      input: Parameters<typeof bridge.torrents.downloadEpisode>[0],
    ) => bridge.torrents.downloadEpisode(input),
    onSuccess: () =>
      void cache.invalidateQueries({ queryKey: ["offline-downloads"] }),
  });
  const { data: settings } = useSettings();
  const ref = parseMediaKey(`${source}:${kind}:${id}`);
  const identity = ref ? mediaKey(ref) : "";
  const aniListId =
    ref?.source === "anilist" &&
    /^[1-9]\d{0,9}$/.test(ref.sourceId) &&
    Number(ref.sourceId) <= 2147483647
      ? ref.sourceId
      : null;
  const plugins = useQuery({
    queryKey: ["plugins"],
    queryFn: () => bridge.plugins.list(),
    enabled: !!aniListId,
  });
  const animeToolsId = useId();
  const animeToolsMenu = useRef<HTMLUListElement>(null);
  const animeToolsButton = useRef<HTMLButtonElement>(null);
  const [selectedTool, setSelectedTool] = useState<{
    id: string;
    panelId: string;
    label: string;
    animeId: string;
  } | null>(null);
  const knownTools = [
    { id: "vestra-watch-order", label: "Watch order", icon: Film },
    { id: "vestra-anime-themes", label: "Openings & endings", icon: Music2 },
    {
      id: "vestra-anime-recommendations",
      label: "Similar anime",
      icon: Sparkles,
    },
    { id: "vestra-anime-trailers", label: "Trailer", icon: Film },
    { id: "vestra-voice-cast", label: "Voice cast", icon: Users },
    { id: "vestra-anime-reviews", label: "Reviews", icon: MessageSquareText },
  ];
  const animeTools =
    plugins.data?.flatMap((plugin) =>
      plugin.panels
        .filter((panel) => panel.context === "anilist-anime")
        .map((panel) => {
          const known = knownTools.find((tool) => tool.id === plugin.id);
          return {
            id: plugin.id,
            panelId: panel.id,
            label: known?.label ?? panel.title,
            icon: known?.icon ?? Sparkles,
          };
        }),
    ) ?? [];
  const extensions = useQuery({
    queryKey: ["anime-sources"],
    queryFn: bridge.anime.sources,
    refetchInterval: 5000,
  });
  const localFiles = useQuery({
    queryKey: ["anime-local-files", identity],
    queryFn: () => bridge.media.resolvePlayback(ref! as MediaItem, "builtin"),
    enabled: !!ref,
    staleTime: 30000,
    retry: false,
  });
  const localList = (localFiles.data ?? []).filter(
    (entry) => entry.kind === "file",
  );
  const linkList = (localFiles.data ?? []).filter(
    (entry) => entry.kind === "external",
  );
  const hasLocal = localList.length > 0;
  const hasLinks = linkList.length > 0;
  const selected =
    (params.get("source") || undefined) ??
    (ref ? rememberedShowProvider(ref) : undefined) ??
    (settings?.playback.defaultEpisodeSource &&
    (extensions.data?.some(
      (s) => s.id === settings.playback.defaultEpisodeSource,
    ) ||
      (settings.playback.defaultEpisodeSource === "local" && hasLocal))
      ? settings.playback.defaultEpisodeSource
      : preferredAnimeSource(extensions.data, hasLocal));
  const localMode = selected === LOCAL_SOURCE;
  const linkMode = selected === LINK_SOURCE;
  const available = extensions.data?.find((row) => row.id === selected);
  useEffect(() => {
    if (available || localMode) rememberAnimeSource(selected);
  }, [selected, available, localMode]);
  useEffect(() => {
    if (!params.get("source") && selected)
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set("source", selected);
          return next;
        },
        { replace: true },
      );
  }, [params, selected, setParams]);
  const details = useQuery({
    queryKey: ["details", source, kind, id],
    queryFn: () => bridge.media.details(ref! as MediaItem),
    enabled: !!ref,
  });
  const choosingSource = params.get("chooseSource") === "1";
  const [showDetails, setShowDetails] = useState(false);
  useEffect(() => {
    if (!choosingSource || extensions.isPending || details.isPending) return;
    const picker = document.getElementById("anime-playback-source");
    picker?.scrollIntoView({ block: "center" });
    picker?.focus({ preventScroll: true });
  }, [choosingSource, extensions.isPending, details.isPending]);
  const episodes = useQuery({
    queryKey: ["anime-source-details", identity, selected],
    queryFn: () => bridge.anime.resolve(selected, ref!),
    enabled: !!ref && !!available,
    staleTime: 30000,
    gcTime: 0,
    retry: false,
  });
  const progress = useProgress();
  const bookmarks = useBookmarks();
  const watchlist = useWatchlist();
  const player = usePlayer();
  const [limit, setLimit] = useState(50);
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const [saveDialog, setSaveDialog] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const data =
    details.data ??
    (episodes.data?.item ? mediaDetailsSchema.parse(episodes.data.item) : null);
  const canShowTitle = (item: MediaItem) =>
    !item.isAdult || settings?.privacy.showAdultContent === true;
  const recommendations = data?.recommendations?.filter(canShowTitle) ?? [];
  const suggestions = (
    recommendations.length
      ? recommendations
      : (data?.related ?? []).filter(canShowTitle)
  ).slice(0, 12);
  const queue = localMode ? localList : (episodes.data?.queue ?? []);
  useEffect(() => {
    if (episodes.data || localFiles.data)
      void cache.invalidateQueries({ queryKey: ["anime-episode-inventories"] });
  }, [episodes.data, localFiles.data, cache]);
  const query = params.get("episode") ?? "";
  const filter = params.get("filter") ?? "all";
  const descending = params.get("order") === "newest";
  const requestedSeason = Number(params.get("season") ?? NaN);
  const seasonNumbers = [
    ...new Set(queue.map((entry) => entry.season ?? 1)),
  ].sort((a, b) => a - b);
  const season = seasonNumbers.includes(requestedSeason)
    ? String(requestedSeason)
    : "all";
  const scrollEpisodes = (direction: -1 | 1) => {
    const shelf = episodeShelf.current;
    if (shelf) shelf.scrollBy({ left: direction * shelf.clientWidth });
  };
  const patch = (key: string, value: string) => {
    if (key === "source" && ref) rememberShowProvider(ref, value);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (key === "source") next.delete("season");
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
    setLimit(50);
    if (episodeShelf.current) episodeShelf.current.scrollLeft = 0;
  };
  const episodeId = (entry: PlaybackSource) =>
    entry.progressId ?? entry.fileId ?? null;
  const keyFor = (entry: PlaybackSource) => {
    const id = episodeId(entry);
    return id ? `${identity}#${id}` : identity;
  };
  const saved = (entry: PlaybackSource): WatchProgress | undefined =>
    progress.data?.[keyFor(entry)];
  const markAll = useMutation({
    mutationFn: (entries: PlaybackSource[]) =>
      Promise.all(
        entries.map((entry) =>
          bridge.progress.save({
            ref: ref!,
            episodeId: episodeId(entry),
            episodeNumber: entry.episode ?? null,
            positionSeconds: saved(entry)?.durationSeconds || 1,
            durationSeconds: saved(entry)?.durationSeconds || 1,
          }),
        ),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.progress }),
  });
  const mark = useMutation({
    mutationFn: ({
      entry,
      watched,
    }: {
      entry: PlaybackSource;
      watched: boolean;
    }) =>
      bridge.progress.save({
        ref: ref!,
        episodeId: episodeId(entry),
        episodeNumber: entry.episode ?? null,
        positionSeconds: watched ? saved(entry)?.durationSeconds || 1 : 0,
        durationSeconds: saved(entry)?.durationSeconds || 1,
      }),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.progress }),
  });
  const bookmark = useMutation({
    mutationFn: (entry: PlaybackSource) =>
      bridge.bookmarks.toggle({
        ref: ref!,
        episodeId: episodeId(entry),
      }),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.bookmarks }),
  });
  const inLibrary = watchlist.data?.some(
    (row) => mediaKey(row.ref) === identity,
  );
  const library = useMutation({
    mutationFn: () =>
      inLibrary
        ? bridge.watchlist.remove(ref!)
        : bridge.watchlist.add(data!, "planned"),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });
  const play = (index: number, quality?: string, startAt?: number) => {
    const entry = queue[index];
    const item = localMode ? (data ?? ref) : episodes.data?.item;
    if (!item || !entry) return;
    if (ref && selected) rememberShowProvider(ref, selected);
    player.open(
      item as MediaItem,
      queue,
      index,
      startAt ?? null,
      quality ? { [entry.locator]: quality } : {},
    );
    if (params.has("resumeEpisode") || choosingSource) {
      const next = new URLSearchParams(params);
      for (const key of [
        "resumeEpisode",
        "resumeSeason",
        "resumeAt",
        "chooseSource",
      ])
        next.delete(key);
      setParams(next, { replace: true });
    }
  };
  const resumeIndex =
    queue
      .map((entry, index) => ({ index, watch: saved(entry) }))
      .filter(
        (row) => row.watch && !row.watch.completed && row.watch.percent >= 0.01,
      )
      .sort((a, b) => (b.watch?.updatedAt ?? 0) - (a.watch?.updatedAt ?? 0))[0]
      ?.index ?? -1;
  const recovery = sourceRecoveryResume(params, queue);
  const first =
    recovery?.index ??
    (resumeIndex >= 0
      ? resumeIndex
      : Math.max(
          0,
          queue.findIndex((entry) => !saved(entry)?.completed),
        ));
  // Minutes left in the episode to resume, shown next to the play button.
  const resumeWatch = resumeIndex >= 0 ? saved(queue[resumeIndex]!) : undefined;
  const resumeLeft = resumeWatch?.durationSeconds
    ? Math.max(
        0,
        Math.round(
          (resumeWatch.durationSeconds - resumeWatch.positionSeconds) / 60,
        ),
      )
    : null;
  const selectedEntry =
    player.item && mediaKey(player.item) === identity
      ? player.queue[player.index]
      : null;
  const visible = queue
    .map((entry, index) => ({ entry, index }))
    .filter(
      ({ entry }) =>
        `${entry.episode ?? ""} ${entry.label ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (season === "all" || (entry.season ?? 1) === Number(season)) &&
        (filter === "unwatched"
          ? !saved(entry)?.completed
          : filter === "bookmarked"
            ? !!bookmarks.data?.[keyFor(entry)]
            : true),
    );
  if (descending) visible.reverse();
  const artwork =
    episodes.data?.item.images.poster ?? data?.images.poster ?? null;
  const cover =
    artwork && !failedCovers.includes(artwork)
      ? artwork
      : data?.images.poster && !failedCovers.includes(data.images.poster)
        ? data.images.poster
        : null;
  const backdrop =
    [episodes.data?.item.images.backdrop, data?.images.backdrop].find(
      (url): url is string => !!url && !failedCovers.includes(url),
    ) ?? cover;
  const busy = !localMode && episodes.isFetching;
  const providerName = localMode
    ? "Local files"
    : linkMode
      ? "Other links"
      : available?.name;
  const watchedCount = queue.filter((entry) => saved(entry)?.completed).length;
  const episodeMetadata = new Map(
    (data?.seasons ?? []).flatMap((season) =>
      season.episodes.map(
        (episode) =>
          [
            `${episode.seasonNumber}:${episode.episodeNumber}`,
            episode,
          ] as const,
      ),
    ),
  );
  if (data?.isAdult && settings?.privacy.showAdultContent !== true)
    return (
      <div className="anime-details">
        <p role="status">Adult content is disabled in Application settings.</p>
        <Link to="/settings?section=app">Open settings</Link>
      </div>
    );
  if (!ref)
    return (
      <div className="anime-details">
        <p role="alert">This anime link is invalid.</p>
        <Link to="/anime">Browse anime</Link>
      </div>
    );

  return (
    <article
      ref={detailsPage}
      className="anime-details nova-media-page anime-show-details"
      data-adult-blurred={
        data?.isAdult && settings?.privacy.blurAdultContent ? "true" : undefined
      }
    >
      <MediaPageBackground image={backdrop ?? cover} />

      {saveDialog && data && (
        <PlaylistPicker
          item={data}
          provider={selected}
          onClose={() => setSaveDialog(false)}
        />
      )}

      <header
        data-has-backdrop={!!backdrop}
        className={`anime-hero${backdrop ? " anime-hero-backdrop" : ""}`}
      >
        <MediaBanner
          className="anime-backdrop"
          backdrop={backdrop === cover ? null : backdrop}
          fallback={cover}
          onError={(url) => setFailedCovers((values) => [...values, url])}
        />

        <nav className="anime-navigation" aria-label="Anime navigation">
          <button
            type="button"
            className="anime-text-button"
            onClick={() => void navigate(-1)}
          >
            <ArrowLeft size={16} /> Back
          </button>
          <MediaCommand source={selected} />
        </nav>
        <div className="anime-hero-body">
          <div className="anime-introduction">
            {data?.originalTitle && data.originalTitle !== data.title && (
              <p className="anime-alternative">{data.originalTitle}</p>
            )}
            {details.isPending ? (
              <div
                className="anime-skeleton anime-title-skeleton"
                role="status"
                aria-label="Loading anime information"
              />
            ) : (
              <h1>{data?.title ?? "Anime information unavailable"}</h1>
            )}
            {details.error && (
              <div className="anime-message" role="alert">
                <p>{details.error.message}</p>
                <button type="button" onClick={() => void details.refetch()}>
                  Retry information
                </button>
              </div>
            )}

            {data && (
              <div className="anime-meta">
                {!settings?.privacy.hideAudienceScores &&
                  data.rating.score != null && (
                    <span className="anime-score">
                      <Star size={13} className="fill-current" />
                      {data.rating.score}%
                    </span>
                  )}
                {data.year && <span>{data.year}</span>}
                {data.isSeries && (
                  <span>
                    {data.durationSeconds
                      ? `${formatDuration(data.durationSeconds)} per episode`
                      : "Series"}
                  </span>
                )}
                {data.certification && (
                  <span className="anime-badge">{data.certification}</span>
                )}
                <span className="anime-status-pill">
                  {data.status.replaceAll("-", " ")}
                </span>
              </div>
            )}

            {!!data?.genres.length && (
              <ul className="anime-genres" aria-label="Genres">
                {data.genres.map((genre) => (
                  <li key={genre.id}>{genre.name}</li>
                ))}
              </ul>
            )}

            {data?.overview && !settings?.privacy.hideAnimeSpoilers && (
              <div className="anime-synopsis">
                <p className={expanded ? undefined : "anime-clamp"}>
                  {data.overview}
                </p>
                <button
                  type="button"
                  className="anime-text-button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((value) => !value)}
                >
                  {expanded ? "Show less" : "Read more"}
                </button>
              </div>
            )}

            <div className="anime-actions">
              <div className="anime-playback-action">
                <button
                  type="button"
                  className="anime-primary"
                  disabled={
                    !queue.length ||
                    busy ||
                    (!localMode && !available) ||
                    (params.has("resumeEpisode") && !recovery)
                  }
                  onClick={() =>
                    play(
                      first,
                      undefined,
                      recovery?.startAt ??
                        (resumeIndex >= 0
                          ? Math.floor(
                              saved(queue[first]!)?.positionSeconds ?? 0,
                            )
                          : 0),
                    )
                  }
                >
                  <Play size={17} className="fill-current" />
                  {busy
                    ? "Finding episodes…"
                    : recovery || resumeIndex >= 0
                      ? `Resume episode ${queue[first]?.episode ?? first + 1}`
                      : "Watch now"}
                </button>
                {providerName && (
                  <span className="anime-playback-provider">
                    <strong>{providerName}</strong>
                    {!recovery && resumeLeft !== null && resumeIndex >= 0 && (
                      <span>{resumeLeft} min left</span>
                    )}
                  </span>
                )}
              </div>
              <button
                type="button"
                aria-pressed={!!inLibrary}
                disabled={library.isPending || !data}
                onClick={() => library.mutate()}
              >
                {inLibrary ? (
                  <BookmarkCheck size={17} />
                ) : (
                  <Bookmark size={17} />
                )}
                {inLibrary ? "In library" : "Add to library"}
              </button>
              <button
                type="button"
                disabled={!data}
                onClick={() => setSaveDialog(true)}
              >
                <ListPlus size={17} />
                Add to playlist
              </button>
              {aniListId && animeTools.length > 0 && (
                <>
                  <button
                    ref={animeToolsButton}
                    type="button"
                    popoverTarget={animeToolsId}
                  >
                    <Sparkles size={17} aria-hidden="true" />
                    Anime tools
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>
                  <ul
                    ref={animeToolsMenu}
                    id={animeToolsId}
                    popover="auto"
                    className="anime-tools-popover"
                    aria-label="Anime tools"
                  >
                    {animeTools.map(({ id, label, icon: Icon, panelId }) => (
                      <li key={id + ":" + panelId}>
                        <button
                          type="button"
                          onClick={() => {
                            animeToolsMenu.current?.hidePopover();
                            animeToolsButton.current?.focus();
                            setSelectedTool({
                              id,
                              panelId,
                              label,
                              animeId: aniListId,
                            });
                          }}
                        >
                          <Icon size={17} aria-hidden="true" /> {label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            {params.has("resumeEpisode") && !recovery && !busy && (
              <p role="status" className="anime-message">
                The interrupted episode is not available from this source.
                Choose another source or select an episode below. Your saved
                progress is retained.
              </p>
            )}
            {library.error && (
              <p role="alert" className="anime-error">
                {library.error.message}
              </p>
            )}
            {data && (
              <AniListListControl
                type="ANIME"
                source={data.source}
                id={data.sourceId}
                title={data.title}
              />
            )}
          </div>
        </div>
      </header>

      <div className="anime-body anime-show-content">
        <section
          className="anime-episodes"
          id="anime-episodes"
          aria-labelledby="anime-episodes-title"
        >
          <div className="anime-section-head">
            <div>
              <h2 id="anime-episodes-title">Episodes</h2>
              <p>
                {queue.length
                  ? `${queue.length} available, ${watchedCount} watched`
                  : linkMode
                    ? "Open a link in your browser"
                    : busy || extensions.isPending
                      ? "Finding episodes…"
                      : "No playable episodes"}
              </p>
              {queue.length > 0 && watchedCount > 0 && (
                <div className="anime-series-progress">
                  <progress
                    value={watchedCount}
                    max={queue.length}
                    aria-label="Series watch progress"
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              className="anime-icon-button"
              aria-label="Mark shown episodes as completed"
              title="Mark shown episodes as completed"
              disabled={markAll.isPending || busy || visible.length === 0}
              onClick={() => markAll.mutate(visible.map(({ entry }) => entry))}
            >
              <CheckCheck size={17} />
            </button>
          </div>

          <div className="anime-episode-selectors">
            {seasonNumbers.length > 0 && (
              <label className="anime-season-label">
                Season
                <select
                  className="anime-season-select"
                  aria-label="Season"
                  value={
                    seasonNumbers.length === 1
                      ? String(seasonNumbers[0])
                      : season
                  }
                  onChange={(event) =>
                    patch(
                      "season",
                      event.target.value === "all" ? "" : event.target.value,
                    )
                  }
                >
                  {seasonNumbers.length > 1 && (
                    <option value="all">All seasons</option>
                  )}
                  {seasonNumbers.map((number) => (
                    <option key={number} value={number}>
                      Season {number}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="anime-source-label">
              Playback source
              <select
                id="anime-playback-source"
                aria-label="Playback source"
                value={selected}
                onChange={(event) => patch("source", event.target.value)}
                disabled={
                  !hasLocal &&
                  !hasLinks &&
                  (extensions.isPending || !extensions.data?.length)
                }
              >
                {!selected && <option value="">No sources available</option>}
                {selected && !available && !localMode && !linkMode && (
                  <option value={selected} disabled>
                    Selected source unavailable
                  </option>
                )}
                {extensions.data?.map((extension) => (
                  <option key={extension.id} value={extension.id}>
                    {extension.name}
                  </option>
                ))}
                {hasLocal && <option value={LOCAL_SOURCE}>Local files</option>}
                {hasLinks && <option value={LINK_SOURCE}>Other links</option>}
              </select>
            </label>
          </div>

          {linkMode ? (
            <LinkList links={linkList} />
          ) : !localMode && extensions.isPending ? (
            <EpisodeSkeleton />
          ) : !localMode && extensions.error ? (
            <div className="anime-message" role="alert">
              <p>Extensions could not be loaded. {extensions.error.message}</p>
              <button type="button" onClick={() => void extensions.refetch()}>
                Retry extensions
              </button>
            </div>
          ) : !localMode && !extensions.data?.length ? (
            <div className="anime-message">
              <h3>No anime extensions enabled</h3>
              <p>Install or enable an anime extension to load episodes.</p>
              <Link to="/extensions">Open Extensions</Link>
            </div>
          ) : !localMode && !available ? (
            <div className="anime-message" role="alert">
              <p>
                This extension was disabled or removed. Select an available
                extension above.
              </p>
              <Link to="/extensions">Manage extensions</Link>
            </div>
          ) : !localMode && (episodes.isPending || busy) ? (
            <EpisodeSkeleton />
          ) : !localMode && episodes.error ? (
            <div className="anime-message" role="alert">
              <h3>Episodes could not be loaded</h3>
              <p>{episodes.error.message}</p>
              <button type="button" onClick={() => void episodes.refetch()}>
                Retry episodes
              </button>
            </div>
          ) : !localMode && !episodes.data ? (
            <div className="anime-message">
              <h3>
                No matching title on {available?.name ?? "this extension"}
              </h3>
              <p>
                This extension did not return a unique match for this anime.
                Choose another extension or search its titles.
              </p>
              <Link to={`/anime?${new URLSearchParams({ source: selected })}`}>
                Search this extension
              </Link>
            </div>
          ) : !queue.length ? (
            <div className="anime-message">
              <h3>
                {localMode
                  ? "No local files for this anime"
                  : "No episodes published by this extension"}
              </h3>
              <button
                type="button"
                onClick={() =>
                  void (localMode ? localFiles : episodes).refetch()
                }
              >
                {localMode ? "Refresh files" : "Refresh episodes"}
              </button>
            </div>
          ) : (
            <>
              <details
                className="anime-episode-filters"
                open={
                  query || filter !== "all" || descending ? true : undefined
                }
              >
                <summary>Filter episodes</summary>
                <div className="anime-toolbar">
                  <label>
                    <span className="anime-input-label">
                      <Search size={13} /> Find episode
                    </span>
                    <input
                      type="search"
                      value={query}
                      placeholder="Number or title"
                      onChange={(event) => patch("episode", event.target.value)}
                    />
                  </label>
                  <label>
                    Show
                    <select
                      value={filter}
                      onChange={(event) => patch("filter", event.target.value)}
                    >
                      <option value="all">All episodes</option>
                      <option value="unwatched">Unwatched</option>
                      <option value="bookmarked">Bookmarked</option>
                    </select>
                  </label>
                  <label>
                    Order
                    <select
                      value={descending ? "newest" : "oldest"}
                      onChange={(event) =>
                        patch(
                          "order",
                          event.target.value === "newest" ? "newest" : "",
                        )
                      }
                    >
                      <option value="oldest">First to last</option>
                      <option value="newest">Last to first</option>
                    </select>
                  </label>
                </div>
              </details>

              {(mark.error || bookmark.error) && (
                <p role="alert" className="anime-error">
                  {(mark.error ?? bookmark.error)?.message}
                </p>
              )}
              {(progress.error || bookmarks.error) && (
                <div className="anime-message" role="alert">
                  <p>Saved episode status is unavailable.</p>
                  <button
                    type="button"
                    onClick={() => {
                      void progress.refetch();
                      void bookmarks.refetch();
                    }}
                  >
                    Retry saved status
                  </button>
                </div>
              )}
              {visible.length === 0 ? (
                <div className="anime-message">
                  <h3>No episodes match these filters</h3>
                  <button
                    type="button"
                    onClick={() => {
                      const next = new URLSearchParams(params);
                      next.delete("episode");
                      next.delete("filter");
                      next.delete("season");
                      setParams(next, { replace: true });
                      setLimit(50);
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <>
                  {downloadEpisode.isSuccess && (
                    <p role="status" className="my-2 text-sm">
                      Episode saved.{" "}
                      <Link className="link" to="/downloads">
                        Open Downloads
                      </Link>
                    </p>
                  )}
                  {downloadEpisode.isError && (
                    <p role="alert" className="my-2 text-sm text-error">
                      {downloadEpisode.error.message.replace(
                        /^Error invoking remote method '[^']+': Error: /,
                        "",
                      )}
                    </p>
                  )}
                  {visible.length > 2 && (
                    <div className="anime-shelf-controls">
                      <button
                        type="button"
                        className="anime-icon-button"
                        onClick={() => scrollEpisodes(-1)}
                        aria-label="Scroll to earlier episodes"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <button
                        type="button"
                        className="anime-icon-button"
                        onClick={() => scrollEpisodes(1)}
                        aria-label="Scroll to more episodes"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  )}
                  <ol
                    ref={episodeShelf}
                    className="anime-episode-list anime-episode-shelf"
                  >
                    {visible.slice(0, limit).map(({ entry, index }) => {
                      const saves = saved(entry);
                      const watched = saves?.completed;
                      const percent = Math.round((saves?.percent ?? 0) * 100);
                      const partial = !watched && percent >= 1;
                      const current =
                        !!episodeId(entry) &&
                        !!selectedEntry &&
                        episodeId(selectedEntry) === episodeId(entry);
                      const isBookmarked = !!bookmarks.data?.[keyFor(entry)];
                      const number = entry.episode ?? index + 1;
                      const metadata =
                        entry.episode != null
                          ? episodeMetadata.get(
                              `${entry.season ?? 1}:${entry.episode}`,
                            )
                          : undefined;
                      const still =
                        metadata?.still &&
                        !failedCovers.includes(metadata.still)
                          ? metadata.still
                          : null;
                      const rowArtwork = settings?.privacy.hideAnimeSpoilers
                        ? null
                        : (still ?? backdrop);
                      const duration =
                        metadata?.durationSeconds ?? saves?.durationSeconds;
                      const runtime = duration ? formatDuration(duration) : "";
                      return (
                        <li
                          key={entry.locator}
                          className={current ? "anime-episode-current" : ""}
                          aria-current={current ? "true" : undefined}
                        >
                          <button
                            type="button"
                            className="anime-episode-thumb"
                            aria-label={`Watch episode ${number}`}
                            onClick={() => play(index)}
                          >
                            {rowArtwork && (
                              <img
                                className={
                                  still ? undefined : "anime-series-art"
                                }
                                src={rowArtwork}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedCovers((values) => [
                                    ...values,
                                    rowArtwork,
                                  ])
                                }
                              />
                            )}

                            <Play
                              size={20}
                              className="anime-thumb-play fill-current"
                            />
                            {runtime && (
                              <span className="anime-card-runtime">
                                {runtime}
                              </span>
                            )}
                            {partial && (
                              <span
                                className="anime-episode-progress"
                                style={{ width: `${percent}%` }}
                              />
                            )}
                          </button>
                          <div className="anime-episode-name">
                            <span
                              className={`anime-episode-state ${current ? "is-playing" : ""}`}
                            >
                              Episode {number}
                            </span>
                            <h3>
                              {(settings?.privacy.hideAnimeSpoilers
                                ? null
                                : metadata?.title) ??
                                (settings?.appearance.hideEpisodeFilename ||
                                settings?.privacy.hideAnimeSpoilers
                                  ? null
                                  : entry.label) ??
                                `Episode ${number}`}
                            </h3>
                            {(current || watched || partial) && (
                              <span>
                                {current
                                  ? "Now playing"
                                  : watched
                                    ? "Watched"
                                    : `${percent}% watched`}
                              </span>
                            )}
                            {metadata?.overview &&
                              !settings?.privacy.hideAnimeSpoilers &&
                              !settings?.appearance.hideEpisodeSummary && (
                                <p className="anime-episode-description">
                                  {metadata.overview}
                                </p>
                              )}
                          </div>
                          <div className="anime-row-actions">
                            {entry.kind === "stream" &&
                              entry.locator.startsWith("vestra-stream://") && (
                                <button
                                  type="button"
                                  title="Download episode for offline playback"
                                  aria-label={
                                    downloadEpisode.isPending &&
                                    downloadEpisode.variables?.locator ===
                                      entry.locator
                                      ? `Downloading episode ${number}`
                                      : `Download episode ${number}`
                                  }
                                  disabled={downloadEpisode.isPending}
                                  onClick={() =>
                                    downloadEpisode.mutate({
                                      locator: entry.locator,
                                      title: `${(data?.title ?? "Anime").slice(0, 70)} - S${entry.season ?? 1}E${number}`,
                                      identity:
                                        `${identity}:${keyFor(entry)}`.slice(
                                          0,
                                          800,
                                        ),
                                    })
                                  }
                                >
                                  <Download size={16} />
                                </button>
                              )}
                            <button
                              type="button"
                              aria-label={`${isBookmarked ? "Remove bookmark for" : "Bookmark"} episode ${number}`}
                              aria-pressed={isBookmarked}
                              disabled={
                                bookmark.isPending ||
                                bookmarks.isPending ||
                                !!bookmarks.error
                              }
                              onClick={() => bookmark.mutate(entry)}
                            >
                              {isBookmarked ? (
                                <BookmarkCheck size={17} />
                              ) : (
                                <Bookmark size={17} />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={`Mark episode ${number} ${watched ? "unwatched" : "watched"}`}
                              aria-pressed={!!watched}
                              disabled={
                                mark.isPending ||
                                progress.isPending ||
                                !!progress.error
                              }
                              onClick={() =>
                                mark.mutate({ entry, watched: !watched })
                              }
                            >
                              {watched ? (
                                <RotateCcw size={17} />
                              ) : (
                                <Check size={17} />
                              )}
                            </button>
                            <button
                              type="button"
                              className="anime-play-episode"
                              aria-label={`Play episode ${number}`}
                              onPointerEnter={() => {
                                if (
                                  entry.locator.startsWith("vestra-stream://")
                                )
                                  void bridge.media
                                    .streamQualities(entry.locator)
                                    .catch(() => undefined);
                              }}
                              onFocus={() => {
                                if (
                                  entry.locator.startsWith("vestra-stream://")
                                )
                                  void bridge.media
                                    .streamQualities(entry.locator)
                                    .catch(() => undefined);
                              }}
                              onClick={() => play(index)}
                            >
                              <Play size={15} className="fill-current" />
                              <span>Play</span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
              {visible.length > limit && (
                <button
                  type="button"
                  className="anime-load-more"
                  onClick={() => setLimit((value) => value + 50)}
                >
                  Show more episodes ({visible.length - limit} remaining)
                </button>
              )}
            </>
          )}
        </section>
        {data && (
          <aside
            id="anime-overview"
            className="anime-information"
            aria-label="About this anime"
          >
            <div className="anime-about-controls">
              <button
                type="button"
                aria-pressed={!showDetails}
                onClick={() => setShowDetails(false)}
              >
                About
              </button>
              <button
                type="button"
                aria-pressed={showDetails}
                onClick={() => setShowDetails(true)}
              >
                Details
              </button>
            </div>
            {!showDetails &&
              data.overview &&
              !settings?.privacy.hideAnimeSpoilers && (
                <p className="anime-about-summary">{data.overview}</p>
              )}
            {showDetails ||
            !data.overview ||
            settings?.privacy.hideAnimeSpoilers ? (
              <dl className="anime-facts">
                <div>
                  <dt>Format</dt>
                  <dd>{data.isSeries ? "Series" : "Movie"}</dd>
                </div>
                {data.year && (
                  <div>
                    <dt>Year</dt>
                    <dd>{data.year}</dd>
                  </div>
                )}
                <div>
                  <dt>Status</dt>
                  <dd>{data.status.replaceAll("-", " ")}</dd>
                </div>
                <div>
                  <dt>Episodes</dt>
                  <dd>
                    {data.external?.episodes || queue.length || "Unknown"}
                  </dd>
                </div>
                {data.durationSeconds ? (
                  <div>
                    <dt>Runtime</dt>
                    <dd>{formatDuration(data.durationSeconds)}</dd>
                  </div>
                ) : null}
                {!!data.studios.length && (
                  <div>
                    <dt>Studio</dt>
                    <dd>{data.studios.join(", ")}</dd>
                  </div>
                )}
                {!!data.countries.length && (
                  <div>
                    <dt>Country</dt>
                    <dd>{data.countries.join(", ")}</dd>
                  </div>
                )}
                {!!data.languages.length && (
                  <div>
                    <dt>Languages</dt>
                    <dd>{data.languages.join(", ")}</dd>
                  </div>
                )}
                {!settings?.privacy.hideAudienceScores &&
                  data.rating.score != null && (
                    <div>
                      <dt>Score</dt>
                      <dd>
                        {data.rating.score}%
                        <span className="anime-score-bar" aria-hidden="true">
                          <i style={{ width: `${data.rating.score}%` }} />
                        </span>
                      </dd>
                    </div>
                  )}
              </dl>
            ) : (
              <dl className="anime-facts">
                {data.studios.length > 0 && (
                  <div>
                    <dt>Studio</dt>
                    <dd>{data.studios.join(", ")}</dd>
                  </div>
                )}
                {data.year && (
                  <div>
                    <dt>Year</dt>
                    <dd>{data.year}</dd>
                  </div>
                )}
                {(data.external?.episodes || queue.length > 0) && (
                  <div>
                    <dt>Episodes</dt>
                    <dd>{data.external?.episodes || queue.length}</dd>
                  </div>
                )}
              </dl>
            )}
          </aside>
        )}
      </div>

      {suggestions.length > 0 && (
        <section
          className="anime-related"
          id="anime-related"
          aria-labelledby="anime-related-title"
        >
          <div className="anime-section-head">
            <div>
              <h2 id="anime-related-title">
                {recommendations.length ? "You may also like" : "Related anime"}
              </h2>
            </div>
          </div>
          <ul className="anime-related-grid">
            {suggestions.map((item) => (
              <li
                key={mediaKey(item)}
                className="anime-related-card"
                data-blur={
                  item.isAdult && settings?.privacy.blurAdultContent
                    ? "true"
                    : undefined
                }
              >
                <Link
                  className="anime-related-link"
                  to={animeDetailsHref(item, selected)}
                >
                  <div className="anime-related-art">
                    {item.images.backdrop || item.images.poster ? (
                      <img
                        src={
                          item.images.backdrop ??
                          item.images.poster ??
                          undefined
                        }
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        decoding="async"
                      />
                    ) : (
                      <Film size={22} />
                    )}
                  </div>
                  <h3>{item.title}</h3>
                  <span>
                    {item.year ? `${item.year} · ` : ""}
                    {item.isSeries ? "Series" : "Movie"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!data?.cast.length && !settings?.privacy.hideAnimeSpoilers && (
        <section
          className="anime-characters"
          aria-labelledby="anime-characters-title"
        >
          <h2 id="anime-characters-title">Characters</h2>
          <ul>
            {data.cast.slice(0, 8).map((character) => (
              <li key={character.id}>
                {character.image ? (
                  <img
                    src={character.image}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Users size={28} aria-hidden="true" />
                )}
                <span>{character.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {selectedTool && selectedTool.animeId === aniListId && (
        <PluginToolDialog
          {...selectedTool}
          animeId={Number(selectedTool.animeId)}
          onClose={() => {
            setSelectedTool(null);
            animeToolsButton.current?.focus();
          }}
        />
      )}
    </article>
  );
}

function LinkList({ links }: { links: PlaybackSource[] }) {
  return (
    <ol className="anime-episode-list">
      {links.map((link) => (
        <li key={link.locator}>
          <div className="anime-episode-thumb" aria-hidden="true">
            <ExternalLink size={13} />
          </div>
          <div className="anime-episode-name">
            <h3>{link.label ?? link.kind}</h3>
            <span>{link.kind}</span>
          </div>
          <div className="anime-row-actions">
            <button
              type="button"
              className="anime-play-episode"
              onClick={() => void bridge.shell.openExternal(link.locator)}
            >
              <ExternalLink size={15} />
              <span>Open</span>
            </button>
          </div>
        </li>
      ))}
    </ol>
  );
}

function EpisodeSkeleton() {
  return (
    <div className="anime-loading" role="status" aria-label="Loading episodes">
      {[0, 1, 2, 3].map((row) => (
        <div className="anime-skeleton" key={row} />
      ))}
      <span>Loading episodes…</span>
    </div>
  );
}
