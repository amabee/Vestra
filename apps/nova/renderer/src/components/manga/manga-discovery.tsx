import { useSettings } from "@/lib/queries";
import { MangaUnreadBadge } from "../media/completion-badges";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Star,
  X,
} from "lucide-react";
import "./manga.css";
import { bridge } from "@/lib/bridge";
import type { ReaderImages } from "@/lib/reader-images";
import type {
  MangaDiscoveryPage,
  MangaDiscoveryQuery,
  MangaDiscoveryTitle,
} from "../../../../shared/manga";

const defaults: MangaDiscoveryQuery = {
  sort: "popular",
  origin: "all",
  genre: "",
  status: "all",
  page: 1,
};
const headings = {
  popular: "Popular manga",
  trending: "Trending now",
  score: "Top rated",
  newest: "Newest releases",
};
export function MangaDiscoveryShelf({
  renderTitle,
}: {
  renderTitle: (title: MangaDiscoveryTitle) => ReactNode;
}) {
  const settingsQuery = useSettings();
  const { data: settings } = settingsQuery;
  const [filters, setFilters] = useState(defaults);
  const [requested, setRequested] = useState(defaults);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => setRequested(filters), 180);
    return () => clearTimeout(timer);
  }, [filters]);
  const changing = requested !== filters;
  const knownGenres = useRef<string[]>([]);
  const catalogue = useQuery({
    queryKey: [
      "manga-discovery",
      requested,
      settings?.privacy.showAdultContent ?? false,
    ],
    queryFn: () => bridge.manga.discover(requested),
    enabled: !!settings,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    retry: false,
  });
  useEffect(() => {
    if (catalogue.data) knownGenres.current = catalogue.data.genres;
  }, [catalogue.data]);
  const patch = (value: Partial<MangaDiscoveryQuery>) =>
    setFilters((old) => ({ ...old, ...value, page: 1 }));
  const filtered =
    filters.origin !== "all" ||
    !!filters.genre ||
    filters.status !== "all" ||
    filters.sort !== "popular";
  return (
    <section
      ref={section}
      className="manga-discovery"
      aria-label="Discover manga"
    >
      <div className="cine-section-head">
        <h2>{headings[filters.sort]}</h2>
        <p className="cine-quiet">From AniList</p>
        <div className="cine-section-tools">
          <select
            aria-label="Catalogue sort"
            value={filters.sort}
            onChange={(event) =>
              patch({ sort: event.target.value as MangaDiscoveryQuery["sort"] })
            }
          >
            <option value="popular">Popular</option>
            <option value="trending">Trending</option>
            <option value="score">Top rated</option>
            <option value="newest">Newest</option>
          </select>
          <select
            aria-label="Manga origin"
            value={filters.origin}
            onChange={(event) =>
              patch({
                origin: event.target.value as MangaDiscoveryQuery["origin"],
              })
            }
          >
            <option value="all">All origins</option>
            <option value="JP">Manga · Japan</option>
            <option value="KR">Manhwa · Korea</option>
            <option value="CN">Manhua · China</option>
          </select>
          <select
            aria-label="Manga genre"
            value={filters.genre}
            onChange={(event) => patch({ genre: event.target.value })}
          >
            <option value="">All genres</option>
            {(catalogue.data?.genres ?? knownGenres.current).map((genre) => (
              <option key={genre} value={genre}>
                {genre}
              </option>
            ))}
          </select>
          <select
            aria-label="Manga publication status"
            value={filters.status}
            onChange={(event) =>
              patch({
                status: event.target.value as MangaDiscoveryQuery["status"],
              })
            }
          >
            <option value="all">Any status</option>
            <option value="RELEASING">Ongoing</option>
            <option value="FINISHED">Completed</option>
          </select>
          {filtered && (
            <button
              type="button"
              className="anime-subtle-button"
              onClick={() => setFilters(defaults)}
            >
              <X size={15} aria-hidden="true" />
              Reset
            </button>
          )}
          <button
            type="button"
            className="cine-tool"
            aria-label="Refresh manga discovery"
            title="Refresh catalogue"
            disabled={catalogue.isFetching || changing}
            onClick={() => void catalogue.refetch()}
          >
            <RefreshCw
              size={17}
              aria-hidden="true"
              className={catalogue.isFetching ? "animate-spin" : ""}
            />
          </button>
        </div>
      </div>
      {catalogue.data?.stale && (
        <p role="status" className="cine-quiet">
          Showing a saved catalogue while AniList is unavailable.
        </p>
      )}
      {settingsQuery.error ? (
        <div role="alert" className="anime-hub-empty">
          <p>
            Discovery settings could not be loaded:{" "}
            {settingsQuery.error.message}
          </p>
          <button type="button" onClick={() => void settingsQuery.refetch()}>
            Retry settings
          </button>
        </div>
      ) : catalogue.isPending || changing ? (
        <CoverSkeletons label="Loading discovery" />
      ) : catalogue.error ? (
        <div role="alert" className="anime-hub-empty">
          <p>
            {catalogue.error instanceof Error
              ? catalogue.error.message
              : "Could not load the catalogue."}
          </p>
          <button type="button" onClick={() => void catalogue.refetch()}>
            Try again
          </button>
        </div>
      ) : !catalogue.data?.items.length ? (
        <div className="anime-hub-empty">
          <p>No titles match these filters. Try another genre or origin.</p>
        </div>
      ) : (
        <>
          <div className="anime-grid">
            {catalogue.data.items.map(renderTitle)}
          </div>
          <div className="anime-discovery-pagination">
            <button
              type="button"
              disabled={filters.page === 1 || catalogue.isFetching}
              onClick={() => {
                setFilters((old) => ({ ...old, page: old.page - 1 }));
                section.current?.scrollIntoView({ block: "start" });
              }}
            >
              <ChevronLeft className="size-4" />
              Previous
            </button>
            <span className="cine-quiet tabular-nums">Page {filters.page}</span>
            <button
              type="button"
              disabled={
                !catalogue.data.hasNextPage ||
                filters.page >= 100 ||
                catalogue.isFetching
              }
              onClick={() => {
                setFilters((old) => ({ ...old, page: old.page + 1 }));
                section.current?.scrollIntoView({ block: "start" });
              }}
            >
              Next
              <ChevronRight className="size-4" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function DiscoveryCard({
  provider = "",
  title,
  images,
  onSelect,
  bookmarkControl,
}: {
  title: MangaDiscoveryTitle;
  images: ReaderImages;
  onSelect: () => void;
  bookmarkControl?: ReactNode;
  provider?: string;
}) {
  const [issue, setIssue] = useState(false),
    [retrying, setRetrying] = useState(false);
  const [handle, setHandle] = useState(title.cover);
  const cache = useQueryClient();
  const { data: settings } = useSettings();
  useEffect(() => {
    setHandle(title.cover);
    setIssue(false);
  }, [title.cover]);
  const retry = async () => {
    setRetrying(true);
    try {
      const cover = await bridge.manga.catalogueCover(title.id);
      setHandle(cover);
      setIssue(false);
      cache.setQueriesData<MangaDiscoveryPage>(
        { queryKey: ["manga-discovery"] },
        (data) =>
          data
            ? {
                ...data,
                items: data.items.map((row) =>
                  row.id === title.id ? { ...row, cover } : row,
                ),
              }
            : data,
      );
    } catch {
      setIssue(true);
    } finally {
      setRetrying(false);
    }
  };
  const facts = [
    title.origin === "KR"
      ? "Manhwa"
      : title.origin === "CN"
        ? "Manhua"
        : "Manga",
    title.genres[0],
  ].filter(Boolean);
  return (
    <article className="cine-poster">
      <div className="cine-pic">
        <button
          type="button"
          className="manga-cover"
          data-manga-cover
          aria-label={`Details for ${title.title}`}
          onClick={onSelect}
        >
          <DiscoveryCover
            key={handle}
            title={title.title}
            handle={handle}
            images={images}
            onIssue={setIssue}
          />
        </button>
        {bookmarkControl}
        {issue && (
          <button
            type="button"
            className="cine-card-more manga-retry"
            aria-label={`Retry discovery cover for ${title.title}`}
            title="Retry cover"
            disabled={retrying}
            onClick={() => void retry()}
          >
            <RefreshCw
              size={16}
              aria-hidden="true"
              className={retrying ? "animate-spin" : ""}
            />
          </button>
        )}
      </div>
      <button
        type="button"
        className="cine-card-name manga-name"
        data-manga-cover
        title={title.title}
        onClick={onSelect}
      >
        {title.title}
      </button>
      <p className="cine-card-detail manga-detail">
        <span>{facts.join(", ")}</span>
        {title.score !== null && !settings?.privacy.hideAudienceScores && (
          <span title="Average score on AniList">
            <Star size={13} fill="currentColor" aria-hidden="true" />
            <span className="sr-only">Score </span>
            {(title.score / 10).toFixed(1)}
          </span>
        )}
      </p>
      <MangaUnreadBadge
        provider={provider}
        bookId={String(title.id)}
        catalogue
      />
    </article>
  );
}
export function DiscoveryCover({
  title,
  handle,
  images,
  onIssue,
}: {
  title: string;
  handle?: string;
  images: ReaderImages;
  onIssue: (issue: boolean) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!!entry?.isIntersecting),
      { rootMargin: "300px" },
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  const cover = useQuery({
    queryKey: ["manga-cover", handle],
    queryFn: () => images.load(handle!),
    enabled: !!handle && visible,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const issue = failed || !!cover.error;
  useEffect(() => onIssue(issue), [issue, onIssue]);
  return (
    <div ref={element} className="relative aspect-[2/3] overflow-hidden">
      <span className="manga-blank" aria-hidden="true">
        <BookOpen size={24} />
        <small>
          {issue
            ? "Cover could not load"
            : handle
              ? "Loading cover…"
              : "No cover available"}
        </small>
      </span>
      {cover.data && !failed && (
        <img
          src={cover.data}
          alt={`Cover of ${title}`}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
export function CoverSkeletons({
  label = "Loading manga",
}: {
  label?: string;
}) {
  return (
    <div className="anime-grid" aria-label={label} role="status">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="anime-tile-skeleton">
          <span />
          <i />
        </div>
      ))}
    </div>
  );
}
