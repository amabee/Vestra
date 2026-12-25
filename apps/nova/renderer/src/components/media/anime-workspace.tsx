import {
  useContinueShelf,
  ContinueShelfNotice,
} from "@/lib/use-continue-shelf";
import {
  watchWording,
  type ContinueEntry,
} from "@/components/home/use-continue-entries";
import { InProgressShelf } from "@/components/home/home-shelves";
import { MoreMenu } from "@/components/ui/more-menu";
import { AnimePoster } from "./anime-hub-cards";
import { CineHero, CineTitle } from "./cine-hero";
import { useScreenReturn } from "./use-screen-return";
import { AnimeSourceBrowse } from "./anime-source-browse";
import { animeMessage } from "./anime-message";
import {
  preferredAnimeSource,
  rememberAnimeSource,
} from "./anime-source-preference";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mediaItemSchema, mediaKey, type MediaItem } from "@vestra/types";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  ListPlus,
  Play,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { bridge } from "@/lib/bridge";
import { rememberedShowProvider } from "@/lib/show-provider";
import {
  keys,
  useSettings,
  useProgress,
  useTrending,
  useWatchlist,
  useHistory,
  useLibrary,
} from "@/lib/queries";
import { useAnimeActions } from "./anime-actions";
import { PlaylistPicker, playlistKey } from "./playlist-picker";
import type {
  AnimePlaylist,
  PlaylistCommand,
} from "../../../../shared/playlists";
import { MediaCommand, animeDetailsHref } from "./anime-command";
import "@/styles/cinema.css";
import "./anime-workspace.css";

