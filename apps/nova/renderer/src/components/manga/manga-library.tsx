import {
  useContinueShelf,
  ContinueShelfNotice,
} from "@/lib/use-continue-shelf";
import { MangaSearchResults } from "./manga-search-results";
import {
  preferredMangaSource,
  rememberMangaSource,
} from "@/lib/manga-source-preference";
import type { InfiniteData } from "@tanstack/react-query";
import type { MangaSearchPage } from "../../../../shared/manga";
import { MangaUnreadBadge } from "../media/completion-badges";
import { useSettings } from "@/lib/queries";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Bookmark,
  RefreshCw,
  BookOpen,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { bridge } from "@/lib/bridge";
import { ReaderImages } from "@/lib/reader-images";
import { CoverLookups } from "@/lib/cover-lookups";
import { MoreMenu } from "@/components/ui/more-menu";
import {
  CoverSkeletons,
  DiscoveryCard,
  MangaDiscoveryShelf,
} from "./manga-discovery";
import { MangaFeature } from "./manga-feature";
import { MediaCommand } from "../media/anime-command";
import { AnimeCarousel } from "../media/anime-hub-cards";
import { MangaDetailsPage } from "./manga-details";
import { useMangaSources, useRecentManga } from "./use-recent-manga";
import type {
  MangaBook,
  MangaDiscoveryQuery,
  MangaDiscoveryTitle,
  MangaRecent,
  ReadingProgress,
} from "../../../../shared/manga";

import "../media/anime-workspace.css";
import "./manga.css";

type OpenReader = (
  provider: string,
  book: MangaBook,
  onBack: () => void,
  chapter?: string,
  backLabel?: string,
  onChangeSource?: () => void,
) => ReactNode;
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
/** Where Back leads, as the page that opened this title. */
type MangaParent = "home" | "library" | "manga" | "details" | "downloads";
const parentLabels: Partial<Record<MangaParent, string>> = {
  home: "Home",
  library: "Library",
  downloads: "Downloads",
};
const trendingQuery: MangaDiscoveryQuery = {
  sort: "trending",
  origin: "all",
  genre: "",
  status: "all",
  page: 1,
};
const FEATURED = 5;

export function MangaLibrary({ renderReader }: { renderReader: OpenReader }) {
  const sources = useMangaSources();
  const [params] = useSearchParams();
  const id = params.get("source") || params.get("bookSource") || "";
  return (
    <div data-manga-library>
      {sources.error && (
        <p role="alert" className="cine-notice manga-sources-error">
          Could not load sources: {errorText(sources.error)}
        </p>
      )}
      {sources.isPending ? (
        <div className="cine-page">
          <HeroSkeleton label="Loading your sources" />
        </div>
      ) : (
        <MangaShelf
          provider={id}
          sourceName={
            sources.data?.find((source) => source.id === id)?.name ||
            "Source unavailable"
          }
          renderReader={renderReader}
          sources={sources.data ?? []}
        />
      )}
    </div>
  );
}

