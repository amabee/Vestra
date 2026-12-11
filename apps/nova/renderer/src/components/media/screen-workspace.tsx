import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { CircleAlert, Search } from "lucide-react";
import { mediaKey } from "@vestra/types";
import type { DiscoveryCategory } from "@vestra/extension-host";
import { useScreenFeed } from "./use-screen-feed";
import { ScreenTitleGrid } from "./screen-title-grid";
import type { ScreenKind } from "../../../../shared/screen";
import { bridge } from "@/lib/bridge";
import { AnimeFeature } from "./anime-feature";
import { MediaCommand } from "./anime-command";
import { useScreenReturn } from "./use-screen-return";
import { ScreenShelves } from "./screen-shelves";
import { useSettings } from "@/lib/queries";
import { Notice } from "@/components/layout/page";
import "./anime-hub.css";
import "./screen-workspace.css";

export function ScreenWorkspace({ kind }: { kind: ScreenKind }) {
  const movie = kind === "movie";
  const { workspace, slide, setSlide, remember } = useScreenReturn();
  const settings = useSettings();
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
  const featured = !query ? items.slice(0, 3) : [];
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
  const featureItems = synopsis.data
    ? featured.map((item) =>
        item === activeFeature ? { ...item, overview: synopsis.data } : item,
      )
    : featured;

  return (
    <div
      ref={workspace}
      className="anime-hub nova-media-page screen-workspace screen-cinema"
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
          "a[data-screen-return], a[data-anime-return]",
        );
        if (link) remember(link);
      }}
    >
      {featured.length > 0 && (
        <AnimeFeature
          kind={kind}
          items={featureItems}
          index={slide}
          onChange={setSlide}
          blurAdult={settings.data?.privacy.blurAdultContent !== false}
        />
      )}
      <header className="screen-browse-toolbar">
        <h1>{movie ? "Movies" : "TV Shows"}</h1>
        <div className="screen-quick-search">
          <MediaCommand kind={kind} items={items} onOpenTitle={remember} />
        </div>
      </header>
      {sources.isPending ? (
        <p role="status">Loading sources…</p>
      ) : sources.error ? (
        <div role="alert">
          <Notice
            title="Could not load extensions"
            body={sources.error.message}
          />
          <button onClick={() => void sources.refetch()}>Retry</button>
        </div>
      ) : !sources.data?.length ? (
        <div className="hub-empty">
          <h2>Bring your own {kind === "movie" ? "movie" : "TV"} source</h2>
          <p>
            Install a Vestra extension that supports{" "}
            {kind === "movie" ? "movies" : "TV series"}. Catalogue browsing and
            local files remain available.
          </p>
          <Link className="btn btn-primary" to="/extensions">
            Browse extensions
          </Link>
          <Link className="btn btn-ghost" to="?view=catalogue">
            Open catalogue
          </Link>
        </div>
      ) : (
        <>
          <h2 className="screen-browse-heading">
            {query
              ? "Browse results"
              : movie
                ? "Browse movies"
                : "Browse TV shows"}
          </h2>
          <div className="screen-browse-filters">
            <form
              className="screen-search"
              onSubmit={(event) => {
                event.preventDefault();
                patch({ q: input.trim(), page: "" });
              }}
            >
              <label className="sr-only" htmlFor={`screen-search-${kind}`}>
                Search {kind === "movie" ? "movies" : "TV series"}
              </label>
              <input
                id={`screen-search-${kind}`}
                value={input}
                maxLength={500}
                placeholder={movie ? "Search movies…" : "Search TV shows…"}
                onChange={(event) => setInput(event.target.value)}
              />
              <button className="btn btn-primary" type="submit">
                <Search size={16} aria-hidden="true" />
                Search
              </button>
              <button
                className="btn btn-ghost"
                type="button"
                onClick={feed.refresh}
                disabled={feed.loading}
              >
                Refresh titles
              </button>
              {!!query && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => patch({ q: "", page: "" })}
                >
                  Clear
                </button>
              )}
            </form>
            {!query && !!categories.length && (
              <label className="screen-category">
                Collection
                <select
                  aria-label="Source collection"
                  value={category}
                  onChange={(event) =>
                    patch({ category: event.target.value, page: "" })
                  }
                >
                  {!categories.includes(category) && (
                    <option value={category}>Unavailable collection</option>
                  )}
                  {categories.map((name) => (
                    <option key={name} value={name}>
                      {name[0]!.toUpperCase() + name.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {!!feed.warnings.length && (
            <ScreenSourceNotice
              messages={feed.warnings}
              hasTitles={items.length > 0}
              retry={feed.retry}
            />
          )}
          {!canBrowse ? (
            <Notice
              title="Search this source"
              body="Enter a title above. Your installed extensions do not offer this collection."
            />
          ) : feed.initialPending ? (
            <div
              className="screen-grid"
              aria-label="Loading titles"
              aria-busy="true"
            >
              {Array.from({ length: 8 }, (_, index) => (
                <div className="screen-skeleton animate-pulse" key={index} />
              ))}
            </div>
          ) : !items.length ? (
            !feed.error && (
              <Notice
                title="No titles found"
                body="Try another title or collection."
              />
            )
          ) : (
            <>
              <p className="meta screen-result-count">
                All providers ·{" "}
                {query
                  ? `Results for “${query}”`
                  : `${items.length} titles loaded`}
              </p>
              <ScreenTitleGrid key={feed.key} items={items} />
            </>
          )}
          {canBrowse && (
            <div className="screen-pagination" ref={sentinel}>
              {feed.loading && <p role="status">Loading more titles...</p>}
              {feed.hasMore || feed.warnings.length > 0 ? (
                <button
                  className="btn btn-ghost"
                  onClick={() => feed.loadMore(true)}
                  disabled={feed.loading && !feed.hasMore}
                >
                  {feed.warnings.length ? "Retry loading more" : "Load more"}
                </button>
              ) : !feed.loading && items.length > 0 ? (
                <p role="status">
                  {feed.capped
                    ? "Browsing limit reached. Search to narrow your results."
                    : "All available titles loaded"}
                </p>
              ) : null}
            </div>
          )}
        </>
      )}
      {!query && <ScreenShelves kind={kind} />}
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
    <section className="screen-source-notice" aria-label="Source availability">
      <CircleAlert
        className="screen-notice-icon"
        size={19}
        aria-hidden="true"
      />
      <div className="screen-notice-copy">
        <div role="status">
          <h3>
            {hasTitles
              ? "Some providers could not load"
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
          <Link className="btn btn-sm" to="/settings?section=connections">
            Open Connections
          </Link>
        )}
        <button className="btn btn-ghost btn-sm" onClick={retry}>
          {hasTitles ? "Retry unavailable providers" : "Retry"}
        </button>
      </div>
    </section>
  );
}