export function AnimeWorkspace() {
  const { workspace, remember, slide, setSlide } = useScreenReturn();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const view = params.get("view") ?? "discover";
  const [input, setInput] = useState(query);
  const [saving, setSaving] = useState<{
    item: MediaItem;
    provider: string;
  } | null>(null);
  const sources = useQuery({
    queryKey: ["anime-sources"],
    queryFn: bridge.anime.sources,
    refetchInterval: 5000,
  });
  const localFiles = useLibrary();
  const provider =
    params.get("source") ??
    preferredAnimeSource(sources.data, !!localFiles.data?.length);
  const hasLocal = !!localFiles.data?.length;
  const available =
    (provider === "local" && hasLocal) ||
    sources.data?.some((row) => row.id === provider);
  const patch = (values: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(values)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    });
  useEffect(() => {
    if (!params.get("source") && provider)
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set("source", provider);
          return next;
        },
        { replace: true },
      );
  }, [provider, params, setParams]);
  useEffect(() => {
    if (available) rememberAnimeSource(provider);
  }, [provider, available]);
  useEffect(() => setInput(query), [query]);
  const actions = useAnimeActions();
  useEffect(() => {
    if (actions.isPending && actions.variables?.provider !== provider)
      actions.cancel();
  }, [
    provider,
    actions.isPending,
    actions.variables?.provider,
    actions.cancel,
  ]);
  const settingsQuery = useSettings();
  const trending = useTrending("anime");
  const search = useQuery({
    queryKey: [
      "anime-catalogue-search",
      query,
      settingsQuery.data?.privacy.showAdultContent ?? false,
    ],
    queryFn: () => bridge.media.search(query, ["anime"]),
    enabled: !!query && !!settingsQuery.data,
    retry: false,
  });
  const watchlist = useWatchlist();
  const progress = useProgress();
  const continueShelf = useContinueShelf();
  const history = useHistory();
  const lists = useQuery({
    queryKey: playlistKey,
    queryFn: bridge.playlists.list,
  });
  const cache = useQueryClient();
  const later = useMutation({
    mutationFn: async (item: MediaItem) => {
      if (watchlist.data?.some((row) => mediaKey(row.ref) === mediaKey(item)))
        await bridge.watchlist.remove(item);
      else await bridge.watchlist.add(item, "planned");
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });
  const changeList = useMutation({
    mutationFn: bridge.playlists.mutate,
    onSuccess: (rows) => cache.setQueryData(playlistKey, rows),
  });
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const chosen = lists.data?.find((list) => list.id === params.get("list"));
  const savedAnime = (watchlist.data ?? [])
    .filter((row) => row.ref.kind === "anime")
    .map((row) => row.snapshot);
  const items = query
    ? (search.data?.groups.flatMap((group) => group.items) ?? [])
    : (trending.data?.flatMap((group) => group.items) ?? []);
  const unique = [
    ...new Map(items.map((item) => [mediaKey(item), item])).values(),
  ].filter((item) => item.kind === "anime");
  const hasProgress = (item: MediaItem) =>
    Object.entries(progress.data ?? {}).some(
      ([key, value]) =>
        key.startsWith(`${mediaKey(item)}#`) &&
        !value.completed &&
        value.percent >= 0.01,
    );
  const continueItems = [
    ...new Map(
      (history.data ?? [])
        .filter(
          (row) => row.snapshot.kind === "anime" && hasProgress(row.snapshot),
        )
        .map((row) => [mediaKey(row.snapshot), row.snapshot]),
    ).values(),
  ].filter(
    (item) =>
      !continueShelf.hidden(
        { kind: "anime", ref: { ...item, kind: "anime" } },
        Math.max(
          0,
          ...Object.values(progress.data ?? {})
            .filter((row) => mediaKey(row.ref) === mediaKey(item))
            .map((row) => row.updatedAt),
        ),
      ),
  );
  const featured = [
    ...unique.filter((item) => item.images.backdrop),
    ...unique.filter((item) => !item.images.backdrop),
  ].slice(0, 5);
  const commandItems = [
    ...new Map(
      [...continueItems, ...savedAnime, ...unique].map((item) => [
        mediaKey(item),
        item,
      ]),
    ).values(),
  ];
  const cards = (rows: MediaItem[]) => (
    <div className="anime-grid">
      {rows.map((item) => {
        const playbackProvider = provider;
        const saved = !!watchlist.data?.some(
          (row) => mediaKey(row.ref) === mediaKey(item),
        );
        return (
          <AnimeTile
            key={mediaKey(item)}
            item={item}
            returnGroup={view}
            provider={playbackProvider}
            resume={hasProgress(item)}
            saved={saved}
            savingLater={later.isPending || watchlist.isPending}
            disabled={
              !(playbackProvider === "local" && hasLocal) &&
              !sources.data?.some((source) => source.id === playbackProvider)
            }
            busy={
              actions.isPending &&
              mediaKey(actions.variables.item) === mediaKey(item)
            }
            onPlay={() => {
              if (playbackProvider !== provider)
                patch({ source: playbackProvider });
              actions.mutate({ item, provider: playbackProvider });
            }}
            onLater={() => later.mutate(item)}
            onSave={() => setSaving({ item, provider: playbackProvider })}
          />
        );
      })}
    </div>
  );
  const latestProgress = (item: MediaItem) =>
    Object.values(progress.data ?? {})
      .filter(
        (entry) =>
          !entry.completed &&
          entry.percent >= 0.01 &&
          mediaKey(entry.ref) === mediaKey(item),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const continueEntries: ContinueEntry[] = continueItems.flatMap((item) => {
    const entry = latestProgress(item);
    if (!entry) return [];
    // It resumes from the source it was last watched on.
    const from = rememberedShowProvider(item) ?? provider;
    return {
      key: mediaKey(item),
      kind: "anime",
      title: item.title,
      updatedAt: entry.updatedAt,
      percent: entry.percent,
      ...watchWording("anime", entry),
      label: `Resume ${item.title}`,
      detailsHref: animeDetailsHref(item, provider),
      item,
      target: { kind: "anime", ref: { ...item, kind: "anime" } },
      playable:
        sources.isPending ||
        (from === "local"
          ? hasLocal
          : !!sources.data?.some((source) => source.id === from)),
      pending:
        actions.isPending &&
        mediaKey(actions.variables.item) === mediaKey(item),
      resume: () => actions.mutate({ item, provider: from }),
    };
  });
  const isSaved = (item: MediaItem) =>
    !!watchlist.data?.some((row) => mediaKey(row.ref) === mediaKey(item));
  const sourceQuery = provider ? `?source=${encodeURIComponent(provider)}` : "";
  const lead = featured[slide] ?? featured[0];
  const landing = view === "discover" && !query;
  const showHero = landing && (!!lead || trending.isPending);
  const heading = query
    ? `Results for “${query}”`
    : view === "browse"
      ? "Browse sources"
      : view === "later"
        ? "Watch later"
        : view === "playlists"
          ? (chosen?.name ?? "Playlists")
          : "Anime";
  const step = (direction: number) =>
    setSlide(
      (featured.indexOf(lead!) + direction + featured.length) % featured.length,
    );
  return (
    <div
      className="cine-page anime-workspace"
      data-hero={showHero || undefined}
      ref={workspace}
      onClickCapture={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const link = (event.target as Element).closest<HTMLElement>(
          "[data-anime-return]",
        );
        if (link) remember(link);
        else if ((event.target as Element).closest('a[href*="/media/"]'))
          remember(null);
      }}
    >
      <div className="anime-bar">
        <nav className="anime-hub-tabs" aria-label="Anime library">
          <button
            type="button"
            aria-current={view === "discover" ? "page" : undefined}
            onClick={() => patch({ view: "discover", list: "", q: "" })}
          >
            Discover
          </button>
          <button
            type="button"
            aria-current={view === "browse" ? "page" : undefined}
            onClick={() => patch({ view: "browse", list: "", q: "" })}
          >
            Sources
          </button>
          <button
            type="button"
            aria-current={view === "later" ? "page" : undefined}
            onClick={() => patch({ view: "later", list: "", q: "" })}
          >
            Watch later
            {savedAnime.length > 0 && <span>{savedAnime.length}</span>}
          </button>
          <button
            type="button"
            aria-current={view === "playlists" ? "page" : undefined}
            onClick={() => patch({ view: "playlists", list: "", q: "" })}
          >
            Playlists
            {!!lists.data?.length && <span>{lists.data.length}</span>}
          </button>
          <Link to={`/schedule${sourceQuery}`}>Schedule</Link>
        </nav>
        <div className="anime-bar-tools">
          <form
            className="anime-hub-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              if (input.trim())
                patch({ q: input.trim(), view: "discover", list: "" });
            }}
          >
            <Search size={17} aria-hidden />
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
                  if (query) patch({ q: "" });
                }}
              >
                <X size={16} />
              </button>
            )}
            <MediaCommand
              hint
              items={commandItems}
              source={provider}
              onOpenTitle={remember}
            />
          </form>
          <label className="cine-source">
            <span>Play from</span>
            <select
              aria-label="Streaming extension"
              value={provider}
              disabled={
                sources.isPending || (!sources.data?.length && !hasLocal)
              }
              onChange={(event) =>
                patch({ source: event.target.value, category: "", page: "" })
              }
            >
              {!provider && (
                <option value="">
                  {sources.data?.length || hasLocal
                    ? "Choose a source"
                    : "No sources yet"}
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
        </div>
      </div>
      {showHero && lead ? (
        <CineHero
          label="Featured anime"
          backdrop={lead.images.backdrop}
          poster={lead.images.poster}
          blurred={
            lead.isAdult === true &&
            settingsQuery.data?.privacy.blurAdultContent !== false
          }
        >
          <div className="cine-hero-foot">
            <div className="anime-lead" aria-live="polite">
              <CineTitle>{lead.title}</CineTitle>
              {lead.overview && (
                <p className="cine-lead cine-clamp">{lead.overview}</p>
              )}
              <div className="cine-actions">
                <Link
                  className="cine-pill"
                  to={animeDetailsHref(lead, provider)}
                  data-anime-return={`feature:${mediaKey(lead)}`}
                >
                  View episodes
                </Link>
                <button
                  type="button"
                  className="cine-round"
                  aria-label={
                    isSaved(lead)
                      ? "Remove this title from Watch later"
                      : "Save this title to Watch later"
                  }
                  title={
                    isSaved(lead) ? "In Watch later" : "Save to Watch later"
                  }
                  aria-pressed={isSaved(lead)}
                  disabled={later.isPending || watchlist.isPending}
                  onClick={() => later.mutate(lead)}
                >
                  {isSaved(lead) ? <Check size={20} /> : <Bookmark size={20} />}
                </button>
              </div>
            </div>
            {featured.length > 1 && (
              <div
                className="anime-switcher"
                role="group"
                aria-label="Featured titles"
                onKeyDown={(event) => {
                  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                    return;
                  event.preventDefault();
                  step(event.key === "ArrowRight" ? 1 : -1);
                }}
              >
                {featured.map((item, index) => (
                  <button
                    key={mediaKey(item)}
                    type="button"
                    aria-label={`Show ${item.title}`}
                    title={item.title}
                    aria-current={item === lead ? "true" : undefined}
                    onClick={() => setSlide(index)}
                  >
                    <AnimePoster item={item} landscape />
                  </button>
                ))}
              </div>
            )}
          </div>
        </CineHero>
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
          <h1>{heading}</h1>
        </header>
      )}
      <div className="cine-sections">
        {actions.isPending && (
          <div className="cine-notice anime-hub-feedback" role="status">
            <span>Finding episodes for {actions.variables.item.title}…</span>
            <button onClick={actions.cancel}>Cancel</button>
          </div>
        )}
        {(actions.error || later.error || changeList.error) && (
          <div className="cine-notice anime-hub-feedback" role="alert">
            {animeMessage(actions.error ?? later.error ?? changeList.error)}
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
        {(sources.error || (!sources.isPending && !available)) && (
          <div className="cine-notice anime-hub-feedback" role="status">
            <span>
              {sources.error
                ? "Sources could not be loaded."
                : "Add an anime source to start watching. You can still browse and save titles."}
            </span>
            <Link to="/extensions">Manage extensions</Link>
            {sources.error && (
              <button onClick={() => void sources.refetch()}>
                Retry sources
              </button>
            )}
          </div>
        )}
        {view === "browse" && (
          <AnimeSourceBrowse
            provider={provider}
            available={!!available && provider !== "local"}
            categories={
              sources.data?.find((row) => row.id === provider)?.categories
            }
            renderCards={cards}
          />
        )}
        {view === "discover" && (
          <>
            {!query && <ContinueShelfNotice shelf={continueShelf} />}
            {!query &&
              !continueShelf.isPending &&
              continueEntries.length > 0 && (
                <InProgressShelf
                  title="Pick up where you left off"
                  entries={continueEntries}
                  onRemove={(entry) =>
                    continueShelf.remove.mutate(entry.target)
                  }
                  removing={continueShelf.remove.isPending}
                />
              )}
            <section className="anime-hub-section">
              <div className="cine-section-head">
                <h2>{query ? "From the catalogue" : "Trending now"}</h2>
                {query ? (
                  !search.isPending && (
                    <span className="cine-quiet">
                      {unique.length} {unique.length === 1 ? "title" : "titles"}
                    </span>
                  )
                ) : (
                  <Link className="cine-link" to={`/discover${sourceQuery}`}>
                    Filter by genre and season
                  </Link>
                )}
              </div>
              {settingsQuery.error ? (
                <div className="anime-hub-empty" role="alert">
                  <h3>Discovery settings could not be loaded</h3>
                  <p>{settingsQuery.error.message}</p>
                  <button onClick={() => void settingsQuery.refetch()}>
                    Retry settings
                  </button>
                </div>
              ) : (query ? search.isPending : trending.isPending) ? (
                <AnimeGridSkeleton />
              ) : (query ? search.error : trending.error) ? (
                <div className="anime-hub-empty" role="alert">
                  <h3>Could not load anime</h3>
                  <p>{animeMessage(query ? search.error : trending.error)}</p>
                  <button
                    onClick={() =>
                      void (query ? search.refetch() : trending.refetch())
                    }
                  >
                    Retry
                  </button>
                </div>
              ) : unique.length ? (
                cards(unique)
              ) : (
                <div className="anime-hub-empty">
                  <h3>
                    {query ? "No catalogue matches" : "No titles to show yet"}
                  </h3>
                  <p>
                    {query
                      ? "Try another spelling, or check the source matches below."
                      : "Your sources may be temporarily unavailable."}
                  </p>
                </div>
              )}
              {!query &&
                trending.data
                  ?.filter((group) => group.error)
                  .map((group) => (
                    <div
                      key={group.providerId}
                      role="alert"
                      className="cine-notice anime-hub-feedback"
                    >
                      <span>
                        {group.providerName}: {group.error}
                      </span>
                      <button onClick={() => void trending.refetch()}>
                        Retry discovery
                      </button>
                    </div>
                  ))}
              {query &&
                search.data?.groups
                  .filter((group) => group.error)
                  .map((group) => (
                    <p key={group.source} role="status">
                      {group.label}: {group.error}
                    </p>
                  ))}
            </section>
            {query && available && provider !== "local" && (
              <SourceMatches
                key={`${provider}:${query}`}
                provider={provider}
                query={query}
                expanded={!unique.length}
                onPlay={(item, resolve) =>
                  actions.mutate({ item, provider, resolve })
                }
                onSave={(item) => setSaving({ item, provider })}
              />
            )}
          </>
        )}
        {view === "later" && (
          <section className="anime-hub-section">
            {watchlist.isPending ? (
              <AnimeGridSkeleton />
            ) : watchlist.error ? (
              <div role="alert">
                {animeMessage(watchlist.error)}
                <button onClick={() => void watchlist.refetch()}>
                  Retry Watch later
                </button>
              </div>
            ) : savedAnime.length ? (
              cards(savedAnime)
            ) : (
              <div className="anime-hub-empty">
                <Bookmark size={30} />
                <h3>A little room for later</h3>
                <p>
                  Save titles from search or discovery. They will be here when
                  you are ready.
                </p>
                <button onClick={() => patch({ view: "discover" })}>
                  Discover anime
                </button>
              </div>
            )}
          </section>
        )}
        {view === "playlists" && (
          <section className="anime-hub-section">
            {!chosen && !!lists.data?.length && (
              <div className="cine-section-head">
                <button
                  type="button"
                  className="anime-subtle-button"
                  aria-expanded={creating}
                  onClick={() => setCreating(!creating)}
                >
                  <ListPlus size={17} />
                  New playlist
                </button>
              </div>
            )}
            {creating && (
              <form
                className="anime-list-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (newName.trim())
                    changeList.mutate(
                      { action: "create", name: newName.trim() },
                      {
                        onSuccess: (rows) => {
                          setNewName("");
                          setCreating(false);
                          patch({ list: rows.at(-1)!.id });
                        },
                      },
                    );
                }}
              >
                <input
                  autoFocus
                  aria-label="New playlist name"
                  placeholder="Name your playlist"
                  maxLength={80}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
                <button
                  className="anime-primary"
                  disabled={!newName.trim() || changeList.isPending}
                >
                  Create playlist
                </button>
              </form>
            )}
            {lists.isPending ? (
              <p role="status">Loading playlists…</p>
            ) : lists.error ? (
              <div role="alert">
                {animeMessage(lists.error)}
                <button onClick={() => void lists.refetch()}>
                  Retry playlists
                </button>
              </div>
            ) : chosen ? (
              <PlaylistContents
                list={chosen}
                busy={changeList.isPending}
                mutate={(command) => changeList.mutate(command)}
                onBack={() => patch({ list: "" })}
                provider={provider}
                sourceName={(id) =>
                  sources.data?.find((source) => source.id === id)?.name ??
                  (id === "local" ? "Local files" : "Unavailable source")
                }
                onPlay={(entry) =>
                  actions.mutate({ item: entry.item, provider })
                }
              />
            ) : lists.data?.length ? (
              <div className="anime-playlist-grid">
                {lists.data.map((list) => (
                  <button
                    key={list.id}
                    className="anime-playlist-tile"
                    onClick={() => patch({ list: list.id })}
                  >
                    <span className="anime-playlist-covers">
                      {list.items.length ? (
                        list.items
                          .slice(0, 3)
                          .map((entry) => (
                            <AnimePoster
                              key={mediaKey(entry.item)}
                              item={entry.item}
                            />
                          ))
                      ) : (
                        <ListPlus size={32} />
                      )}
                    </span>
                    <strong>{list.name}</strong>
                    <span>
                      {list.items.length}{" "}
                      {list.items.length === 1 ? "title" : "titles"}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="anime-hub-empty">
                <ListPlus size={30} />
                <h3>Make it your collection</h3>
                <p>Create a playlist here, or save a title from discovery.</p>
                <button onClick={() => setCreating(true)}>
                  Create your first playlist
                </button>
              </div>
            )}
          </section>
        )}
      </div>
      {saving && (
        <PlaylistPicker
          item={saving.item}
          provider={saving.provider}
          onClose={() => setSaving(null)}
        />
      )}
    </div>
  );
}

function AnimeTile({
  item,
  provider,
  resume,
  saved,
  savingLater,
  busy,
  disabled,
  onPlay,
  onLater,
  onSave,
  returnGroup,
}: {
  item: MediaItem;
  provider: string;
  resume: boolean;
  saved: boolean;
  savingLater: boolean;
  busy: boolean;
  disabled: boolean;
  onPlay: () => void;
  onLater: () => void;
  onSave: () => void;
  returnGroup: string;
}) {
  const href = animeDetailsHref(item, provider);
  const returnKey = `${returnGroup}:${mediaKey(item)}`;
  return (
    <article className="cine-poster anime-title-tile">
      <div className="cine-pic">
        <Link
          to={href}
          data-anime-details
          data-anime-return={returnKey}
          aria-label={`View ${item.title}`}
        >
          <AnimePoster item={item} />
        </Link>
        <MoreMenu label={`More for ${item.title}`} className="cine-card-more">
          <button
            type="button"
            data-close
            disabled={disabled || busy}
            aria-label={`${resume ? "Resume" : "Play"} ${item.title}`}
            onClick={onPlay}
          >
            <Play size={16} aria-hidden="true" />
            {disabled
              ? "Add a source to play"
              : resume
                ? "Resume"
                : "Play next episode"}
          </button>
          <button
            type="button"
            data-close
            aria-label={`${saved ? "Remove" : "Save"} ${item.title} ${saved ? "from" : "to"} Watch later`}
            disabled={savingLater}
            onClick={onLater}
          >
            {saved ? (
              <X size={16} aria-hidden="true" />
            ) : (
              <Bookmark size={16} aria-hidden="true" />
            )}
            {saved ? "Remove from Watch later" : "Watch later"}
          </button>
          <button
            type="button"
            data-close
            aria-label={`Add ${item.title} to playlist`}
            onClick={onSave}
          >
            <ListPlus size={16} aria-hidden="true" /> Add to playlist
          </button>
        </MoreMenu>
      </div>
      <Link
        to={href}
        data-anime-return={`${returnKey}:title`}
        className="cine-card-name"
        title={item.title}
      >
        {item.title}
      </Link>
      <p className="cine-card-detail">
        {busy
          ? "Finding episodes…"
          : [
              item.year ?? "Not dated yet",
              resume
                ? "in progress"
                : saved && returnGroup !== "later"
                  ? "saved"
                  : null,
            ]
              .filter(Boolean)
              .join(", ")}
      </p>
    </article>
  );
}
function AnimeGridSkeleton() {
  return (
    <div className="anime-grid" role="status" aria-label="Loading anime">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="anime-tile-skeleton">
          <span />
          <i />
        </div>
      ))}
    </div>
  );
}