function MangaShelf({
  provider,
  sources,
  sourceName,
  renderReader,
}: {
  provider: string;
  sources: { id: string; name: string }[];
  sourceName: string;
  renderReader: OpenReader;
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [choosingSource, setChoosingSource] = useState(false);
  const library = useRef<HTMLDivElement>(null);
  const [visitedLibrary, setVisitedLibrary] = useState(false);
  const coverReturn = useRef<{
    anchor: HTMLElement;
    top: number;
    shelf: HTMLElement | null;
    left: number;
  } | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const parent = (location.state as { mangaParent?: MangaParent } | null)
    ?.mangaParent;
  const [params, setParams] = useSearchParams();
  const [book, setBook] = useState<(MangaBook & { source: string }) | null>(
    null,
  );
  const cache = useQueryClient();
  const continueShelf = useContinueShelf();
  const chooseSource = () => {
    setChoosingSource(true);
    void cache.invalidateQueries({ queryKey: ["manga", "sources"] });
  };
  const bookId = params.get("book"),
    catalogueId = Number(params.get("catalogue") || 0);
  const reading = params.get("read") === "1";
  const viewingBook = !!(bookId || catalogueId);
  useLayoutEffect(() => {
    if (viewingBook) return;
    setVisitedLibrary(true);
    const saved = coverReturn.current;
    if (!saved) return;
    const main = library.current?.closest("main");
    if (main) main.scrollTop = saved.top;
    else window.scrollTo(0, saved.top);
    if (saved.shelf) saved.shelf.scrollLeft = saved.left;
    if (saved.anchor.isConnected) saved.anchor.focus({ preventScroll: true });
  }, [viewingBook]);
  useLayoutEffect(() => {
    if (!viewingBook || reading) return;
    const main =
      library.current?.closest("main") ?? document.querySelector("main");
    if (main) main.scrollTop = 0;
    else window.scrollTo(0, 0);
  }, [viewingBook, bookId, catalogueId, reading]);
  const pane = params.get("view") === "bookmarks" ? "bookmarks" : "browse";
  const change = (
    values: Record<string, string | null>,
    replace = false,
    from?: "manga" | "details",
  ) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values))
      if (value === null) next.delete(key);
      else next.set(key, value);
    setParams(next, {
      replace,
      state: from ? { mangaParent: from } : replace ? location.state : null,
    });
  };
  const openBook = (value: MangaBook, origin = provider, resume = false) => {
    setChoosingSource(false);
    setBook({ ...value, source: origin });
    change(
      {
        source: origin,
        bookSource: origin,
        book: value.id,
        title: value.title.slice(0, 500),
        catalogue: null,
        read: resume ? "1" : null,
        resume: resume ? "1" : null,
        chapter: null,
      },
      false,
      "manga",
    );
  };
  const openCatalogue = (value: MangaDiscoveryTitle) => {
    setChoosingSource(false);
    change(
      {
        source: preferredMangaSource(value.id, sources) || null,
        bookSource: null,
        catalogue: String(value.id),
        book: null,
        title: null,
        read: null,
        resume: null,
        chapter: null,
      },
      false,
      "manga",
    );
  };
  const settingsQuery = useSettings();
  const { data: settings } = settingsQuery;
  const [slide, setSlide] = useState(0);
  const adult = settings?.privacy.showAdultContent ?? false;
  const trending = useQuery({
    queryKey: ["manga-discovery", trendingQuery, adult],
    queryFn: () => bridge.manga.discover(trendingQuery),
    enabled: !!settings && !viewingBook,
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    retry: false,
  });
  const saved = useQuery({
    queryKey: ["manga-bookmarks"],
    queryFn: bridge.manga.bookmarks,
  });
  const bookmark = useMutation({
    mutationFn: ({
      kind,
      source,
      id,
      value,
    }: {
      kind: "source" | "catalogue";
      source: string;
      id: string;
      value: boolean;
    }) => bridge.manga.bookmark(kind, source, id, value),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["manga-bookmarks"] }),
  });
  const isSaved = (kind: "source" | "catalogue", source: string, id: string) =>
    !!saved.data?.some(
      (entry) =>
        entry.kind === kind && entry.source === source && entry.book.id === id,
    );
  const saveButton = (
    kind: "source" | "catalogue",
    source: string,
    value: MangaBook,
    className = "cine-card-more",
  ) => {
    const checked = isSaved(kind, source, value.id);
    return (
      <button
        type="button"
        className={className}
        aria-label={
          checked
            ? `Remove bookmark for ${value.title}`
            : `Bookmark ${value.title}`
        }
        aria-pressed={checked}
        disabled={saved.isPending || bookmark.isPending}
        title={checked ? "Remove bookmark" : "Bookmark"}
        onClick={() =>
          bookmark.mutate({ kind, source, id: value.id, value: !checked })
        }
      >
        <Bookmark
          size={className === "cine-round" ? 20 : 17}
          fill={checked ? "currentColor" : "none"}
          aria-hidden="true"
        />
      </button>
    );
  };
  const saveCatalogue = (title: MangaDiscoveryTitle, className?: string) =>
    saveButton(
      "catalogue",
      "anilist",
      { id: String(title.id), title: title.title, cover: title.cover },
      className,
    );
  const originProvider = params.get("bookSource") || provider;
  const activeBook = useQuery({
    queryKey: [
      "manga",
      provider,
      "resolved-book",
      catalogueId || null,
      originProvider,
      bookId,
      settings?.privacy.showAdultContent ?? false,
    ],
    queryFn: () =>
      bridge.manga.resolve(
        provider,
        catalogueId
          ? { kind: "catalogue", id: catalogueId }
          : {
              kind: "source",
              source: originProvider,
              id: bookId!,
              title: params.get("title") || undefined,
            },
      ),
    enabled: !!settings && !!provider && (!!bookId || !!catalogueId),
    initialData:
      !catalogueId &&
      originProvider === provider &&
      book?.source === provider &&
      book?.id === bookId
        ? book
        : undefined,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const preferred = catalogueId
    ? preferredMangaSource(catalogueId, sources)
    : "";
  useEffect(() => {
    if (catalogueId && !provider && !choosingSource && preferred)
      change({ source: preferred }, true);
  }, [catalogueId, provider, choosingSource, preferred]);
  const showSourceChoices =
    (!!catalogueId || !!bookId) &&
    (choosingSource ||
      !provider ||
      !sources.some((source) => source.id === provider) ||
      activeBook.isError ||
      (activeBook.isFetched && !activeBook.data));
  const [images] = useState(
    () => new ReaderImages((handle) => bridge.manga.image(handle)),
  );
  const [lookups] = useState(() => new CoverLookups());
  const [matchesLane] = useState(() => new CoverLookups());
  const lease = useRef(0);
  useEffect(() => {
    const current = ++lease.current;
    return () =>
      queueMicrotask(() => {
        if (lease.current === current) {
          images.dispose();
          lookups.dispose();
          matchesLane.dispose();
        }
      });
  }, [images, lookups, matchesLane]);
  const recent = useRecentManga(
    sources,
    continueShelf,
    !bookId && !catalogueId,
  );
  const matches = useQueries({
    queries: sources.map((source) => ({
      queryKey: [
        "manga",
        source.id,
        "resolved-book",
        catalogueId || null,
        bookId ? originProvider : source.id,
        bookId,
        settings?.privacy.showAdultContent ?? false,
      ],
      queryFn: ({ signal }) =>
        matchesLane.run(
          () =>
            bridge.manga.resolve(
              source.id,
              catalogueId
                ? { kind: "catalogue", id: catalogueId }
                : {
                    kind: "source",
                    source: originProvider,
                    id: bookId!,
                    title: params.get("title") || undefined,
                  },
            ),
          signal,
        ),
      enabled: !!settings && showSourceChoices,
      retry: false,
      staleTime: 5 * 60_000,
    })),
  });
  const sourceChoices =
    showSourceChoices && sources.length > 0 ? (
      <section aria-label="Reading sources" className="manga-sources">
        <h3>Choose where to read</h3>
        <p className="cine-quiet">
          Your installed sources are checked for this title.
        </p>
        {matches.map((result, index) => (
          <div key={sources[index]!.id} className="manga-source">
            <strong>{sources[index]!.name}</strong>
            {result.data ? (
              <button
                type="button"
                className="anime-subtle-button"
                onClick={() => {
                  const source = sources[index]!.id;
                  if (catalogueId) rememberMangaSource(catalogueId, source);
                  setChoosingSource(false);
                  change(
                    { source, read: "1", resume: null, chapter: null },
                    false,
                    "details",
                  );
                }}
              >
                Read with {sources[index]!.name}
              </button>
            ) : result.isPending ? (
              <span role="status" className="cine-quiet">
                Checking…
              </span>
            ) : result.error ? (
              <>
                <span role="alert">{errorText(result.error)}</span>
                <button
                  type="button"
                  className="anime-subtle-button"
                  onClick={() => void result.refetch()}
                >
                  Retry {sources[index]!.name}
                </button>
              </>
            ) : (
              <span className="cine-quiet">No exact match</span>
            )}
          </div>
        ))}
      </section>
    ) : undefined;
  const backToLibrary = () => {
    setChoosingSource(false);
    if (parent && parent !== "details") {
      void navigate(-1);
      return;
    }
    change(
      {
        book: null,
        bookSource: null,
        catalogue: null,
        title: null,
        read: null,
        chapter: null,
        resume: null,
      },
      true,
    );
  };
  const backToDetails = () => {
    if (parent === "details") void navigate(-1);
    else change({ read: null, chapter: null }, true);
  };
  const backLabel = (parent && parentLabels[parent]) ?? "Manga";
  let openedBook: ReactNode;
  if (viewingBook) {
    if (reading && activeBook.data && !choosingSource) {
      openedBook = renderReader(
        provider,
        activeBook.data,
        params.get("resume") === "1" ? backToLibrary : backToDetails,
        params.get("chapter") || undefined,
        params.get("resume") === "1" ? backLabel : "Details",
        () => {
          if (parent === "details") void navigate(-1);
          else change({ read: null, chapter: null, resume: null }, true);
          chooseSource();
        },
      );
    } else {
      const kind = bookId ? "source" : "catalogue",
        origin = bookId ? originProvider : "anilist",
        id = bookId || String(catalogueId);
      openedBook = (
        <>
          <MangaDetailsPage
            key={`${provider}:${id}`}
            provider={provider}
            sourceChoices={sourceChoices}
            onChooseSource={sources.length > 1 ? chooseSource : undefined}
            sourceName={sourceName}
            images={images}
            book={activeBook.data ?? undefined}
            catalogueId={bookId ? undefined : catalogueId}
            fallbackTitle={params.get("title") || undefined}
            resolving={!!provider && activeBook.isPending}
            resolutionError={
              activeBook.error ? errorText(activeBook.error) : undefined
            }
            onRetryResolution={() => void activeBook.refetch()}
            saved={isSaved(kind, origin, id)}
            saving={saved.isPending || bookmark.isPending}
            onBookmark={() =>
              bookmark.mutate({
                kind,
                source: origin,
                id,
                value: !isSaved(kind, origin, id),
              })
            }
            onBack={backToLibrary}
            backLabel={backLabel}
            onRead={(chapter) => {
              setChoosingSource(false);
              if (catalogueId) rememberMangaSource(catalogueId, provider);
              change(
                { read: "1", chapter: chapter || null, resume: null },
                false,
                "details",
              );
            }}
            onSearch={(title) => {
              search(title);
              backToLibrary();
            }}
          />
          {bookmark.error && (
            <p role="alert" className="cine-notice manga-sources-error">
              Bookmark could not be saved: {errorText(bookmark.error)}
            </p>
          )}
        </>
      );
    }
  }
  const search = (title: string) => {
    setInput(title);
    setQuery(title.trim());
    setRevision((n) => n + 1);
    if (pane === "bookmarks" && !viewingBook) change({ view: null });
  };
  const clear = () => {
    setInput("");
    setQuery("");
    void recent.refetch();
  };
  const trendingTitles = trending.data?.items ?? [];
  const featured = trendingTitles.slice(0, FEATURED);
  const alsoTrending = trendingTitles.slice(FEATURED);
  const browsing = pane === "browse" && !query;
  const showHero =
    browsing &&
    !settingsQuery.error &&
    (trending.isPending || featured.length > 0);
  const catalogueCard = (title: MangaDiscoveryTitle) => (
    <DiscoveryCard
      key={title.id}
      provider={provider}
      title={title}
      images={images}
      onSelect={() => openCatalogue(title)}
      bookmarkControl={saveCatalogue(title)}
    />
  );
  const shelves = (
    <>
      <div className="anime-bar">
        <nav className="anime-hub-tabs" aria-label="Manga library view">
          <button
            type="button"
            aria-current={pane === "browse" ? "page" : undefined}
            onClick={() => {
              if (query) clear();
              change({ view: null });
            }}
          >
            Discover
          </button>
          <button
            type="button"
            aria-current={pane === "bookmarks" ? "page" : undefined}
            onClick={() => change({ view: "bookmarks" })}
          >
            Bookmarks
            {!!saved.data?.length && <span>{saved.data.length}</span>}
          </button>
        </nav>
        <div className="anime-bar-tools">
          <form
            className="anime-hub-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              if (input.trim()) search(input.trim());
            }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Search manga"
              placeholder={
                sources.length ? "Search manga" : "Add a source to search"
              }
              disabled={!sources.length}
              maxLength={500}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            {(input || query) && (
              <button
                type="button"
                aria-label="Clear manga search"
                onClick={clear}
              >
                <X size={16} />
              </button>
            )}
            {!viewingBook && (
              <MediaCommand kind="manga" hint onSearch={search} />
            )}
          </form>
          <Link
            to="/extensions"
            className="cine-tool manga-manage"
            aria-label="Manage manga sources"
            title="Manage manga sources"
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
      {showHero ? (
        featured.length ? (
          <MangaFeature
            titles={featured}
            slide={slide}
            onSlide={setSlide}
            images={images}
            onOpen={openCatalogue}
            saveButton={(title) => saveCatalogue(title, "cine-round")}
          />
        ) : (
          <HeroSkeleton label="Loading featured manga" />
        )
      ) : (
        (pane === "bookmarks" || !query) && (
          <header className="cine-heading">
            <h1>{pane === "bookmarks" ? "Bookmarks" : "Manga"}</h1>
          </header>
        )
      )}
      <div className="cine-sections">
        {(saved.error || bookmark.error) && (
          <p role="alert" className="cine-notice">
            Bookmarks could not be updated.
            <button
              type="button"
              className="cine-link"
              onClick={() => void saved.refetch()}
            >
              Retry bookmarks
            </button>
          </p>
        )}
        {!sources.length && (
          <p role="status" className="cine-notice">
            Add a manga source to start reading. You can still browse and
            bookmark titles.
            <Link className="cine-link" to="/extensions">
              Manage extensions
            </Link>
          </p>
        )}
        {pane === "bookmarks" ? (
          <section aria-label="Manga bookmarks">
            {saved.isPending ? (
              <CoverSkeletons />
            ) : !saved.data?.length ? (
              <div className="anime-hub-empty">
                <h2>Keep your next read here</h2>
                <p>
                  Bookmark a manga from its cover or its page and it waits for
                  you here.
                </p>
              </div>
            ) : (
              <div className="anime-grid">
                {[...saved.data]
                  .sort((a, b) =>
                    settings?.appearance.mangaLibrarySort === "alphabetical"
                      ? a.book.title.localeCompare(b.book.title)
                      : b.savedAt.localeCompare(a.savedAt),
                  )
                  .map((entry) =>
                    entry.kind === "catalogue" ? (
                      catalogueCard({
                        id: Number(entry.book.id),
                        title: entry.book.title,
                        cover: entry.book.cover,
                        genres: [],
                        origin: null,
                        status: null,
                        score: null,
                      })
                    ) : (
                      <MangaCard
                        key={`${entry.source}:${entry.book.id}`}
                        sourceName={
                          sources.find((source) => source.id === entry.source)
                            ?.name ?? entry.source
                        }
                        book={entry.book}
                        images={images}
                        provider={entry.source}
                        lookups={lookups}
                        onOpen={() => openBook(entry.book, entry.source)}
                        control={saveButton("source", entry.source, entry.book)}
                      />
                    ),
                  )}
              </div>
            )}
          </section>
        ) : query ? (
          <MangaSearchResults
            key={`${query}:${sources.map((source) => source.id).join(",")}`}
            sources={sources}
            query={query}
            revision={revision}
            renderBook={(value, source) => (
              <MangaCard
                book={value}
                images={images}
                provider={source}
                lookups={lookups}
                onOpen={() => openBook(value, source)}
                control={saveButton("source", source, value)}
              />
            )}
          />
        ) : (
          <>
            <ContinueShelfNotice shelf={continueShelf} />
            {recent.error && (
              <p role="alert" className="cine-notice">
                Could not load recent reading: {errorText(recent.error)}
                <button
                  type="button"
                  className="cine-link"
                  onClick={() => void recent.refetch()}
                >
                  Retry
                </button>
              </p>
            )}
            {recent.data.entries.length > 0 && (
              <AnimeCarousel id="manga-continue" title="Continue reading">
                {recent.data.entries.map((entry) => (
                  <MangaCard
                    key={`${entry.source}:${entry.book.id}`}
                    sourceName={
                      sources.length > 1 ? entry.sourceName : undefined
                    }
                    book={entry.book}
                    progress={entry.progress}
                    images={images}
                    provider={entry.source}
                    lookups={lookups}
                    onOpen={() => openBook(entry.book, entry.source, true)}
                    onDetails={() => openBook(entry.book, entry.source)}
                    control={
                      <MoreMenu
                        label={`More for ${entry.book.title}`}
                        className="cine-card-more"
                      >
                        <button
                          type="button"
                          data-close
                          data-manga-cover
                          onClick={() => openBook(entry.book, entry.source)}
                        >
                          <BookOpen size={16} aria-hidden="true" />
                          Open details
                        </button>
                        <button
                          type="button"
                          data-close
                          disabled={saved.isPending || bookmark.isPending}
                          onClick={() =>
                            bookmark.mutate({
                              kind: "source",
                              source: entry.source,
                              id: entry.book.id,
                              value: !isSaved(
                                "source",
                                entry.source,
                                entry.book.id,
                              ),
                            })
                          }
                        >
                          <Bookmark size={16} aria-hidden="true" />
                          {isSaved("source", entry.source, entry.book.id)
                            ? "Remove bookmark"
                            : "Bookmark"}
                        </button>
                        <button
                          type="button"
                          data-close
                          aria-label={`Remove ${entry.book.title} from Continue`}
                          disabled={continueShelf.remove.isPending}
                          onClick={() =>
                            continueShelf.remove.mutate({
                              kind: "manga",
                              source: entry.source,
                              book: entry.book.id,
                            })
                          }
                        >
                          <Trash2 size={16} aria-hidden="true" />
                          Remove from this row
                        </button>
                      </MoreMenu>
                    }
                  />
                ))}
              </AnimeCarousel>
            )}
            {(!!recent.data.unreadable || recent.data.truncated) && (
              <p role="status" className="cine-quiet">
                Some saved entries could not be listed. Search the title to
                reopen it.
              </p>
            )}
            {alsoTrending.length > 3 && (
              <AnimeCarousel id="manga-trending" title="Trending now">
                {alsoTrending.map(catalogueCard)}
              </AnimeCarousel>
            )}
            <MangaDiscoveryShelf renderTitle={catalogueCard} />
          </>
        )}
      </div>
    </>
  );
  return (
    <>
      {openedBook}
      {(visitedLibrary || !viewingBook) && (
        <div
          ref={library}
          className="cine-page anime-workspace manga-page"
          data-hero={showHero || undefined}
          hidden={viewingBook}
          onClickCapture={(event) => {
            const cover = (event.target as Element).closest<HTMLElement>(
              "[data-manga-cover]",
            );
            if (!cover) return;
            const shelf = cover.closest<HTMLElement>("[data-screen-shelf]");
            coverReturn.current = {
              anchor: cover,
              top: cover.closest("main")?.scrollTop ?? window.scrollY,
              shelf,
              left: shelf?.scrollLeft ?? 0,
            };
          }}
        >
          {shelves}
        </div>
      )}
    </>
  );
}

