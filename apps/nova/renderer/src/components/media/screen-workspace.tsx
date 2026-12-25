import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import {
  Bookmark,
  Check,
  CircleAlert,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { mediaKey, type MediaItem } from "@vestra/types";
import type { DiscoveryCategory } from "@vestra/extension-host";
import { useScreenFeed } from "./use-screen-feed";
import { ScreenTitleGrid } from "./screen-title-grid";
import type { ScreenKind } from "../../../../shared/screen";
import { bridge } from "@/lib/bridge";
import { keys, useSettings, useWatchlist } from "@/lib/queries";
import { MediaCommand, screenDetailsHref } from "./anime-command";
import { AnimePoster } from "./anime-hub-cards";
import { CineHero, CineTitle } from "./cine-hero";
import { screenPosterUrl } from "./screen-artwork";
import { useScreenReturn } from "./use-screen-return";
import { ScreenShelves } from "./screen-shelves";
import "./anime-hub.css";
import "@/styles/cinema.css";
import "./anime-workspace.css";
import "./screen.css";

const collectionName = (name: string) => name[0]!.toUpperCase() + name.slice(1);

export function ScreenWorkspace({ kind }: { kind: ScreenKind }) {
  const movie = kind === "movie";
  const { workspace, slide, setSlide, remember } = useScreenReturn();
  const settings = useSettings();
  const watchlist = useWatchlist();
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const [input, setInput] = useState(query);
  useEffect(() => setInput(query), [query]);
  const sources = useQuery({
    queryKey: ["screen-sources", kind],
    queryFn: () => bridge.screen.sources(kind),
    refetchInterval: 5000,
  });
  const categories = [
    ...new Set(sources.data?.flatMap((row) => row.categories) ?? []),
  ];
  const category = (params.get("category") ??
    categories[0] ??
    "popular") as DiscoveryCategory;
  const patch = (values: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(values))
        value ? next.set(key, value) : next.delete(key);
      return next;
    });
  const eligible = (sources.data ?? []).filter(
    (row) => !!query || row.categories.includes(category),
  );
  const canBrowse = eligible.length > 0;
  const feed = useScreenFeed(kind, eligible, query, category);
  const sentinel = useRef<HTMLDivElement>(null);
  const lastAutoCount = useRef(-1);
  const autoArmed = useRef(false);
  const { items } = feed;
  useEffect(() => {
    lastAutoCount.current = -1;
    autoArmed.current = false;
  }, [feed.key]);
  useEffect(() => {
    const target = sentinel.current;
    if (!target || !feed.hasMore || feed.loading || feed.warnings.length)
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (
          !autoArmed.current ||
          !entry?.isIntersecting ||
          lastAutoCount.current === items.length
        )
          return;
        autoArmed.current = false;
        lastAutoCount.current = items.length;
        feed.loadMore();
      },
      { root: target.closest("main"), rootMargin: "0px" },
    );
    const scrollRoot = target.closest("main") ?? window;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        autoArmed.current = true;
        observer.unobserve(target);
        observer.observe(target);
      });
    };
    scrollRoot.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      scrollRoot.removeEventListener("scroll", onScroll);
    };
  }, [feed.hasMore, feed.loading, feed.loadMore, items.length]);

  // Artwork comes first, from the opening titles only: loading more titles
  // further down must not change what the page opens with.
  const opening = query ? [] : items.slice(0, 14);
  const featured = [
    ...opening.filter((item) => item.images.backdrop),
    ...opening.filter((item) => !item.images.backdrop),
  ].slice(0, 5);
  const activeFeature = featured[slide] ?? featured[0];
  const synopsis = useQuery({
    queryKey: [
      "screen-feature-overview",
      activeFeature && mediaKey(activeFeature),
    ],
    enabled:
      activeFeature?.source === "ext-vestra-moviebox" &&
      !activeFeature.overview,
    staleTime: 30 * 60_000,
    retry: false,
    queryFn: async () => {
      if (!activeFeature) return null;
      const page = await bridge.screen.browse({
        kind,
        source: activeFeature.source,
        query: activeFeature.title.slice(0, 500),
        category,
        page: 1,
        limit: 12,
      });
      return (
        page.items.find((item) => mediaKey(item) === mediaKey(activeFeature))
          ?.overview ?? null
      );
    },
  });
  const overview = activeFeature?.overview ?? synopsis.data;
  const saved =
    !!activeFeature &&
    !!watchlist.data?.some(
      (row) => mediaKey(row.ref) === mediaKey(activeFeature),
    );
  const later = useMutation({
    mutationFn: async ({
      item,
      remove,
    }: {
      item: MediaItem;
      remove: boolean;
    }) => {
      if (remove) await bridge.watchlist.remove(item);
      else await bridge.watchlist.add(item, "planned");
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.watchlist }),
  });
  const step = (direction: number) =>
    setSlide(
      (featured.indexOf(activeFeature!) + direction + featured.length) %
        featured.length,
    );

  const name = movie ? "Films" : "TV shows";
  const searchLabel = movie ? "Search films" : "Search TV shows";
  const hasSources = !!sources.data?.length;
  const opensWithHero =
    !query &&
    (!!activeFeature ||
      sources.isPending ||
      (hasSources && canBrowse && feed.initialPending));

  return (
    <div
      ref={workspace}
      className="cine-page anime-workspace screen-workspace"
      data-hero={opensWithHero || undefined}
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
          "a[data-screen-return]",
        );
        if (link) remember(link);
      }}
    >
      <div className="anime-bar">
        <nav className="anime-hub-tabs" aria-label={`${name} collections`}>
          {categories.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-current={!query && entry === category ? "page" : undefined}
              onClick={() => {
                setSlide(0);
                patch({ category: entry, q: "", page: "" });
              }}
            >
              {collectionName(entry)}
            </button>
          ))}
        </nav>
        <div className="anime-bar-tools">
          <form
            className="anime-hub-search screen-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              patch({ q: input.trim(), page: "" });
            }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              aria-label={searchLabel}
              placeholder={searchLabel}
              value={input}
              maxLength={500}
              disabled={!hasSources}
              onChange={(event) => setInput(event.target.value)}
            />
            {input && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setInput("");
                  if (query) patch({ q: "", page: "" });
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
            <MediaCommand
              hint
              kind={kind}
              items={items}
              onOpenTitle={remember}
            />
          </form>
        </div>
      </div>
      {opensWithHero && activeFeature ? (
        <CineHero
          label={`Featured ${name}`}
          backdrop={activeFeature.images.backdrop}
          poster={screenPosterUrl(activeFeature.images.poster)}
          blurred={
            activeFeature.isAdult === true &&
            settings.data?.privacy.blurAdultContent !== false
          }
        >
          <div className="cine-hero-foot">
            <div className="anime-lead" aria-live="polite">
              <CineTitle>{activeFeature.title}</CineTitle>
              {overview && <p className="cine-lead cine-clamp">{overview}</p>}
              <div className="cine-actions">
                <Link
                  className="cine-pill"
                  to={screenDetailsHref(activeFeature)}
                  data-screen-return={`feature:${mediaKey(activeFeature)}`}
                >
                  {movie ? "View film" : "View episodes"}
                </Link>
                <button
                  type="button"
                  className="cine-round"
                  aria-label={
                    saved
                      ? "Remove this title from Watch later"
                      : "Save this title to Watch later"
                  }
                  title={saved ? "In Watch later" : "Save to Watch later"}
                  aria-pressed={saved}
                  disabled={later.isPending || watchlist.isPending}
                  onClick={() =>
                    later.mutate({ item: activeFeature, remove: saved })
                  }
                >
                  {saved ? (
                    <Check size={20} aria-hidden="true" />
                  ) : (
                    <Bookmark size={20} aria-hidden="true" />
                  )}
                </button>
              </div>
              {later.error && (
                <p className="cine-hero-error" role="alert">
                  {later.error.message}
                </p>
              )}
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
                    aria-current={item === activeFeature ? "true" : undefined}
                    onClick={() => setSlide(index)}
                  >
                    <AnimePoster
                      item={{
                        ...item,
                        images: {
                          ...item.images,
                          poster: screenPosterUrl(item.images.poster),
                        },
                      }}
                      landscape
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </CineHero>
      ) : opensWithHero ? (
        <section className="cine-hero" data-art="none">
          <div
            className="cine-hero-body cine-hero-loading"
            role="status"
            aria-label={`Loading featured ${name}`}
          >
            <span />
            <span />
            <span />
          </div>
        </section>
      ) : (
        <header className="cine-heading">
          <h1>{query ? `Results for “${query}”` : name}</h1>
        </header>
      )}
      <div className="cine-sections">
        {sources.error ? (
          <div className="anime-hub-empty" role="alert">
            <h2>Your sources could not be loaded</h2>
            <p>{sources.error.message}</p>
            <button type="button" onClick={() => void sources.refetch()}>
              Retry
            </button>
          </div>
        ) : !sources.isPending && !hasSources ? (
          <div className="anime-hub-empty">
            <h2>Add a {movie ? "film" : "TV"} source to start watching</h2>
            <p>
              An extension that supports {movie ? "films" : "TV shows"} fills
              this page and plays from it. Without one you can still look
              through the catalogue and open files you own.
            </p>
            <div className="cine-actions">
              <Link className="cine-pill" to="/extensions">
                <Plus size={20} aria-hidden="true" />
                Browse extensions
              </Link>
              <Link className="cine-link" to="?view=catalogue">
                Open the catalogue
              </Link>
            </div>
          </div>
        ) : null}
        {!query && <ScreenShelves kind={kind} />}
        {sources.isPending ? (
          <TitleSkeletons />
        ) : hasSources ? (
          <section
            className="anime-hub-section"
            aria-labelledby="screen-titles-heading"
          >
            <div className="cine-section-head">
              <h2 id="screen-titles-heading">
                {query
                  ? "From your sources"
                  : `${collectionName(category)} ${movie ? "films" : "TV shows"}`}
              </h2>
              {!!query && !feed.initialPending && (
                <span className="cine-quiet">
                  {items.length}
                  {feed.hasMore ? "+" : ""}{" "}
                  {items.length === 1 ? "title" : "titles"}
                </span>
              )}
              <div className="cine-section-tools">
                <button
                  type="button"
                  className="cine-tool"
                  aria-label="Refresh titles"
                  title="Refresh titles"
                  onClick={feed.refresh}
                  disabled={feed.loading}
                >
                  <RefreshCw
                    size={18}
                    className={feed.loading ? "animate-spin" : undefined}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
            {!!feed.warnings.length && (
              <ScreenSourceNotice
                messages={feed.warnings}
                hasTitles={items.length > 0}
                retry={feed.retry}
              />
            )}
            {!canBrowse ? (
              <div className="anime-hub-empty">
                <h3>Nothing under {collectionName(category)}</h3>
                <p>
                  Your sources do not offer this collection.{" "}
                  {categories.length
                    ? "Choose another one above, or search for a title."
                    : "Search for a title above to find something to watch."}
                </p>
              </div>
            ) : feed.initialPending ? (
              <TitleSkeletons />
            ) : !items.length ? (
              !feed.error && (
                <div className="anime-hub-empty">
                  <h3>No titles found</h3>
                  <p>
                    {query
                      ? "Try another spelling, or a shorter title."
                      : "Try another collection, or refresh in a moment."}
                  </p>
                </div>
              )
            ) : (
              <ScreenTitleGrid key={feed.key} items={items} />
            )}
            {canBrowse && !feed.initialPending && (
              <div
                className="anime-discovery-pagination screen-pagination"
                ref={sentinel}
              >
                {feed.loading && items.length > 0 && (
                  <p role="status">Loading more titles…</p>
                )}
                {feed.hasMore ||
                (feed.warnings.length > 0 && items.length > 0) ? (
                  <button
                    type="button"
                    onClick={() => feed.loadMore(true)}
                    disabled={feed.loading && !feed.hasMore}
                  >
                    {feed.warnings.length ? "Retry loading more" : "Load more"}
                  </button>
                ) : !feed.loading && items.length > 0 ? (
                  <p role="status">
                    {feed.capped
                      ? "That is as far as browsing goes. Search to find more."
                      : "You have reached the end"}
                  </p>
                ) : null}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}

export function TitleSkeletons() {
  return (
    <div className="anime-grid" role="status" aria-label="Loading titles">
      {Array.from({ length: 12 }, (_, index) => (
        <div className="anime-tile-skeleton" key={index} aria-hidden="true">
          <span />
          <i />
        </div>
      ))}
    </div>
  );
}

function ScreenSourceNotice({
  messages,
  hasTitles,
  retry,
}: {
  messages: string[];
  hasTitles: boolean;
  retry: () => void;
}) {
  const needsTmdb = messages.some((message) =>
    /tmdb is not configured/i.test(message),
  );
  return (
    <section className="screen-source-notice" aria-label="Source problems">
      <CircleAlert
        className="screen-notice-icon"
        size={19}
        aria-hidden="true"
      />
      <div className="screen-notice-copy">
        <div role="status">
          <h3>
            {hasTitles
              ? "Some sources could not load"
              : "Could not load titles"}
          </h3>
          <p>
            {needsTmdb
              ? "A source needs a TMDb connection. Add your TMDb credentials in Settings."
              : hasTitles
                ? "You can keep browsing titles from the available sources."
                : "Try again to reload titles from your sources."}
          </p>
        </div>
        <details>
          <summary>Technical details</summary>
          <ul>
            {messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </details>
      </div>
      <div className="screen-notice-actions">
        {needsTmdb && (
          <Link
            className="anime-subtle-button"
            to="/settings?section=connections"
          >
            Open connections
          </Link>
        )}
        <button type="button" className="anime-subtle-button" onClick={retry}>
          {hasTitles ? "Retry those sources" : "Retry"}
        </button>
      </div>
    </section>
  );
}
