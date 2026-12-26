import { mediaBannerPresentation } from "../../../../shared/media-appearance";
import { MoreMenu } from "@/components/ui/more-menu";
import { airingLabel, useAiringWeek } from "./airing";
import { animeListLabels } from "./anime-hub-model";
import { ListMenu } from "./list-menu";
import { CineHero, CineTitle } from "./cine-hero";
import "@/styles/nova-glass.css";
import {
  EpisodeSection,
  episodeLabel,
  nextEpisode,
  viewEpisode,
  type EpisodeView,
} from "./episode-section";
import { useEpisodePlayback } from "./use-episode-playback";
import { useEpisodeSource } from "./use-episode-source";
import { useEpisodeStatus } from "./use-episode-status";
import { episodeRows, sourceOrder } from "../../../../shared/episodes";
import type { AnimeSourceEpisodes } from "../../../../shared/anime";
import { PluginToolDialog } from "../plugins/PluginToolDialog";
import { animeDetailsHref } from "@/lib/title-links";
import { PlaylistPicker } from "./playlist-picker";
import { AniListListControl } from "./anilist-list-control";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDuration } from "@vestra/core/format";
import {
  mediaKey,
  parseMediaKey,
  mediaDetailsSchema,
  type MediaItem,
  type PlaybackSource,
  type WatchlistStatus,
} from "@vestra/types";
import {
  ArrowLeft,
  ExternalLink,
  Film,
  ListPlus,
  MessageSquareText,
  Music2,
  Play,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { bridge } from "@/lib/bridge";
import {
  rememberedShowProvider,
  rememberShowProvider,
} from "@/lib/show-provider";
import { keys, useSettings, useWatchlist } from "@/lib/queries";
import { usePlayer } from "@/lib/player-store";
import "./anime-details.css";
import "@/styles/cinema.css";

/** The person's own files, as a source beside the installed ones. */
const LOCAL_SOURCE = "local";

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
  const orderOf = (installed: { id: string }[] | undefined) =>
    sourceOrder(installed ?? [], localList.length ? LOCAL_SOURCE : null, [
      ref && rememberedShowProvider(ref),
      params.get("source"),
      settings?.playback.defaultEpisodeSource,
    ]);
  const order = orderOf(extensions.data);
  const chosen = useEpisodeSource<AnimeSourceEpisodes>({
    title: identity,
    order: localFiles.isPending && !!ref ? [] : order,
    query: (id) =>
      id === LOCAL_SOURCE
        ? {
            queryKey: [
              "anime-local-episodes",
              identity,
              localFiles.dataUpdatedAt,
            ],
            queryFn: async () => ({ item: ref as MediaItem, queue: localList }),
          }
        : {
            queryKey: ["anime-source-details", identity, id],
            queryFn: () => bridge.anime.resolve(id, ref!),
            gcTime: 0,
          },
    queueOf: (found) => found?.queue ?? [],
  });
  const details = useQuery({
    queryKey: ["details", source, kind, id],
    queryFn: () => bridge.media.details(ref! as MediaItem),
    enabled: !!ref,
  });
  const watchlist = useWatchlist();
  const player = usePlayer();
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const [saveDialog, setSaveDialog] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const found = chosen.data;
  const data =
    details.data ??
    (found?.item?.title ? mediaDetailsSchema.parse(found.item) : null);
  const queue = chosen.queue;
  useEffect(() => {
    if (found)
      void cache.invalidateQueries({ queryKey: ["anime-episode-inventories"] });
  }, [found, cache]);

  const listed = watchlist.data?.find((row) => mediaKey(row.ref) === identity);
  const library = useMutation({
    mutationFn: (status: WatchlistStatus | null) =>
      status === null
        ? bridge.watchlist.remove(ref!)
        : bridge.watchlist.add(data!, status),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });

  const catalogue = useMemo(
    () => (details.data?.seasons ?? []).flatMap((entry) => entry.episodes),
    [details.data],
  );
  const allRows = useMemo(
    () => episodeRows(catalogue, queue, true),
    [catalogue, queue],
  );
  const seasons = [...new Set(allRows.map((row) => row.season))];
  const status = useEpisodeStatus(ref, seasons.length <= 1);
  // Only saved titles are in the broadcast schedule.
  const airing = useAiringWeek(!!listed && data?.status === "airing");
  const spoilers = settings?.privacy.hideAnimeSpoilers === true;
  const viewOf = (row: (typeof allRows)[number], airs?: string) =>
    viewEpisode(row, {
      watch: status.watchOf(row),
      bookmarked: status.isBookmarked(row),
      spoilers,
      hideFileName: settings?.appearance.hideEpisodeFilename,
      hideSummary: settings?.appearance.hideEpisodeSummary,
      typicalSeconds: data?.durationSeconds,
      airs,
    });
  const everything = allRows.map((row) => viewOf(row));
  // Coming back from a playback problem, with the episode that had it.
  const wanted = params.has("resumeEpisode")
    ? {
        number: Number(params.get("resumeEpisode")),
        season: Number(params.get("resumeSeason") ?? 1),
        at: Math.max(0, Number(params.get("resumeAt") ?? 0) || 0),
      }
    : null;
  const recovered = wanted
    ? everything.find(
        (view) =>
          view.number === wanted.number &&
          (seasons.length <= 1 || view.season === wanted.season),
      )
    : undefined;
  const upNext = recovered ?? nextEpisode(everything, status.watchOf);
  const requestedSeason = Number(params.get("season") ?? NaN);
  const season = seasons.includes(requestedSeason)
    ? requestedSeason
    : (upNext?.season ?? 1);
  const inSeason = everything.filter((view) => view.season === season);
  const last = Math.max(0, ...inSeason.map((view) => view.number ?? 0));
  const views = [
    ...inSeason,
    ...(airing.data?.events ?? [])
      .filter(
        (event) =>
          mediaKey(event.item) === identity &&
          event.airingAt * 1000 > Date.now() &&
          event.episode > last,
      )
      .map((event) =>
        viewOf(
          {
            key: `airing-${event.episode}`,
            season,
            number: event.episode,
            info: null,
            entry: null,
            index: -1,
          },
          airingLabel(event.airingAt),
        ),
      ),
  ];
  const next =
    upNext?.season === season
      ? (views.find((view) => view.key === upNext.key) ?? null)
      : nextEpisode(views, status.watchOf);

  const playingEntry =
    player.item && mediaKey(player.item) === identity
      ? player.queue[player.index]
      : null;
  const playing = playingEntry
    ? (everything.find(
        (view) =>
          view.number === (playingEntry.episode ?? null) &&
          (seasons.length <= 1 || view.season === (playingEntry.season ?? 1)) &&
          (view.number !== null ||
            view.entry?.progressId === playingEntry.progressId),
      )?.key ?? null)
    : null;
  const nameOf = (id: string) =>
    id === LOCAL_SOURCE
      ? "Your files"
      : (extensions.data?.find((entry) => entry.id === id)?.name ??
        "That source");
  const playback = useEpisodePlayback<AnimeSourceEpisodes>({
    title: identity,
    kind: "anime",
    current: chosen.current ? { id: chosen.current, data: found, queue } : null,
    order,
    names: nameOf,
    onlyOne: catalogue.length === 1,
    find: chosen.find,
    reload: async () => {
      await cache.invalidateQueries({ queryKey: ["anime-sources"] });
      return orderOf(await bridge.anime.sources());
    },
    open: (request) => {
      if (ref) rememberShowProvider(ref, request.id);
      const item = data ?? request.data?.item ?? (ref as MediaItem);
      player.open(
        item,
        request.queue,
        request.index,
        request.startAt,
        {},
        null,
        request.rest,
        request.notice,
      );
      if (params.has("resumeEpisode") || params.has("chooseSource"))
        setParams(
          (current) => {
            const left = new URLSearchParams(current);
            for (const key of [
              "resumeEpisode",
              "resumeSeason",
              "resumeAt",
              "chooseSource",
            ])
              left.delete(key);
            return left;
          },
          { replace: true },
        );
    },
  });
  const play = (view: EpisodeView, startAt: number) =>
    playback.play(
      view,
      wanted && view.key === recovered?.key && startAt === view.startAt
        ? wanted.at
        : startAt,
    );
  const downloadOf = (view: EpisodeView) => {
    const entry = view.entry;
    if (
      entry?.kind !== "stream" ||
      !entry.locator.startsWith("vestra-stream://")
    )
      return null;
    return {
      busy:
        downloadEpisode.isPending &&
        downloadEpisode.variables?.locator === entry.locator,
      disabled: downloadEpisode.isPending,
      start: () =>
        downloadEpisode.mutate({
          locator: entry.locator,
          title: `${(data?.title ?? "Anime").slice(0, 70)} - S${entry.season ?? 1}E${view.number ?? view.index + 1}`,
          identity:
            `${identity}:${identity}#${entry.progressId ?? entry.fileId ?? ""}`.slice(
              0,
              800,
            ),
        }),
    };
  };

  const usableArt = (urls: (string | null | undefined)[]) =>
    urls.find((url): url is string => !!url && !failedCovers.includes(url)) ??
    null;
  const cover = usableArt([found?.item?.images?.poster, data?.images.poster]);
  const wide = usableArt([
    found?.item?.images?.backdrop,
    data?.images.backdrop,
  ]);
  const banner = settings
    ? mediaBannerPresentation(settings.appearance, !!wide)
    : null;
  // The list only waits when there is nothing at all to show yet.
  const loading =
    details.isPending ||
    chosen.searching ||
    extensions.isPending ||
    localFiles.isLoading;
  const canShow = (item: MediaItem) =>
    !item.isAdult || settings?.privacy.showAdultContent === true;
  const related = (data?.related ?? []).filter(canShow);
  const recommended = (data?.recommendations ?? [])
    .filter(canShow)
    .slice(0, 12);
  const cast = spoilers ? [] : (data?.cast ?? []);
  const warmStream = (entry: PlaybackSource) => {
    if (entry.locator.startsWith("vestra-stream://"))
      void bridge.media.streamQualities(entry.locator).catch(() => undefined);
  };

  if (data?.isAdult && settings?.privacy.showAdultContent !== true)
    return (
      <div className="anime-details">
        <p role="status">Adult content is turned off in Settings.</p>
        <Link to="/settings?section=browsing">Open settings</Link>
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
          provider={chosen.current ?? order[0] ?? ""}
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
            <button
              type="button"
              className="cine-pill"
              disabled={!next || !!next.airs || playback.finding !== null}
              onPointerEnter={() => {
                if (next?.entry) warmStream(next.entry);
              }}
              onClick={() => next && play(next, next.startAt)}
            >
              {next && !next.airs && playback.finding === null && (
                <Play size={20} className="fill-current" aria-hidden="true" />
              )}
              {playback.finding !== null
                ? "Finding a source…"
                : !next
                  ? loading
                    ? "Finding episodes…"
                    : "No episodes yet"
                  : next.airs
                    ? "Not out yet"
                    : `${next.partial || (wanted && next.key === recovered?.key) ? "Resume" : next.watched ? "Rewatch" : "Play"} ${episodeLabel(next).replace(/^E/, "e")}`}
            </button>
            {data && (
              <ListMenu
                status={listed?.status}
                busy={library.isPending}
                onChange={(status) => library.mutate(status)}
              >
                <div className="px-3">
                  <AniListListControl
                    type="ANIME"
                    source={data.source}
                    id={data.sourceId}
                    title={data.title}
                  />
                </div>
              </ListMenu>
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
        {library.error && (
          <p role="alert" className="cine-hero-error">
            {library.error.message}
          </p>
        )}
      </CineHero>

      <div className="cine-sections">
        <EpisodeSection
          key={identity}
          id="anime-episodes"
          views={views}
          next={next}
          loading={loading}
          artwork={wide ?? cover}
          blurredArtwork={
            data?.isAdult === true && settings?.privacy.blurAdultContent
          }
          season={{
            value: season,
            options: seasons,
            onChange: (value) =>
              setParams(
                (current) => {
                  const changed = new URLSearchParams(current);
                  changed.set("season", String(value));
                  return changed;
                },
                { replace: true },
              ),
          }}
          playing={playing}
          finding={playback.finding}
          status={status}
          onPlay={play}
          onWarm={warmStream}
          downloadOf={downloadOf}
          notice={
            <>
              {playback.notice}
              {downloadEpisode.isPending && (
                <p role="status" className="cine-notice">
                  Saving {downloadEpisode.variables.title}…
                </p>
              )}
              {downloadEpisode.isSuccess && (
                <p role="status" className="cine-notice">
                  Episode saved.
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
                  )}
                  <button
                    type="button"
                    className="cine-link"
                    onClick={() =>
                      downloadEpisode.mutate(downloadEpisode.variables)
                    }
                  >
                    Try the download again
                  </button>
                </p>
              )}
            </>
          }
          empty={
            data?.status === "upcoming" ? (
              <div className="anime-message">
                <h3>Nothing has aired yet</h3>
                <p>Episodes show up here as they come out.</p>
              </div>
            ) : (
              <div className="anime-message" role="status">
                <h3>
                  {chosen.error
                    ? "Episodes could not be loaded"
                    : "No episodes found"}
                </h3>
                <p>
                  {chosen.error?.message ??
                    (order.length
                      ? "None of your sources have this title under the same name."
                      : "Add a source and its episodes will show up here.")}
                </p>
                {order.length ? (
                  <button type="button" onClick={chosen.retry}>
                    Try again
                  </button>
                ) : (
                  <Link to="/extensions">Browse sources</Link>
                )}
              </div>
            )
          }
        >
          {linkList.length > 0 && (
            <div className="episode-links">
              <h3>Official sites</h3>
              <ul className="screen-links">
                {linkList.map((link) => (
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
            </div>
          )}
        </EpisodeSection>
        {playback.dialogs}

        <TitleShelf
          id="anime-related"
          title="Related anime"
          items={related}
          source={chosen.current ?? ""}
          blurAdult={settings?.privacy.blurAdultContent !== false}
        />
        <TitleShelf
          id="anime-recommended"
          title="You may also like"
          items={recommended}
          source={chosen.current ?? ""}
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
                ["Episodes", data.external?.episodes || allRows.length],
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