function HeroSkeleton({ label }: { label: string }) {
  return (
    <section className="cine-hero" data-art="none">
      <div
        className="cine-hero-body cine-hero-loading"
        role="status"
        aria-label={label}
      >
        <span />
        <span />
        <span />
      </div>
    </section>
  );
}

export function MangaCard({
  book,
  progress,
  sourceName,
  images,
  provider,
  lookups,
  onOpen,
  onDetails = onOpen,
  control,
}: {
  book: MangaBook;
  progress?: ReadingProgress;
  sourceName?: string;
  images: ReaderImages;
  provider: string;
  lookups: CoverLookups;
  /** What the cover does: resume when there is progress, else open details. */
  onOpen: () => void;
  onDetails?: () => void;
  /** The button in the corner of the cover. */
  control?: ReactNode;
}) {
  const [issue, setIssue] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <article className="cine-poster">
      <div className="cine-pic">
        <button
          type="button"
          className="manga-cover"
          data-manga-cover
          aria-label={`${progress ? "Continue reading" : "Details for"} ${book.title}`}
          onClick={onOpen}
        >
          <CoverArt
            book={book}
            provider={provider}
            lookups={lookups}
            images={images}
            attempt={attempt}
            onIssue={setIssue}
          />
          {progress && (
            <span className="cine-card-glyph" aria-hidden="true">
              <BookOpen size={24} />
            </span>
          )}
        </button>
        {control}
        {issue && (
          <button
            type="button"
            className="cine-card-more manga-retry"
            aria-label={`Retry cover for ${book.title}`}
            title="Retry loading cover"
            onClick={() => {
              setIssue(false);
              setAttempt((old) => old + 1);
            }}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <button
        type="button"
        className="cine-card-name manga-name"
        data-manga-cover
        title={book.title}
        onClick={onDetails}
      >
        {book.title}
      </button>
      {progress && (
        <p className="cine-card-detail">
          Page {progress.page + 1},{" "}
          {new Date(progress.updatedAt).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          })}
        </p>
      )}
      {sourceName && <p className="cine-card-detail">{sourceName}</p>}
      <MangaUnreadBadge provider={provider} bookId={book.id} />
    </article>
  );
}
export function CoverArt({
  book,
  provider,
  lookups,
  images,
  attempt,
  onIssue,
}: {
  book: MangaBook;
  provider: string;
  lookups: CoverLookups;
  images: ReaderImages;
  attempt: number;
  onIssue: (issue: boolean) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!!entry?.isIntersecting),
      { rootMargin: "200px" },
    );
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  const metadata = useQuery({
    queryKey: ["manga-cover-book", provider, book.id, attempt],
    queryFn: ({ signal }) =>
      lookups.run(
        () => bridge.manga.cover(provider, book.id, attempt > 0),
        signal,
      ),
    enabled: visible && (!book.cover || attempt > 0),
    staleTime: Infinity,
    gcTime: 300_000,
    retry: false,
    retryOnMount: false,
  });
  const handle = metadata.data?.cover ?? book.cover;
  const cache = useQueryClient();
  useEffect(() => {
    const resolved = metadata.data;
    if (!resolved?.cover || resolved.cover === book.cover) return;
    cache.setQueriesData<MangaBook[]>(
      { queryKey: ["manga", provider, "search"] },
      (rows) => rows?.map((row) => (row.id === book.id ? resolved : row)),
    );
    cache.setQueriesData<InfiniteData<MangaSearchPage>>(
      { queryKey: ["manga", provider, "search-pages"] },
      (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.map((row) =>
                  row.id === book.id ? resolved : row,
                ),
              })),
            }
          : data,
    );
    cache.setQueryData<MangaRecent>(["manga", provider, "recent"], (recent) =>
      recent
        ? {
            ...recent,
            entries: recent.entries.map((entry) =>
              entry.book.id === book.id ? { ...entry, book: resolved } : entry,
            ),
          }
        : recent,
    );
  }, [metadata.data, book.id, book.cover, provider, cache]);
  useEffect(() => setFailed(false), [handle, attempt]);
  const issue = failed || !!metadata.error || (metadata.isSuccess && !handle);
  useEffect(() => onIssue(issue), [issue, onIssue]);
  const loading =
    !issue && (!!handle || metadata.isPending || metadata.isFetching);
  return (
    <div ref={element} className="relative aspect-[2/3] overflow-hidden">
      <CoverFallback
        title={book.title}
        loading={loading}
        failed={failed || !!metadata.error}
      />
      {handle && visible && !failed && (
        <CoverImage
          key={handle}
          handle={handle}
          title={book.title}
          images={images}
          onFailed={fail}
        />
      )}
    </div>
  );
}
function CoverImage({
  handle,
  title,
  images,
  onFailed,
}: {
  handle: string;
  title: string;
  images: ReaderImages;
  onFailed: () => void;
}) {
  const cover = useQuery({
    queryKey: ["manga-cover", handle],
    queryFn: () => images.load(handle),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (cover.error) onFailed();
  }, [cover.error, onFailed]);
  if (!cover.data) return null;
  return (
    <img
      src={cover.data}
      alt={`Cover of ${title}`}
      decoding="async"
      className="absolute inset-0 h-full w-full object-cover"
      onError={onFailed}
    />
  );
}
function CoverFallback({
  title,
  loading,
  failed,
}: {
  title: string;
  loading: boolean;
  failed: boolean;
}) {
  return (
    <span aria-hidden="true" className="manga-blank">
      <BookOpen size={24} />
      {!loading && <strong>{title}</strong>}
      <small>
        {loading
          ? "Loading cover…"
          : failed
            ? "Cover could not load"
            : "No cover available"}
      </small>
    </span>
  );
}
