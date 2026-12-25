import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Search, Telescope, X } from "lucide-react";
import { Link, useNavigationType } from "react-router";
import { mediaKey, type MediaItem, type WatchlistStatus } from "@vestra/types";
import { bridge } from "@/lib/bridge";
import { keys, useProgress, useSettings, useWatchlist } from "@/lib/queries";
import { AnimeTabs, FeaturedSwitcher } from "@/components/media/anime-bar";
import {
  MediaCommand,
  animeDetailsHref,
} from "@/components/media/anime-command";
import { AnimeCarousel, AnimePoster } from "@/components/media/anime-hub-cards";
import {
  useAnimeHub,
  useAnimeHubActions,
} from "@/components/media/anime-hub-context";
import { animeMessage } from "@/components/media/anime-message";
import { AnimeGridSkeleton, AnimeTile } from "@/components/media/anime-tile";
import { CineHero, CineTitle } from "@/components/media/cine-hero";
import { AnimeUnwatchedBadge } from "@/components/media/completion-badges";
import { ListMenu } from "@/components/media/list-menu";
import { useScreenReturn } from "@/components/media/use-screen-return";
import type { AnimeCatalogueTitle } from "../../../shared/anime-hub";
import "@/styles/cinema.css";
import "@/components/media/anime-workspace.css";
import "./discover.css";

const SEASONS = [
  ["WINTER", "Winter"],
  ["SPRING", "Spring"],
  ["SUMMER", "Summer"],
  ["FALL", "Fall"],
] as const;
/** Value, the name in the menu, and how a heading speaks of several. */
const FORMATS = [
  ["TV", "TV series", "TV series"],
  ["TV_SHORT", "Short series", "short series"],
  ["MOVIE", "Films", "films"],
  ["SPECIAL", "Specials", "specials"],
  ["OVA", "OVA", "OVAs"],
  ["ONA", "ONA", "ONAs"],
  ["MUSIC", "Music videos", "music videos"],
] as const;
const STATUSES = [
  ["RELEASING", "Airing now"],
  ["NOT_YET_RELEASED", "Coming soon"],
  ["FINISHED", "Finished"],
  ["HIATUS", "On break"],
  ["CANCELLED", "Cancelled"],
] as const;
const NO_FILTERS = {
  genre: "",
  year: "",
  status: "",
  format: "",
  season: "",
  q: "",
};

function nameOf(options: readonly (readonly string[])[], value: string) {
  return options.find(([key]) => key === value)?.[1];
}

/** "Summer 2026 Action films" */
function headingFor(query: {
  genre: string;
  year: number | null;
  format: string;
  season: string;
  search: string;
}) {
  if (query.search) return `Results for “${query.search}”`;
  const words = [
    nameOf(SEASONS, query.season),
    query.year,
    query.genre,
    FORMATS.find(([key]) => key === query.format)?.[2] ?? "anime",
  ]
    .filter(Boolean)
    .join(" ");
  return words[0]!.toUpperCase() + words.slice(1);
}

function airedLine({ airedEpisodes, totalEpisodes }: AnimeCatalogueTitle) {
  if (airedEpisodes == null) return null;
  return totalEpisodes == null
    ? `${airedEpisodes} aired`
    : `${airedEpisodes} of ${totalEpisodes} aired`;
}

