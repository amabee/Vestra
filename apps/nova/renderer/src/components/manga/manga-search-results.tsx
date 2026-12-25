import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { bridge } from "@/lib/bridge";
import { CoverSkeletons } from "./manga-discovery";
import type { MangaBook, MangaSearchPage } from "../../../../shared/manga";
type Source = { id: string; name: string };
type Feed = {
  data?: InfiniteData<MangaSearchPage>;
  fetching: boolean;
  more: boolean;
  error: Error | null;
  next: () => Promise<unknown>;
  retry: () => Promise<unknown>;
  refresh: () => Promise<unknown>;
};
export function nextMangaPage(last: MangaSearchPage, pages: MangaSearchPage[]) {
  if (!last.hasMore || !last.items.length) return undefined;
  const seen = new Set(
    pages.slice(0, -1).flatMap((page) => page.items.map((book) => book.id)),
  );
  if (pages.length > 1 && last.items.every((book) => seen.has(book.id)))
    return undefined;
  return last.page + 1;
}
function SourceFeed({
  source,
  query,
  onChange,
}: {
  source: Source;
  query: string;
  onChange: (id: string, feed: Feed) => void;
}) {
  const result = useInfiniteQuery({
    queryKey: ["manga", source.id, "search-pages", query],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      bridge.manga.searchPage(source.id, query, pageParam),
    getNextPageParam: nextMangaPage,
    staleTime: 300000,
    retry: false,
  });
  const feed = useMemo(
    () => ({
      data: result.data,
      fetching: result.isFetching,
      more: result.hasNextPage,
      error: result.error,
      next: () => result.fetchNextPage({ cancelRefetch: false }),
      retry: result.data ? result.fetchNextPage : result.refetch,
      refresh: result.refetch,
    }),
    [
      result.data,
      result.isFetching,
      result.hasNextPage,
      result.error,
      result.fetchNextPage,
      result.refetch,
    ],
  );
  useEffect(() => onChange(source.id, feed), [source.id, feed, onChange]);
  return null;
}
export function MangaSearchResults({
  sources,
  query,
  revision,
  renderBook,
}: {
  sources: Source[];
  query: string;
  revision: number;
  renderBook: (book: MangaBook, source: string) => ReactNode;
}) {
  const [feeds, setFeeds] = useState<Record<string, Feed>>({}),
    [visible, setVisible] = useState(48);
  const sentinel = useRef<HTMLDivElement>(null);
  const update = useCallback(
    (id: string, feed: Feed) =>
      setFeeds((old) => (old[id] === feed ? old : { ...old, [id]: feed })),
    [],
  );
  const rows = sources.flatMap((source) => {
    const seen = new Set<string>();
    return (feeds[source.id]?.data?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((book) => {
        if (seen.has(book.id)) return false;
        seen.add(book.id);
        return true;
      })
      .map((book) => ({ book, source: source.id }));
  });
  const fetching = sources.some(
    (source) => !feeds[source.id] || feeds[source.id]!.fetching,
  );
  const failures = sources.filter((source) => feeds[source.id]?.error);
  const more = sources.some(
    (source) => feeds[source.id]?.more && !feeds[source.id]?.error,
  );
  const load = useCallback(() => {
    if (fetching) return;
    if (visible < rows.length) setVisible((n) => n + 48);
    else
      for (const source of sources) {
        const feed = feeds[source.id];
        if (feed?.more && !feed.error) void feed.next();
      }
  }, [feeds, fetching, rows.length, sources, visible]);
  useEffect(() => {
    const element = sentinel.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) load();
      },
      { rootMargin: "600px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [load]);
  const previous = useRef(revision);
  useEffect(() => {
    if (previous.current === revision) return;
    previous.current = revision;
    for (const feed of Object.values(feeds)) void feed.refresh();
  }, [revision, feeds]);
  return (
    <section aria-label="Manga search results">
      {sources.map((source) => (
        <SourceFeed
          key={source.id}
          source={source}
          query={query}
          onChange={update}
        />
      ))}
      <header className="manga-results-head">
        <h1>Results for “{query}”</h1>
        <span className="cine-quiet">
          {rows.length} loaded{fetching ? ", still looking…" : ""}
        </span>
      </header>
      {!!failures.length && (
        <details className="cine-notice manga-failures">
          <summary>Some results could not be loaded</summary>
          {failures.map((source) => (
            <p key={source.id}>
              {source.name}: {feeds[source.id]!.error!.message}{" "}
              <button
                type="button"
                className="cine-link"
                onClick={() => void feeds[source.id]!.retry()}
              >
                Retry search
              </button>
            </p>
          ))}
        </details>
      )}
      {!rows.length && !fetching && (
        <div
          role={failures.length ? "alert" : "status"}
          className="anime-hub-empty"
        >
          <p>
            {failures.length
              ? "Search could not be completed. You can retry the failed requests above."
              : "No matches this time. Try an alternate title."}
          </p>
        </div>
      )}
      {!rows.length && fetching && <CoverSkeletons />}
      <div className="anime-grid">
        {rows.slice(0, visible).map((row) => (
          <div key={`${row.source}:${row.book.id}`}>
            {renderBook(row.book, row.source)}
          </div>
        ))}
      </div>
      <div ref={sentinel} data-manga-search-sentinel className="h-1" />
      {fetching ? (
        <p role="status" className="cine-quiet manga-results-end">
          Loading manga…
        </p>
      ) : visible < rows.length || more ? (
        <button
          type="button"
          className="anime-subtle-button mt-4"
          onClick={load}
        >
          Load more results
        </button>
      ) : rows.length > 0 ? (
        <p className="cine-quiet manga-results-end">
          {failures.length
            ? "More results may be available. Retry failed requests above."
            : "You’ve reached the available results."}
        </p>
      ) : null}
    </section>
  );
}
