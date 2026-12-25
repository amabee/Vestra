import { PluginToolDialog } from "../plugins/PluginToolDialog";
import { MediaBanner, MediaPageBackground } from "../media/media-banner";
import { AniListListControl } from "../media/anilist-list-control";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { MangaUnreadBadge } from "../media/completion-badges";
import { useSettings } from "@/lib/queries";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  BookOpen,
  Download,
  Bookmark,
  ChevronRight,
  Search,
  ListFilter,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";
import type { ReaderImages } from "@/lib/reader-images";
import { chapterSequence } from "@/lib/manga-reader";
import { OFFLINE_MANGA_SOURCE } from "../../../../shared/offline-downloads";
import type { MangaBook } from "../../../../shared/manga";
import "./manga-details.css";

type Shared = {
  provider: string;
  sourceChoices?: ReactNode;
  onChooseSource?: () => void;
  sourceName: string;
  images: ReaderImages;
  saved: boolean;
  saving: boolean;
  onBookmark: () => void;
  onBack: () => void;
  onRead: (chapter?: string) => void;
  onSearch: (title: string) => void;
  fallbackTitle?: string;
  resolving: boolean;
  resolutionError?: string;
  onRetryResolution: () => void;
};
export function MangaDetailsPage({
  book,
  catalogueId,
  ...props
}: Shared & { book?: MangaBook; catalogueId?: number }) {
  const cache = useQueryClient();
  const { data: settings } = useSettings();
  const download = useMutation({
    mutationFn: bridge.manga.downloadChapter,
    retry: false,
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["offline-downloads"] });
      void cache.invalidateQueries({ queryKey: ["manga", "sources"] });
    },
  });
  const mark = useMutation({
    mutationFn: (read: boolean) =>
      bridge.manga.markChapters(props.provider, book!.id, read),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["manga-unread"] }),
  });
  const info = useQuery({
    queryKey: catalogueId
      ? ["manga-info", catalogueId, settings?.privacy.showAdultContent ?? false]
      : [
          "manga-info",
          props.provider,
          book?.id,
          settings?.privacy.showAdultContent ?? false,
        ],
    queryFn: () =>
      catalogueId
        ? bridge.manga.details(catalogueId)
        : bridge.manga.info(props.provider, book!.id),
    enabled: !!settings && (!!catalogueId || !!book),
    staleTime: 60 * 60_000,
    retry: false,
  });
  const chapters = useQuery({
    queryKey: ["manga", props.provider, book?.id, "chapters"],
    queryFn: () => bridge.manga.chapters(props.provider, book!.id),
    enabled: !!book,
    staleTime: 30_000,
    retry: false,
  });
  useEffect(() => {
    if (chapters.data)
      void cache.invalidateQueries({ queryKey: ["manga-unread"] });
  }, [chapters.data, cache]);
  const progress = useQuery({
    queryKey: ["manga", props.provider, book?.id, "progress"],
    queryFn: () => bridge.manga.progress(props.provider, book!.id),
    enabled: !!book,
    retry: false,
  });
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(50);
  const data = info.data;
  const mangaId = catalogueId ?? data?.id;
  const mangaToolsMenu = useRef<HTMLDetailsElement>(null);
  const mangaToolsButton = useRef<HTMLElement>(null);
  const [selectedTool, setSelectedTool] = useState<{
    id: string;
    panelId: string;
    label: string;
    mangaId: number;
  } | null>(null);
  const plugins = useQuery({
    queryKey: ["plugins"],
    queryFn: () => bridge.plugins.list(),
    enabled: !!mangaId,
  });
  const mangaTools = mangaId
    ? (plugins.data?.flatMap((plugin) =>
        plugin.panels
          .filter((panel) => panel.context === "anilist-manga")
          .map((panel) => ({ plugin: plugin.id, panel })),
      ) ?? [])
    : [];
  const title =
    data?.title || book?.title || props.fallbackTitle || "Manga information";
  const [newest, setNewest] = useState(false);
  const artwork = useQuery({
    queryKey: ["manga", props.provider, book?.id, "details-cover"],
    queryFn: () => bridge.manga.cover(props.provider, book!.id, false),
    enabled: !!book,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const backgroundHandle = artwork.data?.cover || book?.cover || data?.cover;
  const backgroundArt = useQuery({
    queryKey: ["manga-cover", backgroundHandle],
    queryFn: () => props.images.load(backgroundHandle!),
    enabled: !!backgroundHandle,
    staleTime: Infinity,
    retry: false,
  });
  const bannerArt = useQuery({
    queryKey: ["manga-cover", data?.banner],
    queryFn: () => props.images.load(data!.banner!),
    enabled:
      !!data?.banner &&
      (settings?.appearance.mediaBannerAppearance !== "hide" ||
        !!settings?.appearance.mediaBlurredBackground),
    staleTime: Infinity,
    retry: false,
  });
  const ordered = chapterSequence(chapters.data ?? [], "", "");
  const filtered = ordered.filter((chapter) =>
    `${chapter.title} ${chapter.chapter}`
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const displayChapters = newest ? [...filtered].reverse() : filtered;
  const facts: [string, string][] = [];
  if (data?.status)
    facts.push(["Status", data.status.replaceAll("_", " ").toLowerCase()]);
  if (data?.year) facts.push(["Year", String(data.year)]);
  if (data?.score != null)
    facts.push(["Rating", `${(data.score / 10).toFixed(1)} / 10`]);
  if (data?.chapters != null)
    facts.push(["Catalogue chapters", String(data.chapters)]);
  if (data?.volumes != null) facts.push(["Volumes", String(data.volumes)]);
  return (
    <article className="manga-info" data-manga-details>
      <MediaPageBackground image={bannerArt.data ?? backgroundArt.data} />
      <nav className="manga-info__nav" aria-label="Manga navigation">
        <button
          className="btn btn-ghost manga-info__back"
          onClick={props.onBack}
        >
          <ArrowLeft className="size-4" />
          Library
        </button>
        <span className="manga-info__provider">
          <BookOpen className="size-4" />
          {props.provider ? props.sourceName : "No reading source selected"}
        </span>
      </nav>
      <MediaBanner
        className="manga-info__banner"
        backdrop={bannerArt.data}
        fallback={backgroundArt.data}
      />
      {(catalogueId || book) && (
        <AniListListControl
          type="MANGA"
          source={catalogueId || data?.id ? "anilist" : props.provider}
          id={String(catalogueId || data?.id || book!.id)}
          title={title}
        />
      )}
      {settings?.privacy.mangaUnreadCount && book && (
        <div className="manga-completion-controls">
          <MangaUnreadBadge provider={props.provider} bookId={book.id} />
          <span className="text-xs text-base-content/50">
            Reconcile chapter history without changing your reading position:
          </span>
          <button
            className="btn btn-sm"
            disabled={mark.isPending || !chapters.data}
            onClick={() => mark.mutate(true)}
          >
            Mark all chapters read
          </button>
          <button
            className="btn btn-sm btn-ghost"
            disabled={mark.isPending || !chapters.data}
            onClick={() => mark.mutate(false)}
          >
            Mark all chapters unread
          </button>
          {mark.error && <p role="alert">{mark.error.message}</p>}
        </div>
      )}
      <div className="manga-info__layout">
        <aside
          className="manga-info__publication"
          aria-label="Cover and publication"
        >
          <div className="manga-info__art">
            <InformationCover
              key={artwork.data?.cover || book?.cover || data?.cover || "empty"}
              handle={artwork.data?.cover || book?.cover || data?.cover}
              fallback={data?.cover}
              title={title}
              images={props.images}
              refresh={async () =>
                book
                  ? (await bridge.manga.cover(props.provider, book.id, true))
                      .cover
                  : data
                    ? bridge.manga.catalogueCover(data.id)
                    : undefined
              }
            />
          </div>
          {!!facts.length && (
            <dl className="manga-info__facts">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {info.isPending && (!!catalogueId || !!book) && (
            <div className="manga-info__skeleton" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          )}
        </aside>
        <div className="manga-info__content">
          <header className="manga-info__heading">
            <h1>{title}</h1>
            {!!data?.genres.length && (
              <div className="manga-info__genres">
                {data.genres.map((genre) => (
                  <span key={genre}>{genre}</span>
                ))}
              </div>
            )}
            <div className="manga-info__actions">
              {mangaId && mangaTools.length > 0 && (
                <details className="dropdown" ref={mangaToolsMenu}>
                  <summary className="btn btn-ghost" ref={mangaToolsButton}>
                    Manga tools
                  </summary>
                  <ul
                    className="menu dropdown-content z-20 w-max max-w-xs rounded-box border rule bg-base-200 p-2 shadow-lg"
                    aria-label="Manga tools"
                  >
                    {mangaTools.map(({ plugin, panel }) => (
                      <li key={plugin + ":" + panel.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (mangaToolsMenu.current)
                              mangaToolsMenu.current.open = false;
                            mangaToolsButton.current?.focus();
                            setSelectedTool({
                              id: plugin,
                              panelId: panel.id,
                              label: panel.title,
                              mangaId,
                            });
                          }}
                        >
                          {panel.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {props.provider ? (
                <button
                  className="btn btn-primary"
                  disabled={
                    !book ||
                    chapters.isPending ||
                    !ordered.length ||
                    !!progress.error ||
                    progress.isPending
                  }
                  onClick={() => props.onRead()}
                >
                  <BookOpen className="size-4" />
                  {progress.data ? "Continue reading" : "Start reading"}
                </button>
              ) : props.sourceChoices ? null : (
                <Link className="btn btn-primary" to="/extensions">
                  Add a reading source
                </Link>
              )}
              <button
                className="btn btn-ghost"
                aria-label={
                  props.saved
                    ? `Remove bookmark for ${title}`
                    : `Bookmark ${title}`
                }
                aria-pressed={props.saved}
                disabled={props.saving || (!book && !data)}
                onClick={props.onBookmark}
              >
                <Bookmark
                  className="size-4"
                  fill={props.saved ? "currentColor" : "none"}
                />
                {props.saving
                  ? "Saving…"
                  : props.saved
                    ? "Bookmarked"
                    : "Bookmark"}
              </button>
            </div>
          </header>
          <section className="manga-info__about" aria-label="Manga synopsis">
            {info.isPending && (!!catalogueId || !!book) ? (
              <div role="status" className="manga-info__skeleton">
                <span className="sr-only">Loading information…</span>
                <i />
                <i />
                <i />
              </div>
            ) : info.error ? (
              <div role="alert" className="manga-info__notice">
                Catalogue information could not load.{" "}
                <button
                  className="btn btn-ghost"
                  onClick={() => void info.refetch()}
                >
                  Retry information
                </button>
              </div>
            ) : data?.description ? (
              <p className="manga-info__synopsis">{data.description}</p>
            ) : (
              <p className="manga-info__notice">
                A synopsis is not available for this title.
              </p>
            )}
            {data && (
              <p className="manga-info__credit">
                Publication information from AniList
              </p>
            )}
          </section>
          <section
            className="manga-info__section"
            aria-label="Manga chapters"
            aria-busy={props.resolving || (!!book && chapters.isPending)}
          >
            <div className="manga-info__section-head flex-wrap gap-2">
              <h2>Chapters</h2>
              {book && chapters.data && <span>{ordered.length} available</span>}
              {props.onChooseSource && (
                <button
                  className="btn btn-ghost btn-sm"
                  aria-label="Choose reading source"
                  onClick={props.onChooseSource}
                >
                  Change source
                </button>
              )}
            </div>
            {props.resolving || (book && chapters.isPending) ? (
              <div role="status" className="manga-info__chapter-skeleton">
                <p>
                  {props.resolving
                    ? `Finding this manga in ${props.sourceName}…`
                    : "Loading chapters…"}
                </p>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} />
                ))}
              </div>
            ) : props.resolutionError ? (
              <div role="alert" className="manga-info__state">
                <h3>Manga could not be matched</h3>
                <p>{props.resolutionError}</p>
                <button
                  className="btn btn-ghost"
                  onClick={props.onRetryResolution}
                >
                  <RefreshCw className="size-4" />
                  Retry matching
                </button>
                {props.sourceChoices}
              </div>
            ) : props.sourceChoices ? (
              <div>
                {!book && props.provider && (
                  <h3>No matching manga in {props.sourceName}</h3>
                )}
                {props.sourceChoices}
                <button
                  className="btn btn-ghost mt-3"
                  onClick={() => props.onSearch(title)}
                >
                  Search all sources
                </button>
              </div>
            ) : !props.provider ? (
              <div className="manga-info__state">
                <h3>Add a source to see chapters</h3>
                <p>Choose a reading source in your library.</p>
                <Link className="btn btn-ghost" to="/extensions">
                  Manage extensions
                </Link>
              </div>
            ) : !book ? (
              <div className="manga-info__state">
                <h3>No matching manga in {props.sourceName}</h3>
                <p>No unique title match was found in the selected source.</p>
                <button
                  className="btn btn-ghost"
                  onClick={props.onRetryResolution}
                >
                  Retry matching
                </button>
                <button
                  className="btn btn-ghost"
                  onClick={() => props.onSearch(title)}
                >
                  Search all sources
                </button>
              </div>
            ) : chapters.error ? (
              <div role="alert" className="manga-info__state">
                <h3>Chapters could not load</h3>
                <p>The selected source could not return its chapter list.</p>
                <button
                  className="btn btn-ghost"
                  onClick={() => void chapters.refetch()}
                >
                  Retry chapters
                </button>
              </div>
            ) : !ordered.length ? (
              <div className="manga-info__state">
                <h3>No chapters available</h3>
                <p>This source has no chapters for this title yet.</p>
                <button
                  className="btn btn-ghost"
                  onClick={() => void chapters.refetch()}
                >
                  Refresh chapters
                </button>
              </div>
            ) : (
              <>
                <div className="manga-info__tools">
                  <label className="manga-info__field manga-info__field--search">
                    <span>Find a chapter</span>
                    <span className="manga-info__search">
                      <Search className="size-4" />
                      <input
                        value={filter}
                        placeholder="Find a chapter"
                        onChange={(event) => {
                          setFilter(event.target.value);
                          setLimit(50);
                        }}
                      />
                    </span>
                  </label>
                  <label className="manga-info__field">
                    <span>Chapter order</span>
                    <span className="manga-info__sort">
                      <ListFilter className="size-4" />
                      <select
                        aria-label="Chapter order"
                        value={newest ? "newest" : "oldest"}
                        onChange={(event) => {
                          setNewest(event.target.value === "newest");
                          setLimit(50);
                        }}
                      >
                        <option value="oldest">Oldest first</option>
                        <option value="newest">Newest first</option>
                      </select>
                    </span>
                  </label>
                </div>
                {!filtered.length ? (
                  <div className="manga-info__state">
                    <p>No chapters match your search.</p>
                    <button
                      className="btn btn-ghost"
                      onClick={() => setFilter("")}
                    >
                      Clear chapter search
                    </button>
                  </div>
                ) : (
                  <div className="manga-info__chapters">
                    {download.isSuccess && (
                      <p role="status">
                        Chapter saved.{" "}
                        <Link className="link" to="/downloads">
                          Open Downloads
                        </Link>
                      </p>
                    )}
                    {download.isError && download.variables && (
                      <p role="alert" className="text-sm text-error">
                        {download.error.message.replace(
                          /^Error invoking remote method '[^']+': Error: /,
                          "",
                        )}{" "}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => download.mutate(download.variables!)}
                        >
                          Retry download
                        </button>
                      </p>
                    )}
                    {displayChapters.slice(0, limit).map((chapter) => (
                      <div
                        key={chapter.id}
                        className="flex items-center border-b rule"
                      >
                        <button
                          className="manga-info__chapter min-w-0 flex-1"
                          onClick={() => props.onRead(chapter.id)}
                          aria-label={`Open ${chapter.title || `Chapter ${chapter.chapter}`}`}
                        >
                          <span className="manga-info__number">
                            {chapter.chapter || String(chapter.index + 1)}
                          </span>
                          <span className="manga-info__chapter-name">
                            <span>
                              {chapter.title || `Chapter ${chapter.chapter}`}
                            </span>
                            {(chapter.language || chapter.scanlator) && (
                              <small>
                                {[chapter.language, chapter.scanlator]
                                  .filter(Boolean)
                                  .join(", ")}
                              </small>
                            )}
                          </span>
                          {progress.data?.chapterId === chapter.id && (
                            <span className="manga-info__resume">Continue</span>
                          )}
                          <ChevronRight className="size-4 shrink-0" />
                        </button>
                        {book && props.provider !== OFFLINE_MANGA_SOURCE && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm shrink-0"
                            title="Download chapter for offline reading"
                            aria-label={`Download ${chapter.title || `Chapter ${chapter.chapter}`}`}
                            disabled={download.isPending}
                            onClick={() =>
                              download.mutate({
                                provider: props.provider,
                                book: book.id,
                                chapter: chapter.id,
                                title: title.slice(0, 500),
                              })
                            }
                          >
                            {download.isPending &&
                            download.variables?.chapter === chapter.id ? (
                              <span
                                role="status"
                                className="loading loading-spinner loading-xs"
                                aria-label="Downloading chapter"
                              />
                            ) : (
                              <Download className="size-4" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {filtered.length > limit && (
                  <button
                    className="btn btn-ghost manga-info__more"
                    onClick={() => setLimit((old) => old + 50)}
                  >
                    Show more chapters
                  </button>
                )}
              </>
            )}
            {progress.error && book && (
              <p role="alert" className="manga-info__notice">
                Saved reading progress could not load.{" "}
                <button
                  className="btn btn-ghost"
                  onClick={() => void progress.refetch()}
                >
                  Retry progress
                </button>
              </p>
            )}
          </section>
        </div>
      </div>
      {selectedTool && selectedTool.mangaId === mangaId && (
        <PluginToolDialog
          {...selectedTool}
          onClose={() => {
            setSelectedTool(null);
            mangaToolsButton.current?.focus();
          }}
        />
      )}
    </article>
  );
}

function InformationCover({
  handle,
  fallback,
  title,
  images,
  refresh,
}: {
  handle?: string;
  fallback?: string;
  title: string;
  images: ReaderImages;
  refresh: () => Promise<string | undefined>;
}) {
  const [override, setOverride] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const active = override || handle;
  const cover = useQuery({
    queryKey: ["manga-cover", active],
    queryFn: async () => {
      try {
        return await images.load(active!);
      } catch (error) {
        if (fallback && fallback !== active) return images.load(fallback);
        throw error;
      }
    },
    enabled: !!active,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  return cover.data && !failed ? (
    <img
      src={cover.data}
      alt={`Cover of ${title}`}
      decoding="async"
      onError={() => {
        if (fallback && fallback !== active) setOverride(fallback);
        else setFailed(true);
      }}
    />
  ) : (
    <div
      className="manga-info__placeholder"
      aria-label={
        cover.error || failed ? "Cover could not load" : "Cover artwork"
      }
    >
      <BookOpen className="size-8" />
      <span>
        {cover.isFetching || retrying ? "Loading cover…" : "Cover unavailable"}
      </span>
      {(cover.error || failed) && (
        <button
          className="btn btn-ghost"
          disabled={retrying}
          onClick={async () => {
            setRetrying(true);
            try {
              const fresh = await refresh();
              if (fresh) {
                setOverride(fresh);
                setFailed(false);
                if (fresh === active) void cover.refetch();
              }
            } catch {
              setFailed(true);
            } finally {
              setRetrying(false);
            }
          }}
        >
          Retry cover
        </button>
      )}
    </div>
  );
}
