import {
  useContinueShelf,
  ContinueShelfNotice,
  RemoveFromContinueButton,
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
  ArrowUpRight,
  Bookmark,
  RefreshCw,
  BookOpen,
  Clock3,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { bridge } from "@/lib/bridge";
import { ReaderImages } from "@/lib/reader-images";
import { CoverLookups } from "@/lib/cover-lookups";
import { MangaDiscoveryShelf, DiscoveryCard } from "./manga-discovery";
import { MediaCommand } from "../media/anime-command";
import { MangaDetailsPage } from "./manga-details";
import type {
  MangaBook,
  MangaBookmark,
  MangaDiscoveryTitle,
  MangaRecent,
  ReadingProgress,
} from "../../../../shared/manga";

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
const grid =
  "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6";

export function MangaLibrary({ renderReader }: { renderReader: OpenReader }) {
  const sources = useQuery({
    queryKey: ["manga", "sources"],
    queryFn: bridge.manga.sources,
    refetchInterval: (q) => (q.state.data?.length ? false : 2000),
  });
  const [params] = useSearchParams();
  const id = params.get("source") || params.get("bookSource") || "";
  return (
    <div
      className="mx-auto max-w-[1480px] px-6 py-8 lg:px-10"
      data-manga-library
    >
      {!params.has("book") && !params.has("catalogue") && (
        <header className="mb-7 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Manga</h1>
            <p className="mt-2 text-sm text-base-content/50">
              Pick up where you left off, or find a new series.
            </p>
          </div>
          <Link
            to="/extensions"
            title="Manage manga sources"
            aria-label="Manage manga sources"
            className="btn btn-ghost btn-sm btn-square"
          >
            <SlidersHorizontal className="size-4" />
          </Link>
        </header>
      )}
      {sources.error && (
        <p role="alert" className="mb-4 text-sm">
          Could not load sources: {errorText(sources.error)}
        </p>
      )}
      {sources.isPending ? (
        <p
          role="status"
          className="py-12 text-center text-sm text-base-content/50"
        >
          Loading your sources…
        </p>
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
  const parent = (
    location.state as {
      mangaParent?: "library" | "details" | "downloads";
    } | null
  )?.mangaParent;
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
    from?: "library" | "details",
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
      "library",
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
      "library",
    );
  };
  const { data: settings } = useSettings();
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
  ) => {
    const checked = isSaved(kind, source, value.id);
    return (
      <button
        className="manga-bookmark"
        aria-label={
          checked
            ? `Remove bookmark for ${value.title}`
            : `Bookmark ${value.title}`
        }
        aria-pressed={checked}
        disabled={saved.isPending || bookmark.isPending}
        title={checked ? "Remove bookmark" : "Bookmark manga"}
        onClick={() =>
          bookmark.mutate({ kind, source, id: value.id, value: !checked })
        }
      >
        <Bookmark className="size-4" fill={checked ? "currentColor" : "none"} />
      </button>
    );
  };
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
  const recentQueries = useQueries({
    queries: sources.map((source) => ({
      queryKey: ["manga", source.id, "recent"],
      queryFn: () => bridge.manga.recent(source.id),
      enabled: !bookId && !catalogueId,
      retry: false,
    })),
  });
  const recentEntries = recentQueries
    .flatMap((result, index) =>
      (result.data?.entries ?? []).map((entry) => ({
        ...entry,
        source: sources[index]!.id,
        sourceName: sources[index]!.name,
      })),
    )
    .filter(
      (entry) =>
        !continueShelf.hidden(
          { kind: "manga", source: entry.source, book: entry.book.id },
          Date.parse(entry.progress.updatedAt),
        ),
    )
    .sort(
      (a, b) =>
        Number(new Date(b.progress.updatedAt)) -
        Number(new Date(a.progress.updatedAt)),
    );
  const recent = {
    data: {
      entries: recentEntries,
      unreadable: recentQueries.reduce(
        (n, result) => n + (result.data?.unreadable ?? 0),
        0,
      ),
      truncated: recentQueries.some((result) => result.data?.truncated),
    },
    isPending:
      continueShelf.isPending ||
      (recentQueries.some((result) => result.isPending) &&
        !recentEntries.length),
    isFetching: recentQueries.some((result) => result.isFetching),
    error: recentQueries.find((result) => result.error)?.error,
    refetch: () => Promise.all(recentQueries.map((result) => result.refetch())),
  };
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
      <section
        aria-label="Reading sources"
        className="space-y-3 rounded-xl border border-base-content/10 p-4"
      >
        <h3 className="font-medium">Available reading sources</h3>
        <p className="text-sm text-base-content/55">
          Choose an edition from your installed extensions.
        </p>
        {matches.map((result, index) => (
          <div
            key={sources[index]!.id}
            className="flex flex-wrap items-center gap-3 text-sm"
          >
            <span>{sources[index]!.name}</span>
            {result.data ? (
              <button
                className="btn btn-sm btn-primary"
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
              <span role="status">Checking…</span>
            ) : result.error ? (
              <>
                <span role="alert">{errorText(result.error)}</span>
                <button
                  className="btn btn-sm"
                  onClick={() => void result.refetch()}
                >
                  Retry {sources[index]!.name}
                </button>
              </>
            ) : (
              <span className="text-base-content/55">No exact match</span>
            )}
          </div>
        ))}
      </section>
    ) : undefined;
  const backToLibrary = () => {
    setChoosingSource(false);
    if (parent === "library" || parent === "downloads") {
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
  let openedBook: ReactNode;
  if (viewingBook) {
    if (reading && activeBook.data && !choosingSource) {
      openedBook = renderReader(
        provider,
        activeBook.data,
        params.get("resume") === "1" ? backToLibrary : backToDetails,
        params.get("chapter") || undefined,
        params.get("resume") === "1"
          ? parent === "downloads"
            ? "Downloads"
            : "Library"
          : "Details",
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
            <p role="alert" className="manga-info">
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
  const shelves = (
    <>
      <div className="mb-8 flex flex-col overflow-hidden rounded-xl border border-base-content/10 bg-base-200/40 sm:flex-row sm:items-center">
        <span className="px-4 py-2 text-sm text-base-content/55">
          {sources.length ? (
            "Search manga"
          ) : (
            <Link to="/extensions">Add a manga source</Link>
          )}
        </span>
        <form
          className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            search(input.trim());
          }}
        >
          <Search className="size-4 shrink-0 text-base-content/40" />
          <input
            aria-label="Search manga"
            className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-base-content/35"
            placeholder={
              sources.length
                ? "Search manga or webtoons"
                : "Add a source to search"
            }
            disabled={!sources.length}
            maxLength={500}
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          {(input || query) && (
            <button
              type="button"
              className="btn btn-ghost btn-xs btn-square"
              aria-label="Clear manga search"
              onClick={clear}
            >
              <X className="size-4" />
            </button>
          )}
          <button
            className="btn btn-primary btn-sm"
            disabled={!sources.length || !input.trim()}
          >
            Search
          </button>
        </form>
      </div>
      <div
        className="mb-5 flex gap-2"
        role="group"
        aria-label="Manga library view"
      >
        <button
          className={`btn btn-sm ${pane === "browse" ? "btn-primary" : "btn-ghost"}`}
          aria-pressed={pane === "browse"}
          onClick={() => change({ view: null })}
        >
          Browse
        </button>
        <button
          className={`btn btn-sm ${pane === "bookmarks" ? "btn-primary" : "btn-ghost"}`}
          aria-pressed={pane === "bookmarks"}
          onClick={() => change({ view: "bookmarks" })}
        >
          Bookmarks{saved.data?.length ? ` (${saved.data.length})` : ""}
        </button>
      </div>
      {(saved.error || bookmark.error) && (
        <p role="alert" className="mb-4 text-sm">
          Bookmarks could not be updated.{" "}
          <button className="link" onClick={() => void saved.refetch()}>
            Retry
          </button>
        </p>
      )}
      {pane === "bookmarks" ? (
        <section aria-label="Manga bookmarks">
          <h2 className="mb-5 text-lg font-semibold">Bookmarked manga</h2>
          {saved.isPending ? (
            <CoverSkeletons />
          ) : !saved.data?.length ? (
            <EmptyShelf
              title="Keep your next read here"
              description="Bookmark a manga from its card or information page."
            />
          ) : (
            <div className={grid}>
              {[...saved.data]
                .sort((a, b) =>
                  settings?.appearance.mangaLibrarySort === "alphabetical"
                    ? a.book.title.localeCompare(b.book.title)
                    : b.savedAt.localeCompare(a.savedAt),
                )
                .map((entry) =>
                  entry.kind === "catalogue" ? (
                    <DiscoveryCard
                      provider={provider}
                      key={`catalogue:${entry.book.id}`}
                      title={{
                        id: Number(entry.book.id),
                        title: entry.book.title,
                        cover: entry.book.cover,
                        genres: [],
                        origin: null,
                        status: null,
                        score: null,
                      }}
                      images={images}
                      onSelect={() =>
                        openCatalogue({
                          id: Number(entry.book.id),
                          title: entry.book.title,
                          cover: entry.book.cover,
                          genres: [],
                          origin: null,
                          status: null,
                          score: null,
                        })
                      }
                      bookmarkControl={saveButton(
                        "catalogue",
                        "anilist",
                        entry.book,
                      )}
                    />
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
                      bookmarkControl={saveButton(
                        "source",
                        entry.source,
                        entry.book,
                      )}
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
              bookmarkControl={saveButton("source", source, value)}
            />
          )}
        />
      ) : (
        <>
          <section aria-label="Continue reading">
            <ContinueShelfNotice shelf={continueShelf} />
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <Clock3 className="size-4 text-base-content/40" />
                Continue reading
              </h2>
              {!!recent.data?.entries.length && (
                <span className="text-xs text-base-content/40">
                  {recent.data.entries.length} recently read
                </span>
              )}
            </div>
            {recent.error && (
              <div role="alert" className="mb-5 text-sm">
                Could not load recent reading: {errorText(recent.error)}{" "}
                <button className="link" onClick={() => void recent.refetch()}>
                  Retry
                </button>
              </div>
            )}
            {!sources.length ? (
              <p className="text-sm text-base-content/50">
                Connect a source to start reading.
              </p>
            ) : recent.isPending ? (
              <CoverSkeletons />
            ) : recent.data?.entries.length ? (
              <div className="grid auto-cols-[132px] grid-flow-col gap-4 overflow-x-auto pb-3">
                {recent.data.entries.map((entry) => (
                  <MangaCard
                    key={`${entry.source}:${entry.book.id}`}
                    sourceName={entry.sourceName}
                    book={entry.book}
                    progress={entry.progress}
                    onRemoveContinue={() =>
                      continueShelf.remove.mutate({
                        kind: "manga",
                        source: entry.source,
                        book: entry.book.id,
                      })
                    }
                    removingContinue={continueShelf.remove.isPending}
                    images={images}
                    provider={entry.source}
                    lookups={lookups}

                    onOpen={() => openBook(entry.book, entry.source, true)}
                    bookmarkControl={saveButton(
                      "source",
                      entry.source,
                      entry.book,
                    )}
                  />
                ))}
              </div>
            ) : (
              !recent.error && (
                <p className="rounded-xl border border-dashed border-base-content/10 px-4 py-5 text-sm text-base-content/45">
                  No titles to continue right now. Explore below, or search all
                  your sources above.
                </p>
              )
            )}
            {(!!recent.data?.unreadable || recent.data?.truncated) && (
              <p role="status" className="mt-5 text-xs text-base-content/50">
                Some saved entries could not be listed. Search the title to
                reopen it.
              </p>
            )}
          </section>
          <MangaDiscoveryShelf
            provider={provider}
            images={images}
            onSelect={openCatalogue}
            bookmarkControl={(title) =>
              saveButton("catalogue", "anilist", {
                id: String(title.id),
                title: title.title,
                cover: title.cover,
              })
            }
          />
        </>
      )}
    </>
  );
  return (
    <>
      {openedBook}
      {(visitedLibrary || !viewingBook) && (
        <div
          ref={library}
          hidden={viewingBook}
          onClickCapture={(event) => {
            const cover = (event.target as Element).closest<HTMLElement>(
              "[data-manga-cover]",
            );
            if (!cover) return;
            const shelf = cover.closest<HTMLElement>(".overflow-x-auto");
            coverReturn.current = {
              anchor: cover,
              top: cover.closest("main")?.scrollTop ?? window.scrollY,
              shelf,
              left: shelf?.scrollLeft ?? 0,
            };
          }}
        >
          {!viewingBook && (
            <div className="mb-4 flex justify-end">
              <MediaCommand kind="manga" onSearch={search} />
            </div>
          )}
          {shelves}
        </div>
      )}
    </>
  );
}

function MangaCard({
  book,
  progress,
  sourceName,
  images,
  provider,
  lookups,
  disabled,
  onOpen,
  bookmarkControl,
  onRemoveContinue,
  removingContinue,
}: {
  book: MangaBook;
  progress?: ReadingProgress;
  sourceName?: string;
  images: ReaderImages;
  provider: string;
  lookups: CoverLookups;
  disabled?: boolean;
  onOpen: () => void;
  bookmarkControl?: ReactNode;
  onRemoveContinue?: () => void;
  removingContinue?: boolean;
}) {
  const [issue, setIssue] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <div className="group relative min-w-0">
      <button
        className="group block w-full min-w-0 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-base-100 disabled:opacity-60"
        data-manga-cover
        aria-label={`${progress ? "Continue reading" : "Details for"} ${book.title}`}
        disabled={disabled}
        onClick={onOpen}
      >
        <div className="relative overflow-hidden rounded-xl border border-base-content/10 bg-base-200 shadow-sm transition-shadow duration-200 group-hover:shadow-xl">
          <CoverArt
            book={book}
            provider={provider}
            lookups={lookups}
            images={images}
            attempt={attempt}
            onIssue={setIssue}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          {progress && (
            <span className="absolute bottom-3 left-3 rounded-md bg-black/65 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-md">
              Page {progress.page + 1}
            </span>
          )}
          <span className="absolute bottom-3 right-3 flex size-7 translate-y-1 items-center justify-center rounded-full bg-white/90 text-black opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:opacity-100">
            <ArrowUpRight className="size-4" />
          </span>
        </div>
        <h3
          className="mt-3 line-clamp-2 text-[13px] font-medium leading-snug text-base-content/85 transition-colors group-hover:text-primary"
          title={book.title}
        >
          {book.title}
        </h3>
        {sourceName && (
          <p className="mt-1 text-xs text-base-content/55">{sourceName}</p>
        )}
        {progress && (
          <p className="mt-1 text-[11px] text-base-content/40">
            Last read{" "}
            {new Date(progress.updatedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
          </p>
        )}
      </button>
      {onRemoveContinue && (
        <RemoveFromContinueButton
          title={book.title}
          onClick={onRemoveContinue}
          disabled={removingContinue}
        />
      )}
      <MangaUnreadBadge provider={provider} bookId={book.id} />
      {bookmarkControl}
      {issue && (
        <button
          className="btn btn-sm btn-square absolute right-2 top-2 z-10 bg-base-100/90"
          aria-label={`Retry cover for ${book.title}`}
          title="Retry loading cover"
          onClick={() => {
            setIssue(false);
            setAttempt((old) => old + 1);
          }}
        >
          <RefreshCw className="size-4" />
        </button>
      )}
    </div>
  );
}
function CoverArt({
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
      className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.025]"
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
  const tones = [
    "from-slate-800 via-slate-900 to-neutral-950",
    "from-stone-700 via-stone-900 to-neutral-950",
    "from-zinc-700 via-zinc-900 to-neutral-950",
  ];
  const hash = Array.from(title).reduce(
    (value, letter) => (value + letter.codePointAt(0)!) % tones.length,
    0,
  );
  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-br p-5 text-center ${tones[hash]}`}
    >
      <BookOpen className="size-7 text-white/20" />
      {!loading && (
        <span className="line-clamp-3 text-lg font-medium leading-snug text-white/45">
          {title}
        </span>
      )}
      <span className="text-[10px] uppercase tracking-widest text-white/25">
        {loading
          ? "Loading cover…"
          : failed
            ? "Cover could not load"
            : "No cover available"}
      </span>
    </div>
  );
}
function EmptyShelf({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-base-content/10 px-6 py-16 text-center">
      <BookOpen className="mx-auto mb-4 size-8 text-base-content/20" />
      <h3 className="text-base font-medium">{title}</h3>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-base-content/45">
        {description}
      </p>
      {children}
    </div>
  );
}
function CoverSkeletons() {
  return (
    <div className={grid} aria-label="Loading manga" role="status">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index}>
          <div className="aspect-[2/3] animate-pulse rounded-xl bg-base-200" />
          <div className="mt-3 h-3 w-3/4 animate-pulse rounded bg-base-200" />
        </div>
      ))}
    </div>
  );
}