/** Broadcast facts only. Whether a source has the episodes shows in details. */
function tileDetail(title: AnimeCatalogueTitle) {
  const { item, totalEpisodes: total, format } = title;
  if (title.releasing) return airedLine(title) ?? "Airing now";
  if (item.status === "upcoming" || title.airedEpisodes === 0)
    return (
      [nameOf(SEASONS, title.season ?? ""), item.year]
        .filter(Boolean)
        .join(" ") || "Not dated yet"
    );
  return [
    item.year ?? "Not dated yet",
    format === "MOVIE"
      ? "film"
      : total && `${total} ${total === 1 ? "episode" : "episodes"}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Genres for the shelf, most common first. Each borrows wide artwork from a
 * title already on the page, and no artwork appears twice.
 */
function genreTiles(titles: MediaItem[]) {
  const byGenre = new Map<string, MediaItem[]>();
  for (const item of titles)
    if (item.images.backdrop)
      for (const { name } of item.genres)
        byGenre.set(name, [...(byGenre.get(name) ?? []), item]);
  const used = new Set<string>();
  return [...byGenre]
    .sort((a, b) => b[1].length - a[1].length)
    .flatMap(([genre, items]) => {
      const item = items.find((entry) => !used.has(mediaKey(entry)));
      if (!item) return [];
      used.add(mediaKey(item));
      return { genre, item };
    });
}

export function DiscoverRoute() {
  const settingsQuery = useSettings();
  const { data: settings } = settingsQuery;
  const { workspace, slide, setSlide, remember, rememberClick } =
    useScreenReturn();
  const hub = useAnimeHub();
  const { actions, setSaving, playlist } = useAnimeHubActions(hub.provider);
  const watchlist = useWatchlist();
  const progress = useProgress();
  const cache = useQueryClient();
  const [input, setInput] = useState(hub.params.get("q") ?? "");
  useEffect(() => setInput(hub.params.get("q") ?? ""), [hub.params]);

  const query = {
    genre: hub.params.get("genre") ?? "",
    year: hub.params.get("year") ? Number(hub.params.get("year")) : null,
    status: hub.params.get("status") ?? "",
    format: hub.params.get("format") ?? "",
    season: hub.params.get("season") ?? "",
    search: hub.params.get("q") ?? "",
  };
  const filtered = Object.values(query).some(Boolean);
  // New filters are a new set of results, so they are read from the top. Back
  // puts the page where it was instead.
  const navigation = useNavigationType();
  const filters = JSON.stringify(query);
  useLayoutEffect(() => {
    const main = workspace.current?.closest("main");
    if (navigation === "PUSH" && main) main.scrollTop = 0;
  }, [filters]);
  const result = useQuery({
    queryKey: [
      "anime-explore",
      query,
      settings?.privacy.showAdultContent ?? false,
    ],
    queryFn: () => bridge.anime.explore(query),
    enabled: !!settings,
    retry: false,
    staleTime: 120000,
    // Keeps the list of genres in its menu while new titles load.
    placeholderData: keepPreviousData,
  });
  const loading =
    !settingsQuery.error && (result.isPending || result.isPlaceholderData);
  const sections = loading || result.error ? [] : (result.data?.sections ?? []);
  const titles = [
    ...new Map(
      sections
        .flatMap((section) => section.items)
        .map((title) => [mediaKey(title.item), title]),
    ).values(),
  ];

  const rows = new Map(
    (watchlist.data ?? []).map((row) => [mediaKey(row.ref), row]),
  );
  const list = useMutation({
    mutationFn: ({
      item,
      status,
    }: {
      item: MediaItem;
      status: WatchlistStatus | null;
    }) =>
      status
        ? bridge.watchlist.add(item, status)
        : bridge.watchlist.remove(item),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });
  const started = new Set(
    Object.values(progress.data ?? {})
      .filter((entry) => !entry.completed && entry.percent >= 0.01)
      .map((entry) => mediaKey(entry.ref)),
  );

  // The Anime page opens with what is trending, so this one leads with the best
  // of the season.
  const season = sections.find((section) => section.id === "season")?.items;
  const pool = season?.length ? season : titles;
  const featured = [
    ...pool.filter(({ item }) => item.images.backdrop),
    ...pool.filter(({ item }) => !item.images.backdrop),
  ].slice(0, 5);
  const lead = featured[slide] ?? featured[0];
  const showHero = !filtered && (loading || !!lead);
  const genres = useMemo(
    () =>
      filtered || !result.data
        ? []
        : genreTiles(
            result.data.sections.flatMap((section) =>
              section.items.map(({ item }) => item),
            ),
          ),
    [filtered, result.data],
  );

  const thisYear = new Date().getFullYear();
  const years = Array.from(
    { length: thisYear + 6 - 1900 },
    (_, index) => thisYear + 5 - index,
  );
  const reset = () => hub.patch(NO_FILTERS);
  const tile = (title: AnimeCatalogueTitle, group: string) => {
    const { item } = title;
    const key = mediaKey(item);
    return (
      <AnimeTile
        key={key}
        item={item}
        returnGroup={group}
        provider={hub.provider}
        detail={tileDetail(title)}
        badge={
          <AnimeUnwatchedBadge
            provider={hub.provider}
            item={item}
            aired={
              title.airedEpisodes ??
              (item.status === "released" ? title.totalEpisodes : null)
            }
          />
        }
        resume={started.has(key)}
        saved={rows.has(key)}
        savingLater={list.isPending || watchlist.isPending}
        disabled={!hub.available}
        busy={actions.isPending && mediaKey(actions.variables.item) === key}
        onPlay={() => actions.mutate({ item, provider: hub.provider })}
        onLater={() =>
          list.mutate({ item, status: rows.has(key) ? null : "planned" })
        }
        onSave={() => setSaving(item)}
      />
    );
  };

  // With a filter on, every match comes first as a grid. The shelves after it
  // only add titles the grid does not already show.
  const matches = filtered
    ? (sections.find((section) => section.id === "trending")?.items ?? [])
    : [];
  const shown = new Set(matches.map((title) => mediaKey(title.item)));
  const shelves = sections
    .filter((section) => !filtered || section.id !== "trending")
    .map((section) => ({
      ...section,
      items: section.items.filter((title) => !shown.has(mediaKey(title.item))),
    }))
    .filter((section) => section.items.length);

  return (
    <div
      className="cine-page anime-workspace discover-page"
      data-hero={showHero || undefined}
      ref={workspace}
      onClickCapture={rememberClick}
    >
      <div className="anime-bar">
        <AnimeTabs current="discover" provider={hub.provider} />
        <div className="anime-bar-tools">
          <form
            className="anime-hub-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              hub.patch({ q: input.trim() });
            }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Search anime"
              placeholder="Search anime"
              value={input}
              maxLength={200}
              onChange={(event) => setInput(event.target.value)}
            />
            {input && (
              <button
                type="button"
                aria-label="Clear anime search"
                onClick={() => {
                  setInput("");
                  if (query.search) hub.patch({ q: "" });
                }}
              >
                <X size={16} />
              </button>
            )}
            <MediaCommand
              hint
              items={titles.map(({ item }) => item)}
              source={hub.provider}
              onOpenTitle={remember}
            />
          </form>
          <SourceSelect hub={hub} />
        </div>
      </div>

      {showHero && lead ? (
        <Featured
          title={lead}
          provider={hub.provider}
          status={rows.get(mediaKey(lead.item))?.status}
          busy={list.isPending || watchlist.isPending}
          onStatus={(status) => list.mutate({ item: lead.item, status })}
        >
          {featured.length > 1 && (
            <FeaturedSwitcher
              items={featured.map(({ item }) => item)}
              current={lead.item}
              onChange={setSlide}
            />
          )}
        </Featured>
      ) : showHero ? (
        <section className="cine-hero" data-art="none">
          <div
            className="cine-hero-body cine-hero-loading"
            role="status"
            aria-label="Loading featured anime"
          >
            <span />
            <span />
            <span />
          </div>
        </section>
      ) : (
        <header className="cine-heading">
          <h1>{filtered ? headingFor(query) : "Discover"}</h1>
        </header>
      )}

      <div className="cine-sections">
        <div
          className="discover-filters"
          role="group"
          aria-label="Filter anime"
        >
          <Filter
            className="genre-selector"
            label="Genre"
            any="Any genre"
            value={query.genre}
            options={[
              ...new Set([
                ...(query.genre ? [query.genre] : []),
                ...(result.data?.genres ?? []),
              ]),
            ]
              .sort((a, b) => a.localeCompare(b))
              .map((genre) => [genre, genre])}
            onChange={(genre) => hub.patch({ genre })}
          />
          <Filter
            label="Season"
            any="Any season"
            value={query.season}
            options={SEASONS}
            onChange={(value) => hub.patch({ season: value })}
          />
          <Filter
            label="Release year"
            any="Any year"
            value={query.year ? String(query.year) : ""}
            options={[
              ...(query.year && !years.includes(query.year)
                ? [query.year]
                : []),
              ...years,
            ].map((year) => [String(year), String(year)])}
            onChange={(year) => hub.patch({ year })}
          />
          <Filter
            label="Format"
            any="Any format"
            value={query.format}
            options={FORMATS}
            onChange={(format) => hub.patch({ format })}
          />
          <Filter
            label="Release status"
            any="Any status"
            value={query.status}
            options={STATUSES}
            onChange={(status) => hub.patch({ status })}
          />
          {filtered && (
            <button type="button" className="cine-link" onClick={reset}>
              Clear filters
            </button>
          )}
        </div>

        {actions.isPending && (
          <div className="cine-notice anime-hub-feedback" role="status">
            <span>Finding episodes for {actions.variables.item.title}…</span>
            <button onClick={actions.cancel}>Cancel</button>
          </div>
        )}
        {(actions.error || list.error) && (
          <div className="cine-notice anime-hub-feedback" role="alert">
            {animeMessage(actions.error ?? list.error)}
            {actions.error && actions.variables && (
              <button
                onClick={() =>
                  actions.mutate({ ...actions.variables!, refresh: true })
                }
              >
                Retry playback
              </button>
            )}
          </div>
        )}
        {hub.sources.error && (
          <div className="cine-notice anime-hub-feedback" role="alert">
            <span>Sources could not be loaded.</span>
            <button onClick={() => void hub.sources.refetch()}>
              Retry sources
            </button>
          </div>
        )}

        {settingsQuery.error ? (
          <div className="anime-hub-empty" role="alert">
            <h2>Discovery settings could not be loaded</h2>
            <p>{settingsQuery.error.message}</p>
            <button onClick={() => void settingsQuery.refetch()}>
              Retry settings
            </button>
          </div>
        ) : result.error ? (
          <div className="anime-hub-empty" role="alert">
            <h2>Could not load anime</h2>
            <p>{animeMessage(result.error)}</p>
            <button onClick={() => void result.refetch()}>Retry</button>
          </div>
        ) : loading ? (
          filtered ? (
            <AnimeGridSkeleton />
          ) : (
            ["Trending right now", "Coming soon"].map((title, index) => (
              <AnimeCarousel
                key={title}
                id={`loading-${index}`}
                title={title}
                loading
              >
                {null}
              </AnimeCarousel>
            ))
          )
        ) : !titles.length ? (
          <div className="anime-hub-empty">
            <Telescope size={30} aria-hidden="true" />
            <h2>
              {filtered
                ? "No anime match these filters"
                : "Nothing to show yet"}
            </h2>
            <p>
              {filtered
                ? "Try fewer filters, or a different year or genre."
                : "The catalogue came back empty. Try again in a moment."}
            </p>
            <button onClick={filtered ? reset : () => void result.refetch()}>
              {filtered ? "Clear filters" : "Retry"}
            </button>
          </div>
        ) : (
          <>
            {matches.length > 0 && (
              <section
                className="anime-hub-section"
                aria-label="Matching titles"
              >
                <div className="anime-grid">
                  {matches.map((title) => tile(title, "matches"))}
                </div>
              </section>
            )}
            {genres.length > 3 && (
              <div className="genre-selector">
                <AnimeCarousel id="genres" title="Browse by genre">
                  {genres.map(({ genre, item }) => (
                    <button
                      key={genre}
                      type="button"
                      className="discover-genre"
                      onClick={() => hub.patch({ ...NO_FILTERS, genre })}
                    >
                      <AnimePoster item={item} landscape />
                      <span>{genre}</span>
                    </button>
                  ))}
                </AnimeCarousel>
              </div>
            )}
            {shelves.map((section) => (
              <AnimeCarousel
                key={section.id}
                id={`explore-${section.id}`}
                title={section.title}
              >
                {section.items.map((title) => tile(title, section.id))}
              </AnimeCarousel>
            ))}
          </>
        )}
      </div>
      {playlist}
    </div>
  );
}

function Filter({
  label,
  any,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  /** What the menu says while it filters nothing. */
  any: string;
  value: string;
  options: readonly (readonly string[])[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <select
      className={className}
      aria-label={label}
      data-active={!!value || undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{any}</option>
      {options.map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
  );
}

function SourceSelect({ hub }: { hub: ReturnType<typeof useAnimeHub> }) {
  const { provider, available, sources, hasLocal } = hub;
  const some = !!sources.data?.length || hasLocal;
  return (
    <label className="cine-source">
      <span>Play from</span>
      <select
        aria-label="Streaming extension"
        value={provider}
        disabled={sources.isPending || !some}
        onChange={(event) => hub.patch({ source: event.target.value })}
      >
        {!provider && (
          <option value="">
            {some ? "Choose a source" : "No sources yet"}
          </option>
        )}
        {provider && !available && (
          <option value={provider} disabled>
            Source unavailable
          </option>
        )}
        {sources.data?.map((source) => (
          <option key={source.id} value={source.id}>
            {source.name}
          </option>
        ))}
        {hasLocal && <option value="local">Local files</option>}
      </select>
    </label>
  );
}

function Featured({
  title,
  provider,
  status,
  busy,
  onStatus,
  children,
}: {
  title: AnimeCatalogueTitle;
  provider: string;
  status?: WatchlistStatus;
  busy: boolean;
  onStatus: (status: WatchlistStatus | null) => void;
  children?: ReactNode;
}) {
  const { data: settings } = useSettings();
  const { item } = title;
  const score = settings?.privacy.hideAudienceScores ? null : item.rating.score;
  const facts = [
    item.genres
      .slice(0, 3)
      .map((genre) => genre.name)
      .join(", "),
    title.releasing ? airedLine(title) : tileDetail(title),
    score != null && `${score}% on AniList`,
  ].filter(Boolean);
  const hidden =
    item.isAdult === true && settings?.privacy.showAdultContent !== true;
  return (
    <CineHero
      label="Featured anime"
      backdrop={hidden ? null : item.images.backdrop}
      poster={hidden ? null : item.images.poster}
      blurred={
        item.isAdult === true && settings?.privacy.blurAdultContent !== false
      }
      opacity={settings?.appearance.bannerOpacity}
      position={settings?.appearance.bannerPosition}
    >
      <div className="cine-hero-foot">
        <div className="anime-lead" aria-live="polite">
          <CineTitle>{item.title}</CineTitle>
          {facts.length > 0 && (
            <ul className="discover-facts">
              {facts.map((fact) => (
                <li key={String(fact)}>{fact}</li>
              ))}
            </ul>
          )}
          {item.overview && !settings?.privacy.hideAnimeSpoilers && (
            <p className="cine-lead cine-clamp">{item.overview}</p>
          )}
          <div className="cine-actions">
            <Link
              className="cine-pill"
              to={animeDetailsHref(item, provider)}
              data-anime-return={`feature:${mediaKey(item)}`}
            >
              View episodes
            </Link>
            <ListMenu status={status} busy={busy} onChange={onStatus} />
          </div>
        </div>
        {children}
      </div>
    </CineHero>
  );
}
