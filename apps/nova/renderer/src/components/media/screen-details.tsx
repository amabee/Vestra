import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Play, Users } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { formatDuration } from "@vestra/core/format";
import {
  mediaKey,
  parseMediaKey,
  type MediaItem,
  type PlaybackSource,
  type WatchlistStatus,
} from "@vestra/types";

import { ReportProblem } from "@/components/report-problem";
import { bridge } from "@/lib/bridge";
import { screenProviderQueue } from "@/lib/playback-recovery";
import { usePlayer } from "@/lib/player-store";
import {
  keys,
  useLibrary,
  useLibraryUpdates,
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
  EpisodeSection,
  MIN_PROGRESS,
  episodeLabel,
  nextEpisode,
  viewEpisode,
  type EpisodeView,
} from "./episode-section";
import { FilmVersions, type FilmVersion } from "./film-versions";
import { useEpisodePlayback } from "./use-episode-playback";
import { useEpisodeSource } from "./use-episode-source";
import { useEpisodeStatus } from "./use-episode-status";
import {
  episodeRows,
  sourceOrder,
  type EpisodeRow,
} from "../../../../shared/episodes";
import { PosterShelf } from "./screen-shelves";
import "./anime-hub.css";
import "./anime-details.css";
import "@/styles/cinema.css";
import "./screen.css";
import "./episodes.css";

/** The person's own files, as a source beside the installed ones. */
const LOCAL_SOURCE = "builtin";

