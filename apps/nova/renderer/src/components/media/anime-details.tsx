import { mediaBannerPresentation } from "../../../../shared/media-appearance";
import { MoreMenu } from "@/components/ui/more-menu";
import { airingLabel, useAiringWeek } from "./airing";
import { animeListLabels } from "./anime-hub-model";
import { CineHero, CineTitle } from "./cine-hero";
import "@/styles/nova-glass.css";
import {
  preferredAnimeSource,
  rememberAnimeSource,
} from "./anime-source-preference";
import { PluginToolDialog } from "../plugins/PluginToolDialog";
import { animeDetailsHref } from "./anime-command";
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
  type WatchlistStatus,
} from "@vestra/types";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  Film,
  LayoutGrid,
  List,
  ListPlus,
  MessageSquareText,
  Music2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import "@/styles/cinema.css";

/** Dropdown value for the owned local files of this anime. */
const LOCAL_SOURCE = "local";

/** Dropdown value for the deep links to the provider's own pages. */
const LINK_SOURCE = "links";

/** Tiles shown at once; longer series get a row of ranges. */
const RANGE = 100;

const viewKey = "vestra-episode-view";
function savedView(): "tiles" | "list" {
  try {
    return localStorage.getItem(viewKey) === "list" ? "list" : "tiles";
  } catch {
    return "tiles";
  }
}

const airingStatus: Record<string, string> = {
  airing: "Airing now",
  released: "Finished airing",
  upcoming: "Not aired yet",
};

/** Names and icons for the tools that ship with Vestra. */
const knownTools: Record<string, { label: string; icon: typeof Film }> = {
  "vestra-watch-order": { label: "Watch order", icon: Film },
  "vestra-anime-themes": { label: "Openings & endings", icon: Music2 },
  "vestra-anime-recommendations": { label: "Similar anime", icon: Sparkles },
  "vestra-anime-trailers": { label: "Trailer", icon: Film },
  "vestra-voice-cast": { label: "Voice cast", icon: Users },
  "vestra-anime-reviews": { label: "Reviews", icon: MessageSquareText },
};