function SourceMatches({
  provider,
  query,
  expanded,
  onPlay,
  onSave,
}: {
  provider: string;
  query: string;
  expanded: boolean;
  onPlay: (
    item: MediaItem,
    resolve: () => Promise<
      import("../../../../shared/anime").AnimeSourceEpisodes
    >,
  ) => void;
  onSave: (item: MediaItem) => void;
}) {
  const results = useQuery({
    queryKey: ["anime-provider-search", provider, query],
    queryFn: () => bridge.anime.search(provider, query),
    retry: false,
  });
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: (handle: string) => bridge.anime.title(handle),
    onSuccess: (item) => onSave(item),
  });
  return (
    <details className="anime-source-matches" open={expanded}>
      <summary>
        Source matches{" "}
        <span>Use these when catalogue matching misses a title.</span>
      </summary>
      {results.isPending ? (
        <p role="status">Searching your selected source…</p>
      ) : results.error ? (
        <p role="alert">
          {animeMessage(results.error)}
          <button onClick={() => void results.refetch()}>
            Retry source search
          </button>
        </p>
      ) : !results.data?.length ? (
        <p>No source matches. Try a shorter title or choose another source.</p>
      ) : (
        <ul>
          {results.data.map((row) => {
            const item = mediaItemSchema.parse({
              source: provider,
              kind: "anime",
              sourceId: row.handle,
              title: row.title,
              images: {},
              rating: {},
              isSeries: true,
            });
            return (
              <li key={row.handle}>
                <strong>{row.title}</strong>
                <button
                  className="anime-subtle-button"
                  onClick={() =>
                    onPlay(item, () =>
                      cache.fetchQuery({
                        queryKey: ["source-episodes", row.handle],
                        queryFn: () => bridge.anime.episodes(row.handle),
                        staleTime: 30000,
                      }),
                    )
                  }
                >
                  <Play size={15} />
                  Play
                </button>
                <button
                  aria-label={`Add ${row.title} to playlist`}
                  disabled={save.isPending}
                  onClick={() => save.mutate(row.handle)}
                >
                  <ListPlus size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {save.isPending && <p role="status">Preparing title…</p>}
      {save.error && <p role="alert">{animeMessage(save.error)}</p>}
    </details>
  );
}

function PlaylistContents({
  list,
  busy,
  mutate,
  onBack,
  onPlay,
  provider,
  sourceName,
}: {
  list: AnimePlaylist;
  provider: string;
  sourceName: (id: string) => string;
  busy: boolean;
  mutate: (command: PlaylistCommand) => void;
  onBack: () => void;
  onPlay: (entry: AnimePlaylist["items"][number]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(list.name);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <div className="anime-list-toolbar">
        <button onClick={onBack}>All playlists</button>
        <button
          onClick={() => {
            setName(list.name);
            setEditing(!editing);
          }}
        >
          Rename
        </button>
        <button onClick={() => setConfirm(!confirm)}>Delete playlist</button>
      </div>
      {editing && (
        <form
          className="anime-list-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim())
              mutate({ action: "rename", id: list.id, name: name.trim() });
            setEditing(false);
          }}
        >
          <input
            aria-label="Playlist name"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button disabled={!name.trim() || busy}>Save name</button>
        </form>
      )}
      {confirm && (
        <div className="cine-notice anime-hub-feedback">
          <span>
            Delete “{list.name}”? Saved titles in Watch later will remain.
          </span>
          <button
            disabled={busy}
            onClick={() => {
              mutate({ action: "delete", id: list.id });
              onBack();
            }}
          >
            Delete
          </button>
          <button onClick={() => setConfirm(false)}>Cancel</button>
        </div>
      )}
      {!list.items.length ? (
        <div className="anime-hub-empty">
          <h3>Ready for your next find</h3>
          <p>Add titles using the playlist button in search or discovery.</p>
        </div>
      ) : (
        <ol className="anime-saved-rows">
          {list.items.map((entry, index) => (
            <li key={mediaKey(entry.item)}>
              <span>{index + 1}</span>
              <div className="anime-saved-poster">
                <AnimePoster item={entry.item} />
              </div>
              <div className="anime-saved-title">
                <Link
                  to={`/media/${entry.item.source}/${entry.item.kind}/${encodeURIComponent(entry.item.sourceId)}?${new URLSearchParams({ source: provider })}`}
                >
                  {entry.item.title}
                </Link>
                {entry.provider && entry.provider !== provider && (
                  <small>Saved from {sourceName(entry.provider)}</small>
                )}
              </div>
              <div className="anime-saved-controls">
                <button
                  className="anime-tile-play"
                  onClick={() => onPlay(entry)}
                >
                  <Play size={15} />
                  Play
                </button>
                <button
                  aria-label={`Move ${entry.item.title} up`}
                  disabled={busy || index === 0}
                  onClick={() =>
                    mutate({
                      action: "move",
                      id: list.id,
                      key: mediaKey(entry.item),
                      to: index - 1,
                    })
                  }
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  aria-label={`Move ${entry.item.title} down`}
                  disabled={busy || index === list.items.length - 1}
                  onClick={() =>
                    mutate({
                      action: "move",
                      id: list.id,
                      key: mediaKey(entry.item),
                      to: index + 1,
                    })
                  }
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  aria-label={`Remove ${entry.item.title} from playlist`}
                  disabled={busy}
                  onClick={() =>
                    mutate({
                      action: "remove",
                      id: list.id,
                      key: mediaKey(entry.item),
                    })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