const NO_QUEUE: PlaybackSource[] = [];
const seasonKey = (title: string) => `vestra:season:${title}`;
function rememberedSeason(title: string): number | null {
  try {
    const value = localStorage.getItem(seasonKey(title));
    return value && /^\d+$/.test(value) ? Number(value) : null;
  } catch {
    // Browsing and playback also work in sessions with storage disabled.
    return null;
  }
}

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
  useLayoutEffect(() => {
    const main = page.current?.closest("main");
    if ((kind === "movie" || kind === "tv") && main) main.scrollTop = 0;
  }, [kind, source, id]);
  const [params, setParams] = useSearchParams();
  const ref = parseMediaKey(`${source}:${kind}:${id}`);
  const film = kind === "movie";
  const isScreen = film || kind === "tv";
  const titleKey = ref ? mediaKey(ref) : "";
  const queryClient = useQueryClient();
  const { data: settings } = useSettings();
  const library = useLibrary();
  const watchlist = useWatchlist();
  const player = usePlayer();
  const [expanded, setExpanded] = useState(false);
  const [picked, setPicked] = useState<{ title: string; season: number }>();

  // Runtimes and stills are read in the background, so this page has to be
  // told when they land rather than only reading them once on mount.
  useLibraryUpdates();

  const details = useQuery({
    queryKey: ["details", source, kind, id],
    queryFn: () => bridge.media.details(ref as MediaItem),
    enabled: ref !== null,
  });
  const data = details.data;

  const installed = useQuery({
    queryKey: ["screen-sources", kind],
    queryFn: () => bridge.screen.sources(kind as "movie" | "tv"),
    enabled: isScreen,
  });
  const localScreen = useQuery({
    queryKey: ["screen-local-files", ref ? titleKey : null],
    queryFn: () => bridge.media.resolvePlayback(ref as MediaItem, LOCAL_SOURCE),
    enabled: !!ref,
    staleTime: 30000,
    retry: false,
  });
  const localFiles = (localScreen.data ?? []).filter(
    (entry) => entry.kind === "file",
  );
  const links = (localScreen.data ?? []).filter(
    (entry) => entry.kind === "external",
  );
  const orderOf = (sources: { id: string }[] | undefined) =>
    sourceOrder(sources ?? [], localFiles.length ? LOCAL_SOURCE : null, [
      ref && rememberedShowProvider(ref),
      params.get("source"),
      settings?.playback.defaultEpisodeSource === "local"
        ? LOCAL_SOURCE
        : settings?.playback.defaultEpisodeSource,
      // A title browsed from one source is known to be on it.
      ref?.source,
    ]);
  const order = orderOf(installed.data);
  const chosen = useEpisodeSource<PlaybackSource[]>({
    title: titleKey,
    order: localScreen.isPending && !!ref ? [] : order,
    query: (provider) => ({
      queryKey: ["playback", source, kind, id, provider],
      queryFn: async () =>
        screenProviderQueue(
          await bridge.media.resolvePlayback(ref as MediaItem, provider),
          provider,
        ),
    }),
    queueOf: (found) => found ?? NO_QUEUE,
  });
  const queue = chosen.queue;

  const listed = watchlist.data?.find((row) => mediaKey(row.ref) === titleKey);
  const changeList = useMutation({
    mutationFn: async (status: WatchlistStatus | null) => {
      if (status === null) await bridge.watchlist.remove(ref!);
      else if (details.data) await bridge.watchlist.add(details.data, status);
      else throw Error("Title information is unavailable.");
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: keys.watchlist }),
  });

  /* Seasons ----------------------------------------------------------------- */

  const described = (data?.seasons ?? []).filter(
    (entry) => entry.episodes.length || entry.episodeCount,
  );
  const seasons = [
    ...new Set([
      ...described.map((entry) => entry.seasonNumber),
      ...(film ? [] : queue.map((entry) => entry.season ?? 1)),
    ]),
    // Specials after the show itself.
  ].sort((a, b) => (a || Infinity) - (b || Infinity));
  const status = useEpisodeStatus(ref, seasons.length <= 1);
  const wanted = params.has("resumeEpisode")
    ? {
        number: Number(params.get("resumeEpisode")),
        season: Number(params.get("resumeSeason") ?? 1),
        at: Math.max(0, Number(params.get("resumeAt") ?? 0) || 0),
      }
    : null;
  /** The season of whatever was opened last. */
  const lastSeason = useMemo(() => {
    const seasonOf = new Map(
      queue.map((entry) => [
        entry.fileId ?? entry.progressId,
        entry.season ?? 1,
      ]),
    );
    return [...status.saved]
      .filter((row) => row.percent >= MIN_PROGRESS)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((row) => row.seasonNumber ?? seasonOf.get(row.episodeId ?? ""))
      .find((value) => value != null);
  }, [status.saved, queue]);
  const season =
    [
      picked?.title === titleKey ? picked.season : null,
      wanted?.season,
      params.get("continue") === "1" ? lastSeason : null,
      rememberedSeason(titleKey),
      lastSeason,
    ].find((value) => value != null && seasons.includes(value)) ??
    seasons[0] ??
    1;
  const chooseSeason = (value: number) => {
    setPicked({ title: titleKey, season: value });
    try {
      localStorage.setItem(seasonKey(titleKey), String(value));
    } catch {
      // The selection remains active for the current view.
    }
  };
  const summary = described.find((entry) => entry.seasonNumber === season);
  const listing = useQuery({
    queryKey: ["screen-season", titleKey, season],
    queryFn: () => bridge.screen.season(ref!, season),
    enabled: kind === "tv" && !!summary && !summary.episodes.length,
    staleTime: 60 * 60_000,
    retry: false,
  });
  // Numbered until the titles arrive, or if they never do.
  const catalogue = useMemo(() => {
    const known = summary?.episodes.length
      ? summary.episodes
      : (listing.data?.episodes ?? []);
    return known.length
      ? // Some sources leave the season off each episode.
        known.map((episode) => ({ ...episode, seasonNumber: season }))
      : Array.from(
          { length: Math.min(2000, summary?.episodeCount ?? 0) },
          (_, at) => ({
            id: String(at + 1),
            seasonNumber: season,
            episodeNumber: at + 1,
            title: null,
            overview: null,
            still: null,
            airDate: null,
            durationSeconds: null,
          }),
        );
  }, [summary, listing.data, season]);
  const rows = useMemo(
    () =>
      film
        ? []
        : episodeRows(catalogue, queue, false).filter(
            (row) => row.season === season,
          ),
    [film, catalogue, queue, season],
  );

  // Runtime and still come from the library record rather than the playback
  // source: they are properties of the file, are filled in long after it was
  // indexed, and only local sources have them at all.
  const byFileId = useMemo(
    () => new Map((library.data ?? []).map((file) => [file.id, file])),
    [library.data],
  );
  const fileFacts = (entry: PlaybackSource | null) => {
    const file = entry?.fileId ? byFileId.get(entry.fileId) : undefined;
    return {
      seconds: file?.durationSeconds ?? null,
      still:
        file?.thumbnailPath && entry?.fileId
          ? `vestra-media://thumb/${encodeURIComponent(entry.fileId)}`
          : null,
    };
  };
  const views = rows.map((row) =>
    viewEpisode(row, {
      ...fileFacts(row.entry),
      watch: status.watchOf(row),
      bookmarked: status.isBookmarked(row),
      hideFileName: settings?.appearance.hideEpisodeFilename,
      hideSummary: settings?.appearance.hideEpisodeSummary,
      typicalSeconds: data?.durationSeconds,
    }),
  );
  const recovered = wanted
    ? views.find(
        (view) =>
          view.number === wanted.number && view.season === wanted.season,
      )
    : undefined;
  const next = recovered ?? nextEpisode(views, status.watchOf);

  /* Films ------------------------------------------------------------------- */

  const versions: FilmVersion[] = !film
    ? []
    : queue.map((entry, index) => {
        const row: EpisodeRow = {
          key: entry.fileId ?? entry.progressId ?? entry.locator,
          season: 1,
          number: null,
          info: null,
          entry,
          index,
        };
        return {
          row,
          watch: status.watchOf(row),
          bookmarked: status.isBookmarked(row),
          title: entry.label ?? entry.fileName ?? "Untitled",
          ...fileFacts(entry),
        };
      });
  const filmWatch = [...status.saved].sort(
    (a, b) => b.updatedAt - a.updatedAt,
  )[0];
  const filmStartAt =
    film &&
    filmWatch &&
    !filmWatch.completed &&
    filmWatch.percent >= MIN_PROGRESS
      ? filmWatch.positionSeconds
      : 0;
  const filmVersion =
    versions.find(
      ({ watch }) => watch && !watch.completed && watch.percent >= MIN_PROGRESS,
    ) ?? versions[0];

  /* Playing ----------------------------------------------------------------- */

  const playingEntry =
    player.item && mediaKey(player.item) === titleKey
      ? player.queue[player.index]
      : null;
  const playing =
    (playingEntry &&
      views.find(
        (view) =>
          view.number === (playingEntry.episode ?? null) &&
          view.season === (playingEntry.season ?? 1) &&
          (view.number !== null ||
            view.entry?.progressId === playingEntry.progressId),
      )?.key) ??
    null;
  const playback = useEpisodePlayback<PlaybackSource[]>({
    title: titleKey,
    kind: film ? "movie" : "tv",
    current: chosen.current ? { id: chosen.current, data: queue, queue } : null,
    order,
    names: (provider) =>
      provider === LOCAL_SOURCE
        ? "Your files"
        : (installed.data?.find((entry) => entry.id === provider)?.name ??
          "That source"),
    onlyOne: false,
    find: chosen.find,
    reload: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["screen-sources", kind],
      });
      return orderOf(await bridge.screen.sources(kind as "movie" | "tv"));
    },
    open: (request) => {
      if (ref) rememberShowProvider(ref, request.id);
      const only = request.queue[request.index]!;
      player.open(
        (data ?? ref) as MediaItem,
        film ? [only] : request.queue,
        film ? 0 : request.index,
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
              "chooseSource",
              "resumeEpisode",
              "resumeSeason",
              "resumeAt",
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
      wanted && view === recovered && startAt === view.startAt
        ? wanted.at
        : startAt,
    );
  const playFilm = () =>
    playback.play(
      filmVersion?.row ?? { key: "film", season: 1, number: null, entry: null },
      filmStartAt,
    );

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

  const backdrop = data?.images.backdrop ?? null;
  const banner =
    settings && mediaBannerPresentation(settings.appearance, !!backdrop);
  const blurred =
    data?.isAdult === true && settings?.privacy.blurAdultContent !== false;
  const loading =
    details.isPending ||
    chosen.searching ||
    localScreen.isLoading ||
    (isScreen && installed.isPending);
  const finding = playback.finding !== null;
  const several = seasons.length > 1;
  const which =
    next &&
    (several && next.number != null
      ? `${season === 0 ? "special" : `season ${season}, episode`} ${next.number}`
      : episodeLabel(next).replace(/^E/, "e"));
  const playLabel = finding
    ? "Finding a source…"
    : film
      ? filmStartAt
        ? "Resume film"
        : "Watch now"
      : !next
        ? loading
          ? "Finding episodes…"
          : "No episodes yet"
        : next.airs
          ? "Not out yet"
          : `${next.partial || next === recovered ? "Resume" : next.watched ? "Rewatch" : "Play"} ${which}`;
  const canPlay = !finding && (film || (!!next && !next.airs));
  const trouble = (
    <div className="anime-message" role={chosen.error ? "alert" : "status"}>
      <h3>
        {chosen.error
          ? playbackIssue(chosen.error).title
          : film
            ? "Nothing can play this yet"
            : "No episodes found"}
      </h3>
      <p>
        {chosen.error?.message ??
          (order.length
            ? "None of your sources have this title."
            : `Add a source to watch this ${film ? "film" : "show"}.`)}
      </p>
      <div className="screen-remedies">
        {order.length > 0 && (
          <button
            type="button"
            className="anime-subtle-button"
            onClick={chosen.retry}
          >
            Try again
          </button>
        )}
        {chosen.error && (
          <ReportProblem
            area="Movies and Series source matching"
            source={order[0] ?? source}
            error={chosen.error}
          />
        )}
        {chosen.error && order[0] && order[0] !== LOCAL_SOURCE && (
          <Link
            to={`${film ? "/films" : "/series"}?source=${encodeURIComponent(order[0])}`}
          >
            Browse this source
          </Link>
        )}
        {!order.length && <Link to="/extensions">Browse sources</Link>}
      </div>
    </div>
  );
  const official = links.length > 0 && (
    <div className="episode-links">
      <h3>Official sites</h3>
      <ul className="screen-links">
        {links.map((link) => (
          <li key={link.locator}>
            <button
              type="button"
              className="anime-subtle-button"
              onClick={() => void bridge.shell.openExternal(link.locator)}
            >
              <ExternalLink size={16} aria-hidden="true" />
              Open {link.label ?? "in your browser"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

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
            <button
              type="button"
              className="cine-pill"
              disabled={!canPlay}
              onClick={() => {
                if (film) playFilm();
                else if (next) play(next, next.startAt);
              }}
            >
              {canPlay && (
                <Play size={20} className="fill-current" aria-hidden="true" />
              )}
              {playLabel}
            </button>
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
        {changeList.error && (
          <p role="alert" className="cine-hero-error">
            {changeList.error.message}
          </p>
        )}
      </CineHero>

      <div className="cine-sections">
        {film ? (
          <section
            id="screen-episodes"
            className="cine-section episodes"
            aria-labelledby="screen-episodes-title"
          >
            <div className="cine-section-head">
              <h2 id="screen-episodes-title">
                {versions.length > 1 ? "Versions" : "Playback"}
              </h2>
            </div>
            {playback.notice}
            {(status.mark.error || status.bookmark.error) && (
              <p role="alert" className="cine-notice">
                {(status.mark.error ?? status.bookmark.error)?.message}
              </p>
            )}
            {versions.length ? (
              <FilmVersions
                versions={versions}
                artwork={backdrop}
                status={status}
                onPlay={(version, startAt) =>
                  playback.play(version.row, startAt)
                }
              />
            ) : loading ? (
              <div className="film-version-wait" role="status">
                <span className="sr-only">Finding a source</span>
              </div>
            ) : (
              trouble
            )}
            {official}
          </section>
        ) : (
          <EpisodeSection
            key={titleKey}
            id="screen-episodes"
            views={views}
            next={next}
            loading={loading}
            artwork={backdrop ?? data?.images.poster ?? null}
            blurredArtwork={blurred}
            season={{ value: season, options: seasons, onChange: chooseSeason }}
            playing={playing}
            finding={playback.finding}
            status={status}
            onPlay={play}
            notice={playback.notice}
            empty={trouble}
          >
            {official}
          </EpisodeSection>
        )}
        {playback.dialogs}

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
                ["Seasons", several && seasons.length],
                [
                  "Episodes",
                  !film &&
                    (described.reduce(
                      (sum, entry) =>
                        sum + (entry.seasonNumber ? entry.episodeCount : 0),
                      0,
                    ) ||
                      queue.length),
                ],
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
          </section>
        )}
      </div>
    </article>
  );
}