export function AnimeDetails() {
  const { source, kind, id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const detailsPage = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const main = detailsPage.current?.closest("main");
    if (main) main.scrollTop = 0;
  }, [source, id]);

  const cache = useQueryClient();
  const { data: settings } = useSettings();
  const ref = parseMediaKey(`${source}:${kind}:${id}`);
  const identity = ref ? mediaKey(ref) : "";
  const downloadEpisode = useMutation({
    mutationFn: (
      input: Parameters<typeof bridge.torrents.downloadEpisode>[0],
    ) => bridge.torrents.downloadEpisode(input),
    retry: false,
    onSuccess: () =>
      void cache.invalidateQueries({ queryKey: ["offline-downloads"] }),
  });
  const aniListId =
    ref?.source === "anilist" &&
    /^[1-9]\d{0,9}$/.test(ref.sourceId) &&
    Number(ref.sourceId) <= 2147483647
      ? Number(ref.sourceId)
      : null;
  const plugins = useQuery({
    queryKey: ["plugins"],
    queryFn: () => bridge.plugins.list(),
    enabled: aniListId !== null,
  });
  const tools = (plugins.data ?? []).flatMap((plugin) =>
    plugin.panels
      .filter((panel) => panel.context === "anilist-anime")
      .map((panel) => ({
        id: plugin.id,
        panelId: panel.id,
        label: knownTools[plugin.id]?.label ?? panel.title,
        icon: knownTools[plugin.id]?.icon ?? Sparkles,
      })),
  );
  const toolsMenu = useRef<HTMLSpanElement>(null);
  const [openTool, setOpenTool] = useState<{
    id: string;
    panelId: string;
    label: string;
    animeId: number;
  } | null>(null);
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
  const [view, setView] = useState(savedView);
  const [range, setRange] = useState<number | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const [saveDialog, setSaveDialog] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const data =
    details.data ??
    (episodes.data?.item ? mediaDetailsSchema.parse(episodes.data.item) : null);
  const queue = localMode ? localList : (episodes.data?.queue ?? []);
  useEffect(() => {
    if (episodes.data || localFiles.data)
      void cache.invalidateQueries({ queryKey: ["anime-episode-inventories"] });
  }, [episodes.data, localFiles.data, cache]);
  const query = params.get("episode") ?? "";
  const filter = params.get("filter") ?? "all";
  const descending = params.get("order") === "newest";
  const seasonNumbers = [
    ...new Set(queue.map((entry) => entry.season ?? 1)),
  ].sort((a, b) => a - b);
  const requestedSeason = Number(params.get("season") ?? NaN);
  const season = seasonNumbers.includes(requestedSeason)
    ? String(requestedSeason)
    : "all";
  const patch = (key: string, value: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
    setLimit(50);
    setRange(null);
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
  const listed = watchlist.data?.find((row) => mediaKey(row.ref) === identity);
  const library = useMutation({
    mutationFn: (status: WatchlistStatus | null) =>
      status === null
        ? bridge.watchlist.remove(ref!)
        : bridge.watchlist.add(data!, status),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });
  // Only saved titles are in the broadcast schedule.
  const airing = useAiringWeek(!!listed && data?.status === "airing");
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
  const usableArt = (urls: (string | null | undefined)[]) =>
    urls.find((url): url is string => !!url && !failedCovers.includes(url)) ??
    null;
  const cover = usableArt([
    episodes.data?.item.images.poster,
    data?.images.poster,
  ]);
  const wide = usableArt([
    episodes.data?.item.images.backdrop,
    data?.images.backdrop,
  ]);
  const backdrop = wide ?? cover;
  const banner = settings
    ? mediaBannerPresentation(settings.appearance, !!wide)
    : null;
  const busy = !localMode && episodes.isFetching;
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
  const describe = (entry: PlaybackSource, index: number) => {
    const saves = saved(entry);
    const percent = Math.round((saves?.percent ?? 0) * 100);
    const watched = !!saves?.completed;
    const metadata =
      entry.episode != null
        ? episodeMetadata.get(`${entry.season ?? 1}:${entry.episode}`)
        : undefined;
    return {
      saves,
      percent,
      watched,
      partial: !watched && percent >= 1,
      current:
        !!episodeId(entry) &&
        !!selectedEntry &&
        episodeId(selectedEntry) === episodeId(entry),
      isBookmarked: !!bookmarks.data?.[keyFor(entry)],
      number: entry.episode ?? index + 1,
      metadata,
      // A tile marked watched by hand is saved as one second long.
      duration:
        metadata?.durationSeconds ??
        (saves && saves.durationSeconds > 60 ? saves.durationSeconds : null) ??
        data?.durationSeconds ??
        null,
      name:
        (settings?.privacy.hideAnimeSpoilers ? null : metadata?.title) ??
        (settings?.appearance.hideEpisodeFilename ||
        settings?.privacy.hideAnimeSpoilers
          ? null
          : entry.label),
    };
  };
  const last = Math.max(0, ...queue.map((entry) => entry.episode ?? 0));
  const upcoming =
    query || filter !== "all"
      ? []
      : (airing.data?.events ?? []).filter(
          (event) =>
            mediaKey(event.item) === identity &&
            event.airingAt * 1000 > Date.now() &&
            event.episode > last,
        );
  const allWatched = queue.length > 0 && watchedCount === queue.length;
  const ranges = Array.from(
    { length: Math.ceil(visible.length / RANGE) },
    (_, index) => visible.slice(index * RANGE, (index + 1) * RANGE),
  );
  const activeRange = Math.min(
    range ??
      Math.max(
        0,
        ranges.findIndex((rows) => rows.some(({ index }) => index === first)),
      ),
    Math.max(0, ranges.length - 1),
  );
  const filtering = !!query || filter !== "all" || descending;
  const focusSource = () => {
    const picker = document.getElementById("anime-playback-source");
    picker?.scrollIntoView({ block: "center" });
    picker?.focus({ preventScroll: true });
  };
  const chooseView = (next: "tiles" | "list") => {
    setView(next);
    try {
      localStorage.setItem(viewKey, next);
    } catch {
      // The choice still applies until the app closes.
    }
  };
  const canPlay =
    queue.length > 0 &&
    !busy &&
    (localMode || !!available) &&
    !(params.has("resumeEpisode") && !recovery);
  const searching =
    busy || (!localMode && extensions.isPending) || localFiles.isLoading;
  const episodeActions = (entry: PlaybackSource, index: number) => {
    const { number, watched, isBookmarked } = describe(entry, index);
    return {
      bookmark: {
        "aria-label": `${isBookmarked ? "Remove bookmark for" : "Bookmark"} episode ${number}`,
        "aria-pressed": isBookmarked,
        disabled:
          bookmark.isPending || bookmarks.isPending || !!bookmarks.error,
        onClick: () => bookmark.mutate(entry),
      },
      watched: {
        "aria-label": `Mark episode ${number} ${watched ? "unwatched" : "watched"}`,
        "aria-pressed": watched,
        disabled: mark.isPending || progress.isPending || !!progress.error,
        onClick: () => mark.mutate({ entry, watched: !watched }),
      },
    };
  };
  /** The download action for one episode, or null when it cannot be saved. */
  const downloadAction = (entry: PlaybackSource, index: number) => {
    if (
      entry.kind !== "stream" ||
      !entry.locator.startsWith("vestra-stream://")
    )
      return null;
    const { number } = describe(entry, index);
    const downloading =
      downloadEpisode.isPending &&
      downloadEpisode.variables?.locator === entry.locator;
    return {
      "aria-label": `${downloading ? "Downloading" : "Download"} episode ${number}`,
      disabled: downloadEpisode.isPending,
      onClick: () =>
        downloadEpisode.mutate({
          locator: entry.locator,
          title: `${(data?.title ?? "Anime").slice(0, 70)} - S${entry.season ?? 1}E${number}`,
          identity: `${identity}:${keyFor(entry)}`.slice(0, 800),
        }),
    };
  };
  const canShow = (item: MediaItem) =>
    !item.isAdult || settings?.privacy.showAdultContent === true;
  const related = (data?.related ?? []).filter(canShow);
  const recommended = (data?.recommendations ?? [])
    .filter(canShow)
    .slice(0, 12);
  const cast = settings?.privacy.hideAnimeSpoilers ? [] : (data?.cast ?? []);
  const warmStream = (entry: PlaybackSource) => {
    if (entry.locator.startsWith("vestra-stream://"))
      void bridge.media.streamQualities(entry.locator).catch(() => undefined);
  };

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
      className="anime-details cine-page"
      data-adult-blurred={
        data?.isAdult && settings?.privacy.blurAdultContent ? "true" : undefined
      }
    >
      {saveDialog && data && (
        <PlaylistPicker
          item={data}
          provider={selected}
          onClose={() => setSaveDialog(false)}
        />
      )}

      <CineHero
        label={data?.title ?? "Anime"}
        backdrop={banner?.hidden ? null : wide}
        poster={banner?.hidden ? null : cover}
        blurred={
          banner?.blurred ||
          (data?.isAdult === true && settings?.privacy.blurAdultContent)
        }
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
        {details.isPending && !data ? (
          <div
            className="cine-hero-loading w-full"
            role="status"
            aria-label="Loading anime information"
          >
            <span className="block" />
            <span className="block" />
          </div>
        ) : (
          <CineTitle>
            {data?.title ?? "Anime information unavailable"}
          </CineTitle>
        )}
        {details.error && (
          <p className="cine-hero-error" role="alert">
            {details.error.message}{" "}
            <button
              type="button"
              className="cine-more-text"
              onClick={() => void details.refetch()}
            >
              Retry information
            </button>
          </p>
        )}
        {data?.overview && !settings?.privacy.hideAnimeSpoilers && (
          <>
            <p className={`cine-lead ${expanded ? "" : "cine-clamp"}`}>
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
            {searching ? (
              <button type="button" className="cine-pill" disabled>
                Finding episodes…
              </button>
            ) : canPlay ? (
              <button
                type="button"
                className="cine-pill"
                onPointerEnter={() => warmStream(queue[first]!)}
                onClick={() =>
                  play(
                    first,
                    undefined,
                    recovery?.startAt ??
                      (resumeIndex >= 0
                        ? Math.floor(saved(queue[first]!)?.positionSeconds ?? 0)
                        : 0),
                  )
                }
              >
                <Play size={20} className="fill-current" aria-hidden="true" />
                {recovery || resumeIndex >= 0
                  ? `Resume episode ${queue[first]?.episode ?? first + 1}`
                  : `Play episode ${queue[first]?.episode ?? 1}`}
              </button>
            ) : extensions.data?.length || hasLocal ? (
              <button type="button" className="cine-pill" onClick={focusSource}>
                Choose another source
              </button>
            ) : (
              <Link className="cine-pill" to="/extensions">
                <Plus size={20} aria-hidden="true" />
                Add an anime source
              </Link>
            )}
            {data && (
              <MoreMenu
                label={
                  listed
                    ? `In your list: ${animeListLabels[listed.status]}`
                    : "Add to your list"
                }
                icon={
                  listed ? (
                    <Check size={21} aria-hidden="true" />
                  ) : (
                    <Plus size={21} aria-hidden="true" />
                  )
                }
              >
                {(
                  Object.entries(animeListLabels) as [WatchlistStatus, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    data-close
                    aria-pressed={listed?.status === value}
                    disabled={library.isPending}
                    onClick={() => library.mutate(value)}
                  >
                    <Check
                      size={16}
                      aria-hidden="true"
                      className={listed?.status === value ? "" : "opacity-0"}
                    />
                    {label}
                  </button>
                ))}
                {listed && (
                  <button
                    type="button"
                    data-close
                    disabled={library.isPending}
                    onClick={() => library.mutate(null)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    Remove from your list
                  </button>
                )}
                <div className="px-3">
                  <AniListListControl
                    type="ANIME"
                    source={data.source}
                    id={data.sourceId}
                    title={data.title}
                  />
                </div>
              </MoreMenu>
            )}
            {aniListId !== null && tools.length > 0 && (
              <span ref={toolsMenu} className="contents">
                <MoreMenu
                  label="Anime tools"
                  icon={<Sparkles size={20} aria-hidden="true" />}
                >
                  {tools.map(({ id, panelId, label, icon: Icon }) => (
                    <button
                      key={`${id}:${panelId}`}
                      type="button"
                      data-close
                      onClick={() =>
                        setOpenTool({ id, panelId, label, animeId: aniListId })
                      }
                    >
                      <Icon size={16} aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                </MoreMenu>
              </span>
            )}
            <MoreMenu label="More options">
              <button
                type="button"
                data-close
                disabled={!data}
                onClick={() => setSaveDialog(true)}
              >
                <ListPlus size={16} aria-hidden="true" />
                Add to playlist
              </button>
              <Link to="/extensions" data-close>
                <ExternalLink size={16} aria-hidden="true" />
                Manage extensions
              </Link>
            </MoreMenu>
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
                {[data.year, airingStatus[data.status]]
                  .filter(Boolean)
                  .join(", ")}
              </p>
              {!settings?.privacy.hideAudienceScores &&
                data.rating.score != null && (
                  <p>
                    {data.rating.score}%
                    {data.source === "anilist" ? " on AniList" : " score"}
                  </p>
                )}
            </div>
          )}
        </div>
        {params.has("resumeEpisode") && !recovery && !busy && (
          <p role="status" className="cine-lead">
            The interrupted episode is not available from this source. Choose
            another source or select an episode below. Your saved progress is
            retained.
          </p>
        )}
        {library.error && (
          <p role="alert" className="cine-hero-error">
            {library.error.message}
          </p>
        )}
      </CineHero>

      <div className="cine-sections">
        <section
          className="anime-episodes cine-section"
          id="anime-episodes"
          aria-labelledby="anime-episodes-title"
        >
          <div className="cine-section-head">
            <h2 id="anime-episodes-title">Episodes</h2>
            {queue.length > 0 && (
              <p className="cine-quiet">
                {watchedCount} of {queue.length} watched
              </p>
            )}
            <div className="cine-section-tools">
              {(hasLocal || hasLinks || !!extensions.data?.length) && (
                <label className="cine-source">
                  Playing from
                  <select
                    id="anime-playback-source"
                    aria-label="Playback source"
                    value={selected}
                    onChange={(event) => patch("source", event.target.value)}
                  >
                    {!selected && (
                      <option value="">No sources available</option>
                    )}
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
                    {hasLocal && (
                      <option value={LOCAL_SOURCE}>Local files</option>
                    )}
                    {hasLinks && (
                      <option value={LINK_SOURCE}>Other links</option>
                    )}
                  </select>
                </label>
              )}
              {queue.length > 0 && !linkMode && (
                <>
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
              {(findOpen || filtering || seasonNumbers.length > 1) && (
                <div className="cine-filters">
                  {seasonNumbers.length > 1 && (
                    <select
                      aria-label="Season"
                      value={season}
                      onChange={(event) =>
                        patch(
                          "season",
                          event.target.value === "all"
                            ? ""
                            : event.target.value,
                        )
                      }
                    >
                      <option value="all">All seasons</option>
                      {seasonNumbers.map((number) => (
                        <option key={number} value={number}>
                          Season {number}
                        </option>
                      ))}
                    </select>
                  )}
                  {(findOpen || filtering) && (
                    <>
                      <input
                        type="search"
                        aria-label="Find episode"
                        value={query}
                        placeholder="Episode number or title"
                        onChange={(event) =>
                          patch("episode", event.target.value)
                        }
                      />
                      <select
                        aria-label="Show"
                        value={filter}
                        onChange={(event) =>
                          patch(
                            "filter",
                            event.target.value === "all"
                              ? ""
                              : event.target.value,
                          )
                        }
                      >
                        <option value="all">All episodes</option>
                        <option value="unwatched">Unwatched</option>
                        <option value="bookmarked">Bookmarked</option>
                      </select>
                      <select
                        aria-label="Order"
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
                      <button
                        type="button"
                        className="cine-link"
                        aria-label="Mark shown episodes as completed"
                        disabled={
                          markAll.isPending || busy || visible.length === 0
                        }
                        onClick={() =>
                          markAll.mutate(visible.map(({ entry }) => entry))
                        }
                      >
                        <CheckCheck
                          size={17}
                          className="mr-1.5 inline"
                          aria-hidden="true"
                        />
                        Mark {visible.length} watched
                      </button>
                    </>
                  )}
                </div>
              )}

              {(mark.error || markAll.error || bookmark.error) && (
                <p role="alert" className="anime-error">
                  {(mark.error ?? markAll.error ?? bookmark.error)?.message}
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
              {downloadEpisode.isPending && (
                <p role="status" className="cine-notice">
                  Saving {downloadEpisode.variables.title}…
                </p>
              )}
              {downloadEpisode.isSuccess && (
                <p role="status" className="cine-notice">
                  Episode saved.{" "}
                  <Link className="cine-link" to="/downloads">
                    Open Downloads
                  </Link>
                </p>
              )}
              {downloadEpisode.isError && (
                <p role="alert" className="cine-notice">
                  {downloadEpisode.error.message.replace(
                    /^Error invoking remote method '[^']+': Error: /,
                    "",
                  )}{" "}
                  <button
                    type="button"
                    className="cine-link"
                    onClick={() =>
                      downloadEpisode.mutate(downloadEpisode.variables)
                    }
                  >
                    Retry download
                  </button>
                </p>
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
              ) : view === "tiles" ? (
                <>
                  {ranges.length > 1 && (
                    <div
                      className="cine-ranges"
                      role="group"
                      aria-label="Episode range"
                    >
                      {ranges.map((rows, position) => {
                        const from = rows[0]!;
                        const to = rows.at(-1)!;
                        const text = `${from.entry.episode ?? from.index + 1} to ${to.entry.episode ?? to.index + 1}`;
                        return (
                          <button
                            key={position}
                            type="button"
                            aria-pressed={position === activeRange}
                            onClick={() => setRange(position)}
                          >
                            {text}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <ol className="cine-episodes">
                    {ranges[activeRange]!.map(({ entry, index }) => {
                      const row = describe(entry, index);
                      const actions = episodeActions(entry, index);
                      const download = downloadAction(entry, index);
                      const minutes = row.saves
                        ? Math.max(
                            1,
                            Math.round(
                              (row.saves.durationSeconds -
                                row.saves.positionSeconds) /
                                60,
                            ),
                          )
                        : 0;
                      const state = `episode-state-${index}`;
                      return (
                        <li
                          key={entry.locator}
                          className="cine-episode"
                          data-state={
                            row.watched
                              ? "watched"
                              : row.partial
                                ? "partial"
                                : "ready"
                          }
                          data-next={
                            row.current ||
                            (!selectedEntry && index === first && !allWatched)
                              ? ""
                              : undefined
                          }
                          aria-current={row.current ? "true" : undefined}
                        >
                          <button
                            type="button"
                            className="cine-episode-play"
                            aria-label={`Play episode ${row.number}`}
                            aria-describedby={state}
                            title={row.name ?? undefined}
                            onPointerEnter={() => warmStream(entry)}
                            onFocus={() => warmStream(entry)}
                            onClick={() => play(index)}
                          >
                            <strong>{row.number}</strong>
                            <span id={state}>
                              {row.current
                                ? "Playing now"
                                : row.watched
                                  ? "Watched"
                                  : row.partial
                                    ? `${minutes} min left`
                                    : row.duration
                                      ? `${Math.max(1, Math.round(row.duration / 60))} min`
                                      : "Not watched"}
                            </span>
                          </button>
                          {row.partial && (
                            <progress
                              max={1}
                              value={row.saves?.percent}
                              aria-label={`Progress in episode ${row.number}`}
                            />
                          )}
                          {row.isBookmarked && (
                            <Bookmark
                              size={15}
                              className="cine-episode-mark fill-current"
                              aria-hidden="true"
                            />
                          )}
                          <MoreMenu
                            label={`More for episode ${row.number}`}
                            className="cine-episode-more"
                          >
                            <button
                              type="button"
                              data-close
                              {...actions.watched}
                            >
                              {row.watched ? (
                                <RotateCcw size={16} aria-hidden="true" />
                              ) : (
                                <Check size={16} aria-hidden="true" />
                              )}
                              {row.watched
                                ? "Mark as not watched"
                                : "Mark as watched"}
                            </button>
                            <button
                              type="button"
                              data-close
                              {...actions.bookmark}
                            >
                              {row.isBookmarked ? (
                                <BookmarkCheck size={16} aria-hidden="true" />
                              ) : (
                                <Bookmark size={16} aria-hidden="true" />
                              )}
                              {row.isBookmarked
                                ? "Remove bookmark"
                                : "Bookmark"}
                            </button>
                            {download && (
                              <button type="button" data-close {...download}>
                                <Download size={16} aria-hidden="true" />
                                Download
                              </button>
                            )}
                          </MoreMenu>
                        </li>
                      );
                    })}
                    {activeRange === ranges.length - 1 &&
                      !descending &&
                      upcoming.map((event) => (
                        <li
                          key={event.id}
                          className="cine-episode"
                          data-state="soon"
                        >
                          <div className="cine-episode-play">
                            <strong>{event.episode}</strong>
                            <span>{airingLabel(event.airingAt)}</span>
                          </div>
                        </li>
                      ))}
                  </ol>
                </>
              ) : (
                <ol className="anime-episode-list">
                  {visible.slice(0, limit).map(({ entry, index }) => {
                    const {
                      percent,
                      watched,
                      partial,
                      current,
                      isBookmarked,
                      number,
                      metadata,
                      duration,
                      name,
                    } = describe(entry, index);
                    const actions = episodeActions(entry, index);
                    const download = downloadAction(entry, index);
                    const still =
                      metadata?.still && !failedCovers.includes(metadata.still)
                        ? metadata.still
                        : null;
                    const rowArtwork = settings?.privacy.hideAnimeSpoilers
                      ? null
                      : (still ?? backdrop);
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
                              className={still ? undefined : "anime-series-art"}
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
                          <h3>{name ?? `Episode ${number}`}</h3>
                          <span>
                            {[
                              name && `Episode ${number}`,
                              current
                                ? "Playing now"
                                : watched
                                  ? "Watched"
                                  : partial
                                    ? `In progress, ${percent}%`
                                    : "Not watched",
                              metadata?.airDate &&
                                `aired ${metadata.airDate.slice(0, 10)}`,
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                          {metadata?.overview &&
                            !settings?.privacy.hideAnimeSpoilers &&
                            !settings?.appearance.hideEpisodeSummary && (
                              <p className="anime-episode-description">
                                {metadata.overview}
                              </p>
                            )}
                        </div>
                        <div className="anime-row-actions">
                          {download && (
                            <button
                              type="button"
                              title="Download for offline playback"
                              {...download}
                            >
                              <Download size={17} aria-hidden="true" />
                            </button>
                          )}
                          <button type="button" {...actions.bookmark}>
                            {isBookmarked ? (
                              <BookmarkCheck size={17} />
                            ) : (
                              <Bookmark size={17} />
                            )}
                          </button>
                          <button type="button" {...actions.watched}>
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
                            onPointerEnter={() => warmStream(entry)}
                            onFocus={() => warmStream(entry)}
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
              )}
              {view === "list" && visible.length > limit && (
                <button
                  type="button"
                  className="anime-load-more"
                  onClick={() => setLimit((value) => value + 50)}
                >
                  Show more episodes ({visible.length - limit} remaining)
                </button>
              )}
              {episodes.data?.providerTitle &&
                episodes.data.providerTitle !== data?.title && (
                  <p className="cine-quiet mt-4 text-sm">
                    This source lists it as {episodes.data.providerTitle}
                  </p>
                )}
            </>
          )}
        </section>

        <TitleShelf
          id="anime-related"
          title="Related anime"
          items={related}
          source={selected}
          blurAdult={settings?.privacy.blurAdultContent !== false}
        />
        <TitleShelf
          id="anime-recommended"
          title="You may also like"
          items={recommended}
          source={selected}
          blurAdult={settings?.privacy.blurAdultContent !== false}
        />

        {cast.length > 0 && (
          <section className="cine-section" aria-labelledby="anime-cast-title">
            <div className="cine-section-head">
              <h2 id="anime-cast-title">Characters</h2>
              <span className="cine-quiet">With their Japanese voices</span>
            </div>
            <ul className="cine-cast">
              {cast.map((character) => (
                <li key={character.id}>
                  {character.image ? (
                    <img
                      src={character.image}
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
                    <strong>{character.name}</strong>
                    {!!character.japaneseVoiceActors?.length && (
                      <span>{character.japaneseVoiceActors.join(", ")}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data && (
          <section className="cine-section" aria-labelledby="anime-about-title">
            <h2 id="anime-about-title">About</h2>
            <dl className="cine-about">
              {[
                [
                  "Original title",
                  data.originalTitle !== data.title && data.originalTitle,
                ],
                ["Format", data.isSeries ? "Series" : "Film"],
                [
                  "Status",
                  airingStatus[data.status] ?? data.status.replaceAll("-", " "),
                ],
                ["Year", data.year],
                ["Episodes", data.external?.episodes || queue.length],
                ["Genres", data.genres.map((genre) => genre.name).join(", ")],
                [
                  "Episode length",
                  data.durationSeconds && formatDuration(data.durationSeconds),
                ],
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
          </section>
        )}
      </div>
      {openTool && openTool.animeId === aniListId && (
        <PluginToolDialog
          {...openTool}
          onClose={() => {
            setOpenTool(null);
            toolsMenu.current?.querySelector("button")?.focus();
          }}
        />
      )}
    </article>
  );
}

function TitleShelf({
  id,
  title,
  items,
  source,
  blurAdult,
}: {
  id: string;
  title: string;
  items: MediaItem[];
  source: string;
  blurAdult: boolean;
}) {
  if (!items.length) return null;
  return (
    <section className="cine-section" id={id} aria-labelledby={`${id}-title`}>
      <div className="cine-section-head">
        <h2 id={`${id}-title`}>{title}</h2>
      </div>
      <ul className="hub-carousel">
        {items.map((item) => {
          const to = animeDetailsHref(item, source);
          return (
            <li key={mediaKey(item)} className="cine-poster">
              <Link className="cine-pic" to={to} aria-label={item.title}>
                {item.images.poster ? (
                  <img
                    src={item.images.poster}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    style={
                      item.isAdult && blurAdult
                        ? { filter: "blur(18px)" }
                        : undefined
                    }
                  />
                ) : (
                  <span className="hub-poster-fallback">
                    <Film size={22} aria-hidden="true" />
                  </span>
                )}
              </Link>
              <Link className="cine-card-name" to={to}>
                {item.title}
              </Link>
              <p className="cine-card-detail">
                {[item.year, item.isSeries ? "Series" : "Film"]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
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
    <div className="cine-episodes" role="status" aria-label="Loading episodes">
      {Array.from({ length: 12 }, (_, index) => (
        <div className="cine-episode-skeleton" key={index} />
      ))}
    </div>
  );
}
