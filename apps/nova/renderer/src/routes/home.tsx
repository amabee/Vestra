import {
  useContinueShelf,
  ContinueShelfNotice,
} from "@/lib/use-continue-shelf";
import { useMemo } from "react";
import { ListPlus, Play, Plus, Trash2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { mediaKey, type MediaItem, type WatchlistStatus } from "@vestra/types";
import { bridge } from "@/lib/bridge";
import {
  useSettings,
  useWatchlist,
  useHistory,
  useProgress,
} from "@/lib/queries";
import {
  useAnimeHub,
  useAnimeHubActions,
} from "@/components/media/anime-hub-context";
import {
  AnimeCarousel,
  animeDetailLink,
} from "@/components/media/anime-hub-cards";
import { CineHero, CineTitle } from "@/components/media/cine-hero";
import {
  AiringShelf,
  InProgressShelf,
  MangaCover,
  PosterCard,
  StatusField,
} from "@/components/home/home-shelves";
import {
  useContinueEntries,
  type ContinueEntry,
} from "@/components/home/use-continue-entries";
import { MoreMenu } from "@/components/ui/more-menu";
import { useScreenReturn } from "@/components/media/use-screen-return";
import "@/styles/nova-glass.css";
import "@/styles/cinema.css";
import { animeHomeModel } from "@/components/media/anime-hub-model";
import { playlistKey } from "@/components/media/playlist-picker";

const homeDiscoveryQuery = {
  genre: "",
  year: null,
  status: "",
  format: "",
  season: "",
  search: "",
};

export function HomeRoute() {
  const { data: settings } = useSettings();
  const continueShelf = useContinueShelf();
  const hub = useAnimeHub(),
    controls = useAnimeHubActions(hub.provider);
  const watchlist = useWatchlist(),
    history = useHistory(),
    progress = useProgress();
  const lists = useQuery({
    queryKey: playlistKey,
    queryFn: bridge.playlists.list,
  });
  const discovery = useQuery({
    queryKey: [
      "anime-explore",
      homeDiscoveryQuery,
      settings?.privacy.showAdultContent ?? false,
    ],
    queryFn: () => bridge.anime.explore(homeDiscoveryQuery),
    enabled: !!settings,
    retry: false,
    staleTime: 120_000,
  });
  const { workspace, remember } = useScreenReturn();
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
  const trending =
    discovery.data?.sections.find((section) => section.id === "trending")
      ?.items ?? [];
  const saved = new Map(
    (watchlist.data ?? []).map((row) => [mediaKey(row.ref), row.status]),
  );
  const playing = (item: MediaItem) =>
    controls.actions.isPending &&
    mediaKey(controls.actions.variables.item) === mediaKey(item);
  const play = (item: MediaItem) =>
    controls.actions.mutate({ item, provider: hub.provider });
  const setStatus = (item: MediaItem, status: WatchlistStatus) =>
    controls.status.mutate({ item, status });
  const progressPending =
    loading || (!failure && missingIds.length > 0 && recovery.isPending);
  const inProgress = useContinueEntries({
    anime: continueWatching,
    provider: hub.provider,
    playAnime: play,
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
  });
  const removeEntry = (entry: ContinueEntry) =>
    continueShelf.remove.mutate(entry.target);

  const banner = settings?.appearance.homeBanner ?? "dynamic";
  const customBanner =
    banner === "custom" && settings?.appearance.bannerImage
      ? `vestra-media://appearance/bannerImage?v=${encodeURIComponent(settings.appearance.bannerImage)}`
      : null;
  const showHero = banner === "dynamic" || !!customBanner;
  const waiting =
    !settings ||
    progressPending ||
    (inProgress.isPending && !inProgress.entries.length);
  const lead = showHero ? inProgress.entries[0] : undefined;
  const rest = lead ? inProgress.entries.slice(1) : inProgress.entries;
  // With nothing in progress, open on something worth starting.
  const suggestion = lead
    ? undefined
    : (trending.find(
        ({ item }) => item.isAdult !== true && item.images.backdrop,
      ) ?? trending.find(({ item }) => item.isAdult !== true));
  const source = hub.provider
    ? `?source=${encodeURIComponent(hub.provider)}`
    : "";
  const heroArt = {
    opacity: settings?.appearance.bannerOpacity,
    position: settings?.appearance.bannerPosition,
  };

  const posters = (group: (typeof model.groups)[number]) =>
    [...group.items]
      .filter(
        ({ item }) =>
          item.isAdult !== true || settings?.privacy.showAdultContent === true,
      )
      .sort((a, b) => {
        const order = settings?.appearance.animeLibrarySort;
        if (order === "alphabetical")
          return a.item.title.localeCompare(b.item.title);
        if (order === "release") return (b.item.year ?? 0) - (a.item.year ?? 0);
        if (order === "added") {
          const added = (item: MediaItem) =>
            watchlist.data?.find((row) => mediaKey(row.ref) === mediaKey(item))
              ?.addedAt ?? 0;
          return added(b.item) - added(a.item);
        }
        return 0;
      })
      .map((row) => (
        <PosterCard
          key={mediaKey(row.item)}
          title={{
            item: row.item,
            totalEpisodes: null,
            airedEpisodes: null,
            season: null,
            format: null,
          }}
          provider={hub.provider}
          status={row.status}
          busy={playing(row.item)}
          working={controls.status.isPending}
          onPlay={hub.available ? () => play(row.item) : undefined}
          onStatus={(status) => setStatus(row.item, status)}
          onPlaylist={() => controls.setSaving(row.item)}
        />
      ));

  const sourcePicker = (
    <label className="cine-menu-field">
      <span>Play anime from</span>
      <select
        aria-label="Streaming extension"
        value={hub.provider}
        disabled={hub.sources.isPending}
        onChange={(event) => hub.patch({ source: event.target.value })}
      >
        {!hub.provider && <option value="">Choose a source</option>}
        {hub.provider && !hub.available && (
          <option value={hub.provider}>Source unavailable</option>
        )}
        {hub.sources.data?.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
        {hub.hasLocal && <option value="local">Local files</option>}
      </select>
    </label>
  );
  const noSources = !hub.sources.isPending && !hub.available;

  return (
    <div
      ref={workspace}
      className="cine-page nova-home"
      onClickCapture={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const target = (event.target as Element).closest<HTMLElement>(
          "[data-screen-return], [data-anime-return]",
        );
        if (target) remember(target);
      }}
    >
      {!showHero ? (
        <header className="cine-heading">
          <h1>Home</h1>
          <MoreMenu label="Home options">{sourcePicker}</MoreMenu>
        </header>
      ) : lead ? (
        <CineHero
          key={lead.key}
          label={`Continue with ${lead.title}`}
          backdrop={customBanner ?? lead.item?.images.backdrop}
          poster={lead.item?.images.poster}
          art={lead.manga && <MangaCover {...lead.manga} />}
          blurred={
            !customBanner &&
            lead.item?.isAdult === true &&
            settings?.privacy.blurAdultContent !== false
          }
          {...heroArt}
        >
          <CineTitle>{lead.title}</CineTitle>
          <p className="cine-lead">{lead.sentence}</p>
          <div className="cine-actions">
            {lead.kind === "anime" && noSources ? (
              <Link
                className="cine-pill"
                to={
                  hub.sources.data?.length
                    ? `${animeDetailLink(lead.item!, hub.provider)}${source ? "&" : "?"}chooseSource=1`
                    : "/extensions"
                }
              >
                <Plus size={20} aria-hidden="true" />
                {hub.sources.data?.length
                  ? "Choose a source"
                  : "Add an anime source"}
              </Link>
            ) : (
              <button
                type="button"
                className="cine-pill"
                aria-label={lead.label}
                disabled={lead.pending}
                data-screen-return={lead.returnKey}
                onClick={lead.resume}
              >
                <Play size={20} className="fill-current" aria-hidden="true" />
                {lead.pending ? "Opening…" : lead.action}
              </button>
            )}
            <MoreMenu label={`More for ${lead.title}`}>
              {lead.detailsHref && (
                <Link to={lead.detailsHref} data-close>
                  {lead.kind === "movie" ? "Open details" : "All episodes"}
                </Link>
              )}
              {lead.kind === "anime" && lead.item && (
                <button
                  type="button"
                  data-close
                  onClick={() => controls.setSaving(lead.item!)}
                >
                  <ListPlus size={16} aria-hidden="true" /> Add to playlist
                </button>
              )}
              <button
                type="button"
                data-close
                aria-label={`Remove ${lead.title} from Continue`}
                disabled={continueShelf.remove.isPending}
                onClick={() => removeEntry(lead)}
              >
                <Trash2 size={16} aria-hidden="true" /> Remove from Home
              </button>
              {lead.kind === "anime" && lead.item && (
                <StatusField
                  item={lead.item}
                  status={saved.get(lead.key) ?? "watching"}
                  disabled={controls.status.isPending}
                  onChange={(status) => setStatus(lead.item!, status)}
                />
              )}
              {sourcePicker}
            </MoreMenu>
          </div>
          {lead.error && (
            <p className="cine-hero-error" role="alert">
              {lead.error}
            </p>
          )}
        </CineHero>
      ) : waiting || (discovery.isLoading && !discovery.error) ? (
        <section className="cine-hero" data-art="none" data-size="large">
          <div
            className="cine-hero-body cine-hero-loading"
            role="status"
            aria-label="Loading Home"
          >
            <span />
            <span />
            <span />
          </div>
        </section>
      ) : (
        <CineHero
          key={suggestion ? mediaKey(suggestion.item) : "welcome"}
          label={suggestion ? "Suggested anime" : "Welcome"}
          backdrop={customBanner ?? suggestion?.item.images.backdrop}
          poster={suggestion?.item.images.poster}
          {...heroArt}
        >
          <CineTitle>
            {suggestion?.item.title ?? "Nothing in progress yet"}
          </CineTitle>
          <p className="cine-lead cine-clamp">
            {suggestion?.item.overview ||
              "Start an episode, a film or a manga chapter and it waits for you here."}
          </p>
          <div className="cine-actions">
            {suggestion ? (
              <>
                <Link
                  className="cine-pill"
                  to={animeDetailLink(suggestion.item, hub.provider)}
                >
                  View episodes
                </Link>
                <MoreMenu label={`More for ${suggestion.item.title}`}>
                  {!saved.has(mediaKey(suggestion.item)) && (
                    <button
                      type="button"
                      data-close
                      onClick={() => setStatus(suggestion.item, "planned")}
                    >
                      <Plus size={16} aria-hidden="true" /> Plan to watch
                    </button>
                  )}
                  {sourcePicker}
                </MoreMenu>
              </>
            ) : (
              <Link className="cine-pill" to={`/discover${source}`}>
                Discover anime
              </Link>
            )}
          </div>
        </CineHero>
      )}

      <div className="cine-sections">
        {failure && (
          <div className="cine-notice" role="alert">
            <p>Your lists could not be fully loaded. {failure.message}</p>
            <button
              type="button"
              className="cine-link"
              onClick={() => {
                void watchlist.refetch();
                void history.refetch();
                void progress.refetch();
                void lists.refetch();
              }}
            >
              Retry lists
            </button>
          </div>
        )}
        {hub.sources.error && (
          <div className="cine-notice" role="alert">
            <p>Your anime sources could not be loaded.</p>
            <button
              type="button"
              className="cine-link"
              onClick={() => void hub.sources.refetch()}
            >
              Retry sources
            </button>
          </div>
        )}
        {(controls.status.error ||
          (controls.actions.error &&
            !inProgress.entries.some((entry) => entry.error))) && (
          <p role="alert" className="cine-notice">
            {(controls.status.error || controls.actions.error)?.message}
          </p>
        )}
        <ContinueShelfNotice shelf={continueShelf} />

        {rest.length > 0 && (
          <InProgressShelf
            title={lead ? "Also in progress" : "In progress"}
            entries={rest}
            available={hub.available || hub.sources.isPending}
            onRemove={removeEntry}
            removing={continueShelf.remove.isPending}
          />
        )}
        {inProgress.failed && (
          <p className="cine-notice" role="status">
            Some titles you started could not be loaded.{" "}
            <button
              type="button"
              className="cine-link"
              onClick={inProgress.retry}
            >
              Retry titles
            </button>
          </p>
        )}

        <AiringShelf
          provider={hub.provider}
          scheduleHref={`/schedule${source}`}
        />

        {model.groups
          .filter(({ status }) => status === "watching" || status === "planned")
          .map((group) => {
            const cards = posters(group);
            return (
              (loading || cards.length > 0) && (
                <AnimeCarousel
                  key={group.status}
                  id={`list-${group.status}`}
                  title={group.title}
                  loading={loading}
                  trailing={
                    <Link className="cine-link" to="/watchlist">
                      All lists
                    </Link>
                  }
                >
                  {cards}
                </AnimeCarousel>
              )
            );
          })}

        {(discovery.isLoading || trending.length > 0) && (
          <AnimeCarousel
            id="trending"
            title="Trending anime"
            loading={discovery.isPending}
            trailing={
              <Link className="cine-link" to={`/discover${source}`}>
                Discover more
              </Link>
            }
          >
            {trending
              .filter(
                ({ item }) =>
                  item.isAdult !== true ||
                  settings?.privacy.showAdultContent === true,
              )
              .map((title) => (
                <PosterCard
                  key={mediaKey(title.item)}
                  title={title}
                  provider={hub.provider}
                  status={saved.get(mediaKey(title.item))}
                  working={controls.status.isPending}
                  onStatus={(status) => setStatus(title.item, status)}
                  onPlaylist={() => controls.setSaving(title.item)}
                />
              ))}
          </AnimeCarousel>
        )}

        {!!lists.data?.length && (
          <section className="hub-shelf" aria-labelledby="playlists-heading">
            <div className="hub-section-heading">
              <h2 id="playlists-heading">Your playlists</h2>
            </div>
            <ul className="cine-playlists">
              {lists.data.map((list) => (
                <li key={list.id}>
                  <Link
                    to={`/anime?${new URLSearchParams({ view: "playlists", list: list.id, source: hub.provider })}`}
                  >
                    <strong>{list.name}</strong>
                    <span>
                      {list.items.length}{" "}
                      {list.items.length === 1 ? "title" : "titles"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {recovery.error && (
          <p role="status" className="cine-notice">
            Some older title information could not be restored.{" "}
            <button
              type="button"
              className="cine-link"
              onClick={() => void recovery.refetch()}
            >
              Retry title lookup
            </button>
          </p>
        )}
        {untracked.some((row) => row.ref.source !== "anilist") && (
          <details className="hub-calendar-unmatched">
            <summary>Older source history needs title information</summary>
            <p>
              Reopen those titles from their streaming source once to restore
              their cards. Saved progress is retained.
            </p>
          </details>
        )}
      </div>
      {controls.playlist}
    </div>
  );
}
